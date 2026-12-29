import {combine,saveBoard,readBoard} from "./board.mjs"
import {launch,publicContext,find,operating,alternative,reason} from "./find.mjs"
import {localDay,plus} from "./segments.ts"
import {isPair} from "./browser.ts"
import {previous,publish,summary} from "./publish.mjs"
import {setTimeout as wait} from "node:timers/promises"
const today=localDay(Date.now())
const requested=process.argv.slice(2)
const pair=(depart,back)=>({depart,back})
const byDates=(a,b)=>pair(plus(today,a),plus(today,a+b))
function candidates(){
 // Revisit the lowest observed offer and roughly ten-day trips. Rotate
 // other dates so a narrow sample is not mistaken for complete coverage.
 const last=previous()
 const available=last.map(({legs:[a,b]})=>pair(a.date,b.date)).filter(d=>isPair(d,today))
 const ten=available.find(d=>Math.round((Date.parse(d.back)-Date.parse(d.depart))/86400000)===9)
 const seed=Math.floor(Date.now()/28800000)
 const picks=[available[0],ten,byDates(12+seed*13%77,4+seed%4),byDates(7+seed*7%81,9),byDates(17+seed*11%70,15),...available]
 const seen=new Set()
 return picks.filter(d=>{
   if(!d||seen.has(d.depart+d.back))return false
   seen.add(d.depart+d.back)
   return true
 }).slice(0,5)
}
const dates=requested.length?requested.map(s=>pair(...s.split("/"))):candidates()
if(dates.length>12||requested.some(s=>!/^\d{4}-\d\d-\d\d\/\d{4}-\d\d-\d\d$/.test(s))||dates.some(d=>!isPair(d,today))){
 throw Error("Use up to 12 outbound/return pairs YYYY-MM-DD/YYYY-MM-DD within the next 90 departure days.")
}
const board=readBoard(),sales=[],expired=new Set(),visited=new Set()
let newSchedule=false
const browser=await launch()
try {
 const context=await publicContext(browser)
 for(const d of dates){
   const result=await find(browser,d,stage=>console.log(d.depart,d.back,stage),context)
   if(result.sale){
     console.log(d.depart,d.back,"verified HKD",result.sale.price)
     sales.push(result.sale)
   }else console.log(d.depart,d.back,result.reason)
   if(result.reason==="expired")expired.add(d.depart+"/"+d.back)
   if(result.status.some(x=>x.status==="challenge"))break
   try{
     const calendar=result.calendar
     // Check the independent public calendar even if a storefront returned
     // no usable offer. A missing price stays missing.
     for(const i of [0,1]){
       if(calendar.some(x=>x.i===i))continue
       const rows=await operating(context,d,i)
       calendar.push({i,date:i?d.back:d.depart,rows,checked:Date.now()})
     }
     const op=result.carriers.find(op=>!visited.has(op))||result.carriers[0]
     let offer
     if(op){
       visited.add(op)
       offer=await alternative(context,d,op,calendar).catch(e=>{
         if(reason(e)==="challenge")throw e
       })
     }
     combine(board,calendar,offer)
     newSchedule=true
     console.log(d.depart,"timetables checked",offer?"and price reference "+op:"")
   }catch(e){
     if(reason(e)==="challenge")break
     console.log(d.depart,"no additional calendar")
   }
   if(d!==dates.at(-1))await wait(3000)
 }
}finally{await browser.close()}
if(newSchedule)saveBoard(board)
if(!sales.length){
 console.warn("No new verified prices. Existing timestamps and files unchanged.")
 if(!newSchedule)process.exitCode=2
}else summary(publish(sales,Date.now(),expired))
