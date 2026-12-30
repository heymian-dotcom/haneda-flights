import {test} from "node:test"
import assert from "node:assert/strict"
import {latestByCarrier} from "./publish.mjs"
import {carrierOptions} from "./find.mjs"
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
test("A new pair starts with nearby verified fares only for queue order, never as a result",()=>{
 const archive=[receipt(pair,"UO",2100).quote,receipt(pair,"CX",4100).quote,
   receipt(pair,"NH",4450).quote,receipt(plus(out,-10)+"/"+back,"JL",1200).quote]
 const next=priorities([pair2],archive)[0]
 assert.deepEqual(next.map(r=>r.op),["UO","CX","NH","JL"])
 assert.ok(next.every(r=>r.date===pair2&&r.phase==="waiting"&&!r.quote))
 archive.push(receipt(pair2,"NH",3470).quote)
 assert.equal(priorities([pair2],archive)[0][0].op,"NH")
 archive.push(receipt(pair2,"JL",1350).quote)
 archive.at(-1).observedAt-=172800000
 assert.equal(priorities([pair2],archive)[0][0].op,"NH")
 const event={arriveBy:out+"T19:00",leaveFrom:back+"T21:00",clocks:["","","",""]}
 assert.equal(priorities([pair2],archive,event)[0][0].op,"UO")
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
test("A changed departure supersedes an older lower quote only on that date and airline",()=>{
 const old=receipt(pair,"UO",1808).quote,latest=receipt(pair,"UO",2014).quote
 latest.legs[0].number="UO622"
 old.legs[0].number="UO628"
 old.observedAt-=90000
 const other=receipt(pair2,"UO",1938).quote
 const cx=receipt(pair,"CX",4447).quote
 assert.deepEqual(live.latest([latest,old,other,cx]),[latest,other,cx])
 assert.deepEqual(live.latest([old,latest,other,cx]),[latest,other,cx])
 assert.deepEqual(latestByCarrier([old,latest,other,cx]),[latest,other,cx])
 assert.equal(old.price,1808)
})
test("A visitor waiting for another date set automatically starts one search once it clears",async()=>{
 const prev=globalThis.fetch,paths=[],delays=[]
 let notices=0,checks=0
 try{
  globalThis.fetch=async(url,config)=>{
   const route=new URL(url).pathname
   paths.push(route)
   assert.deepEqual(JSON.parse(config.body),{dates:[pair]})
   if(route==="/recent")return {ok:true,json:async()=>({dates:[pair],rows:[],online:true,busy:++checks===1})}
   return {ok:true,json:async()=>({id:"e3c8b05b-5c5e-4fd6-92dc-f108974b0c9a",dates:[pair],started:now-60000,updated:now,status:"done",rows:[receipt(pair,"CX")]})}
  }
  const state=await live.run([pair],()=>{},null,{busy:true,waiting:()=>notices++,pause:async n=>delays.push(n)})
  assert.equal(state.rows.filter(r=>r.quote).length,1)
  assert.deepEqual(paths,["/recent","/recent","/search"])
  assert.deepEqual(delays,[9000,9000])
  assert.equal(notices,2)
  await assert.rejects(live.run([pair],()=>{},null,{busy:true,waiting:()=>{},pause:async()=>{},cancel:()=>true}),/cancelled/)
  assert.equal(paths.length,3)
 }finally{globalThis.fetch=prev}
})
test("Show a small fare increase that saves substantial leave alongside the two extremes",()=>{
 const trip=(id,price,leave,days,op)=>({id,price,days,op,p:{leave}})
 const low=trip("long",2014,5,7,"UO")
 const short=trip("short",2047,3,5,"UO")
 const few=trip("few",4613,2,5,"NH")
 const later=trip("later",4613,3,7,"NH")
 later.p.returnKind="office"
 const picks=live.pick([few,later,low,short])
 assert.deepEqual(picks.map(x=>x.q.id),["long","short","few"])
 assert.deepEqual(picks.map(x=>x.tag),["最低價","平又慳假","最慳假"])
 assert.deepEqual(live.pick([short,low]).map(x=>x.tag),["最低價","最慳假"])
})
test("Equal cheapest trips on different dates appear together without repeating a departure",()=>{
 const trip=(date,id,price,leave,days)=>({...receipt(date,"UO",price).quote,id,op:"UO",days,p:{leave,outRed:true}})
 const first=trip(pair,"first",1789,2,5)
 const duplicate=trip(pair,"duplicate",1789,2,5)
 const otherDate=plus(out,8)+"/"+plus(back,8)
 const second=trip(otherDate,"second",1789,2,5)
 const extra=trip(pair2,"longer",2032,4,8)
 const picks=live.pick([first,duplicate,extra,second])
 assert.deepEqual(picks.map(x=>x.q.id),["first","second","longer"])
 assert.equal(picks[1].tag,"同樣最低")
 const fewest=trip(pair,"fewest",4603,1,5)
 assert.deepEqual(live.pick([first,extra,second,fewest]).map(x=>x.q.id),["first","second","fewest"])
})
test("Prefer an operating time from both days, without treating a time as flight-number evidence",()=>{
 const candidate=(dep,backDep)=>({operators:["CX","CX"],times:[dep,"21:15",backDep,"14:25"]})
 const go=receipt(pair,"CX").quote.legs
 const days=go.map((leg,i)=>({i,date:leg.date,checked:now-1800,rows:[leg]}))
 const d={depart:out,back}
 const other={...candidate("16:30","10:10"),operators:["UO","UO"]}
 const mixed={...candidate("16:30","10:10"),operators:["CX","JL"]}
 const match=candidate("16:30","10:10")
 const list=[other,mixed,candidate("19:55","10:10"),candidate("16:30","06:35"),match]
 assert.deepEqual(carrierOptions(list,d,"CX",days,now),[match])
 assert.deepEqual(carrierOptions(list,d,"CX",days,now+86400000),list.slice(2))
 assert.deepEqual(carrierOptions(list,d,"CX",days.slice(1),now),list.slice(2))
 assert.deepEqual(carrierOptions(list,d,"NH",days,now),[])
 assert.ok(!("number" in match))
})

import {emptyShell} from "./find.mjs"
test("An unavailable airline list stops after a bounded retry instead of ten 55-second waits",async()=>{
 assert.ok(emptyShell("Welcome"))
 for(const s of ["Hong Kong (HKG)","Checking 2 of 4 providers","Loading results","Accept essential only"])assert.equal(emptyShell(s),false)
 const calls=[]
 const browser={newContext:async()=>({close:async()=>{}})}
 const calendar=[out,back,back2].map((date,i)=>({i:i?1:0,date,checked:now,rows:[]}))
 const reader=async()=>({close:async()=>{},read:async d=>{calls.push(d.back);return {reason:"unavailable",shared:true}}})
 const result=await scan(browser,[pair,pair2],calendar,()=>{},{reader,pauseFor:async()=>{},archive:[]})
 for(const d of [back,back2])assert.equal(calls.filter(x=>x===d).length,2)
 assert.equal(result.rows.filter(r=>r.phase==="paused").length,4)
 assert.equal(result.sales.length,0)
})
test("One rejected selection is discarded and retried once, a verification prompt is never retried",async()=>{
 const calls=[]
 const browser={newContext:async()=>({close:async()=>{}})}
 const calendar=[out,back].map((date,i)=>({i,date,checked:now,rows:[]}))
 const run=reason=>scan(browser,[pair],calendar,()=>{},{
  reader:async()=>({close:async()=>{},read:async(d,op)=>{calls.push(op);return {reason:op==="CX"?reason:"notListed"}}}),
  pauseFor:async()=>{},archive:[]
 })
 const outcome=await run("operator")
 assert.equal(calls.filter(op=>op==="CX").length,2)
 assert.equal(outcome.sales.length,0)
 calls.length=0
 await run("challenge")
 assert.equal(calls.filter(op=>op==="CX").length,1)
})
test("A lost request acknowledgement rejoins the active job once and ignores old history",async()=>{
 const previous=globalThis.fetch,paths=[],finished=receipt(pair,"CX")
 const ticket={id:crypto.randomUUID(),dates:[pair],updated:now,started:finished.started,status:"running",rows:[]}
 try{
   globalThis.fetch=async(url)=>{
     const path=new URL(url).pathname;paths.push(path)
     if(path==="/search")throw TypeError("interrupted")
     if(path==="/recent")return Response.json({dates:[pair],active:ticket,online:true,rows:[receipt(pair,"CX",999)]})
     return Response.json({...ticket,status:"done",rows:[finished]})
   }
   const res=await live.run([pair],()=>{},null,{pause:async()=>{}})
   assert.deepEqual(paths,["/search","/recent","/result"])
   assert.equal(res.rows.find(r=>r.op==="CX").quote.price,finished.quote.price)
   const count=paths.length
   globalThis.fetch=async url=>{
    const path=new URL(url).pathname;paths.push(path)
    if(path==="/search")return Response.json({error:"offline"},{status:503})
    return Response.json({dates:[pair],active:null,online:false,rows:[receipt(pair,"CX",800)]})
   }
   await assert.rejects(live.run([pair],()=>{},null,{pause:async()=>{}}),/offline/)
   assert.deepEqual(paths.slice(count),["/search","/recent"])
 }finally{globalThis.fetch=previous}
})
test("Recent calendars are date-scoped, one day old at most, and contain no arbitrary supplier fields",async()=>{
 const original=globalThis.fetch
 const quote=receipt(pair,"CX").quote
 const row={i:0,date:out,checked:now-30000,rows:[{...quote.legs[0],extra:"private"}, {...quote.legs[0],number:"CX5628"}]}
 try{
  globalThis.fetch=async()=>Response.json({dates:[pair],rows:[],calendar:[row,{...row,date:out,i:1},{...row,checked:now-90000000}]})
  const result=await live.recent([pair])
  assert.deepEqual(result.calendar,[{...row,rows:[quote.legs[0]]}])
 }finally{globalThis.fetch=original}
})
