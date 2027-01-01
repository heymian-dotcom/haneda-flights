import {test} from "node:test"
import assert from "node:assert/strict"
import {googleFlightsURL,localDay,plus} from "./segments.ts"
import {saleQuote} from "./browser.ts"
import {buildGoogleSale,parseFlightsResponse,planBudget,scanGoogle} from "./google.mjs"
import {merge} from "./publish.mjs"
globalThis.window={}
await import("../live.js")
const live=window.liveFares

const now=Date.now()
const today=localDay(now)
const depart=plus(today,30),back=plus(today,34)
const d={depart,back}
const pair=depart+"/"+back
const nextDepart=plus(depart,1)

const calendar=[
 {i:0,date:depart,checked:now-5000,rows:[
  {op:"UO",number:"UO628",date:depart,arrive:nextDepart,dep:"19:55",arr:"00:45"},
  {op:"CX",number:"CX542",date:depart,arrive:depart,dep:"16:30",arr:"21:15"},
  {op:"JL",number:"JL26",date:depart,arrive:depart,dep:"15:35",arr:"20:25"},
  {op:"NH",number:"NH814",date:depart,arrive:depart,dep:"00:15",arr:"05:00"}
 ]},
 {i:1,date:back,checked:now-5000,rows:[
  {op:"UO",number:"UO625",date:back,arrive:back,dep:"06:35",arr:"10:50"},
  {op:"CX",number:"CX543",date:back,arrive:back,dep:"10:10",arr:"14:25"},
  {op:"JL",number:"JL29",date:back,arrive:back,dep:"09:35",arr:"13:50"},
  {op:"NH",number:"NH813",date:back,arrive:back,dep:"01:45",arr:"05:45"}
 ]}
]

test("Google Flights deep-link URL matches between backend and browser and encodes nonstop HKG-HND HKD",()=>{
 const a=googleFlightsURL(depart,back)
 const b=live.googleFlightsURL(depart,back)
 assert.equal(a,b)
 const u=new URL(a)
 assert.equal(u.origin,"https://www.google.com")
 assert.equal(u.pathname,"/travel/flights/search")
 assert.equal(u.searchParams.get("curr"),"HKD")
 assert.equal(u.searchParams.get("hl"),"zh-HK")
 assert.equal(u.searchParams.get("gl"),"hk")
 const decoded=Buffer.from(u.searchParams.get("tfs"),"base64url").toString("latin1")
 assert.ok(decoded.includes(depart))
 assert.ok(decoded.includes(back))
 assert.ok(decoded.includes("HKG"))
 assert.ok(decoded.includes("HND"))
 const filtered=googleFlightsURL(depart,back,"UO")
 assert.equal(filtered,live.googleFlightsURL(depart,back,"UO"))
 assert.ok(Buffer.from(new URL(filtered).searchParams.get("tfs"),"base64url").toString("latin1").includes("UO"))
 assert.notEqual(a,filtered)
})

test("Three small automatic runs a day leave the rest of 250 searches for manual presses",()=>{
 const quota=globalThis.hanedaQuota
 const start=Date.parse("2027-02-01T00:00:00Z"),end=Date.parse("2027-03-04T00:00:00Z") // 31 days
 assert.equal(quota.runsLeft(end,start),93)
 assert.deepEqual(quota.split({left:250,resetAt:end},start),{reserved:186,manual:64,presses:13})
 assert.equal(planBudget({left:250,renewalAt:end,now:start}),2)
 assert.equal(planBudget({left:250,renewalAt:end,now:start,manual:true}),5)
 // Manual presses stop where the automatic runs still need the rest.
 assert.equal(planBudget({left:189,renewalAt:end,now:start,manual:true}),3)
 assert.equal(planBudget({left:187,renewalAt:end,now:start,manual:true}),0)
 assert.equal(planBudget({left:187,renewalAt:end,now:start}),2)
 assert.equal(planBudget({left:1,renewalAt:end,now:start}),0)
 assert.equal(planBudget({left:0,renewalAt:end,now:start,manual:true}),0)
 assert.equal(planBudget({left:250,renewalAt:end,now:start,manual:true,maxCalls:3}),3)
 // Without a renewal date, hold back a full month.
 assert.equal(quota.split({left:250,resetAt:0},start).reserved,186)
 // The whole month, pressing at every chance: never above the allowance,
 // and no automatic run goes without.
 let left=250,auto=0,pressed=0
 for(let now=start;now<end;now+=3600000){
  for(const m of quota.starts)if((now%86400000)/60000<m&&m<=(now%86400000)/60000+60){
   const n=planBudget({left,renewalAt:end,now:now+m*60000-now%86400000});assert.equal(n,2);left-=n;auto++
  }
  const n=planBudget({left,renewalAt:end,now:now+3600000-1,manual:true});left-=n;if(n)pressed++
 }
 assert.equal(auto,93)
 assert.ok(pressed>=12)
 assert.ok(left>=0)
})

test("Google Flights parser joins best_flights and other_flights and rejects stops, codeshares and split tickets",()=>{
 const response={
  best_flights:[
   {
    type:"Round trip",price:3980,departure_token:"tok-cx",
    flights:[{
     airline:"Cathay Pacific",flight_number:"CX 542",travel_class:"Economy",duration:225,
     departure_airport:{id:"HKG",time:depart+" 16:30"},
     arrival_airport:{id:"HND",time:depart+" 21:15"},
     extensions:["1 free carry-on"]
    }]
   },
   // Codeshare marketed number must be rejected.
   {
    type:"Round trip",price:1200,departure_token:"tok-code",
    flights:[{
     airline:"Cathay Pacific",flight_number:"CX 5628",travel_class:"Economy",duration:230,
     departure_airport:{id:"HKG",time:depart+" 19:55"},
     arrival_airport:{id:"HND",time:nextDepart+" 00:45"}
    }]
   },
   // Separate tickets must be rejected.
   {
    type:"Round trip",separate_tickets:true,price:1100,departure_token:"tok-split",
    flights:[{
     airline:"HK Express",flight_number:"UO 628",travel_class:"Economy",duration:230,
     departure_airport:{id:"HKG",time:depart+" 19:55"},
     arrival_airport:{id:"HND",time:nextDepart+" 00:45"}
    }]
   },
   // Narita must be rejected.
   {
    type:"Round trip",price:1050,departure_token:"tok-nrt",
    flights:[{
     airline:"HK Express",flight_number:"UO 628",travel_class:"Economy",duration:230,
     departure_airport:{id:"HKG",time:depart+" 19:55"},
     arrival_airport:{id:"NRT",time:nextDepart+" 00:45"}
    }]
   }
  ],
  other_flights:[
   // Cheaper option in other_flights using SearchAPI split date/time format.
   {
    type:"Round trip",price:1498,departure_token:"tok-uo",
    flights:[{
     airline:"HK Express",flight_number:"UO 628",travel_class:"Economy",duration:230,
     departure_airport:{id:"HKG",date:depart,time:"19:55"},
     arrival_airport:{id:"HND",date:nextDepart,time:"0:45"},
     extensions:["Personal item only","No free carry-on"]
    }]
   },
   // Connecting flight (2 segments) must be rejected.
   {
    type:"Round trip",price:999,departure_token:"tok-stop",
    flights:[
     {airline:"Cathay Pacific",flight_number:"CX 542",departure_airport:{id:"HKG",time:depart+" 16:30"},arrival_airport:{id:"TPE",time:depart+" 18:30"}},
     {airline:"Cathay Pacific",flight_number:"CX 548",departure_airport:{id:"TPE",time:depart+" 19:30"},arrival_airport:{id:"HND",time:depart+" 23:30"}}
    ]
   }
  ]
 }
 const list=parseFlightsResponse(response,d,0)
 assert.equal(list.length,2)
 assert.equal(list[0].op,"UO")
 assert.equal(list[0].price,1498)
 assert.equal(list[0].carryOn,0)
 assert.equal(list[0].leg.arr,"00:45")
 assert.equal(list[1].op,"CX")
 assert.equal(list[1].price,3980)
 assert.equal(list[1].carryOn,1)
})

test("scanGoogle checks cheapest carriers within budget, validates against timetable, and never leaks api_key",async()=>{
 const calls=[]
 const fetchImpl=async url=>{
  const u=new URL(url)
  calls.push(u)
  if(u.pathname==="/account.json"){
   return {ok:true,status:200,json:async()=>({plan_searches_left:245,searches_per_month:250,plan_renewal_date:new Date(now+30*86400000).toISOString()})}
  }
  const tok=u.searchParams.get("departure_token")
  if(!tok){
   return {ok:true,status:200,text:async()=>JSON.stringify({
    best_flights:[
     {type:"Round trip",price:1498,departure_token:"tok-uo",flights:[{airline:"HK Express",flight_number:"UO 628",travel_class:"Economy",duration:230,departure_airport:{id:"HKG",time:depart+" 19:55"},arrival_airport:{id:"HND",time:nextDepart+" 00:45"},extensions:["No free carry-on"]}]},
     {type:"Round trip",price:3850,departure_token:"tok-jl",flights:[{airline:"JAL",flight_number:"JL 26",travel_class:"Economy",duration:230,departure_airport:{id:"HKG",time:depart+" 15:35"},arrival_airport:{id:"HND",time:depart+" 20:25"},extensions:["1 free carry-on"]}]},
     {type:"Round trip",price:4120,departure_token:"tok-cx",flights:[{airline:"Cathay Pacific",flight_number:"CX 542",travel_class:"Economy",duration:225,departure_airport:{id:"HKG",time:depart+" 16:30"},arrival_airport:{id:"HND",time:depart+" 21:15"}}]}
    ]
   })}
  }
  if(tok==="tok-uo"){
   return {ok:true,status:200,text:async()=>JSON.stringify({
    best_flights:[
     {type:"Round trip",price:1498,booking_token:"bk-uo",flights:[{airline:"HK Express",flight_number:"UO 625",travel_class:"Economy",duration:315,departure_airport:{id:"HND",time:back+" 06:35"},arrival_airport:{id:"HKG",time:back+" 10:50"},extensions:["No free carry-on"]}]}
    ]
   })}
  }
  if(tok==="tok-jl"){
   return {ok:true,status:200,text:async()=>JSON.stringify({
    other_flights:[
     {type:"Round trip",price:3850,booking_token:"bk-jl",flights:[{airline:"Japan Airlines",flight_number:"JL 29",travel_class:"Economy",duration:315,departure_airport:{id:"HND",time:back+" 09:35"},arrival_airport:{id:"HKG",time:back+" 13:50"},extensions:["1 free carry-on"]}]}
    ]
   })}
  }
  throw Error("Unexpected token "+tok)
 }
 // Budget = 3 (1 outbound + 2 cheapest carriers: UO & JL; CX skipped, NH notListed).
 const outcome=await scanGoogle([pair],calendar,{
  provider:{name:"serpapi",key:"SUPER_SECRET_KEY"},
  fetchImpl,maxCalls:3,manual:true,now
 })
 assert.deepEqual([outcome.balance.left,outcome.balance.limit],[242,250])
 assert.equal(outcome.creditsUsed,3)
 assert.equal(outcome.budgetLeft,0)
 assert.equal(outcome.sales.length,2)
 const byOp=Object.fromEntries(outcome.rows.map(r=>[r.op,r]))
 assert.equal(byOp.UO.phase,"verified")
 assert.equal(byOp.UO.quote.price,1498)
 assert.equal(byOp.UO.quote.source,"google")
 assert.equal(byOp.UO.quote.carryOn,0)
 assert.equal(byOp.JL.phase,"verified")
 assert.equal(byOp.JL.quote.price,3850)
 assert.equal(byOp.JL.quote.carryOn,1)
 assert.equal(byOp.CX.phase,"skipped")
 assert.equal(byOp.NH.phase,"notListed")
 // Verified Google quotes pass both saleQuote(), live.validate(), and merge().
 for(const sale of outcome.sales){
  const q=saleQuote(sale,Date.now())
  assert.ok(q)
  assert.equal(q.source,"google")
  assert.equal(q.base,undefined)
  assert.equal(q.taxes,undefined)
  assert.deepEqual(live.validate(q,q.legs[0].op,pair,now-1000),q)
 }
 const merged=merge(outcome.sales,[],new Set(),Date.now())
 assert.equal(merged.length,2)
 assert.equal(merged[0].price,1498)
 // Reject invalid Google quote that fabricates base/taxes.
 const bad={...byOp.UO.quote,base:500,taxes:998}
 assert.equal(live.validate(bad,"UO",pair,now-1000),undefined)
})

test("scanGoogle skips without spending API credits when timetable is missing",async()=>{
 let apiCalls=0
 const fetchImpl=async url=>{
  const u=new URL(url)
  if(u.pathname==="/account.json")return {ok:true,status:200,json:async()=>({plan_searches_left:250,searches_per_month:250})}
  apiCalls++
  return {ok:true,status:200,text:async()=>"{}"}
 }
 const outcome=await scanGoogle([pair],[],{provider:{name:"serpapi",key:"TEST"},fetchImpl,maxCalls:5,now})
 assert.equal(apiCalls,0)
 assert.equal(outcome.creditsUsed,0)
 assert.ok(outcome.rows.every(r=>r.phase==="unavailable"))
})

test("Never print provider data and never re-spend a credit for rejected, stale or incorrectly scoped searches",async()=>{
 for(const [status,body] of [[401,{}],[429,{}],[200,{search_parameters:{currency:"USD"}}],[200,{search_metadata:{created_at:"2020-01-01"}}],[400,{error:"could contain a private value"}]]){
  const logs=[]
  let calls=0
  const provider={name:"searchapi",key:"could contain a private value"}
  const result=await scanGoogle([pair],calendar,{provider,log:(...msg)=>logs.push(msg),maxCalls:2,fetchImpl:async (url,options)=>{
    assert.equal(url.searchParams.has("api_key"),false)
    assert.equal(options.headers.Authorization,"Bearer "+provider.key)
    calls++
    return {ok:status===200,status,text:async()=>JSON.stringify(body)}
  }})
  assert.equal(calls,1)
  assert.equal(result.budgetLeft,1)
  assert.equal(result.sales.length,0)
  assert.equal(JSON.stringify(logs).includes(provider.key),false)
 }
})
