import test from "node:test"
import assert from "node:assert/strict"
import {createPress} from "../press.mjs"
import {startServer} from "../server.mjs"
import {localDay,plus} from "./segments.ts"
const token="TEST_ONLY_not_a_real_token_0123"
const sha="a".repeat(40)
const base=Date.now(),today=localDay(base)
const date=plus(today,30)+"/"+plus(today,34),other=plus(today,31)+"/"+plus(today,35)
// A stand-in for GitHub. Nothing leaves this process.
function github(){
 const state={runs:[],calls:[],down:false}
 state.fetch=async (url,init={})=>{
  state.calls.push({url:String(url),init})
  if(state.down)return new Response("private detail",{status:500})
  assert.equal(new URL(url).hostname,"api.github.com")
  assert.equal(init.headers.Authorization,"Bearer "+token)
  if(String(url).endsWith("/dispatches"))return new Response(null,{status:204})
  if(String(url).endsWith("/commits/main"))return Response.json({sha})
  return Response.json({workflow_runs:state.runs})
 }
 state.sent=()=>state.calls.filter(c=>c.url.endsWith("/dispatches")).map(c=>JSON.parse(c.init.body))
 return state
}
const run=(created,status,conclusion=null,id=7)=>({id,event:"workflow_dispatch",created_at:new Date(created).toISOString(),status,conclusion})
const quota=left=>({left,limit:250,resetAt:base+10*86400000,checked:base-60000})

test("A press starts one fixed job for one valid date pair and reports its end",async()=>{
 const hub=github(),done=[]
 let now=base
 const press=createPress({token,fetchImpl:hub.fetch,clock:()=>now,readLog:()=>({quota:quota(240),history:[]}),onDone:async s=>done.push(s)})
 assert.deepEqual(await press.start(date,"a"),{code:202,body:{at:base}})
 assert.deepEqual(hub.sent(),[{ref:"main",inputs:{dates:date,source:"site"}}])
 assert.deepEqual((await press.progress(base)).body,{status:"running"})
 now+=10000;hub.runs=[run(base+1000,"in_progress")]
 assert.deepEqual((await press.progress(base)).body,{status:"running"})
 assert.equal((await press.start(other,"b")).body.error,"busy")
 now+=10000;hub.runs=[run(base+1000,"completed","success")]
 assert.deepEqual((await press.progress(base)).body,{status:"done"})
 assert.deepEqual((await press.progress(base)).body,{status:"done"})
 assert.deepEqual(done,[sha])
 assert.equal(hub.sent().length,1)
})
test("Dates, recent fares, the allowance and repeated presses are refused before any job starts",async()=>{
 const hub=github()
 const make=log=>createPress({token,fetchImpl:hub.fetch,clock:()=>base,readLog:()=>log})
 for(const bad of [undefined,"",date+" "+other,"2020-01-01/2020-01-05",date.slice(0,10)+"/"+date.slice(0,10),{},date+";x"])
  assert.equal((await make(null).start(bad,"a")).body.error,"dates")
 assert.equal((await make({quota:quota(61),history:[]}).start(date,"a")).body.error,"quota")
 assert.equal((await make({quota:quota(0),history:[]}).start(date,"a")).body.error,"quota")
 const seen=(hours,count)=>({quota:quota(240),history:[{date,at:base-hours*3600000,count}]})
 assert.equal((await make(seen(5,4)).start(date,"a")).body.error,"recent")
 assert.equal((await make(seen(.5,1)).start(date,"a")).body.error,"recent")
 assert.equal(hub.sent().length,0)
 assert.equal((await make(seen(2,1)).start(date,"a")).code,202)
 assert.equal((await make(seen(7,4)).start(date,"a")).code,202)
 const press=make({quota:quota(240),history:[]})
 const codes=[]
 for(const who of [..."a".repeat(13),"b","c","d"])codes.push((await press.start(date,who)).code)
 // Everyone can press while the allowance lasts. Only a looping connection stops.
 assert.deepEqual(codes,[...Array(12).fill(202),429,202,202,202])
})
test("Without a token the press is closed, and a GitHub failure reveals nothing",async()=>{
 const hub=github()
 const closed=createPress({token:"",fetchImpl:hub.fetch})
 assert.equal(closed.enabled,false)
 assert.equal((await closed.start(date,"a")).body.error,"closed")
 assert.equal(hub.calls.length,0)
 hub.down=true
 const press=createPress({token,fetchImpl:hub.fetch,clock:()=>base})
 const r=await press.start(date,"a")
 assert.deepEqual(r,{code:502,body:{error:"offline"}})
})
test("The web server accepts a press only from its own page and never sends the token out",async t=>{
 const hub=github()
 const app=await startServer({port:0,host:"127.0.0.1",dataBaseUrl:"",press:{token,fetchImpl:hub.fetch}})
 t.after(()=>app.close())
 const open=await fetch(app.origin+"/press")
 assert.deepEqual(await open.json(),{enabled:true})
 const post=(headers,body=JSON.stringify({date}))=>fetch(app.origin+"/press",{method:"POST",headers,body})
 const own={Origin:app.origin,"Content-Type":"application/json"}
 assert.equal((await post({"Content-Type":"application/json"})).status,403)
 assert.equal((await post({...own,Origin:"https://example.com"})).status,403)
 assert.equal((await post({...own,"Content-Type":"text/plain"})).status,403)
 assert.equal((await post(own,"{")).status,400)
 assert.equal((await post(own,JSON.stringify({date,more:"x".repeat(300)}))).status,400)
 assert.equal(hub.sent().length,0)
 const ok=await post(own),text=await ok.text()
 assert.equal(ok.status,202,text)
 assert.equal(text.includes(token),false)
 assert.equal((await fetch(app.origin+"/press.mjs")).status,404)
 assert.equal((await fetch(app.origin+"/quota.js")).status,200)
 assert.equal((await fetch(app.origin+"/press",{method:"DELETE"})).status,405)
})
