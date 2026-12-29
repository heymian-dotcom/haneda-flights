import {previous,latestByCarrier} from "./publish.mjs"
import {makeReader,publicContext,operating,reason} from "./find.mjs"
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
// Prior receipts decide which carrier gets checked first, never the answer.
// Give each proposed trip a browser lane so both lead fares can arrive early.
export function priorities(dates,archive){
 return dates.map(date=>{
  const price=new Map()
  for(const q of latestByCarrier(archive)){
   if(q.legs.map(l=>l.date).join("/")!==date||q.legs[0].op!==q.legs[1].op)continue
   const op=q.legs[0].op
   if(!price.has(op)||q.price<price.get(op))price.set(op,q.price)
  }
  return [...carriers].sort((a,b)=>(price.get(a)??Infinity)-(price.get(b)??Infinity))
    .map(op=>({date,op,phase:"waiting"}))
 })
}
// A fresh, dated operating schedule can rule out a clock range. Missing
// operators, incomplete days and stale rows still require a real search.
export function outsideHours(calendar,date,op,time,now=Date.now()){
 if(!time)return false
 return date.split("/").some((day,i)=>{
   const from=time[i*2],to=time[i*2+1]
   if(!from&&!to)return false
   const observed=calendar.find(d=>d.date===day&&d.i===i&&d.checked<=now&&now-d.checked<900000)
   const trips=observed?.rows.filter(l=>l.op===op&&l.date===day)
   return !!trips?.length&&!trips.some(l=>globalThis.hanedaTimes.within(l.dep,from)&&globalThis.hanedaTimes.within(l.arr,to))
 })
}
export async function scan(browser,dates,existing,report=()=>{},options={}){
 if(!validPairs(dates))throw Error("Invalid date set")
 const {time}=options
 if(time!==undefined&&(!globalThis.hanedaTimes.valid(time)||dates.length!==1))throw Error("Invalid clock ranges")
 const calendar=[...existing],sales=[]
 const opened=Date.now(),retried=new Set()
 const groups=priorities(dates,options.archive??previous()),rows=groups.flat()
 const progress=()=>report({rows:structuredClone(rows)})
 let halt=false
 const change=(row,phase)=>{
  if(row.phase===phase)return
  row.phase=phase
  progress()
 }
 progress()
 const pending=new Map()
 const context=await publicContext(browser)
 async function loadDay(d,i){
  const date=i?d.back:d.depart
  const prev=calendar.find(x=>x.i===i&&x.date===date)
  const limit=Math.min(options.maxScheduleAge??86400000,time?900000:86400000)
  if(prev&&prev.checked<=Date.now()&&Date.now()-prev.checked<limit)return
  if(halt)return
  try{
    const found=await operating(context,d,i)
    const update={i,date,rows:found,checked:Date.now()}
    if(prev)Object.assign(prev,update)
    else calendar.push(update)
  }catch(e){if(reason(e)==="challenge")halt=true}
 }
 function day(d,i){
  const key=i+"-"+(i?d.back:d.depart)
  if(!pending.has(key))pending.set(key,loadDay(d,i))
  return pending.get(key)
 }
 const schedules=dates.map(async date=>{
   const [depart,back]=date.split("/"),d={depart,back}
   if(dates.length===1)await Promise.all([day(d,0),day(d,1)])
   else{
    await day(d,0)
    if(!halt)await day(d,1)
   }
 })
 const pauseFor=options.pauseFor??pause
 const line=async index=>{
   const group=groups[index]
   const reader=await (options.reader??makeReader)(browser)
   try{
    while(!halt){
     const row=group.find(r=>r.phase==="waiting")||group.find(r=>r.phase==="retry")
     if(!row)return
     const [depart,back]=row.date.split("/")
     if(outsideHours(calendar,row.date,row.op,time)){
       change(row,"window")
       continue
     }
     change(row,"search")
     let result
     try{result=await reader.read({depart,back},row.op,phase=>change(row,phase),calendar,time)}
     catch{result={reason:"unavailable"}}
     if(result.reason){
       if(result.reason==="challenge")halt=true
       if(!halt&&outsideHours(calendar,row.date,row.op,time)){
         change(row,"window")
         continue
       }
       const retry=!halt&&result.reason==="timeout"&&!retried.has(row)&&Date.now()-opened<500000&&retried.size<2
       if(retry)retried.add(row)
       change(row,retry?"retry":result.reason)
     }else{
       change(row,"schedule")
       await schedules[index]
       const verified=confirm(result,calendar,row.op)
       if(verified&&!globalThis.hanedaTimes.matches(verified.quote.legs,time)){
        change(row,"time")
       }else if(verified){
        sales.push(verified.sale)
        row.quote=verified.quote
        row.scheduleAt=Math.min(...result.legs.map((l,i)=>calendar.find(r=>r.i===i&&r.date===l.date).checked))
        change(row,"verified")
       }else change(row,"unmatched")
     }
     if(!halt&&group.some(r=>r.phase==="waiting"||r.phase==="retry"))await pauseFor(1300)
    }
   }finally{await reader.close()}
 }
 try{
   if(time){
     for(const row of rows)row.phase="schedule"
     progress()
     // Bound any extra wait. Normal fare comparisons still start while
     // an unresponsive calendar is loading.
     await Promise.race([schedules[0],pause(9000,undefined,{ref:false})])
     for(const row of rows)row.phase=outsideHours(calendar,row.date,row.op,time)?"window":"waiting"
     progress()
   }
   await Promise.all([...schedules,line(0),pauseFor(1300).then(()=>line(dates.length-1))])
 }finally{await context.close().catch(()=>{})}
 for(const row of rows)if(["waiting","retry"].includes(row.phase))row.phase="paused"
 progress()
 return {sales,calendar,rows}
}
