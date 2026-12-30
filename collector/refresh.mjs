import {combine,saveBoard,readBoard} from "./board.mjs"
import {launch,publicContext,operating,reason} from "./find.mjs"
import {detectProvider,scanGoogle} from "./google.mjs"
import {scan,validPairs} from "./scan.mjs"
import {localDay,plus,sameLeg} from "./segments.ts"
import {previous,publish,summary} from "./publish.mjs"
import {plan,summarize,eveningHours,eveningPair} from "./maintenance.mjs"
import {service} from "./service.mjs"
import {setTimeout as wait} from "node:timers/promises"

const began=Date.now(),until=began+24*60000
const board=readBoard(),initial=structuredClone(board.calendar)
const requested=process.argv.slice(2)
const googleProvider=detectProvider()
const planned=requested.length?requested:plan(previous(),board.log,began)
// Under the free-tier monthly quota, rotate across planned date pairs by
// least-recently-checked time so all 4 periods stay fresh within 48 hours.
const checkedAt=new Map((board.log?.history||[]).map(x=>[x.date,x.count>0?x.at:0]))
const dates=!requested.length&&googleProvider
 ?[...planned].sort((a,b)=>(checkedAt.get(a)||0)-(checkedAt.get(b)||0))
 :planned
if(!dates.length||dates.length>12||new Set(dates).size!==dates.length||!dates.every(d=>validPairs([d]))){
 throw Error("Use up to 12 distinct outbound/return pairs YYYY-MM-DD/YYYY-MM-DD within the next 90 departure days.")
}
const ci=process.env.GITHUB_ACTIONS==="true"
const manual=!ci||process.env.GITHUB_EVENT_NAME==="workflow_dispatch"||requested.length>0
const batches=[]
for(let i=0;i<dates.length;i+=2)batches.push(dates.slice(i,i+2))
let browser,halt=false,remote=ci,evening
const rows=[],receipts=[]
const log=(...values)=>console.log(...values,Math.round((Date.now()-began)/1000),"s")
const open=async()=>browser??=await launch()

// Also inspect both directions of a rotating route day, independent of
// which ticket prices are lowest. No round trip is inferred from this.
async function discover(){
 const today=localDay(began)
 const offset=1+(Math.floor((began+28800000)/86400000)*16)%90
 const date=plus(today,offset)
 const pending=[0,1].filter(i=>!board.calendar.some(x=>x.i===i&&x.date===date&&localDay(x.checked)===today))
 if(!pending.length)return []
 const found=[]
 const ctx=await publicContext(await open())
 try{
   for(const i of pending){
     try{
       const flights=await operating(ctx,{depart:date,back:date},i)
       found.push({i,date,rows:flights,checked:Date.now()})
       log("Timetable checked",date,i,flights.length)
     }catch(e){if(reason(e)==="challenge")break}
   }
 }finally{await ctx.close().catch(()=>{})}
 return found
}
async function direct(batch){
 const stage=new Set(),b=await open()
 const timer=setTimeout(()=>b.close().catch(()=>{}),Math.max(1,until-Date.now()))
 try{
   const outcome=await scan(b,batch,structuredClone(board.calendar),({rows})=>{
     for(const {phase} of rows)if(!stage.has(phase)){
       stage.add(phase)
       log("Stage",phase)
     }
   },{maxScheduleAge:18*3600000})
   if(!stage.has("airline")&&outcome.rows.every(r=>r.phase==="timeout"||r.phase==="unavailable")){
     log("Search did not load in either lane. No repeated requests.")
     halt=true
   }
   return outcome
 }finally{clearTimeout(timer)}
}
async function run(batch){
 if(remote){
   try{
     return await service(batch,until,{report:n=>log("Background verified",n,"of",4*batch.length)})
   }catch(e){
     const why=["deadline","offline","expired","busy","cooldown"].includes(e.message)?e.message:"unavailable"
     log("Background service",why)
     if(why==="deadline"){halt=true;return}
     // A busy service may already be handling a visitor. Do not hold a
     // queue slot. The ordinary browser on the runner remains independent.
     remote=false
   }
 }
 return direct(batch)
}
try{
 if(ci&&!requested.length){
   try{combine(board,await discover())}catch{log("Timetable sample unavailable")}
 }
 if(googleProvider){
   log("Checking Google Flights via",googleProvider.name,...dates)
   const outcome=await scanGoogle(dates,board.calendar,{provider:googleProvider,open,manual,log})
   combine(board,outcome.calendar)
   for(const r of outcome.rows){
     const [depart,back]=r.date.split("/")
     console.log(depart,back,r.op,r.phase,r.quote?.price||"")
   }
   log("Google Flights credits used",outcome.creditsUsed,"budget left",outcome.budgetLeft)
   rows.push(...outcome.rows)
   receipts.push(...outcome.sales)
 }else{
   for(const batch of batches){
     if(halt||until-Date.now()<120000)break
     log("Checking",...batch)
     let outcome
     try{outcome=await run(batch)}
     catch{log("Check stopped before completion");break}
     if(!outcome)break
     combine(board,outcome.calendar)
     for(const r of outcome.rows){
       const [depart,back]=r.date.split("/")
       console.log(depart,back,r.op,r.phase,r.quote?.price||"")
       if(["challenge","paused"].includes(r.phase))halt=true
     }
     rows.push(...outcome.rows)
     receipts.push(...outcome.sales)
     if(!halt&&batch!==batches.at(-1))await wait(1800)
   }
   // One extra public work-friendly date only after all unrestricted
   // comparisons, with time remaining and no visitor waiting for a slot.
   // A restricted search can never replace an active all-day observation.
   if(remote&&!halt&&!requested.length&&receipts.length&&until-Date.now()>360000){
     const extra=eveningPair(previous(),board.log,dates,began)
     if(extra)try{
       log("Checking evening hours",extra)
       const found=await service([extra],until,{time:eveningHours,waitLimit:0})
       combine(board,found.calendar)
       for(const r of found.rows)console.log(...r.date.split("/"),r.op,r.phase,r.quote?.price||"")
       dates.push(extra)
       evening=extra
       rows.push(...found.rows)
       receipts.push(...found.sales)
     }catch{log("Additional evening check unavailable")}
   }
 }
}finally{await browser?.close().catch(()=>{})}
const current=receipts.filter(s=>s.ticket.every((l,i)=>{
 const day=board.calendar.find(x=>x.date===l.date&&x.i===i)
 return day?.rows.filter(r=>sameLeg(l,r)).length===1
}))
for(const r of rows)if(r.quote&&!current.some(s=>s.observedAt===r.quote.observedAt&&s.ticket.every((l,i)=>sameLeg(l,r.quote.legs[i]))))r.phase="unmatched"
const report=summarize(board,initial,dates,rows,began,Date.now(),evening)
const changed=board.calendar.filter(x=>x.checked>=began)
if(current.length)summary(publish(current))
const count=report.results.reduce((n,x)=>n+Object.values(x.status).filter(v=>v==="verified").length,0)
if(count!==current.length)throw Error("Verified fare count mismatch")
log("Background verified",count,"of",4*dates.length,"timetables updated",changed.length)
if(!current.length){
 console.warn("No new verified prices. Previous observation times are unchanged.")
 if(ci)console.log("::warning::No fresh fare receipts. See the public coverage summary.")
}
if(ci||current.length||changed.length)saveBoard(board)
else process.exitCode=2
