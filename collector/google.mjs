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
const validAmount=x=>typeof x==="number"&&Number.isFinite(x)&&x>0&&x<=200000&&Math.round(x*100)/100===x

export function detectProvider(env=process.env){
 if(env.SERPAPI_API_KEY?.trim())return {name:"serpapi",key:env.SERPAPI_API_KEY.trim()}
 if(env.SEARCHAPI_API_KEY?.trim())return {name:"searchapi",key:env.SEARCHAPI_API_KEY.trim()}
 return null
}

function cleanError(err){
 const msg=String(err?.message||err||"request failed")
 return msg.replace(/([?&]api_key=)[^&\s]+/gi,"$1REDACTED")
}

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

function splitDateTime(airport){
 if(!airport||typeof airport!=="object")return null
 const padTime=t=>{
  const m=String(t).match(/^(\d{1,2}):(\d\d)$/)
  return m?m[1].padStart(2,"0")+":"+m[2]:""
 }
 if(typeof airport.date==="string"&&typeof airport.time==="string"&&/^\d{4}-\d\d-\d\d$/.test(airport.date)){
  const time=padTime(airport.time)
  if(time)return {date:airport.date,time}
 }
 if(typeof airport.time==="string"){
  const m=airport.time.match(/^(\d{4}-\d\d-\d\d)[ T](\d{1,2}:\d\d)$/)
  if(m)return {date:m[1],time:padTime(m[2])}
 }
 return null
}

function carryOnHint(item,flight){
 const text=[...(item.extensions||[]),...(flight.extensions||[])].filter(v=>typeof v==="string").join(" | ")
 if(!text)return "unknown"
 if(/no (?:free )?carry-on|carry-on.*(?:for a fee|not included|extra fee)|overhead bin.*not included|personal item only/i.test(text))return 0
 if(/(?:1 )?free carry-on|carry-on bag included|includes? .*carry-on/i.test(text))return 1
 return "unknown"
}

function hasCodeshareWarning(item,flight,op){
 if(flight.operated_by&&typeof flight.operated_by==="string"){
  const operating=code(flight.operated_by)
  if(!operating||operating!==op)return true
 }
 const text=[...(item.extensions||[]),...(flight.extensions||[])].filter(v=>typeof v==="string").join(" | ")
 if(restricted(text))return true
 if(/operated by/i.test(text)){
  const m=text.match(/operated by ([^|,.;]+)/i)
  const operating=m?code(m[1]):""
  if(!operating||operating!==op)return true
 }
 return false
}

export function parseLegOption(item,d,i){
 if(!item||typeof item!=="object"||item.separate_tickets===true)return null
 if(item.type&&!/^round.?trip$/i.test(String(item.type)))return null
 if(!Array.isArray(item.flights)||item.flights.length!==1)return null
 if(Array.isArray(item.layovers)&&item.layovers.length>0)return null
 const flight=item.flights[0]
 if(!flight||typeof flight!=="object")return null
 if(flight.travel_class&&!/^economy$/i.test(String(flight.travel_class)))return null
 const op=code(String(flight.airline||""))
 if(!op||!carriers.includes(op))return null
 if(hasCodeshareWarning(item,flight,op))return null
 const dep=splitDateTime(flight.departure_airport)
 const arr=splitDateTime(flight.arrival_airport)
 if(!dep||!arr)return null
 const wantFrom=i?"HND":"HKG",wantTo=i?"HKG":"HND",wantDate=i?d.back:d.depart
 if(flight.departure_airport?.id!==wantFrom||flight.arrival_airport?.id!==wantTo||dep.date!==wantDate)return null
 const duration=typeof flight.duration==="number"&&Number.isInteger(flight.duration)?flight.duration:undefined
 const leg=makeLeg(d,i,String(flight.flight_number||""),op,dep.time,arr.time,duration)
 if(!leg||arr.date!==leg.arrive)return null
 const price=typeof item.price==="number"?Math.round(item.price*100)/100:NaN
 if(!validAmount(price))return null
 return {
  leg,op,price,
  carryOn:carryOnHint(item,flight),
  departureToken:typeof item.departure_token==="string"&&item.departure_token?item.departure_token:"",
  bookingToken:typeof item.booking_token==="string"&&item.booking_token?item.booking_token:""
 }
}

export function parseFlightsResponse(json,d,i){
 const raw=[...(Array.isArray(json?.best_flights)?json.best_flights:[]),...(Array.isArray(json?.other_flights)?json.other_flights:[])]
 const parsed=[]
 for(const item of raw){
  const opt=parseLegOption(item,d,i)
  if(opt)parsed.push(opt)
 }
 return parsed.sort((a,b)=>a.price-b.price||a.leg.dep.localeCompare(b.leg.dep))
}

function buildSearchURL(provider,d,departureToken,deepSearch){
 const isSerp=provider.name==="serpapi"
 const u=new URL(isSerp?"https://serpapi.com/search.json":"https://www.searchapi.io/api/v1/search")
 u.searchParams.set("engine","google_flights")
 u.searchParams.set("departure_id","HKG")
 u.searchParams.set("arrival_id","HND")
 u.searchParams.set("outbound_date",d.depart)
 u.searchParams.set("return_date",d.back)
 u.searchParams.set("currency","HKD")
 u.searchParams.set("gl","hk")
 u.searchParams.set("hl","en")
 u.searchParams.set("adults","1")
 if(isSerp){
  u.searchParams.set("type","1")
  u.searchParams.set("travel_class","1")
  u.searchParams.set("stops","1")
  u.searchParams.set("sort_by","2")
  u.searchParams.set("show_hidden","true")
  if(deepSearch)u.searchParams.set("deep_search","true")
 }else{
  u.searchParams.set("flight_type","round_trip")
  u.searchParams.set("travel_class","economy")
  u.searchParams.set("stops","nonstop")
  u.searchParams.set("sort_by","price")
  u.searchParams.set("show_cheapest_flights","true")
 }
 if(departureToken)u.searchParams.set("departure_token",departureToken)
 u.searchParams.set("api_key",provider.key)
 return u
}

async function queryFlights(provider,d,departureToken,{fetchImpl=fetch,deepSearch=true}={}){
 const attempt=async deep=>{
  const u=buildSearchURL(provider,d,departureToken,deep)
  const res=await fetchImpl(u,{signal:AbortSignal.timeout(deep?48000:30000),cache:"no-store",redirect:"error"})
  const text=await res.text()
  let data
  try{data=JSON.parse(text)}catch{throw Error("invalid response "+res.status)}
  if(!res.ok||data?.error){
   const msg=String(data?.error||"HTTP "+res.status)
   if(/out of searches|quota|limit reached|payment required/i.test(msg))throw Object.assign(Error("quota"),{code:"quota"})
   throw Error(msg)
  }
  return data
 }
 try{
  return await attempt(provider.name==="serpapi"&&deepSearch)
 }catch(e){
  if(e?.code==="quota"||provider.name!=="serpapi"||!deepSearch)throw e
  // Failed deep_search requests cost 0 credits on SerpApi; retry standard mode once.
  return attempt(false)
 }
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
  if(quotaExhausted||budget<2){
   for(const op of carriers)rows.push({date:pair,op,phase:"skipped"})
   continue
  }
  await ensureTimetable(d)
  const checkAt=Date.now()
  const hasDays=[depart,back].every((date,i)=>calendar.some(x=>x.i===i&&x.date===date&&x.checked<=checkAt&&checkAt-x.checked<DAY&&x.rows.length>0))
  if(!hasDays){
   log("Google Flights skipped (missing timetable)",pair)
   for(const op of carriers)rows.push({date:pair,op,phase:"unavailable"})
   continue
  }
  let outboundJson
  try{
   outboundJson=await queryFlights(provider,d,"",{fetchImpl,deepSearch})
   creditsUsed++
   budget--
  }catch(e){
   if(e?.code==="quota")quotaExhausted=true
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
   if(!opt.departureToken)continue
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
   if(quotaExhausted||budget<1){
    rows.push({date:pair,op,phase:"skipped"})
    doneOps.add(op)
    continue
   }
   const chosen=byCarrier.get(op)
   let returnJson
   try{
    returnJson=await queryFlights(provider,d,chosen.departureToken,{fetchImpl,deepSearch})
    creditsUsed++
    budget--
   }catch(e){
    if(e?.code==="quota")quotaExhausted=true
    log("Google Flights return error",pair,op,cleanError(e))
    rows.push({date:pair,op,phase:quotaExhausted?"paused":"unavailable"})
    doneOps.add(op)
    continue
   }
   const returns=parseFlightsResponse(returnJson,d,1).filter(r=>r.op===op)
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
   if(!doneOps.has(op))rows.push({date:pair,op,phase:unmatchedOps.has(op)?"unmatched":"notListed"})
  }
 }
 return {sales,calendar,rows,creditsUsed,budgetLeft:budget}
}
