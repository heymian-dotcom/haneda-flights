// Only the two public route days and normalized, verified sales travel with
// a signed completion. No HTML, supplier links, traveler data or browser state.
import {checkBoard} from "./board.mjs"
import {saleQuote} from "./browser.ts"
import {sameLeg} from "./segments.ts"
import {carriers} from "./scan.mjs"
import {isDeepStrictEqual} from "node:util"
const day=86400000
const dayOf=(r,dates)=>dates.some(date=>date.split("/")[r.i]===r.date)
const pairOf=q=>q.legs.map(l=>l.date).join("/")
export function evidence(outcome,dates,started,now=Date.now()){
 const calendar=outcome.calendar.filter(d=>dayOf(d,dates)&&d.checked>=started-day&&d.checked<=now)
 checkBoard({calendar,offers:[]})
 const sales=outcome.sales.filter(s=>{
   const q=saleQuote(s,now)
   return q&&q.observedAt>=started&&dates.includes(pairOf(q))&&q.legs[0].op===q.legs[1].op&&carriers.includes(q.legs[0].op)
 })
 return {calendar,sales}
}
const failures=["unavailable","timeout","incomplete","operator","unmatched","notListed","tax","expired","challenge","paused"]
const rowsOf=dates=>dates.flatMap(date=>carriers.map(op=>({date,op,phase:"incomplete"})))
export function checkedResult(raw,dates,requested,now=Date.now(),time){
 // A running search for these exact dates can be shared while in progress.
 // Previously completed receipts are never accepted as a new comparison.
 if(!raw||raw.status!=="done"||!isDeepStrictEqual(raw.time,time)||!isDeepStrictEqual(raw.dates,dates)||!Array.isArray(raw.rows)||raw.rows.length>8||
    !Number.isSafeInteger(raw.started)||!Number.isSafeInteger(raw.updated)||raw.started<requested-720000||
    raw.updated<raw.started||raw.updated>now+30000||raw.updated<requested-5000||now-raw.started>900000||
    !Array.isArray(raw.audit?.calendar)||raw.audit.calendar.length>4||!Array.isArray(raw.audit.sales)||raw.audit.sales.length>8)
   throw Error("Unusable signed result")
 const {calendar,sales:proof}=evidence(raw.audit,dates,raw.started,now)
 if(calendar.length!==raw.audit.calendar.length||new Set(calendar.map(r=>r.i+r.date)).size!==calendar.length||
    calendar.some(r=>r.checked>raw.updated+10000))throw Error("Invalid calendar")
 const sales=[],rows=rowsOf(dates)
 for(const row of rows){
   const matched=raw.rows.filter(x=>x.op===row.op&&x.date===row.date)
   if(matched.length!==1)continue
   const r=matched[0]
   if(failures.includes(r.phase)||time&&["window","time"].includes(r.phase)){row.phase=r.phase;continue}
   if(r.phase!=="verified"||!r.quote||r.quote.observedAt>raw.updated+10000)continue
   const items=proof.filter(s=>isDeepStrictEqual(saleQuote(s,now),r.quote))
   if(items.length!==1||pairOf(r.quote)!==row.date||r.quote.legs.some(l=>l.op!==row.op)||
     !globalThis.hanedaTimes.matches(r.quote.legs,time))continue
   const days=r.quote.legs.map((leg,i)=>calendar.find(x=>x.i===i&&x.date===leg.date))
   if(days.some((x,i)=>!x||x.rows.filter(l=>sameLeg(l,r.quote.legs[i])).length!==1)||
      r.scheduleAt!==Math.min(...days.map(x=>x.checked)))continue
   sales.push(items[0])
   Object.assign(row,{quote:saleQuote(items[0],now),phase:"verified",scheduleAt:r.scheduleAt})
 }
 return {sales,calendar,rows}
}
