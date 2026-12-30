import {test} from "node:test"
import assert from "node:assert/strict"
import {saleQuote,blocked} from "./browser.ts"
import {readFileSync} from "node:fs"
const data=JSON.parse(readFileSync(new URL("../fares.js",import.meta.url),"utf8").split(" = ")[1].trim().slice(0,-1))
const q=data.quotes[0]
const now=q.observedAt
function structure(q){
 const {legs,...values}=q
 const google=q.source==="google"
 return {...values,depart:legs[0].date,back:legs[1].date,market:structuredClone(legs),schedule:structuredClone(legs),ticket:structuredClone(legs),
    adult:1,cabin:"economy",returnTicket:true,direct:true,currency:"HKD",publicFare:true,taxIncluded:true,
    seller:google?"Google Flights":"TeaFlight",product:google?"Google Flights":"Saver",
    checkedBags:q.checkedBags??(google?"unknown":0),personal:true}
}
const teaSample=data.quotes.find(item=>!item.source)||q
test("Every public row passes the fare and segment checks",()=>{
 assert.ok(data.quotes.length)
 for(const item of data.quotes)assert.deepEqual(saleQuote(structure(item),item.observedAt),item)
})
for(const [label,change] of Object.entries({
 "marketed number differs":s=>s.market[0].number="CX5628",
 "codeshare on all records":s=>{for(const legs of [s.market,s.ticket,s.schedule])Object.assign(legs[0],{number:"CX5628",op:"CX"})},
 "missing operator":s=>s.ticket[1].op="",
 "schedule mismatch":s=>s.schedule[0].arr="23:59",
 "wrong day":s=>s.schedule[1].arrive="2000-01-01",
 "indirect route":s=>s.direct=false,
 "split ticket":s=>s.returnTicket=false,
 "member-only offer":s=>s.publicFare=false,
 "tax mismatch":s=>s.price+=1,
 "tax excluded":s=>s.taxIncluded=false,
 "other currency":s=>s.currency="USD",
 "extra data":s=>s.notes="do not publish",
 "future timestamp":s=>s.observedAt=now+1
})){
 test("Reject "+label,()=>{
  const sample=label==="tax mismatch"?teaSample:q
  const s=structure(sample)
  if(label==="tax mismatch"&&s.seller==="Google Flights"){
   Object.assign(s,{seller:"TeaFlight",product:"Saver",base:sample.price-500,taxes:500,checkedBags:0,carryOn:0})
   delete s.source
  }
  change(s)
  assert.equal(saleQuote(s,sample.observedAt),undefined)
 })
}
test("Expired observations never become fresh",()=>{
 const s=structure(q)
 assert.equal(saleQuote(s,now+900000),undefined)
 assert.equal(saleQuote(s,now+172800000,true),undefined)
})
test("Stop if the source asks for verification",()=>assert.equal(blocked("Please verify you are human"),true))

import {merge} from "./publish.mjs"
test("Refresh supersedes a cheaper prior price and does not relabel old checks",()=>{
 const original=structure(q)
 const latest={...original,price:q.price+1,...original.base!==undefined?{base:original.base+1}:{},observedAt:now+100}
 const result=merge([latest],[q],new Set(),now+100)
 assert.equal(result.length,1)
 assert.equal(result[0].price,q.price+1)
 assert.equal(result[0].observedAt,now+100)
 assert.throws(()=>merge([], [q],new Set(),now+100))
})
