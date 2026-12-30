"use strict";
// Shared by the public collector and the on-device API option. This file
// never needs an API key. Price quotes require the selected RETURN leg.
globalThis.hanedaSource=(()=>{
const fault=code=>Object.assign(Error(code),{code})
const validAmount=x=>typeof x==="number"&&Number.isFinite(x)&&x>0&&x<=200000&&Math.round(x*100)/100===x

function parser({code,makeLeg,restricted,carriers}){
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

function parseLegOption(item,d,i){
 if(!item||typeof item!=="object"||item.separate_tickets||item.self_transfer||item.is_split_ticket)return null
 if(item.currency&&item.currency!=="HKD"||item.extensions!==undefined&&!Array.isArray(item.extensions))return null
 if(item.type&&!/^round.?trip$/i.test(String(item.type)))return null
 if(!Array.isArray(item.flights)||item.flights.length!==1)return null
 if(Array.isArray(item.layovers)&&item.layovers.length>0)return null
 const flight=item.flights[0]
 if(!flight||typeof flight!=="object")return null
 if(flight.extensions!==undefined&&!Array.isArray(flight.extensions)||flight.is_codeshare||flight.codeshare||
    flight.technical_stops?.length||flight.stops?.length||Number(flight.stops)>0)return null
 if(flight.travel_class&&!/^economy$/i.test(String(flight.travel_class)))return null
 const op=code(String(flight.airline||""))
 if(!op||!carriers.includes(op))return null
 if([flight.operating_airline,flight.operating_carrier,flight.operated_by].some(name=>name!==undefined&&
    (typeof name!=="string"||code(name)!==op)))return null
 if(hasCodeshareWarning(item,flight,op))return null
 const dep=splitDateTime(flight.departure_airport)
 const arr=splitDateTime(flight.arrival_airport)
 if(!dep||!arr)return null
 const wantFrom=i?"HND":"HKG",wantTo=i?"HKG":"HND",wantDate=i?d.back:d.depart
 if(flight.departure_airport?.id!==wantFrom||flight.arrival_airport?.id!==wantTo||dep.date!==wantDate)return null
 const duration=typeof flight.duration==="number"&&Number.isInteger(flight.duration)?flight.duration:undefined
 const leg=makeLeg(d,i,String(flight.flight_number||""),op,dep.time,arr.time,duration)
 if(!leg||arr.date!==leg.arrive)return null
 const price=item.price
 if(!validAmount(price))return null
 return {
  leg,op,price,
  carryOn:carryOnHint(item,flight),
  departureToken:typeof item.departure_token==="string"&&item.departure_token?item.departure_token:"",
  bookingToken:typeof item.booking_token==="string"&&item.booking_token?item.booking_token:""
 }
}

function parseFlightsResponse(json,d,i){
 const raw=[...(Array.isArray(json?.best_flights)?json.best_flights:[]),...(Array.isArray(json?.other_flights)?json.other_flights:[])]
 const parsed=[]
 for(const item of raw){
  const opt=parseLegOption(item,d,i)
  if(opt)parsed.push(opt)
 }
 return parsed.sort((a,b)=>a.price-b.price||a.leg.dep.localeCompare(b.leg.dep))
}


 return {parseLegOption,parseFlightsResponse}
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
  u.searchParams.set("no_cache","true")
  if(deepSearch)u.searchParams.set("deep_search","true")
 }else{
  u.searchParams.set("flight_type","round_trip")
  u.searchParams.set("travel_class","economy")
  u.searchParams.set("stops","nonstop")
  u.searchParams.set("sort_by","price")
  u.searchParams.set("show_cheapest_flights","true")
 }
 if(departureToken)u.searchParams.set("departure_token",departureToken)
 return u
}


function validateScope(data,d,start){
  if(!data||typeof data!=="object"||Array.isArray(data))throw fault("invalid")
  const params=data?.search_parameters||{}
  for(const [k,v] of Object.entries({currency:"HKD",departure_id:"HKG",arrival_id:"HND",
    outbound_date:d.depart,return_date:d.back,adults:"1",children:"0",infants:"0"})){
    if(params[k]!=null&&String(params[k])!==v)throw fault("scope")
  }
  const stamp=data?.search_metadata?.created_at
  if(stamp!=null&&(!Number.isFinite(Date.parse(stamp))||Date.parse(stamp)<start-30000||Date.parse(stamp)>Date.now()+30000))throw fault("stale")

  if(params.flight_type!=null&&params.flight_type!=="round_trip"||
     params.travel_class!=null&&!["1","economy"].includes(String(params.travel_class).toLowerCase())||
     params.type!=null&&!["1","round_trip"].includes(String(params.type))||
     params.engine!=null&&params.engine!=="google_flights"||data.currency!=null&&data.currency!=="HKD")throw fault("scope")
}
return Object.freeze({parser,buildSearchURL,validateScope})
})()
