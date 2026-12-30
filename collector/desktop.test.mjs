import test from "node:test"
import assert from "node:assert/strict"
import {localApp} from "./desktop.mjs"
import {localDay,plus} from "./segments.ts"
const today=localDay(Date.now()),pair=plus(today,41)+"/"+plus(today,45)
const dates=[pair],other=[plus(today,45)+"/"+plus(today,49)]
const body=x=>JSON.stringify(x)
function client(origin){
 return async(path,x,headers={})=>{
  const res=await fetch(origin+path,{method:x?"POST":"GET",headers:{Origin:origin,...headers},body:x?body(x):undefined})
  return {status:res.status,...await res.json()}
 }
}
test("Loopback-only desktop serves only public assets and isolates each browser job",async t=>{
 let starts=0,release,closed=0
 const gate=new Promise(done=>{release=done})
 const app=await localApp({port:0,open:async()=>({close:async()=>{closed++}}),
  collect:async(b,dates,days,update)=>{
    starts++
    const row={date:dates[0],op:"CX",phase:"search"}
    update({rows:[row]})
    await gate
    return {calendar:days,sales:[],rows:[{...row,phase:"notListed"}]}
  }})
 t.after(async()=>{release();await app.close()})
 const {origin}=app,read=client(origin)
 assert.equal(new URL(origin).hostname,"127.0.0.1")
 const html=await fetch(origin).then(r=>r.text())
 assert.ok(html.includes('name="haneda-local"'))
 assert.ok(!html.includes('rel="preconnect"'))
 assert.notEqual((await fetch(origin+"/collector/agent.mjs")).status,200)
 assert.equal((await read("/check/search",{dates},{Origin:"https://example.org"})).status,403)
 assert.equal((await read("/check/search",{dates,work:"do not send"})).status,400)
 assert.equal((await read("/check/search",{dates:["HKG/NRT"]})).status,400)
 const job=await read("/check/search",{dates})
 assert.equal((await read("/check/search",{dates})).id,job.id)
 assert.equal((await read("/check/search",{dates:other})).error,"busy")
 assert.equal((await read("/check/recent",{dates})).active.id,job.id)
 assert.equal((await read("/check/recent",{dates:other})).active,null)
 assert.equal(starts,1)
 release()
 await new Promise(done=>setImmediate(done))
 const done=await read("/check/result?id="+job.id)
 assert.equal(done.status,"done")
 assert.equal(done.rows[0].phase,"notListed")
 assert.equal(closed,1)
})
test("The desktop SerpApi path has a fixed host and fare parameters, and never reflects secrets",async t=>{
 const key=crypto.randomUUID(),requests=[]
 const app=await localApp({port:0,fetchImpl:async(url,init)=>{
   const u=new URL(url)
   assert.equal(u.origin,"https://serpapi.com")
   assert.equal(u.searchParams.get("api_key"),key)
   assert.equal(init.redirect,"error")
   requests.push(u.pathname)
   if(u.pathname==="/account.json")return Response.json({plan_searches_left:5})
   for(const [name,value] of Object.entries({type:"1",currency:"HKD",departure_id:"HKG",arrival_id:"HND",outbound_date:pair.slice(0,10),return_date:pair.slice(11)})){
    assert.equal(u.searchParams.get(name),value)
   }
   return Response.json({search_metadata:{unrelated:key},best_flights:[{price:3950,booking_token:"sensitive"}]})
 }})
 t.after(()=>app.close())
 const read=client(app.origin),headers={Authorization:"Bearer "+key}
 const send=x=>read("/check/serpapi",x,headers)
 assert.equal((await read("/check/serpapi",{account:true})).status,401)
 assert.equal((await send({pair,token:"",extra:"bad"})).status,400)
 assert.equal((await send({account:true})).account.remaining_searches,5)
 const response=await send({pair,token:"leg"})
 assert.ok(!body(response).includes(key))
 assert.ok(!body(response).includes("sensitive"))
 assert.equal(response.best_flights[0].price,3950)
 assert.deepEqual(requests,["/account.json","/search.json"])
})

test("Private timetable lookup reuses fresh dates, loads a shared return just once and does not invent missing days",async()=>{
 const {lookupDays}=await import("./scan.mjs")
 const [depart,back]=pair.split("/"),extra=plus(today,40)
 let closed=0
 const browser={newContext:async()=>({close:async()=>{closed++}})}
 const requests=[],cache=[{i:0,date:depart,checked:Date.now(),rows:[{date:depart}]}]
 const days=await lookupDays(browser,[pair,extra+"/"+back],cache,{load:async(ctx,d,i)=>{
  requests.push([d.depart,i])
  if(!i)throw Error("missing")
  return [{date:d.back}]
 }})
 assert.equal(closed,1)
 assert.equal(days.length,2)
 assert.deepEqual(requests,[[back,1],[extra,0]])
 assert.deepEqual(days.map(d=>d.date),[depart,back])
 await assert.rejects(lookupDays(browser,[pair,pair],[]))
})
