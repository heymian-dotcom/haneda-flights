// Only the browser agent has the signing key. Requests and output contain
// the allowlisted HKG-HND dates, typed progress and normalized prices only.
import {createPrivateKey,sign} from "node:crypto"
import {readFileSync} from "node:fs"
import {setTimeout as pause} from "node:timers/promises"
import {launch} from "./find.mjs"
import {scan,validPairs} from "./scan.mjs"
import {readBoard} from "./board.mjs"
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
 let done=false,runner
 const close=()=>{done=true;runner?.close().catch(()=>{})}
 process.once("SIGTERM",close);process.once("SIGINT",close)
 async function run(job){
  if(!validPairs(job.dates)||!/^[-a-f0-9]{36}$/.test(job.id)||Date.now()-job.started>65000)return
  let result={rows:[]},busy=false,dirty=false,expired=false
  const flush=async()=>{
   if(busy||expired)return
   busy=true
   try{
    do{
     dirty=false
     const r=await send({cmd:"update",id:job.id,report:result,done:false})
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
  const timer=setTimeout(()=>{runner?.close().catch(()=>{})},660000)
  console.log("started",job.dates.length,"public date pairs")
  try{
   runner=await open()
   const outcome=await scan(runner,job.dates,readBoard().calendar,report)
   if(record)await record(outcome)
  }catch{for(const r of result.rows)if(active.has(r.phase))r.phase="unavailable"}
  finally{
   clearInterval(beat);clearTimeout(timer)
   await runner?.close().catch(()=>{})
   runner=null
   while(busy)await pause(150)
   if(!expired)for(let i=0;i<3;i++){
    try{await send({cmd:"update",id:job.id,report:result,done:true});break}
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
