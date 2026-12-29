import {readCarrier,publicContext,operating,reason} from "./find.mjs"
import {isPair,saleQuote} from "./browser.ts"
import {localDay,sameLeg} from "./segments.ts"
import {setTimeout as pause} from "node:timers/promises"
export const carriers=["CX","UO","JL","NH"]
export function validPairs(dates){
 if(!Array.isArray(dates)||!dates.length||dates.length>2||new Set(dates).size!==dates.length)return false
 return dates.every(pair=>{
   if(typeof pair!=="string"||!/^\d{4}-\d\d-\d\d\/\d{4}-\d\d-\d\d$/.test(pair))return false
   const [depart,back]=pair.split("/")
   return isPair({depart,back},localDay(Date.now()))
 })
}
export function confirm(result,calendar,op,now=Date.now()){
 if(!result.detail||!result.legs?.every(l=>l.op===op))return
 const schedule=result.legs.map((leg,i)=>{
   const day=calendar.find(x=>x.i===i&&x.date===leg.date&&x.checked<=now&&now-x.checked<86400000)
   const matches=day?.rows.filter(y=>sameLeg(y,leg))||[]
   return matches.length===1?matches[0]:null
 })
 const sale={...result.detail,market:result.legs,schedule}
 const quote=saleQuote(sale,now)
 if(!quote)return
 return {sale,quote}
}
export async function scan(browser,dates,existing,report=()=>{},options={}){
 if(!validPairs(dates))throw Error("Invalid date set")
 const calendar=[...existing],sales=[]
 const opened=Date.now(),retried=new Set()
 const rows=dates.flatMap(date=>carriers.map(op=>({date,op,phase:"waiting"})))
 const progress=()=>report({rows:structuredClone(rows)})
 let halt=false
 const change=(row,phase)=>{row.phase=phase;progress()}
 progress()
 for(const date of dates){
  if(halt)break
  const [depart,back]=date.split("/"),d={depart,back}
  const group=rows.filter(x=>x.date===date)
  const context=await publicContext(browser)
  const load=async (i,force=false)=>{
   const day=i?back:depart
   const prev=calendar.find(x=>x.i===i&&x.date===day)
   if(!force&&prev&&Date.now()-prev.checked<(options.maxScheduleAge??86400000))return
   try{
    const found=await operating(context,d,i)
    const update={i,date:day,rows:found,checked:Date.now()}
    if(prev)Object.assign(prev,update)
    else calendar.push(update)
   }catch(e){if(reason(e)==="challenge")halt=true}
  }
  const schedules=(async()=>{await load(0);if(!halt)await load(1)})()
  const line=async()=>{
   while(!halt){
    const row=group.find(r=>r.phase==="waiting")||group.find(r=>r.phase==="retry")
    if(!row)return
    change(row,"search")
    let result
    try{result=await readCarrier(browser,d,row.op,phase=>change(row,phase))}
    catch{result={reason:"unavailable"}}
    if(result.reason){
     if(result.reason==="challenge")halt=true
     // A transient UI timeout can recover in a new tab. Try once, after
     // the other operators. Never reattempt a challenge or a rejected fare.
     if(!halt&&result.reason==="timeout"&&!retried.has(row)&&Date.now()-opened<500000&&retried.size<2){
       retried.add(row)
       change(row,"retry")
     }else change(row,result.reason)
    }else{
     change(row,"schedule")
     await schedules
     const verified=confirm(result,calendar,row.op)
     if(verified){
      sales.push(verified.sale)
      row.quote=verified.quote
      row.scheduleAt=Math.min(...result.legs.map((l,i)=>calendar.find(r=>r.i===i&&r.date===l.date).checked))
      change(row,"verified")
     }else change(row,"unmatched")
    }
    if(!halt&&group.some(r=>r.phase==="waiting"||r.phase==="retry"))await pause(1600)
   }
  }
  try{await Promise.all([schedules,line(),pause(1500).then(line)])}
  finally{await context.close().catch(()=>{})}
 }
 for(const row of rows)if(["waiting","retry"].includes(row.phase))row.phase="paused"
 progress()
 return {sales,calendar,rows}
}
