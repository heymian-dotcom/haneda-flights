import {test} from "node:test"
import assert from "node:assert/strict"
import {carrierOptions} from "./find.mjs"
import {localDay,plus} from "./segments.ts"
import {scan,outsideHours} from "./scan.mjs"
import "../times.js"
globalThis.window={}
await import("../live.js")
const times=globalThis.hanedaTimes,live=window.liveFares
const now=Date.now(),today=localDay(now)
const dates=[plus(today,30)+"/"+plus(today,34)]
const [depart,back]=dates[0].split("/")
const time=["18:00-23:59","22:00-06:00","","00:00-07:30"]
const early={operators:["UO","UO"],price:1800,times:["17:55","22:45","01:55","06:10"]}
const late={operators:["UO","UO"],price:1850,times:["19:55","00:45","01:55","06:10"]}
const landLater={operators:["UO","UO"],price:1900,times:["19:55","00:45","06:35","10:50"]}
function record(){
 const legs=[
   {op:"UO",number:"UO628",date:depart,arrive:plus(depart,1),dep:"19:55",arr:"00:45"},
   {op:"UO",number:"UO629",date:back,arrive:back,dep:"01:55",arr:"06:10"}
 ]
 const quote={legs,base:950,taxes:900,price:1850,carryOn:0,observedAt:now-9000}
 return {dates,time,started:now-100000,updated:now-1000,status:"done",id:"12345678-1234-1234-1234-123456789abc",
    rows:[{date:dates[0],op:"UO",phase:"verified",quote,scheduleAt:now-20000}]}
}
test("Free choice of future departures with HK dates and the same limits as the server",()=>{
 const origin="2026-12-30"
 assert.ok(times.eligible("2026-12-31/2027-01-03",origin))
 assert.ok(times.eligible(plus(origin,90)+"/"+plus(origin,124),origin))
 for(const bad of ["2026-12-30/2027-01-01","2027-02-30/2027-03-04","2027-01-04/2027-01-04",
    "2027-01-05/2027-01-03","2027-01-01/2027-02-05",plus(origin,91)+"/"+plus(origin,95)])assert.equal(times.eligible(bad,origin),false)
})
test("A local airport range is inclusive, can wrap midnight and supports blank endpoints",()=>{
 assert.deepEqual(times.pack(["18:00","","22:00","06:00","","","","07:30"]),time)
 assert.equal(times.pack(Array(8).fill("")),undefined)
 assert.ok(times.fits(["18:00","22:00","00:01","07:30"],time))
 assert.ok(times.fits(["23:59","06:00","00:01","00:00"],time))
 assert.ok(times.within("00:00","00:00-00:00"))
 assert.ok(!times.within("00:01","00:00-00:00"))
 assert.ok(!times.fits(["18:00","06:01","00:01","07:30"],time))
 assert.ok(!times.valid(["09:60-20:00","","",""]))
 assert.throws(()=>times.pack(["24:00","","","","","","",""]))
})
test("The browser chooses the least expensive eligible card, before reading the seller",()=>{
 const options=[early,late,landLater],pair={depart,back}
 assert.deepEqual(carrierOptions(options,pair,"UO",[],now,time),[late])
 assert.deepEqual(carrierOptions(options,pair,"UO",[],now),options)
 assert.deepEqual(carrierOptions(options,pair,"UO",[],now,["","","06:15-07:00",""]),[landLater])
})
test("Custom searches reach every airline. Invalid windows stop before opening the browser",async()=>{
 const browser={newContext:async()=>({close:async()=>{}})}
 const calendar=record().rows[0].quote.legs.map((l,i)=>({i,date:l.date,checked:now-5000,rows:[l]}))
 const calls=[]
 const options={time,pauseFor:async()=>{},archive:[],reader:async()=>({
   read:async(d,op,progress,c,ranges)=>{calls.push({d,op,ranges});return {reason:"time"}},
   close:async()=>{}
 })}
 const outcome=await scan(browser,dates,calendar,()=>{},options)
 assert.equal(calls.length,4)
 assert.deepEqual(calls.map(x=>x.op).sort(),["CX","JL","NH","UO"])
 assert.ok(calls.every(x=>x.ranges===time&&x.d.depart===depart&&x.d.back===back))
 assert.ok(outcome.rows.every(r=>r.phase==="time"&&!r.quote))
 await assert.rejects(scan(browser,dates,calendar,()=>{},{...options,time:["","wrong"]}),/Invalid clock/)
})
test("The live result must echo all four ranges and both flights must satisfy them",()=>{
 const item=record()
 assert.equal(live.parse(item,dates,time).rows[0].quote.price,1850)
 assert.throws(()=>live.parse(item,dates),/invalid/)
 assert.throws(()=>live.parse({...item,time:undefined},dates,time),/invalid/)
 item.rows[0].quote.legs[1].arr="07:31"
 assert.equal(live.parse(item,dates,time).rows[0].phase,"time")
 const bad=record(),out=bad.rows[0].quote.legs[0]
 out.op="CX"
 assert.equal(live.parse(bad,dates,time).rows[0].phase,"incomplete")
})
test("A date/time request includes no saved work rules and cannot leak into an unrestricted cache",async()=>{
 const before=globalThis.fetch,calls=[]
 try{
   globalThis.fetch=async(s,c)=>{
     calls.push(JSON.parse(c.body))
     const payload=record()
     return {ok:true,json:async()=>payload}
   }
   const result=await live.run(dates,()=>{},null,{time})
   assert.deepEqual(calls,[{dates,time}])
   assert.ok(result.rows[0].quote)
   await assert.rejects(live.run(dates,()=>{},null,{time:["invalid"]}),/time/)
   assert.equal(calls.length,1)
 }finally{globalThis.fetch=before}
})
test("Every fare from the last 24 hours competes, except one a later check no longer saw",()=>{
 const q=record().rows[0].quote
 const log={began:now-3700000,finished:now-3600000,results:[{date:dates[0],status:{UO:"verified"}}]}
 q.observedAt=log.began+5000
 assert.equal(live.onBoard(q,log,now),true)
 // Found by an earlier run or press for other dates.
 const other={began:now-600000,finished:now-540000,results:[{date:plus(today,40)+"/"+plus(today,44),status:{UO:"verified"}}]}
 assert.equal(live.onBoard({...q,observedAt:now-6*3600000},other,now),true)
 assert.equal(live.onBoard({...q,observedAt:now-86399000},other,now),true)
 assert.equal(live.onBoard({...q,observedAt:now-86400000},other,now),false)
 assert.equal(live.onBoard({...q,observedAt:now+1000},other,now),false)
 assert.equal(live.onBoard({...q,previousFlight:true},log,now),false)
 log.results[0].status.UO="unmatched"
 assert.equal(live.onBoard(q,log,now),false)
 assert.equal(live.onBoard({...q,observedAt:log.finished+1000},log,now),true)
 log.results[0].status.UO="timeout"
 assert.equal(live.onBoard(q,log,now),true)
})
test("An updated flight number is shown as a dated service without inventing a return ticket",()=>{
 const leg=record().rows[0].quote.legs[0]
 const day={i:0,date:leg.date,rows:[leg],checked:now-60000}
 const board={calendar:[day,{...day,checked:now-1000}],log:{routes:[{i:0,number:leg.number,first:now-60000}]}}
 const shown=live.serviceMap(board,now)
 assert.equal(shown.length,1)
 assert.equal(shown[0].added,true)
 assert.equal(shown[0].checked,now-1000)
 assert.equal(shown[0].price,undefined)
 assert.deepEqual(live.serviceMap(board,now+15*86400000),[])
})
test("Rule out a departure only with that operator's recent dated timetable",async()=>{
 const sample=record().rows[0].quote.legs
 const calendar=sample.map((l,i)=>({date:l.date,i,checked:now-30000,rows:[l]}))
 const late=["22:30-23:59","","",""]
 assert.equal(outsideHours(calendar,dates[0],"UO",late,now),true)
 assert.equal(outsideHours(calendar,dates[0],"UO",late,now+900000),false)
 assert.equal(outsideHours(calendar,dates[0],"CX",late,now),false)
 assert.equal(outsideHours(calendar,dates[0],"UO",time,now),false)
 assert.equal(outsideHours(calendar,dates[0],"UO",["","","","06:11-15:00"],now),true)
 const browser={newContext:async()=>({close:async()=>{}})}
 const called=[]
 const options={time:late,pauseFor:async()=>{},archive:[],reader:async()=>({
   read:async(d,op)=>{called.push(op);return {reason:"incomplete"}},close:async()=>{}
 })}
 const result=await scan(browser,dates,calendar,()=>{},options)
 assert.deepEqual(called.sort(),["CX","JL","NH"])
 assert.equal(result.rows.find(r=>r.op==="UO").phase,"window")
 assert.equal(result.sales.length,0)
})
test("Resuming a phone tab reads only newer complete publications and never starts a search",async()=>{
 const {readFileSync}=await import("node:fs")
 const file=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8")
 const files={"./schedule.js":file("schedule.js"),"./fares.js":file("fares.js")}
 const snapshot=JSON.parse(files["./schedule.js"].slice("window.flightBoard = ".length,-2))
 const before=globalThis.fetch,calls=[]
 try{
   globalThis.fetch=async(path,init)=>{
     calls.push([path,init.cache])
     return {ok:true,text:async()=>files[path]}
   }
   const check=await live.publishedAfter(0)
   assert.equal(check.board.log.finished,snapshot.log.finished)
   assert.deepEqual(calls,[["./schedule.js","no-store"],["./fares.js","no-store"]])
   calls.length=0
   assert.equal(await live.publishedAfter(snapshot.log.finished),undefined)
   assert.equal(calls.length,1)
   const copy=structuredClone(snapshot)
   if(!copy.calendar.length)copy.calendar=[{i:0,date:depart,checked:now-1000,rows:[record().rows[0].quote.legs[0]]}]
   copy.calendar[0].rows[0].number="CX5628"
   files["./schedule.js"]="window.flightBoard = "+JSON.stringify(copy)+";\n"
   assert.equal(await live.publishedAfter(0),undefined)
   files["./schedule.js"]=file("schedule.js")
   files["./fares.js"]='window.haneda = {"quotes":[],"holidays":[]};\n'
   if(snapshot.log.results.some(r=>Object.values(r.status).includes("verified")))assert.equal(await live.publishedAfter(0),undefined)
   files["./schedule.js"]="not a board"
   await assert.rejects(live.publishedAfter(0),/invalid/)
 }finally{globalThis.fetch=before}
})
test("Do not import a known marketed number into phone history",()=>{
 const q=record().rows[0].quote
 q.legs[0].op=q.legs[1].op="CX"
 q.legs[0].number="CX5628";q.legs[1].number="CX5629"
 assert.equal(live.validate(q,"CX",dates[0],now-200000),undefined)
})

test("Tokyo stay windows use the real arrival date and allow both endpoints exactly",()=>{
 const by=plus(depart,1)+"T00:45",from=back+"T01:55"
 const window={arriveBy:by,leaveFrom:from,clocks:["","","",""]}
 const args={depart,back},legs=record().rows[0].quote.legs
 assert.ok(times.validSearch(window,dates))
 assert.ok(times.matches(legs,window))
 assert.ok(times.fits(late.times,window,args))
 const before={...window,arriveBy:plus(depart,1)+"T00:44"}
 assert.ok(!times.matches(legs,before))
 assert.ok(!times.fits(late.times,before,args))
 assert.ok(times.fits(early.times,before,args))
 // A cheap flight arriving after midnight cannot hide a valid evening ticket.
 const prices=[{...late,price:1400},early]
 assert.deepEqual(carrierOptions(prices,args,"UO",[],now,before),[early])
 const after={...window,leaveFrom:back+"T01:56"}
 assert.ok(!times.matches(legs,after))
 assert.deepEqual(carrierOptions([early,late,landLater],args,"UO",[],now,after),[landLater])
 assert.ok(!times.matches(legs,{...window,clocks:["20:00-23:59","","",""]}))
 const c=legs.map((l,i)=>({i,date:l.date,checked:now-1000,rows:[l]}))
 assert.ok(outsideHours(c,dates[0],"UO",before,now))
 assert.ok(outsideHours(c,dates[0],"UO",after,now))
 assert.equal(outsideHours(c,dates[0],"UO",window,now),false)
 assert.equal(outsideHours(c,dates[0],"UO",before,now+86400000),false)
})
test("Comparisons accept two date pairs sharing the Tokyo boundaries but no calendar metadata",async()=>{
 const pairs=[dates[0],plus(depart,-1)+"/"+plus(back,1)]
 const window={arriveBy:plus(depart,1)+"T12:00",leaveFrom:back+"T01:55",clocks:["","","",""]}
 assert.ok(times.validSearch(window,pairs))
 for(const bad of [{days:[depart]},{arriveBy:"2027-02-29T12:00"},{arriveBy:depart+"T24:30"},
   {leaveFrom:plus(back,1)+"T02:00"},{clocks:["","",""]},{arriveBy:back+"T02:00"}]){
   assert.equal(times.validSearch({...window,...bad},pairs),false)
 }
 const result={...record(),dates:pairs,time:window}
 assert.equal(live.parse(result,pairs,window).rows[0].phase,"verified")
 const invalid={...window,arriveBy:depart+"T23:59"}
 assert.equal(live.parse({...result,time:invalid},pairs,invalid).rows[0].phase,"time")
 const before=globalThis.fetch,calls=[]
 try{
   globalThis.fetch=async(s,c)=>{calls.push(JSON.parse(c.body));return {ok:true,json:async()=>result}}
   await live.run(pairs,()=>{},null,{time:window})
   assert.deepEqual(calls,[{dates:pairs,time:window}])
 }finally{globalThis.fetch=before}
 const calendar=pairs.flatMap(key=>key.split("/").map((date,i)=>({date,i,rows:[],checked:now-2000})))
 const scanned=[]
 const browser={newContext:async()=>({close:async()=>{}})}
 await scan(browser,pairs,calendar,()=>{},{time:window,pauseFor:async()=>{},archive:[],reader:async()=>({
   read:async(d,op,cb,cal,time)=>{scanned.push([d.depart,op,time]);return {reason:"time"}},
   close:async()=>{}
 })})
 assert.equal(scanned.length,8)
 assert.equal(new Set(scanned.map(([d,op])=>d+op)).size,8)
 assert.ok(scanned.every(([, ,t])=>t===window))
})
