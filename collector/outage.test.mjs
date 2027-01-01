// A full run of refresh.mjs in a throwaway copy, with the live browser
// service offline and the runner's own browser turned away. Nothing here
// reaches the network, and no test price can touch the real board.
import test from "node:test"
import assert from "node:assert/strict"
import {spawnSync} from "node:child_process"
import {cpSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {fileURLToPath,pathToFileURL} from "node:url"
import {directState,explain} from "./recovery.mjs"
import {localDay,plus} from "./segments.ts"

const root=fileURLToPath(new URL("../",import.meta.url))
const today=localDay(Date.now()),depart=plus(today,30),back=plus(today,34)
const legs=[
 {op:"UO",number:"UO628",date:depart,arrive:plus(depart,1),dep:"19:55",arr:"00:45"},
 {op:"UO",number:"UO625",date:back,arrive:back,dep:"06:35",arr:"10:50"}
]
const renews=plus(today,20)
// Loaded before refresh.mjs in the child process only.
const preload=`
const depart=${JSON.stringify(depart)},arrive=${JSON.stringify(plus(depart,1))},back=${JSON.stringify(back)}
const json=(body,status=200)=>new Response(JSON.stringify(body),{status})
const option=(extra,flight_number,from,out,to,arr)=>({type:"Round trip",price:1498,...extra,flights:[{airline:"HK Express",
 flight_number,travel_class:"Economy",departure_airport:{id:from,time:out},arrival_airport:{id:to,time:arr}}]})
globalThis.fetch=async input=>{
 const u=new URL(input)
 if(u.hostname.endsWith(".chatgpt.site"))return u.pathname==="/health"?json({online:false}):json({error:"offline"},503)
 if(u.hostname==="serpapi.com"&&process.env.TEST_PROVIDER==="refused")return json({error:"Invalid API key"},401)
 if(u.hostname==="serpapi.com"){
  if(u.pathname==="/account.json")return json({plan_searches_left:Number(process.env.TEST_LEFT||250),searches_per_month:250,plan_renewal_date:${JSON.stringify(renews)}})
  return json({other_flights:[u.searchParams.get("departure_token")?
   option({booking_token:"b"},"UO 625","HND",back+" 06:35","HKG",back+" 10:50"):
   option({departure_token:"d"},"UO 628","HKG",depart+" 19:55","HND",arrive+" 00:45")]})
 }
 throw Error("Unexpected request")
}
`
const browser=`
const page={goto:async()=>{throw Error("net::ERR_EMPTY_RESPONSE")},close:async()=>{},setDefaultTimeout(){}}
const context={newPage:async()=>page,pages:()=>[],setDefaultTimeout(){},close:async()=>{}}
export const chromium={launch:async()=>({newContext:async()=>context,close:async()=>{}})}
`
const quotes=text=>JSON.parse(text.slice("window.haneda = ".length,-2)).quotes
function outage(env,history=[]){
 const dir=mkdtempSync(join(tmpdir(),"haneda-outage-"))
 try{
  for(const name of ["collector","README.md","fares.js","package.json","times.js","quota.js","fare-source.js"])cpSync(join(root,name),join(dir,name),{recursive:true})
  const checked=Date.now()-60000
  const calendar=legs.map((l,i)=>({i,date:l.date,checked,rows:[l]}))
  writeFileSync(join(dir,"schedule.js"),"window.flightBoard = "+JSON.stringify({calendar,offers:[],...history.length?{log:{began:checked,finished:checked,results:[],history,routes:[]}}:{}})+";\n")
  const stub=join(dir,"node_modules","playwright-core")
  mkdirSync(stub,{recursive:true})
  writeFileSync(join(stub,"package.json"),JSON.stringify({name:"playwright-core",type:"module",exports:"./index.js"}))
  writeFileSync(join(stub,"index.js"),browser)
  writeFileSync(join(dir,"preload.mjs"),preload)
  writeFileSync(join(dir,"output"),"")
  const before=readFileSync(join(dir,"fares.js"),"utf8")
  const {REFRESH_SOURCE,SERPAPI_API_KEY,SEARCHAPI_API_KEY,NODE_TEST_CONTEXT,GITHUB_STEP_SUMMARY,GOOGLE_FLIGHTS_MAX_CALLS,...clean}=process.env
  const run=spawnSync(process.execPath,["--import",pathToFileURL(join(dir,"preload.mjs")).href,"collector/refresh.mjs",depart+"/"+back],
   {cwd:dir,encoding:"utf8",timeout:60000,env:{...clean,GITHUB_ACTIONS:"true",GITHUB_EVENT_NAME:"schedule",GITHUB_OUTPUT:join(dir,"output"),...env}})
  const after=readFileSync(join(dir,"fares.js"),"utf8")
  const board=JSON.parse(readFileSync(join(dir,"schedule.js"),"utf8").slice("window.flightBoard = ".length,-2))
  return {code:run.status,out:run.stdout+run.stderr,before,after,log:board.log,
   output:readFileSync(join(dir,"output"),"utf8")}
 }finally{rmSync(dir,{recursive:true,force:true})}
}
const reason=r=>r.output.match(/^reason=(.*)$/m)?.[1]
test("With both browsers down and no backup key, old fares stay untouched and the failure names each source",()=>{
 const r=outage({})
 assert.equal(r.code,2,r.out)
 assert.equal(r.after,r.before)
 assert.ok(r.log.results.every(d=>!Object.values(d.status).includes("verified")))
 assert.equal(reason(r),"No new fares. Live browser service: offline. GitHub browser: results page did not load. Backup fare API: no key set.")
 assert.ok(r.out.includes("::warning::"+reason(r)))
})
test("With both browsers down, the backup key alone publishes only fares matched to the timetable",()=>{
 const r=outage({SERPAPI_API_KEY:"TEST_ONLY_KEY"})
 assert.equal(r.code,0,r.out)
 assert.equal(reason(r),undefined)
 assert.equal(r.log.results[0].status.UO,"verified")
 const old=new Set(quotes(r.before).map(q=>JSON.stringify(q)))
 const added=quotes(r.after).filter(q=>!old.has(JSON.stringify(q)))
 assert.equal(added.length,1)
 assert.deepEqual(added[0].legs,legs)
 assert.equal(added[0].price,1498)
 assert.equal(added[0].source,"google")
 // The balance shown on the site comes from the account after the search.
 assert.deepEqual([r.log.quota.left,r.log.quota.limit,r.log.quota.resetAt],[248,250,Date.parse(renews)])
 assert.equal((r.out+r.output).includes("TEST_ONLY_KEY"),false)
})
test("A refused backup key changes no fare and never appears in the log",()=>{
 const r=outage({SERPAPI_API_KEY:"TEST_ONLY_KEY",TEST_PROVIDER:"refused"})
 assert.equal(r.code,2,r.out)
 assert.equal(r.after,r.before)
 assert.match(reason(r),/Backup fare API: key or quota refused\.$/)
 assert.equal((r.out+r.output).includes("TEST_ONLY_KEY"),false)
})
test("The failure line only ever uses fixed words",()=>{
 const odd=explain({service:"https://example.com/?key=1",direct:"constructor",backup:undefined})
 assert.equal(odd,"No new fares. Live browser service: unavailable. GitHub browser: unavailable. Backup fare API: unavailable.")
 assert.equal(directState([{phase:"challenge"},{phase:"paused"}]),"blocked")
 assert.equal(directState([{phase:"notListed"},{phase:"paused"}]),"empty")
})
test("A visitor's press uses only the manual share and never repeats recent fares",()=>{
 const key={SERPAPI_API_KEY:"TEST_ONLY_KEY",GITHUB_EVENT_NAME:"workflow_dispatch",REFRESH_SOURCE:"site"},date=depart+"/"+back
 const done=outage(key)
 assert.equal(done.code,0,done.out)
 assert.equal(done.out.includes("Stage"),false)
 assert.equal(done.log.results[0].status.UO,"verified")
 const again=outage(key,[{date,at:Date.now()-1800000,count:1}])
 assert.equal(again.code,3,again.out)
 assert.equal(again.after,again.before)
 const spent=outage({...key,TEST_LEFT:"40"})
 assert.equal(spent.code,2,spent.out)
 assert.equal(spent.after,spent.before)
 assert.equal(spent.log.quota.left,40)
 assert.match(reason(spent),/no quota or timetable/)
 assert.equal(outage({...key,SERPAPI_API_KEY:""}).code,3)
})
