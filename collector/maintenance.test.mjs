import test from "node:test"
import assert from "node:assert/strict"
import {checkBoard,readBoard,combine} from "./board.mjs"
import {checkLog,plan,summarize,eveningHours,eveningPair} from "./maintenance.mjs"
import {evidence,checkedResult} from "./evidence.mjs"
import {listedOperator,carrierOptions} from "./find.mjs"
import {service} from "./service.mjs"
import {localDay,plus} from "./segments.ts"
import {saleQuote} from "./browser.ts"
import {validPairs} from "./scan.mjs"
const now=Date.parse("2026-12-29T08:15:00Z")
const started=now-120000
const first="2027-02-25/2027-03-01",second="2027-03-05/2027-03-09"
function sale(key=first,price=4000){
 const [depart,back]=key.split("/")
 const legs=[{number:"CX542",op:"CX",date:depart,arrive:depart,dep:"16:30",arr:"21:15"},
    {number:"CX543",op:"CX",date:back,arrive:back,dep:"10:10",arr:"14:25"}]
 return {depart,back,market:structuredClone(legs),schedule:structuredClone(legs),ticket:structuredClone(legs),
   adult:1,cabin:"economy",returnTicket:true,direct:true,currency:"HKD",publicFare:true,taxIncluded:true,
   seller:"TeaFlight",product:"Saver",checkedBags:0,personal:true,price,base:price-900,taxes:900,carryOn:0,observedAt:now-5000}
}
function report(){
 const item=sale(),quote=saleQuote(item,now)
 const calendar=item.schedule.map((l,i)=>({i,date:l.date,checked:started-60000,rows:[l]}))
 const rows=[{date:first,op:"CX",phase:"verified",quote,scheduleAt:started-60000}]
 const audit=evidence({calendar,sales:[item]},[first],started,now)
 return {started,updated:now-500,status:"done",dates:[first],rows,audit}
}
test("Strictly read the published timetable and all background metadata without executing scripts",()=>{
 assert.ok(Array.isArray(readBoard().calendar))
 const board={calendar:report().audit.calendar,offers:[]}
 assert.throws(()=>checkBoard({...board,javascript:"text"}))
 assert.throws(()=>checkBoard({...board,calendar:[...board.calendar,...board.calendar]}))
 assert.throws(()=>checkBoard({...board,log:{}}))
})
test("The background importer matches the entire fare itemization, both tickets and independent day tables",()=>{
 const result=checkedResult(report(),[first],started,now)
 assert.deepEqual(result.sales,[sale()])
 assert.equal(result.rows.length,4)
 assert.equal(result.rows.filter(r=>r.phase==="verified").length,1)
 for(const mutate of [
   x=>x.audit.sales[0].ticket[0].number="CX5628",x=>x.audit.sales[0].ticket[0].op="UO",
   x=>x.audit.sales[0].taxIncluded=false,x=>x.audit.sales[0].notes="not allowed",
   x=>x.audit.sales[0].taxes++,x=>x.rows[0].quote.price++,x=>x.rows[0].scheduleAt++,
   x=>x.audit.calendar[0].rows[0].dep="16:31",x=>x.audit.sales[0].observedAt=started-1,
   x=>x.audit.calendar.pop(),x=>x.rows.push(x.rows[0]),x=>x.rows[0].phase="timeout"
 ]){
   const changed=report()
   mutate(changed)
   assert.equal(checkedResult(changed,[first],started,now).sales.length,0)
 }
 assert.throws(()=>checkedResult(report(),[second],started,now))
 assert.throws(()=>checkedResult(report(),[first],now+60000,now+61000))
 assert.throws(()=>checkedResult({...report(),status:"running"},[first],started,now))
 assert.throws(()=>checkedResult({...report(),audit:null},[first],started,now))
})
test("Do not move timetable checks backwards or send calendar days outside a signed job",()=>{
 const raw=report(),board={calendar:raw.audit.calendar,offers:[]}
 const old=structuredClone(board.calendar[0])
 old.checked--
 combine(board,[old])
 if(old.date>localDay(Date.now())&&Date.now()-old.checked<14*86400000)assert.equal(board.calendar[0].checked,old.checked+1)
 assert.deepEqual(evidence(raw.audit,[second],started,now),{calendar:[],sales:[]})
})
test("The current low fares are checked before ten-day and rotating long dates",()=>{
 const archive=[sale(second,1800),sale(first,1800),sale("2027-03-03/2027-03-12",1900)].map(s=>saleQuote(s,now))
 const dates=plan(archive,null,now)
 assert.deepEqual(new Set(dates.slice(0,2)),new Set([first,second]))
 assert.equal(dates[2],"2027-03-03/2027-03-12")
 const [a,b]=dates[3].split("/")
 assert.ok(Date.parse(b)-Date.parse(a)>=14*86400000)
 assert.ok(["2027-01-01","2027-02-06","2027-02-08","2027-02-09","2027-03-26","2027-03-27","2027-03-29"].some(h=>h>=a&&h<=b))
 const other=plan([],null,Date.now())
 assert.equal(new Set(other).size,4)
 assert.ok(other.every(x=>validPairs([x])))
 assert.notDeepEqual(plan([],null,now),plan([],null,now+86400000))
})
test("Distinct new operating numbers appear once, while failures retain a separate attempt time",()=>{
 const raw=report(),board={calendar:raw.audit.calendar,offers:[]}
 const initial=structuredClone(board.calendar)
 board.calendar[0].rows.push({...board.calendar[0].rows[0],op:"ZZ",number:"ZZ927"})
 const rows=[...raw.rows,{date:first,op:"JL",phase:"unmatched"}]
 const log=summarize(board,initial,[first,second],rows,started,now)
 assert.equal(log.routes.filter(r=>r.first).length,1)
 assert.equal(log.routes.find(r=>r.first).number,"ZZ927")
 assert.equal(log.results[0].status.CX,"verified")
 assert.equal(log.results[0].status.JL,"unmatched")
 assert.equal(log.results[1].status.JL,"skipped")
 assert.deepEqual(log.history,[{date:first,at:started,count:1}])
 const later=summarize(board,board.calendar,[first],[],now,now+1000)
 assert.deepEqual(later.routes,log.routes)
 assert.deepEqual(later.history,log.history)
 assert.throws(()=>checkLog({...later,results:[{date:first,status:{CX:"unknown"}}]}))
 assert.throws(()=>checkLog({...later,routes:[{i:0,number:"<script>",first:now}]}))
})
test("Require an explicit airline listing for unfamiliar brands and try a carrier-specific list for codeshare times",()=>{
 assert.equal(listedOperator("Example Air",["Example Air (ZZ)"]),"ZZ")
 assert.equal(listedOperator("Example Air",["Other Air (ZZ)"]),"")
 assert.equal(listedOperator("Example Air",["Example Air (ZZ)","Example Air (ZX)"]),"")
 const c=report().audit.calendar
 const hidden={operators:["CX","CX"],times:["19:55","00:45","10:10","14:25"]}
 const args={depart:first.slice(0,10),back:first.slice(11)}
 assert.deepEqual(carrierOptions([hidden],args,"CX",c,now),[])
 assert.deepEqual(carrierOptions([hidden],args,"CX",[],now),[hidden])
})
test("An existing scheduled check asks for a live search, rejects replay and never promotes a history response",async()=>{
 const dates=[plus(localDay(Date.now()),21)+"/"+plus(localDay(Date.now()),26)]
 const calls=[]
 const id="12345678-1234-1234-1234-123456789abc"
 const pending={id,started:Date.now(),updated:Date.now(),dates,status:"queued"}
 const call=async path=>{calls.push(path);return path==="/search"?pending:{...pending,status:"done",audit:{sales:[],calendar:[]},rows:[]}}
 const result=await service(dates,Date.now()+120000,{call,wait:async()=>{}})
 assert.deepEqual(calls,["/search","/result?id="+id])
 assert.equal(result.sales.length,0)
 await assert.rejects(service(dates,Date.now()+120000,{call:async()=>({...pending,status:"done"})}),/invalid/)
 await assert.rejects(service(["HKG/NRT"],Date.now()+120000,{call}),/dates/)
})
test("Try an unpriced Thursday to Monday without touching an active unrestricted date",()=>{
 const a=[sale(second,1800),sale(first,1800),sale("2027-03-03/2027-03-12",1900)].map(s=>saleQuote(s,now))
 const base=plan(a,null,now)
 const next=eveningPair(a,null,base,now)
 assert.equal(next,"2027-03-11/2027-03-15")
 assert.notEqual(eveningPair(a,null,[...base,next],now),next)
 assert.notEqual(eveningPair([...a,saleQuote(sale(next,3600),now)],null,base,now),next)
 assert.notEqual(eveningPair(a,{history:[{date:next,at:now,count:1}]},base,now),next)
 const board={calendar:[],offers:[]}
 const r=summarize(board,[],[...base,next],[{date:next,op:"JL",phase:"window"}],started,now,next)
 assert.equal(r.results.at(-1).evening,true)
 assert.equal(r.results.at(-1).status.JL,"window")
 assert.equal(r.results.filter(x=>x.evening).length,1)
})
test("A timed receipt never passes an all-day check, or a different time profile",()=>{
 const result=report()
 result.time=eveningHours
 assert.throws(()=>checkedResult(result,[first],started,now))
 assert.equal(checkedResult(result,[first],started,now,eveningHours).sales.length,0)
 const fits=["16:30-18:30","","",""]
 result.time=fits
 assert.equal(checkedResult(result,[first],started,now,fits).sales.length,1)
 assert.throws(()=>checkedResult(result,[first],started,now,eveningHours))
})
test("Do not mix operating airlines even if all three sources have the same marketed combination",()=>{
 const s=sale()
 for(const pair of [s.market,s.ticket,s.schedule])Object.assign(pair[1],{op:"JL",number:"JL29"})
 assert.equal(saleQuote(s,now),undefined)
})

import {reconcile,missingDates} from "./recovery.mjs"
test("After a partial outage combine only complete evidence, prefer seller totals and keep missing dates",()=>{
 const item=sale(),calendar=report().audit.calendar
 const attempt=s=>({rows:[{op:"CX",date:first,phase:"verified",quote:saleQuote(s,now)}],sales:[s]})
 const failed={rows:[{op:"CX",date:first,phase:"timeout"},{op:"NH",date:second,phase:"operator"}],sales:[]}
 const google={...item,seller:"Google Flights",product:"Google Flights",price:1870,source:"google",observedAt:now-2000}
 delete google.base
 delete google.taxes
 const dates=[first,second],valid=attempt(item)
 for(const sequence of [[valid,failed,attempt(google)],[attempt(google),failed,valid]]){
  const combined=reconcile(dates,sequence,calendar,started,now)
  assert.equal(combined.rows.length,8)
  assert.equal(combined.rows.filter(r=>r.quote).length,1)
  assert.equal(combined.rows.find(r=>r.op==="NH"&&r.date===second).phase,"operator")
  assert.deepEqual(combined.sales,[item])
  assert.deepEqual(missingDates(dates,combined.rows),dates)
 }
 assert.deepEqual(reconcile(dates,[failed,attempt(google)],calendar,started,now).sales,[google])
 assert.equal(reconcile(dates,[valid],calendar.slice(0,1),started,now).sales.length,0)
 assert.equal(reconcile(dates,[valid],calendar,now+900000,now+900000).sales.length,0)
 valid.rows[0].quote.price--
 assert.equal(reconcile(dates,[valid],calendar,started,now).sales.length,0)
})
