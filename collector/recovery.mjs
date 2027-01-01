// Consolidate per-airline results from independent sources. A later failed
// attempt cannot erase a successful receipt. A comparison result never
// replaces a checkout total from the same run.
import {isDeepStrictEqual} from "node:util"
import {saleQuote} from "./browser.ts"
import {sameLeg} from "./segments.ts"
import {carriers} from "./scan.mjs"

const key=(date,op)=>date+"/"+op
const noise=new Set(["skipped","waiting","unavailable","paused"])
export function reconcile(dates,attempts,calendar,began,now=Date.now()){
 const slots=new Map()
 for(const date of dates)for(const op of carriers)slots.set(key(date,op),{date,op,phase:"skipped"})
 const sales=new Map()
 for(const outcome of attempts){
   const proofs=(outcome.sales||[]).map(s=>[s,saleQuote(s,now,true)])
   for(const row of outcome.rows){
     const {date,op,phase}=row,id=key(date,op),prior=slots.get(id)
     if(!prior)continue
     if(phase!=="verified"){
       if(!prior.quote&&(prior.phase==="skipped"||!noise.has(phase)&&noise.has(prior.phase)))slots.set(id,{date,op,phase})
       continue
     }
     const proof=proofs.find(([,q])=>q&&q.observedAt>=began-720000&&q.legs.every(l=>l.op===op)&&
       q.legs.map(l=>l.date).join("/")===date&&isDeepStrictEqual(row.quote,q))
     if(!proof||!proof[1].legs.every((l,i)=>{
       const day=calendar.find(x=>x.date===l.date&&x.i===i)
       return day&&day.checked>=proof[1].observedAt-86400000&&day.checked<=now&&day.rows.filter(r=>sameLeg(l,r)).length===1
     })){
       if(!prior.quote)slots.set(id,{date,op,phase:"unmatched"})
       continue
     }
     const [sale,quote]=proof
     if(prior.quote&&(prior.quote.source===quote.source?prior.quote.observedAt>=quote.observedAt:quote.source==="google"))continue
     slots.set(id,{date,op,phase:"verified",quote})
     sales.set(id,sale)
   }
 }
 return {rows:[...slots.values()],sales:[...sales.values()]}
}
export function missingDates(dates,rows){
 return dates.filter(date=>carriers.some(op=>!rows.some(r=>r.date===date&&r.op===op&&r.phase==="verified"&&r.quote)))
}
// One line for the failed run, naming every source that was tried. Only the
// fixed words below can appear. Never pass on a supplier message, URL or key.
const words={offline:"offline",expired:"interrupted",busy:"busy",cooldown:"busy",deadline:"out of time",
 none:"not used",empty:"returned no fares",blocked:"asked for human verification",unloaded:"results page did not load",
 missing:"no key set",refused:"key or quota refused",idle:"no quota or timetable to search with",failed:"did not answer"}
const word=state=>Object.hasOwn(words,state)?words[state]:"unavailable"
export function directState(rows){
 if(!rows?.length)return "none"
 if(rows.some(r=>r.phase==="challenge"))return "blocked"
 return rows.every(r=>["unavailable","timeout","paused"].includes(r.phase))?"unloaded":"empty"
}
export function explain({service,direct,backup}){
 return "No new fares. Live browser service: "+word(service)+". GitHub browser: "+word(direct)+
   ". Backup fare API: "+word(backup)+"."
}
