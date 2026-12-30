import {test} from "node:test"
import assert from "node:assert/strict"
import {sellerData,sellerRow,saleQuote} from "./browser.ts"
import {merge} from "./publish.mjs"
import {confirm} from "./scan.mjs"
import {choose} from "./find.mjs"
globalThis.window={}
await import("../live.js")
const live=window.liveFares
const dates={depart:"2027-03-03",back:"2027-03-09"}
const date=dates.depart+"/"+dates.back
const observed=Date.parse("2026-12-29T05:44:48Z")
const cx="1 Flight Info 2 Payment Customer support Search Bookings Sign In Hong Kong Tokyo Change flight Depart Wed, Mar 03 3h 45m 16:30 HKG Hong Kong International Airport T1 Cathay Pacific CX542 Boeing 777 Economy 21:15 HND Haneda Airport T3 Return Tue, Mar 09 5h 15m 10:10 HND Haneda Airport T3 Cathay Pacific CX543 Boeing 777 Economy 14:25 HKG Hong Kong International Airport T1 Saver HK$4,445 Cancellation policy Add Contact Information Total HK$4,445 Price Details Passenger1 Adult (≥ 12 years) HK$4,445 Fare HK$3,268 Taxes & fees HK$1,177 Total HK$4,445 Partner Supplier"
const tea=sellerData(cx,dates,observed)
const result={detail:tea,legs:tea?.ticket}
const calendar=tea?.ticket.map((l,i)=>({i,date:l.date,checked:observed-3500,rows:[l]}))
test("Cathay single-fare summary is independent of the UO 0 kg layout",()=>{
 assert.ok(tea)
 assert.equal(tea.price,4445)
 assert.equal(tea.taxes,1177)
 assert.equal(tea.checkedBags,"unknown")
 const settled=cx.replace("1,177 Total","1,177 Check-in Bag(23kg) Included Total")
 assert.equal(sellerData(settled,dates,observed).price,4445)
 assert.equal(sellerData(settled.replace("Included","HK$300"),dates,observed),undefined)
 const {quote,sale}=confirm(result,calendar,"CX",observed)
 assert.equal(quote.legs[0].number,"CX542")
 assert.equal(quote.legs[1].number,"CX543")
 assert.equal(quote.price,quote.base+quote.taxes)
 assert.equal(quote.singleSaver,true)
 assert.equal(live.validate(quote,"CX",date,observed-1).price,4445)
 assert.equal(live.validate(quote,"CX",date,observed+1),undefined)
 assert.equal(live.validate(quote,"JL",date,observed-1),undefined)
 assert.equal(saleQuote(sale,observed+900000),undefined)
 assert.equal(confirm(result,calendar,"UO",observed),undefined)
 assert.equal(confirm(result,calendar.slice(0,1),"CX",observed),undefined)
})
test("Reject non-matching dates, ticket conditions, code shares or a different paid total",()=>{
 for(const bad of [cx.replace("CX542","CX5628"),cx.replace("HND","NRT"),cx.replace("Wed, Mar 03","Wed, Mar 04"),
  cx.replace("HK$3,268","HK$3,269"),cx.replace("Total HK$4,445","Total HK$4,444"),cx.replace("Cancellation policy","Member fare"),
  cx+" price has changed",cx+" Pay with Visa",cx.replace("Cathay Pacific CX543","ANA CX543"),cx.replace("1 Adult","2 Adult")]){
  assert.equal(sellerData(bad,dates,observed),undefined)
 }
 assert.equal(sellerRow("Option 1: TeaFlight Pay with Visa HK$4,269 total. HK$4,269 Go to site"),undefined)
})
test("Different operators on identical dates keep independent totals",()=>{
 const {sale,quote}=confirm(result,calendar,"CX",observed)
 const other={...quote,legs:quote.legs.map((l,i)=>({...l,op:"NH",number:i?"NH813":"NH814"}))}
 assert.equal(merge([sale],[other],new Set(),observed).length,2)
})
test("Recommend both fare and leave minima, break ties by price",()=>{
 const set=[{id:"a",op:"UO",price:2150,p:{leave:4}},{id:"b",op:"CX",price:3700,p:{leave:3}},{id:"c",op:"NH",price:3350,p:{leave:3}}]
 const items=live.pick(set)
 assert.equal(items[0].q.id,"a")
 assert.equal(items[1].q.id,"c")
 assert.equal(items[1].tag,"最慳假")
 assert.equal(live.pick(set.slice(1))[0].tag,"最平兼慳假")
})

test("Only confirmed rows observed in the active search can enter recommendations",()=>{
 const {quote}=confirm(result,calendar,"CX",observed)
 const sample={id:"0b923e40-5527-4904-b6b2-04428fa658f6",started:observed-1000,updated:observed+3500,status:"done",dates:[date],
   rows:[{date,op:"CX",phase:"verified",quote,scheduleAt:observed-3200}]}
 const read=x=>live.parse(x,[date]).rows.filter(r=>r.quote)
 assert.equal(read(sample).length,1)
 assert.equal(read({...sample,started:observed+1}).length,0)
 assert.equal(read({...sample,rows:[{...sample.rows[0],scheduleAt:observed-90000000}]}).length,0)
 assert.equal(read({...sample,rows:[{...sample.rows[0],phase:"timeout"}]}).length,0)
 assert.throws(()=>live.parse(sample,["2027-03-03/2027-03-10"]))
})

test("A late consent prompt requires a fresh hover, and only essential cookies",async()=>{
 const order=[]
 let prompt=false
 const banner={filter(){return this},first(){return this},
   isVisible:async()=>prompt,click:async()=>{order.push("essentials");prompt=false}}
 const page={url:()=>"https://www.skyscanner.com.hk/",locator:()=>({innerText:async()=>"Flight results"}),
   getByText:text=>{assert.equal(text,"Accept essential only");return banner},waitForTimeout:async()=>{}}
 const row={hover:async()=>{order.push("hover")}}
 const control={click:async()=>{
   if(order.length===1){prompt=true;throw Object.assign(new Error("blocked by consent"),{name:"TimeoutError"})}
   order.push("select")
 }}
 await choose(page,control,row)
 assert.deepEqual(order,["hover","essentials","hover","select"])
 const denied={...page,locator:()=>({innerText:async()=>"Verify that you are human"})}
 await assert.rejects(choose(denied,control,row),/challenge/)
 assert.equal(order.length,4)
})

test("Timetable-only requests send no key or working hours, poll the original job and cannot read fares",async t=>{
 const requests=[],id=crypto.randomUUID(),today=Date.now()
 const days=calendar.map(day=>({...day,checked:today-1000}))
 const send=async(url,opts)=>{
  requests.push({path:new URL(url).pathname,method:opts.method,body:opts.body,headers:opts.headers,credentials:opts.credentials})
  return Response.json({dates:[date],calendarOnly:true,id,
   ...requests.length===1?{status:"queued"}:{status:"done",audit:{calendar:days,sales:[{price:0}]}}})
 }
 const before=globalThis.fetch
 t.after(()=>{globalThis.fetch=before})
 globalThis.fetch=send
 const found=await live.timetable([date],{pause:async()=>{}})
 assert.deepEqual(found,days)
 assert.deepEqual(requests,[
   {path:"/calendar",method:"POST",body:JSON.stringify({dates:[date]}),headers:undefined,credentials:"omit"},
   {path:"/result",method:"GET",body:undefined,headers:undefined,credentials:"omit"}
 ])
 globalThis.fetch=async()=>Response.json({dates:[date],status:"done",calendar:days})
 await assert.rejects(live.timetable([date]),/invalid/)
 globalThis.fetch=async()=>Response.json({calendarOnly:true,dates:[date],status:"done",calendar:days})
 assert.deepEqual(await live.timetable([date]),days)
})
