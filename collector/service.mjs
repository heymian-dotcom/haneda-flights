// The same public application as the Pages client. Only public date pairs
// leave the runner. The write key stays on the existing browser service.
import {setTimeout as wait} from "node:timers/promises"
import {isDeepStrictEqual} from "node:util"
import {checkedResult} from "./evidence.mjs"
import {validPairs} from "./scan.mjs"
const endpoint="https://haneda-live-fares.naoiyuki.chatgpt.site"
const origin="https://heymian-dotcom.github.io"
const identity=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
export async function online(send=call){
 try{return (await send("/health"))?.online===true}catch{return false}
}
const call=async(path,dates,time)=>{
 const response=await fetch(endpoint+path,{
   method:dates?"POST":"GET",headers:{Origin:origin,...dates?{"Content-Type":"text/plain;charset=UTF-8"}:{}},
   body:dates?JSON.stringify({dates,time}):undefined,signal:AbortSignal.timeout(12000),
   cache:"no-store",redirect:"error",credentials:"omit"
 })
 const raw=await response.text()
 if(raw.length>60000)throw Error("invalid")
 const obj=JSON.parse(raw)
 if(!response.ok)throw Error(["busy","cooldown","offline","expired"].includes(obj.error)?obj.error:"invalid")
 return obj
}
export async function service(dates,until,options={}){
 const {time}=options
 if(!validPairs(dates)||!globalThis.hanedaTimes.validSearch(time,dates))throw Error("dates")
 const send=options.call||call,pause=options.wait||wait
 let ticket,requested
 const start=Date.now()
 // Public manual requests have priority. Re-use an in-progress search for
 // identical dates. Never convert /recent into an observation.
 while(!ticket){
   requested=Date.now()
   if(requested>=until-30000)throw Error("deadline")
   try{ticket=await send("/search",dates,time)}
   catch(e){
     if(!["busy","cooldown"].includes(e.message)||Date.now()-start>=(options.waitLimit??240000))throw e
     await pause(9000)
   }
 }
 if(!identity.test(ticket?.id)||!isDeepStrictEqual(ticket.time,time)||!isDeepStrictEqual(ticket.dates,dates)||!["queued","running"].includes(ticket.status))throw Error("invalid")
 let poll=ticket,attempts=0,progress=-1
 for(;;){
   if(poll?.id!==ticket.id||!isDeepStrictEqual(poll.time,time)||!isDeepStrictEqual(poll.dates,dates)||!Number.isSafeInteger(poll.updated)||
      !Number.isSafeInteger(poll.started)||poll.started!==ticket.started)throw Error("invalid")
   if(poll.status==="done")return checkedResult(poll,dates,requested,Date.now(),time)
   if(!["queued","running"].includes(poll.status)||Date.now()-poll.updated>80000||Date.now()-poll.started>800000)throw Error("offline")
   const verified=Array.isArray(poll.rows)?poll.rows.filter(r=>r?.phase==="verified").length:0
   if(verified!==progress){
     progress=verified
     options.report?.(verified)
   }
   if(Date.now()+16000>until)throw Error("deadline")
   await pause(5200)
   try{poll=await send("/result?id="+ticket.id);attempts=0}
   catch(err){if(["expired","invalid"].includes(err.message)||++attempts>=3)throw err}
 }
}
