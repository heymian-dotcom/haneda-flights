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
// Timetables only. This path never opens a fare, submits credentials,
// or selects an itinerary. A missing direction must stay missing.
export async function lookupDays(browser,dates,existing,{load=operating,maxAge=18*3600000}={}){
 if(!validPairs(dates))throw Error("Invalid date set")
 const days=[],missing=new Map(),now=Date.now()
 for(const date of dates)for(const [i,day] of date.split("/").entries()){
   const cached=existing.find(d=>d.date===day&&d.i===i&&d.checked<=now&&now-d.checked<Math.min(maxAge,86400000)&&d.rows?.length)
   if(cached){if(!days.includes(cached))days.push(cached)}
   else missing.set(i+day,{i,day})
 }
 if(!missing.size)return days
 const ctx=await publicContext(browser)
 try{
   for(const {i,day} of missing.values()){
     try{
       const rows=await load(ctx,{depart:day,back:day},i)
       if(rows?.length&&rows.every(r=>r.date===day))days.push({date:day,i,rows,checked:Date.now()})
     }catch(e){if(reason(e)==="challenge")break}
   }
 }finally{await ctx.close().catch(()=>{})}
 return days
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
export function priorities(dates,archive,time){
 const latest=latestByCarrier(archive)
 const now=Date.now()
 return dates.map(date=>{
  const target=date.split("/").map(s=>Date.parse(s))
  const price=new Map(),nearby=new Map()
  for(const q of latest){
   if(q.legs[0].op!==q.legs[1].op||!(q.price>0)||q.observedAt>now||now-q.observedAt>=172800000)continue
   const op=q.legs[0].op
   if(q.legs.map(l=>l.date).join("/")===date){
    if(globalThis.hanedaTimes.matches(q.legs,time)&&(!price.has(op)||q.price<price.get(op)))price.set(op,q.price)
   }else if(q.legs.every((l,i)=>Math.abs(Date.parse(l.date)-target[i])<=7*86400000)){
    // New pairs often have no receipts at all. Use nearby verified
    // prices only to choose a queue order. Never quote another date.
    if(!nearby.has(op))nearby.set(op,[])
    nearby.get(op).push(q.price)
   }
  }
  const typical=new Map()
  for(const [op,prices] of nearby){
   prices.sort((a,b)=>a-b)
   typical.set(op,prices[Math.floor(prices.length/2)])
  }
  const rank=op=>price.get(op)??typical.get(op)??Infinity
  return [...carriers].sort((a,b)=>Number(price.has(b))-Number(price.has(a))||rank(a)-rank(b))
    .map(op=>({date,op,phase:"waiting"}))
 })
}
// A fresh, dated operating schedule can rule out a clock range. Missing
// operators, incomplete days and stale rows still require a real search.
export function outsideHours(calendar,date,op,time,now=Date.now()){
 if(!time)return false
 return date.split("/").some((day,i)=>{
   const observed=calendar.find(d=>d.date===day&&d.i===i&&d.checked<=now&&now-d.checked<900000)
   const trips=observed?.rows.filter(l=>l.op===op&&l.date===day)
   return !!trips?.length&&!trips.some(l=>globalThis.hanedaTimes.legFits(l,i,time))
 })
}
export async function scan(browser,dates,existing,report=()=>{},options={}){
 if(!validPairs(dates))throw Error("Invalid date set")
 const {time}=options
 if(!globalThis.hanedaTimes.validSearch(time,dates))throw Error("Invalid clock ranges")
 const calendar=[...existing],sales=[]
 const opened=Date.now(),retried=new Set(),failedLists=new Map()
 const groups=priorities(dates,options.archive??previous(),time),rows=groups.flat()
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
       // Only one re-open for the same unavailable flight list. Retry
       // after a short backoff, never on a challenge or a sold-out fare.
       if(!halt&&result.shared){
         const failures=(failedLists.get(row.date)||0)+1
         failedLists.set(row.date,failures)
         if(failures>=2){
           for(const sibling of group)if(["waiting","retry"].includes(sibling.phase))sibling.phase="paused"
           change(row,result.reason)
           return
         }
         await pauseFor(1800)
       }
       if(!halt&&outsideHours(calendar,row.date,row.op,time)){
         change(row,"window")
         continue
       }
       // A card can change between selection and checkout. Discard it
       // entirely, then allow one clean selection after the other carriers.
       // Both flight numbers still need an independent timetable match.
       const retry=!halt&&!result.shared&&["timeout","operator","expired"].includes(result.reason)&&
         !retried.has(row)&&Date.now()-opened<500000&&retried.size<2
       if(retry)retried.add(row)
       change(row,retry?"retry":result.reason)
     }else{
       failedLists.delete(row.date)
       change(row,"schedule")
       await schedules[index]
       const verified=confirm(result,calendar,row.op)
       if(verified&&!globalThis.hanedaTimes.matches(verified.quote.legs,time)){
        change(row,"time")
       }else if(verified){
        sales.push(verified.sale)
        row.quote=verified.quote
        row.scheduleAt=Math.min(...result.legs.map((l,i)=>calendar.find(r=>r.i===i&&r.date===l.date).checked))
        options.checkpoint?.({calendar,sales})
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
     await Promise.race([Promise.all(schedules),pause(9000,undefined,{ref:false})])
     for(const row of rows)row.phase=outsideHours(calendar,row.date,row.op,time)?"window":"waiting"
     progress()
   }
   await Promise.all([...schedules,line(0),pauseFor(1300).then(()=>line(dates.length-1))])
 }finally{await context.close().catch(()=>{})}
 for(const row of rows)if(["waiting","retry"].includes(row.phase))row.phase="paused"
 progress()
 return {sales,calendar,rows}
}
