import {combine,saveBoard,readBoard} from "./board.mjs"
import {launch,publicContext,operating,reason} from "./find.mjs"
import {detectProvider,scanGoogle} from "./google.mjs"
import {scan,validPairs} from "./scan.mjs"
import {localDay,plus} from "./segments.ts"
import {previous,publish,summary} from "./publish.mjs"
import {plan,summarize,eveningHours,eveningPair} from "./maintenance.mjs"
import {service,online} from "./service.mjs"
import {appendFileSync} from "node:fs"
import {directState,explain,missingDates,reconcile} from "./recovery.mjs"
import {setTimeout as wait} from "node:timers/promises"

const began=Date.now(),until=began+24*60000
const board=readBoard(),initial=structuredClone(board.calendar)
const requested=process.argv.slice(2)
const googleProvider=detectProvider()
const planned=requested.length?requested:plan(previous(),board.log,began)
// An automatic run can afford one date pair. Rotate across the planned
// pairs by least-recently-checked time.
const checkedAt=new Map((board.log?.history||[]).map(x=>[x.date,x.count>0?x.at:0]))
const dates=!requested.length&&googleProvider
 ?[...planned].sort((a,b)=>(checkedAt.get(a)||0)-(checkedAt.get(b)||0))
 :planned
if(!dates.length||dates.length>12||new Set(dates).size!==dates.length||!dates.every(d=>validPairs([d]))){
 throw Error("Use up to 12 distinct outbound/return pairs YYYY-MM-DD/YYYY-MM-DD within the next 90 departure days.")
}
const ci=process.env.GITHUB_ACTIONS==="true"
const manual=!ci||process.env.GITHUB_EVENT_NAME==="workflow_dispatch"||requested.length>0
// A visitor's press on the public site. It spends only the shared manual
// allowance, and never repeats dates whose fares are still recent.
const press=process.env.REFRESH_SOURCE==="site"
if(press){
 const recent=board.log?.history.find(r=>r.date===dates[0])
 if(!googleProvider||requested.length!==1||recent?.count>0&&began-recent.at<(recent.count===4?6:1)*3600000){
  console.log("Nothing to search for this press")
  process.exit(3)
 }
}
const batches=[]
for(let i=0;i<dates.length;i+=2)batches.push(dates.slice(i,i+2).sort())
let browser,halt=false,remote=ci,evening,balance
// What became of each source, for the line a failed run ends with.
const sources={service:ci?"empty":"none",direct:"none",backup:googleProvider?"none":"missing"}
const attempts=[]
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
   if(!stage.has("airline")&&outcome.rows.every(r=>["timeout","unavailable","paused"].includes(r.phase))){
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
     sources.service=why
     if(why==="deadline"){halt=true;return}
     // A busy service may already be handling a visitor. Do not hold a
     // queue slot. The ordinary browser on the runner remains independent.
     remote=false
   }
 }
 // The runner's own browser has never been served a results page. Do not
 // keep a visitor waiting a minute for it.
 if(press){halt=true;return}
 const result=await direct(batch)
 sources.direct=directState(result.rows)
 // A runner may reconnect while the independent browser is loading.
 // Rejoin once, and only for an empty search without any verification
 // prompt. Never retry a completed check that produced a receipt.
 if(ci&&halt&&!result.sales.length&&!result.rows.some(r=>r.phase==="challenge")&&
     until-Date.now()>180000&&await online()){
   try{
     const retry=await service(batch,until,{waitLimit:0})
     if(retry.sales.length){
       combine(board,result.calendar)
       remote=true;halt=false
       log("Reconnected to live browser")
       return retry
     }
   }catch{log("Reconnected service busy or unavailable")}
 }
 return result
}
const combined=()=>reconcile(dates,attempts,board.calendar,began)
function keep(outcome){
 combine(board,outcome.calendar)
 attempts.push(outcome)
 for(const r of outcome.rows)console.log(...r.date.split("/"),r.op,r.phase,r.quote?.price||"")
}
try{
 if(ci&&!requested.length){
   try{combine(board,await discover())}catch{log("Timetable sample unavailable")}
 }
 // Try the checkout first. A browser outage must not stop the independent
 // quota-limited provider, and a provider error cannot suppress receipts.
 for(const batch of batches){
   if(halt||until-Date.now()<120000)break
   log("Checking",...batch)
   let outcome
   try{outcome=await run(batch)}
   catch{log("Browser interrupted");break}
   if(!outcome)break
   keep(outcome)
   if(outcome.rows.some(r=>["challenge","paused"].includes(r.phase)))halt=true
   if(!halt&&batch!==batches.at(-1))await wait(1800)
 }
 if(googleProvider&&until-Date.now()>75000){
   const checked=combined().rows,needed=missingDates(dates,checked)
   if(needed.length)try{
     log("Checking missing prices via",googleProvider.name,...needed)
     const outcome=await scanGoogle(needed,board.calendar,{provider:googleProvider,open,manual,log,
       skip:checked.filter(r=>r.quote),until})
     keep(outcome)
     balance=outcome.balance
     sources.backup=outcome.refused?"refused":outcome.creditsUsed?"empty":"idle"
     log("Google Flights searches attempted",outcome.creditsUsed,"budget left",outcome.budgetLeft)
   }catch{sources.backup="failed";log("Comparison provider unavailable. Keeping independent results.")}
 }
 // A restricted search can never replace an unrestricted observation.
 if(remote&&!halt&&!requested.length&&combined().sales.length&&until-Date.now()>360000){
   const extra=eveningPair(previous(),board.log,dates,began)
   if(extra)try{
     log("Checking evening hours",extra)
     const found=await service([extra],until,{time:eveningHours,waitLimit:0})
     keep(found)
     dates.push(extra)
     evening=extra
   }catch{log("Additional evening check unavailable")}
 }
}finally{await browser?.close().catch(()=>{})}
const {rows,sales:current}=combined()
const report=summarize(board,initial,dates,rows,began,Date.now(),evening,balance)
const changed=board.calendar.filter(x=>x.checked>=began)
if(current.length)summary(publish(current))
const count=report.results.reduce((n,x)=>n+Object.values(x.status).filter(v=>v==="verified").length,0)
if(count!==current.length)throw Error("Verified fare count mismatch")
log("Background verified",count,"of",4*dates.length,"timetables updated",changed.length)
if(!current.length){
 console.warn("No new verified prices. Previous observation times are unchanged.")
 const reason=explain(sources)
 if(ci)console.log("::warning::"+reason)
 if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,"reason="+reason+"\n")
}
if(ci||current.length||changed.length)saveBoard(board)
if(!current.length)process.exitCode=2
