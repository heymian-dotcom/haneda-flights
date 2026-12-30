// Only the browser agent has the signing key. Requests and output contain
// the allowlisted HKG-HND dates, typed progress and normalized prices only.
import {createPrivateKey,sign} from "node:crypto"
import {readFileSync} from "node:fs"
import {setTimeout as pause} from "node:timers/promises"
import {launch} from "./find.mjs"
import {scan,validPairs,lookupDays} from "./scan.mjs"
import {readBoard,combine} from "./board.mjs"
import {previous} from "./publish.mjs"
import {evidence} from "./evidence.mjs"
const active=new Set(["waiting","retry","search","airline","flights","checkout","schedule"])
export async function serve({open=launch,endpoint,keyFile,record}){
 const base=new URL(endpoint)
 if(base.protocol!=="https:"||base.pathname!=="/"||base.search||base.hash)throw Error("Invalid service")
 const key=createPrivateKey(readFileSync(keyFile))
 const send=async message=>{
  const body=JSON.stringify({...message,at:Date.now()})
  const signature=sign(null,Buffer.from(body),key).toString("base64")
  const res=await fetch(new URL("/worker",base),{method:"POST",headers:{"Content-Type":"application/json","x-haneda-signature":signature},
   body,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)})
  if(!res.ok)throw Error("Service "+res.status)
  return res.json()
 }
 // Re-use only public timetable evidence for up to 18 hours. Earlier
 // prices inform lane order, never the amount of a new result.
 const board=readBoard()
 let archive=previous()
 let done=false,runner
 const close=()=>{done=true;runner?.close().catch(()=>{})}
 process.once("SIGTERM",close);process.once("SIGINT",close)
 async function run(job){
  if(job.calendarOnly!==undefined&&(job.calendarOnly!==true||job.time!==undefined))return
  if(!validPairs(job.dates)||!globalThis.hanedaTimes.validSearch(job.time,job.dates)||!/^[-a-f0-9]{36}$/.test(job.id)||Date.now()-job.started>65000)return
  let result={rows:[]},audit,checkpoint,busy=false,dirty=false,expired=false
  const snapshot=outcome=>{
   const checked=evidence(outcome,job.dates,job.started)
   if(checked.sales.length)audit=checkpoint=structuredClone(checked)
  }
  const flush=async()=>{
   if(busy||expired)return
   busy=true
   try{
    do{
     dirty=false
     const pending=checkpoint
     const r=await send({cmd:"update",id:job.id,report:result,done:false,...pending?{checkpoint:pending}:{}})
     if(r.ok&&pending===checkpoint)checkpoint=undefined
     if(!r.ok){expired=true;await runner?.close().catch(()=>{});break}
    }while(dirty)
   }catch{}finally{busy=false}
  }
  const report=data=>{
   result=data
   dirty=true
   setTimeout(flush,400).unref()
  }
  const beat=setInterval(flush,16000)
  const timer=setTimeout(()=>{runner?.close().catch(()=>{})},job.calendarOnly?95000:660000)
  console.log("started",job.dates.length,job.calendarOnly?"timetable checks":"public date pairs")
  try{
   runner=await open()
   if(job.calendarOnly){
     const calendar=await lookupDays(runner,job.dates,board.calendar)
     audit=evidence({sales:[],calendar},job.dates,job.started)
     combine(board,audit.calendar)
     return
   }
   archive=archive.filter(q=>Date.now()-q.observedAt<172800000).slice(0,512)
   const outcome=await scan(runner,job.dates,structuredClone(board.calendar),report,{archive,time:job.time,maxScheduleAge:18*3600000,checkpoint:snapshot})
   audit=evidence(outcome,job.dates,job.started)
   combine(board,audit.calendar)
   if(!job.time)archive.unshift(...outcome.rows.filter(r=>r.quote).map(r=>r.quote))
   if(record)await record(outcome)
  }catch{for(const r of result.rows)if(active.has(r.phase))r.phase="unavailable"}
  finally{
   clearInterval(beat);clearTimeout(timer)
   await runner?.close().catch(()=>{})
   runner=null
   while(busy)await pause(150)
   if(!expired)for(let i=0;i<3;i++){
    // Older services still accept the normal public comparison.
    const final=audit&&i<2?{...result,audit}:result
    try{const ok=await send({cmd:"update",id:job.id,report:final,done:true})
     if(ok.ok&&final.audit)console.log("confirmed",audit.sales.length,"receipts,",audit.calendar.length,"timetable days")
     break
    }
    catch{await pause(1500)}
   }
   console.log("finished",result.rows.map(r=>r.op+" "+r.phase).join(", "))
  }
 }
 let retry=0
 while(!done){
  try{
   const {job}=await send({cmd:"poll"})
   if(retry||!globalThis.firstPoll){console.log("connected");globalThis.firstPoll=true}
   retry=0
   if(job)await run(job)
  }catch(e){
   retry++
   if(retry===1)console.log(/^Service \d+$/.test(e.message)?e.message:"connection unavailable")
  }
  if(!done)await pause(Math.min(30000,6000*(retry+1)))
 }
}
if(import.meta.main)await serve({keyFile:process.env.HANEDA_PRIVATE_KEY_PATH,endpoint:process.env.HANEDA_ENDPOINT})
