import {combine,saveBoard,readBoard} from "./board.mjs"
import {launch} from "./find.mjs"
import {scan} from "./scan.mjs"
import {localDay,plus} from "./segments.ts"
import {isPair} from "./browser.ts"
import {previous,publish,summary,latestByCarrier} from "./publish.mjs"
import {setTimeout as wait} from "node:timers/promises"
const today=localDay(Date.now())
const requested=process.argv.slice(2)
const pair=(depart,back)=>({depart,back})
const byDates=(a,b)=>pair(plus(today,a),plus(today,a+b))
function candidates(){
 // Revisit the lowest observed offer and roughly ten-day trips. Rotate
 // other dates so a narrow sample is not mistaken for complete coverage.
 const last=latestByCarrier(previous())
 const available=last.map(({legs:[a,b]})=>pair(a.date,b.date)).filter(d=>isPair(d,today))
 const ten=available.find(d=>Math.round((Date.parse(d.back)-Date.parse(d.depart))/86400000)===9)
 const seed=Math.floor(Date.now()/28800000)
 const rotate=[byDates(12+seed*13%77,4+seed%4),byDates(7+seed*7%81,9),byDates(17+seed*11%70,15)]
 const picks=[available[0],ten,rotate[seed%3],...rotate,...available]
 const seen=new Set()
 return picks.filter(d=>{
   if(!d||seen.has(d.depart+d.back))return false
   seen.add(d.depart+d.back)
   return true
 }).slice(0,3)
}
const dates=requested.length?requested.map(s=>pair(...s.split("/"))):candidates()
if(dates.length>12||requested.some(s=>!/^\d{4}-\d\d-\d\d\/\d{4}-\d\d-\d\d$/.test(s))||dates.some(d=>!isPair(d,today))){
 throw Error("Use up to 12 outbound/return pairs YYYY-MM-DD/YYYY-MM-DD within the next 90 departure days.")
}
const board=readBoard()
const browser=await launch()
const began=Date.now()
let changed=false
try{
 for(const d of dates){
   if(Date.now()-began>23*60000){
     console.log("Stopping after completed pairs before the scheduled runner deadline.")
     break
   }
   const before=board.calendar.map(x=>x.checked)
   const lap=Date.now(),stage=new Set()
   console.log("Checking",d.depart,d.back)
   const outcome=await scan(browser,[d.depart+"/"+d.back],structuredClone(board.calendar),({rows})=>{
     for(const {phase} of rows)if(!stage.has(phase)){
       stage.add(phase)
       console.log("Stage",phase,Math.round((Date.now()-lap)/1000),"s")
     }
   },{maxScheduleAge:0})
   const updated=outcome.calendar.filter(x=>!before.includes(x.checked))
   if(updated.length){
     combine(board,updated)
     saveBoard(board)
     changed=true
   }
   for(const row of outcome.rows)console.log(d.depart,d.back,row.op,row.phase,row.quote?.price||"")
   if(outcome.sales.length){
     summary(publish(outcome.sales))
     changed=true
   }
   if(outcome.rows.some(x=>["challenge","paused"].includes(x.phase)))break
   if(!stage.has("airline")&&outcome.rows.every(r=>r.phase==="timeout")){
     console.log("The search page timed out on both lanes. Stopping repeated requests.")
     break
   }
   if(d!==dates.at(-1))await wait(3000)
 }
}finally{await browser.close()}
if(!changed){
 console.warn("No new verified prices or timetables. Timestamps unchanged.")
 process.exitCode=2
}
