import test from "node:test"
import assert from "node:assert/strict"
import {localDay,plus} from "./segments.ts"
globalThis.window=globalThis
await import("../times.js")
await import("../tokyo.js")
await import("../live.js")
await import("../fare-source.js")
await import("../personal-api.js")
await import("../vault.js")
const api=globalThis.hanedaPersonalAPI,V=globalThis.hanedaVault,sync=globalThis.hanedaSync
const now=Date.now(),day=n=>plus(localDay(now),n),dates=[day(10)+"/"+day(14)]
const quote=(i,op="CX")=>({
  op,number:op+(i?543:542),date:day(i?14:10),arrive:day(i?14:10),dep:i?"10:10":"16:30",arr:i?"14:25":"21:15"
})
const calendar=[0,1].map(i=>({i,date:quote(i).date,rows:[quote(i)],checked:now-9000}))
const key=crypto.randomUUID(),pass=crypto.randomUUID()
const result=(i,change={})=>{
 const l=quote(i)
 return {type:"Round trip",price:i?4621:3810,...i?{booking_token:"booking"}:{departure_token:"outbound"},
   flights:[{airline:"Cathay Pacific",flight_number:l.number,travel_class:"Economy",
    departure_airport:{id:i?"HND":"HKG",time:l.dep,date:l.date},arrival_airport:{id:i?"HKG":"HND",time:l.arr,date:l.arrive},...change}]}
}
function source({left=8,status=200,alter=()=>{},change={}}={}){
 const requests=[]
 const fetchImpl=async (href,init)=>{
  const u=new URL(href)
  assert.equal(u.origin,"https://www.searchapi.io")
  assert.equal(init.headers.Authorization,"Bearer "+key)
  assert.equal(init.referrerPolicy,"no-referrer")
  assert.equal(init.credentials,"omit")
  assert.equal(init.redirect,"error")
  assert.equal(href.includes(key),false)
  requests.push(u.pathname)
  if(u.pathname.endsWith("/me"))return Response.json({account:{remaining_searches:left},api_usage:{concurrency_limit:1}})
  const i=Number(u.searchParams.get("departure_token")==="outbound")
  assert.equal(u.searchParams.get("currency"),"HKD")
  const body={best_flights:[result(i,i?change:{})],...i?{selected_flights:[result(0)]}:{}}
  alter(body,i)
  return Response.json(body,{status})
 }
 return {requests,fetchImpl}
}
test("A personal check requests both directions and only uses the actual return selection price",async()=>{
 const s=source()
 const outcome=await api.run({key,dates,calendar,...s})
 assert.equal(outcome.used,2)
 assert.equal(s.requests.length,3)
 const found=outcome.rows.filter(r=>r.quote)
 assert.equal(found.length,1)
 assert.equal(found[0].phase,"reference")
 assert.equal(found[0].quote.price,4621)
 assert.equal(found[0].quote.base,undefined)
 assert.equal(found[0].quote.legs[0].number,"CX542")
 assert.equal(found[0].quote.legs[1].number,"CX543")
 assert.ok(!JSON.stringify(outcome).includes(key))
 assert.ok(!JSON.stringify(outcome).includes("_token"))
})
test("Do not spend a return search on a known seller price, outside a time window or with no timetable",async()=>{
 for(const opts of [{time:["19:00-21:00","","",""]},{previous:[{op:"CX",date:dates[0],quote:{price:4600},phase:"verified"}]}]){
  const res=await api.run({dates,key,calendar,...source(),...opts})
  assert.equal(res.used,1)
  assert.ok(!res.rows.some(r=>r.phase==="reference"))
 }
 for(const tar of [[],calendar.slice(1),calendar.map(x=>({...x,checked:now-86400000}))]){
  const s=source(),res=await api.run({key,dates,calendar:tar,...s})
  assert.equal(s.requests.length,0)
  assert.equal(res.problem,"timetable")
 }
 const s=source({left:1})
 await assert.rejects(api.run({key,dates,calendar,...s}),/quota/)
 assert.deepEqual(s.requests,["/api/v1/me"])
})
test("Reject different outbound, one-way, non-HKD, codeshare, split ticket, stale and conflicting times",async()=>{
 for(const opts of [
  {change:{operated_by:"Japan Airlines"}},{change:{flight_number:"CX5622"}},{change:{duration:310}},
  {change:{travel_class:"Business"}},{change:{arrival_airport:{id:"NRT",date:day(14),time:"14:25"}}},
  {alter:(b,i)=>{if(i)b.selected_flights[0].flights[0].flight_number="CX548"}},
  {alter:b=>{b.best_flights[0].separate_tickets=true}},
  {alter:b=>{b.search_parameters={currency:"USD"}}},
  {alter:b=>{b.search_metadata={created_at:new Date(now-1500000).toISOString()}}},
  {alter:b=>{b.best_flights[0].type="One way"}},
  {alter:b=>{delete b.best_flights[0].booking_token}}
 ]){
  const outcome=await api.run({key,dates,calendar,...source(opts)})
  assert.equal(outcome.rows.filter(r=>r.quote).length,0)
 }
})
const profile={version:1,history:[],favorites:[],work:{start:"09:30",finish:"18:00",commute:75,airport:120,returnBuffer:120,
  allowWFH:true,wifi:true,busyWeeks:[]},filters:{op:"",max:0,leave:14,minDays:3,maxDays:0,source:"any",red:"any",arrival:"any",
  office:false,offline:false,official:false,publicHoliday:false},api:{key,mode:"fallback"}}
test("Encrypted profiles use fresh nonces, reject a wrong password, tampering and untyped user preferences",async()=>{
 const raw=await V.seal(profile,pass),other=await V.seal(profile,pass)
 assert.notEqual(raw,other)
 assert.ok(![key,pass,"favorites","commute"].some(v=>raw.includes(v)))
 assert.deepEqual(V.profile(await V.unseal(raw,pass)),profile)
 await assert.rejects(V.unseal(raw,pass+"different"))
 const changed=JSON.parse(raw)
 changed.data=(changed.data.startsWith("X")?"Y":"X")+changed.data.slice(1)
 await assert.rejects(V.unseal(JSON.stringify(changed),pass))
 assert.throws(()=>V.profile({...profile,favorites:["<script>"]}))
 assert.throws(()=>V.profile({...profile,work:{...profile.work,finish:"not a clock"}}))
 assert.throws(()=>V.profile({...profile,history:[{date:dates[0],time:{user:"x"}}]}))
})
test("Drive adapter sends only encrypted data to the app folder and disconnect cancels access",async()=>{
 const dispatch=globalThis.dispatchEvent,fetchOriginal=globalThis.fetch,calls=[],token=crypto.randomUUID()
 globalThis.dispatchEvent=()=>{}
 const raw=await V.seal(profile,pass)
 let saved=false
 try{
  globalThis.fetch=async(url,init)=>{
   const u=new URL(url),body=init.body||""
   calls.push(u.pathname)
   assert.equal(u.origin,"https://www.googleapis.com")
   assert.equal(init.headers.Authorization,"Bearer "+token)
   assert.equal(init.redirect,"error")
   assert.ok(![key,pass,token,"favorites"].some(s=>(body+url).includes(s)))
   if(init.method==="POST"){
    assert.ok(body.includes("appDataFolder")&&body.includes(raw))
    saved=true;return Response.json({id:"item"})
   }
   if(u.pathname.endsWith("/item"))return new Response(raw,{headers:{etag:"v1"}})
   assert.equal(u.searchParams.get("spaces"),"appDataFolder")
   return Response.json({files:saved?[{id:"item"}]:[]})
  }
  const end=sync.connectDrive({getAccessToken:async()=>token})
  await sync.save(raw,pass)
  assert.equal(await sync.load(),raw)
  assert.equal(calls.length,4)
  await assert.rejects(sync.save(raw,pass,()=>false),/cancelled/)
  end()
  assert.equal(sync.connected(),false)
  await assert.rejects(sync.load(),/auth/)
 }finally{
  sync.disconnect();globalThis.dispatchEvent=dispatch;globalThis.fetch=fetchOriginal
 }
})
test("A desktop key cannot be sent to the hosted website or to another provider",async()=>{
 let calls=0
 const deny=async()=>{calls++;throw Error("unexpected")}
 await assert.rejects(api.quota(key,null,deny,"serpapi"),/desktop/)
 await assert.rejects(api.quota(key,null,deny,"unknown"),/scope/)
 assert.equal(calls,0)
 const stored=V.profile({...profile,api:{key,mode:"first",provider:"serpapi"}})
 assert.equal(stored.api.provider,"serpapi")
})
