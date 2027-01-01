// Fetch direct HKG-HND round-trip fares from Google Flights via free-tier
// SerpApi (250 searches/month, no credit card) or SearchAPI.io, and cross-check
// every flight leg against the dated FlightConnections operating timetable.
import "../times.js"
import {isPair,makeLeg,saleQuote} from "./browser.ts"
import {operating,publicContext,reason} from "./find.mjs"
import {code} from "./operator.ts"
import {carriers,validPairs} from "./scan.mjs"
import {localDay,restricted,sameLeg} from "./segments.ts"

const DAY=86400000
export function detectProvider(env=process.env){
 if(env.SERPAPI_API_KEY?.trim())return {name:"serpapi",key:env.SERPAPI_API_KEY.trim()}
 if(env.SEARCHAPI_API_KEY?.trim())return {name:"searchapi",key:env.SEARCHAPI_API_KEY.trim()}
 return null
}

function cleanError(err){
 // Never forward a provider message, URL, credential or token to Actions.
 return ["quota","auth","stale","scope","invalid"].includes(err?.code)?err.code:
   err?.name==="TimeoutError"?"timeout":"unavailable"
}
const fault=code=>Object.assign(Error(code),{code})

// Compute a safe search budget for this run so the free monthly allowance
// (250 searches/month on SerpApi) lasts the entire billing cycle at $0.
export function planBudget({left,renewalAt,now=Date.now(),runsPerDay=2,manual=false,maxCalls}={}){
 const cap=Number.isInteger(maxCalls)&&maxCalls>0?maxCalls:null
 if(cap!==null)return left===undefined?cap:Math.min(cap,Math.max(0,left))
 if(left===undefined)return manual?5:3
 if(left<2)return 0
 if(manual)return Math.min(10,left)
 const reserve=4
 const usable=Math.max(0,left-reserve)
 if(usable<2)return 0
 const intervalMs=(24/runsPerDay)*3600000
 const fallbackEnd=Date.UTC(new Date(now).getUTCFullYear(),new Date(now).getUTCMonth()+1,1)
 const end=Number.isFinite(renewalAt)&&renewalAt>now?renewalAt:fallbackEnd
 const runsLeft=Math.max(1,Math.ceil(Math.max(intervalMs,end-now)/intervalMs))
 const avg=usable/runsLeft
 if(avg>=5)return Math.min(10,Math.floor(avg))
 const hkHour=new Date(now+8*3600000).getUTCHours()
 if(avg>=3.9){
  // Alternate 5 credits in the morning (all 4 carriers) and 3 in the evening
  // (cheapest 2 carriers) = 8/day <= 248/month across 31 days.
  return Math.min(usable,hkHour<16?5:3)
 }
 if(avg>=2)return Math.floor(avg)
 // Very low remaining quota: run only in the morning with 2 credits (outbound + cheapest carrier).
 return hkHour<16?2:0
}

export async function accountQuota(key,{fetchImpl=fetch}={}){
 const u=new URL("https://serpapi.com/account.json")
 u.searchParams.set("api_key",key)
 try{
  const res=await fetchImpl(u,{signal:AbortSignal.timeout(15000),cache:"no-store",redirect:"error"})
  if(!res.ok)return null
  const data=await res.json()
  const left=Number.isInteger(data.plan_searches_left)?data.plan_searches_left:
    Number.isInteger(data.total_searches_left)?data.total_searches_left:undefined
  const limit=Number.isInteger(data.searches_per_month)?data.searches_per_month:undefined
  const renewalAt=data.plan_renewal_date?Date.parse(data.plan_renewal_date):undefined
  return {left,limit,renewalAt:Number.isFinite(renewalAt)?renewalAt:undefined}
 }catch{
  return null
 }
}

// The hosted workflow and the personal browser check use the same parsing
// rules and provider request scope. Credential handling stays separate.
import "../fare-source.js"
const {buildSearchURL,validateScope,parser}=globalThis.hanedaSource
export const {parseLegOption,parseFlightsResponse}=parser({code,makeLeg,restricted,carriers})

async function queryFlights(provider,d,departureToken,{fetchImpl=fetch,deepSearch=true,until=Infinity}={}){
 const deep=provider.name==="serpapi"&&deepSearch
  const u=buildSearchURL(provider,d,departureToken,deep)
  if(provider.name==="serpapi")u.searchParams.set("api_key",provider.key)
  const headers=provider.name==="searchapi"?{Authorization:"Bearer "+provider.key}:{}
  const start=Date.now()
  const res=await fetchImpl(u,{headers,signal:AbortSignal.timeout(Math.max(1,Math.min(until-start,deep?48000:30000))),cache:"no-store",redirect:"error"})
  if([401,403].includes(res.status))throw fault("auth")
  if([402,429].includes(res.status))throw fault("quota")
  const text=await res.text()
  let data
  try{data=JSON.parse(text)}catch{throw fault("invalid")}
  if(!res.ok||data?.error){
   const msg=String(data?.error||"HTTP "+res.status)
   if(/out of searches|quota|limit reached|payment required/i.test(msg))throw Object.assign(Error("quota"),{code:"quota"})
   throw fault("invalid")
  }
  validateScope(data,d,start)
  return data
}

function scheduleMatch(calendar,leg,i,now){
 const day=calendar.find(x=>x.i===i&&x.date===leg.date&&x.checked<=now&&now-x.checked<DAY)
 const matches=day?.rows.filter(y=>sameLeg(y,leg))||[]
 return matches.length===1?matches[0]:null
}

export function buildGoogleSale(d,outOpt,retOpt,calendar,now=Date.now()){
 if(!outOpt||!retOpt||outOpt.op!==retOpt.op)return null
 const legs=[outOpt.leg,retOpt.leg]
 const sched=legs.map((l,i)=>scheduleMatch(calendar,l,i,now))
 if(!sched[0]||!sched[1])return null
 const carryOn=outOpt.carryOn===0||retOpt.carryOn===0?0:outOpt.carryOn===1&&retOpt.carryOn===1?1:"unknown"
 const sale={
  depart:d.depart,back:d.back,
  market:structuredClone(legs),ticket:structuredClone(legs),schedule:sched,
  adult:1,cabin:"economy",returnTicket:true,direct:true,currency:"HKD",
  publicFare:true,taxIncluded:true,seller:"Google Flights",product:"Google Flights",source:"google",
  price:retOpt.price,observedAt:now,checkedBags:"unknown",carryOn,personal:true
 }
 const quote=saleQuote(sale,now)
 if(!quote)return null
 return {sale,quote,scheduleAt:Math.min(...legs.map((l,i)=>calendar.find(x=>x.i===i&&x.date===l.date).checked))}
}

export async function scanGoogle(dates,existing,options={}){
 if(!Array.isArray(dates)||!dates.length||!dates.every(d=>validPairs([d])))throw Error("Invalid date set")
 const provider=options.provider??detectProvider()
 if(!provider)throw Error("Missing Google Flights API key")
 const fetchImpl=options.fetchImpl??fetch
 const log=options.log??(()=>{})
 const until=options.until??Infinity
 const skipped=(date,op)=>options.skip?.some(r=>r.date===date&&r.op===op)
 const now=options.now??Date.now()
 const deepSearch=options.deepSearch??(process.env.GOOGLE_FLIGHTS_DEEP_SEARCH!=="0")
 const maxCallsEnv=Number(process.env.GOOGLE_FLIGHTS_MAX_CALLS)
 const maxCalls=options.maxCalls??(Number.isInteger(maxCallsEnv)&&maxCallsEnv>0?maxCallsEnv:undefined)
 const calendar=structuredClone(existing||[])
 const rows=[],sales=[]

 let quota=null
 if(provider.name==="serpapi"&&options.checkQuota!==false){
  quota=await accountQuota(provider.key,{fetchImpl})
  if(quota?.left!==undefined){
   log("Google Flights quota",quota.left,"left of",quota.limit??"free")
  }
 }
 let budget=planBudget({
  left:quota?.left,renewalAt:quota?.renewalAt,now,
  runsPerDay:options.runsPerDay??2,manual:!!options.manual,maxCalls
 })
 log("Google Flights budget",budget,"searches for",dates.length,"date pairs")

 async function ensureTimetable(d){
  const maxAge=options.maxScheduleAge??18*3600000
  const missing=[0,1].filter(i=>{
   const date=i?d.back:d.depart
   const prev=calendar.find(x=>x.i===i&&x.date===date)
   return !(prev&&prev.checked<=Date.now()&&Date.now()-prev.checked<maxAge)
  })
  if(!missing.length)return
  if(options.loadTimetable){
   for(const i of missing){
    const date=i?d.back:d.depart
    const found=await options.loadTimetable(d,i)
    if(found?.length){
     const idx=calendar.findIndex(x=>x.i===i&&x.date===date)
     const entry={i,date,rows:found,checked:Date.now()}
     if(idx>=0)calendar[idx]=entry
     else calendar.push(entry)
    }
   }
   return
  }
  if(!options.open)return
  const ctx=await publicContext(await options.open())
  try{
   for(const i of missing){
    const date=i?d.back:d.depart
    try{
     const found=await operating(ctx,d,i)
     const idx=calendar.findIndex(x=>x.i===i&&x.date===date)
     const entry={i,date,rows:found,checked:Date.now()}
     if(idx>=0)calendar[idx]=entry
     else calendar.push(entry)
     log("Timetable checked",date,i,found.length)
    }catch(e){
     if(reason(e)==="challenge")break
    }
   }
  }finally{await ctx.close().catch(()=>{})}
 }

 let creditsUsed=0,quotaExhausted=false
 for(const pair of dates){
  const [depart,back]=pair.split("/"),d={depart,back}
  if(!isPair(d,localDay(Date.now()))){
   for(const op of carriers)rows.push({date:pair,op,phase:"expired"})
   continue
  }
  if(quotaExhausted||budget<2||until-Date.now()<20000||carriers.every(op=>skipped(pair,op))){
   for(const op of carriers)rows.push({date:pair,op,phase:"skipped"})
   continue
  }
  try{await ensureTimetable(d)}catch{log("Timetable unavailable",pair)}
  const checkAt=Date.now()
  const hasDays=[depart,back].every((date,i)=>calendar.some(x=>x.i===i&&x.date===date&&x.checked<=checkAt&&checkAt-x.checked<DAY&&x.rows.length>0))
  if(!hasDays){
   log("Google Flights skipped (missing timetable)",pair)
   for(const op of carriers)rows.push({date:pair,op,phase:"unavailable"})
   continue
  }
  let outboundJson
  try{
   creditsUsed++
   budget--
   outboundJson=await queryFlights(provider,d,"",{fetchImpl,deepSearch,until})
  }catch(e){
   if(["quota","auth"].includes(e?.code))quotaExhausted=true
   log("Google Flights outbound error",pair,cleanError(e))
   for(const op of carriers)rows.push({date:pair,op,phase:quotaExhausted?"paused":"unavailable"})
   continue
  }
  const outbound=parseFlightsResponse(outboundJson,d,0)
  // Pick the cheapest valid outbound option per carrier that matches the dated
  // operating timetable, so return-leg credits are never wasted on unmatched flights.
  const byCarrier=new Map(),unmatchedOps=new Set()
  const matchTime=Date.now()
  for(const opt of outbound){
   if(!opt.departureToken||skipped(pair,opt.op))continue
   if(!scheduleMatch(calendar,opt.leg,0,matchTime)){
    unmatchedOps.add(opt.op)
    continue
   }
   const prev=byCarrier.get(opt.op)
   if(!prev||opt.price<prev.price)byCarrier.set(opt.op,opt)
  }
  // Check the cheapest carriers first so even a 3-credit evening run always
  // covers both the lowest-fare carrier and the cheapest full-service airline.
  const ranked=[...byCarrier.entries()].sort((a,b)=>a[1].price-b[1].price).map(([op])=>op)
  const doneOps=new Set()
  for(const op of ranked){
   if(quotaExhausted||budget<1||until-Date.now()<5000){
    rows.push({date:pair,op,phase:"skipped"})
    doneOps.add(op)
    continue
   }
   const chosen=byCarrier.get(op)
   let returnJson
   try{
    creditsUsed++
    budget--
    returnJson=await queryFlights(provider,d,chosen.departureToken,{fetchImpl,deepSearch,until})
   }catch(e){
    if(["quota","auth"].includes(e?.code))quotaExhausted=true
    log("Google Flights return error",pair,op,cleanError(e))
    rows.push({date:pair,op,phase:quotaExhausted?"paused":"unavailable"})
    doneOps.add(op)
    continue
   }
   if(returnJson.selected_flights!=null){
    const flights=returnJson.selected_flights
    const selected=Array.isArray(flights)&&flights.length===1&&parseLegOption({...flights[0],price:chosen.price},d,0)
    if(!selected||!sameLeg(selected.leg,chosen.leg)){
     rows.push({date:pair,op,phase:"unmatched"})
     doneOps.add(op)
     continue
    }
   }
   const returns=parseFlightsResponse(returnJson,d,1).filter(r=>r.op===op&&r.bookingToken)
   const checkNow=Date.now()
   let verified=null
   for(const ret of returns){
    const built=buildGoogleSale(d,chosen,ret,calendar,checkNow)
    if(built){verified=built;break}
   }
   if(verified){
    sales.push(verified.sale)
    rows.push({date:pair,op,phase:"verified",quote:verified.quote,scheduleAt:verified.scheduleAt})
   }else{
    rows.push({date:pair,op,phase:returns.length?"unmatched":"notListed"})
   }
   doneOps.add(op)
  }
  for(const op of carriers){
   if(!doneOps.has(op))rows.push({date:pair,op,phase:skipped(pair,op)?"skipped":unmatchedOps.has(op)?"unmatched":"notListed"})
  }
 }
 return {sales,calendar,rows,creditsUsed,budgetLeft:budget,refused:quotaExhausted}
}
