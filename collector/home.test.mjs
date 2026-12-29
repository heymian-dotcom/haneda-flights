import {test} from "node:test"
import assert from "node:assert/strict"
import {priorities,scan} from "./scan.mjs"
import {plus,localDay} from "./segments.ts"
globalThis.window={}
await import("../live.js")
const live=window.liveFares
const now=Date.now()
const [out,back,back2]=[24,28,30].map(n=>plus(localDay(now),n))
const pair=out+"/"+back,pair2=out+"/"+back2
function receipt(date,op,price=1990){
 const started=now-60000,observedAt=now-1000
 const quote={price,base:price-910,taxes:910,observedAt,carryOn:0,
  legs:date.split("/").map((d,i)=>({op,date:d,arrive:d,number:op+(i?543:542),dep:i?"10:10":"16:30",arr:i?"14:25":"21:15"}))}
 return {phase:"verified",op,date,started,quote,scheduleAt:started-20000}
}
test("The first recommendation favours a lower price and calls out the lowest leave alternative",()=>{
 const q=(id,price,leave,days,outRed=true)=>({id,price,op:"UO",days,p:{leave,outRed,inRed:false}})
 const base=q("short",1899,2,5)
 const other=q("longer",1908,4,7)
 const far=q("far",2005,4,9)
 const daytime={...q("daytime",4300,4,7,false),op:"CX"}
 const best=live.pick([far,daytime,base,other])
 assert.deepEqual(best.map(v=>v.q.id),["short","longer","daytime"])
 assert.equal(best[0].tag,"最平兼慳假")
 assert.equal(best[2].tag,"唔搭紅眼")
 const shift=q("new",1800,5,8)
 assert.deepEqual(live.pick([far,base,shift]).slice(0,2).map(v=>v.q.id),["new","short"])
 assert.equal(live.pick([]).length,0)
 assert.equal(live.pick([daytime]).length,1)
})
test("History is exact-date, de-duplicated, never refreshed by reading and excluded after 48h",()=>{
 const earlier=receipt(pair,"CX",1780),latest=receipt(pair,"CX",1820)
 earlier.quote.observedAt-=5000
 const wrong=receipt(pair2,"JL")
 const bad=receipt(pair,"NH");bad.quote.taxes++
 const rows=live.history([earlier,latest,wrong,bad],[pair],now)
 assert.equal(rows.length,1)
 assert.equal(rows[0].quote.price,1820)
 assert.equal(rows[0].quote.observedAt,latest.quote.observedAt)
 assert.equal(live.history(rows,[pair],now+172800000).length,0)
 assert.equal(live.history([{...latest,phase:"timeout"}],[pair],now).length,0)
 assert.equal(live.history([{...latest,started:latest.quote.observedAt+1}],[pair],now).length,0)
})
test("A manual refresh still requires a new request after an automatic cache hit",async()=>{
 const rows=[pair,pair2].flatMap(d=>live.operators.map(op=>receipt(d,op)))
 assert.ok(live.recentlyChecked(rows,[pair,pair2],now))
 assert.ok(!live.recentlyChecked(rows.slice(1),[pair,pair2],now))
 assert.ok(!live.recentlyChecked(rows,[pair,pair2],now+300000))
 const prev=globalThis.fetch
 const calls=[]
 try{
  globalThis.fetch=async (url,config)=>{
    calls.push([new URL(url).pathname,JSON.parse(config.body)])
    assert.equal(config.cache,"no-store")
    assert.equal(config.credentials,"omit")
    return {ok:true,json:async()=>url.endsWith("/recent")?{dates:[pair],rows,online:true}:
      {id:"e3c8b05b-5c5e-4fd6-92dc-f108974b0c9a",dates:[pair],started:now-800,updated:now,status:"done",rows}}
  }
  const cache=await live.recent([pair])
  assert.equal(cache.rows.length,4)
  const answer=await live.run([pair],()=>{})
  assert.equal(answer.rows.filter(r=>r.quote).length,0)
  assert.deepEqual(calls,[["/recent",{dates:[pair]}],["/search",{dates:[pair]}]])
 }finally{globalThis.fetch=prev}
})
test("Use the lead airline for each pair first. Do not skip any other airline or loop after timeouts",async()=>{
 const archive=[receipt(pair,"UO").quote,receipt(pair2,"JL").quote,receipt(pair,"JL",3450).quote]
 const order=priorities([pair,pair2],archive)
 assert.deepEqual(order.map(rows=>rows[0].op),["UO","JL"])
 const calendar=[{i:0,date:out},{i:1,date:back},{i:1,date:back2}].map(v=>({...v,checked:now,rows:[]}))
 const calls=[]
 const browser={newContext:async()=>({close:async()=>{}})}
 const options={archive,pauseFor:async()=>{},reader:async()=>({close:async()=>{},
   read:async(d,op)=>{calls.push(d.back+op);return {reason:op==="CX"?"timeout":"notListed"}}
 })}
 const outcome=await scan(browser,[pair,pair2],calendar,()=>{},options)
 assert.equal(outcome.sales.length,0)
 assert.equal(outcome.rows.length,8)
 assert.deepEqual(calls.slice(0,2),[back+"UO",back2+"JL"])
 assert.equal(new Set(calls).size,8)
 assert.equal(calls.length,10)
})
