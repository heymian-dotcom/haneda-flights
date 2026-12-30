// Optional single-user edition. Every job stays on this computer. In
// particular it has neither a relay key nor a path to publish a price.
import {createServer} from "node:http"
import {randomUUID} from "node:crypto"
import {once} from "node:events"
import {readFile} from "node:fs/promises"
import {spawn} from "node:child_process"
import {isDeepStrictEqual} from "node:util"
import {launch,chromePath,publicContext,operating,reason} from "./find.mjs"
import {scan,validPairs} from "./scan.mjs"
import {readBoard,combine} from "./board.mjs"
import {previous} from "./publish.mjs"
import {accountQuota} from "./google.mjs"
import "../times.js"

const files=new Set(["index.html","style.css","favicon.svg","fuji.webp","app.js","tokyo.js","calendar.js",
  "fares.js","schedule.js","live.js","planner.js","times.js","vault.js","personal.js","fare-source.js","personal-api.js"])
const types={html:"text/html",js:"text/javascript",css:"text/css",svg:"image/svg+xml",webp:"image/webp"}
const expired=900000,age=86400000
const allowedQuery=x=>x&&typeof x==="object"&&Object.keys(x).every(k=>["dates","time"].includes(k))&&
  validPairs(x.dates)&&globalThis.hanedaTimes.validSearch(x.time,x.dates)
const only=(x,keys)=>x&&typeof x==="object"&&Object.keys(x).sort().join()===keys.split(" ").sort().join()
const failed=(error="unavailable",code=503)=>({code,body:{error}})
const success=body=>({code:200,body})
const same=(a,b)=>isDeepStrictEqual(a.dates,b.dates)&&isDeepStrictEqual(a.time,b.time)
const json=(response,{body,code})=>{
 if(!response.destroyed)response.writeHead(code,{"Content-Type":"application/json; charset=utf-8"}).end(JSON.stringify(body))
}
// SerpApi does not support cross-origin browser requests. In the local
// edition only, send a fixed-scope request straight from this computer.
// No general proxy, no arbitrary URL, request forwarding, URL logs or disk.
async function serpapi(auth,x,fetchImpl){
 if(!/^Bearer [a-zA-Z0-9._~+\/=:-]{8,512}$/.test(auth||""))return failed("auth",401)
 const key=auth.slice(7)
 if(only(x,"account")&&x.account===true){
   const value=await accountQuota(key,{fetchImpl})
   return Number.isSafeInteger(value?.left)?success({account:{remaining_searches:value.left}}):failed("quotaUnknown",400)
 }
 if(!only(x,"pair token")||!validPairs([x.pair])||typeof x.token!=="string"||x.token.length>8192||
    !/^[A-Za-z0-9._~+\/=:%-]*$/.test(x.token))return failed("dates",400)
 const [depart,back]=x.pair.split("/"),d={depart,back}
 const url=globalThis.hanedaSource.buildSearchURL({name:"serpapi"},d,x.token,true)
 url.searchParams.set("api_key",key)
 const started=Date.now()
 const res=await fetchImpl(url,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(45000)})
 if(!res.ok)return [401,403].includes(res.status)?failed("auth",401):
   [402,429].includes(res.status)?failed("quota",429):failed()
 if(Number(res.headers?.get("content-length"))>3000000)return failed("invalid",400)
 const raw=await res.json()
 if(raw.error)return failed("invalid",400)
 globalThis.hanedaSource.validateScope(raw,d,started)
 // Return only the arrays needed for parsing. Never forward the provider
 // metadata URLs, account fields or selected-flight purchasing token.
 const clean={}
 for(const field of ["best_flights","other_flights","selected_flights"]){
   if(!Array.isArray(raw[field]))continue
   clean[field]=raw[field].slice(0,100).map(item=>{
     const opt={}
     for(const k of ["flights","layovers","extensions","type","price","currency","separate_tickets","self_transfer","is_split_ticket"]){
       if(item[k]!==undefined)opt[k]=item[k]
     }
     if(!x.token&&typeof item.departure_token==="string")opt.departure_token=item.departure_token
     if(x.token&&typeof item.booking_token==="string"&&item.booking_token)opt.booking_token="present"
     return opt
   })
 }
 if(JSON.stringify(clean).includes(key))return failed("invalid",400)
 return success(clean)
}

export async function localApp({port=43791,open=launch,collect=scan,load=operating,fetchImpl=fetch}={}){
 const board=readBoard(),recent=[],finished=new Map(),archive=previous()
 let current,browser,loading=false,origin,closing=false
 function days(dates){
  return board.calendar.filter(r=>r.checked<=Date.now()&&Date.now()-r.checked<age&&dates.some(d=>d.split("/")[r.i]===r.date))
 }
 function remember(job){
  for(const r of job.rows)if(r.phase==="verified"&&r.quote){
   const row={...r,started:job.started}
   if(!recent.some(e=>e.row.date===row.date&&e.row.op===row.op&&e.row.quote.observedAt===row.quote.observedAt))
     recent.unshift({time:job.time,row})
  }
  recent.splice(128)
 }
 async function withBrowser(fn){
   const b=await open()
   if(closing){await b.close();throw Error("closed")}
   browser=b
   const timer=setTimeout(()=>b.close().catch(()=>{}),650000)
   try{return await fn(b)}
   finally{clearTimeout(timer);await b.close().catch(()=>{});browser=null}
 }
 async function start(job){
  const beat=setInterval(()=>{job.updated=Date.now()},10000)
  try{
   const update=({rows})=>{job.updated=Date.now();job.rows=rows;remember(job)}
   const result=await withBrowser(b=>collect(b,job.dates,structuredClone(board.calendar),update,
     {time:job.time,maxScheduleAge:18*3600000,archive}))
   combine(board,result.calendar)
   update(result)
   if(!job.time)archive.unshift(...result.rows.filter(r=>r.quote).map(r=>r.quote))
   archive.splice(300)
  }catch{
   for(const row of job.rows)if(!row.quote)row.phase="unavailable"
  }finally{
   clearInterval(beat)
   job.status="done";job.updated=Date.now()
   finished.set(job.id,job)
   current=undefined
  }
 }
 async function ensureCalendar(dates){
   const requested=dates.flatMap(pair=>pair.split("/").map((date,i)=>({i,date})))
   const missing=()=>requested.filter(({date,i})=>!days(dates).some(d=>d.date===date&&d.i===i))
   if(!missing().length)return success({calendar:days(dates)})
   if(current||loading)return failed("busy",409)
   loading=true
   try{
     await withBrowser(async b=>{
      const ctx=await publicContext(b)
      try{
       for(const {i,date} of missing()){
        if(days(dates).some(d=>d.i===i&&d.date===date))continue
        try{
         const rows=await load(ctx,{depart:date,back:date},i)
         combine(board,[{date,i,rows,checked:Date.now()}])
        }catch(e){if(reason(e)==="challenge")break}
       }
      }finally{await ctx.close().catch(()=>{})}
     })
     return success({calendar:days(dates)})
   }finally{loading=false}
 }
 async function dispatch(req,url,x){
   const path=url.pathname
   for(const [id,job] of finished)if(Date.now()-job.started>expired)finished.delete(id)
   if(path==="/check/result"&&req.method==="GET"){
    const id=url.searchParams.get("id")
    const job=current?.id===id?current:finished.get(id)
    return job?success(job):failed("expired",404)
   }
   if(req.method!=="POST")return failed("access",403)
   if(path==="/check/serpapi")return serpapi(req.headers.authorization,x,fetchImpl)
   if(req.headers.authorization)return failed("access",403)
   if(path==="/check/calendar"&&only(x,"dates")&&validPairs(x.dates))return ensureCalendar(x.dates)
   const exact=path==="/check/recent"&&only(x,"dates exact")&&typeof x.exact==="string"&&x.exact.length<=40&&validPairs(x.dates)
   if(!exact&&!allowedQuery(x))return failed("dates",400)
   if(path==="/check/recent"){
    const active=current&&same(current,x)&&!exact?current:null
    const rows=recent.filter(({row,time})=>x.dates.includes(row.date)&&Date.now()-row.quote.observedAt<2*age&&
      (exact?row.quote.legs.map(l=>l.date+"-"+l.number).join("_")===x.exact:isDeepStrictEqual(time,x.time))).map(r=>r.row)
    return success({...x,online:true,busy:!!current&&!active||loading,active,rows,calendar:days(x.dates)})
   }
   if(path!=="/check/search")return failed("route",404)
   if(loading)return failed("busy",409)
   if(current)return same(current,x)?success(current):failed("busy",409)
   const now=Date.now(),rows=x.dates.flatMap(date=>["UO","CX","JL","NH"].map(op=>({date,op,phase:"waiting"})))
   current={id:randomUUID(),started:now,updated:now,status:"running",dates:x.dates,time:x.time,rows}
   void start(current)
   return {code:202,body:current}
 }
 const server=createServer(async(req,res)=>{
  res.setHeader("Cache-Control","no-store, private")
  res.setHeader("X-Content-Type-Options","nosniff")
  res.setHeader("Referrer-Policy","no-referrer")
  res.setHeader("Cross-Origin-Resource-Policy","same-origin")
  res.setHeader("Content-Security-Policy","default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://www.searchapi.io https://www.googleapis.com")
  try{
   if("http://"+req.headers.host!==origin||req.headers.origin&&req.headers.origin!==origin||
      req.headers["sec-fetch-site"]==="cross-site"||!req.url.startsWith("/"))return json(res,failed("access",403))
   const url=new URL(req.url,origin)
   if(url.origin!==origin)return json(res,failed("access",403))
   const name=url.pathname.slice(1)||"index.html"
   if(req.method==="GET"&&files.has(name)){
    let data=await readFile(new URL("../"+name,import.meta.url))
    if(name==="index.html")data=data.toString("utf8")
      .replace(/<link rel="preconnect"[^>]+>/,'<meta name="haneda-local" content="v1">')
      .replace("<title>羽田便","<title>本機 · 羽田便")
      .replace(/公開查價只提交候選來回日期[^<]+/, "本機版透過獨立瀏覽器向來源網站查價。設定、收藏同手動查價紀錄留喺呢部電腦，可以喺「我的」清除或加密備份。私人 API key 只傳畀你揀嘅供應商。")
      .replace('class="brandIcon" aria-hidden="true"></i>羽田便','class="brandIcon" aria-hidden="true"></i>羽田便<small class="localTag">本機</small>')
    res.writeHead(200,{"Content-Type":types[name.split(".").pop()]}).end(data)
    return
   }
   let x
   if(req.method==="POST"){
    if(req.headers.origin!==origin)return json(res,failed("access",403))
    let raw=""
    for await(const chunk of req){raw+=chunk;if(raw.length>16384)return json(res,failed("input",400))}
    try{x=JSON.parse(raw)}catch{return json(res,failed("input",400))}
   }
   json(res,await dispatch(req,url,x))
  }catch{json(res,failed())}
 })
 server.listen(port,"127.0.0.1")
 await once(server,"listening")
 origin="http://127.0.0.1:"+server.address().port
 return {origin,close:async()=>{
  closing=true
  const stopped=once(server,"close")
  server.close()
  server.closeAllConnections()
  await browser?.close().catch(()=>{})
  await stopped
 }}
}
if(import.meta.main){
 try{
  const app=await localApp()
  const stop=async()=>{await app.close();process.exit()}
  process.once("SIGINT",stop);process.once("SIGTERM",stop)
  console.log("羽田便 · 本機查價   "+app.origin+"/")
  if(!chromePath())console.log("未搵到 Chrome 或 Chromium。請先安裝瀏覽器再查售票頁，Windows 亦可用 Edge。")
  console.log("保留呢個視窗。撳 Ctrl+C 結束。")
  if(process.argv.includes("--open")){
   const launch=process.platform==="darwin"?["open"]:process.platform==="win32"?["rundll32.exe","url.dll,FileProtocolHandler"]:["xdg-open"]
   const child=spawn(launch[0],[...launch.slice(1),app.origin+"/"],{stdio:"ignore",detached:true})
   child.on("error",()=>console.log("請用瀏覽器開啟上面嘅本機網址。"))
   child.unref()
  }
 }catch(e){console.error(e.code==="EADDRINUSE"?"本機查價已開啟，請用原有視窗。":"未能開啟本機查價。");process.exitCode=1}
}
