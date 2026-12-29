import assert from "node:assert/strict"
import {test} from "node:test"
import "../times.js"
import "../calendar.js"
import "../tokyo.js"

const T=globalThis.hanedaTokyo,H=globalThis.hanedaTimes,C=globalThis.hanedaCalendar
const today="2026-12-30"
const d="2027-02-27"
const whole=(...dates)=>({events:dates.map(T.fullDay),buffer:true})
const concert=(start,end,buffer=true)=>({events:[{date:d,start,end}],buffer})
const clocks=["","","",""]
const legs=[
  {date:"2027-02-25",dep:"19:55",arrive:"2027-02-26",arr:"00:45"},
  {date:"2027-03-01",dep:"06:35",arrive:"2027-03-01",arr:"10:50"}
]
const go=(date,dep,arrive,arr)=>[{date,dep,arrive,arr},legs[1]]
const home=(date,dep)=>[legs[0],{date,dep,arrive:date,arr:"10:50"}]
const options=(visit,extra={})=>T.candidates({today,time:T.limits(visit),...extra})

test("Separate days stay separate. Either drag direction adds a range and a tap removes one day",()=>{
  const a="2027-02-24",b="2027-02-25",gap="2027-02-26"
  assert.deepEqual(C.changeDays([d],a,b),[a,b,d])
  assert.deepEqual(C.changeDays([d],b,a),[a,b,d])
  assert.deepEqual(C.changeDays([a,b,gap,d],gap),[a,b,d])
  assert.deepEqual(C.changeDays([b,d],a,d),[a,b,gap,d])
  assert.deepEqual(C.changeDays([],"2028-02-28","2028-03-01"),["2028-02-28","2028-02-29","2028-03-01"])
})

test("A full day covers midnight to midnight in Tokyo, with optional airport time",()=>{
  const visit=whole(d)
  assert.deepEqual(T.limits(visit),{arriveBy:"2027-02-26T22:30",leaveFrom:"2027-02-28T03:00",clocks})
  assert.deepEqual(T.limits({...visit,buffer:false}),{arriveBy:d+"T00:00",leaveFrom:"2027-02-28T00:00",clocks})
  assert.ok(T.covers(legs,visit))
  assert.ok(!T.covers(go("2027-02-26","19:55",d,"00:45"),visit))
  assert.ok(T.covers(go("2027-02-26","17:40","2027-02-26","22:30"),visit))
  assert.ok(!T.covers(home("2027-02-28","02:59"),visit))
  assert.ok(T.covers(home("2027-02-28","03:00"),visit))
  assert.ok(!T.covers(home(d,"23:55"),{...visit,buffer:false}))
})

test("One evening allows same-day arrivals and a late departure even if it lands next day",()=>{
  const visit=concert("19:30","22:30")
  assert.deepEqual(T.limits(visit),{arriveBy:d+"T18:00",leaveFrom:"2027-02-28T01:30",clocks})
  assert.ok(T.covers(go("2027-02-26","19:55",d,"00:45"),visit))
  assert.ok(T.covers(go(d,"13:15",d,"18:00"),visit))
  assert.ok(!T.covers(go(d,"13:16",d,"18:01"),visit))
  assert.ok(!T.covers(home("2027-02-28","01:29"),visit))
  const overnight=concert("19:30","01:15")
  assert.equal(T.limits(overnight).leaveFrom,"2027-02-28T04:15")
  assert.ok(!T.covers(home("2027-02-28","01:55"),overnight))
  assert.ok(T.covers(home("2027-02-28","06:35"),overnight))
  const late=[legs[0],{date:d,dep:"23:55",arrive:"2027-02-28",arr:"04:10"}]
  assert.ok(T.covers(late,concert("12:00","20:55")))
  assert.ok(!T.covers(late,concert("12:00","20:56")))
})

test("All selected dates must fit, including an overlapping event finishing the next day",()=>{
  const visit=whole(d,"2027-02-24","2027-02-25")
  const limits=T.limits(visit)
  assert.deepEqual(limits,{arriveBy:"2027-02-23T22:30",leaveFrom:"2027-02-28T03:00",clocks})
  assert.equal(JSON.stringify(limits).includes("2027-02-25"),false)
  assert.equal(T.covers(legs,visit),false)
  assert.ok(T.covers(go("2027-02-22","19:55","2027-02-23","00:45"),visit))
  assert.ok(!T.covers(go("2027-02-23","19:55","2027-02-24","00:45"),visit))
  const spill={buffer:false,events:[{date:"2027-02-26",start:"23:00",end:"05:20"},{date:d,start:"01:00",end:"04:30"}]}
  assert.equal(T.limits(spill).leaveFrom,d+"T05:20")
})

test("Exact clock constraints remain independent of event times",()=>{
  const v=whole(d),hours=["19:00-23:59","23:50-06:00","06:00-12:00",""]
  assert.ok(T.covers(legs,v,hours))
  assert.ok(!T.covers(legs,v,["20:00-23:59","","",""]))
  assert.ok(!T.covers(legs,v,["","","","00:00-07:30"]))
  assert.throws(()=>T.limits(v,["24:00-23:59","","",""]))
  assert.deepEqual(T.limits(v,hours).clocks,hours)
})

test("Reject impossible dates or partial selections instead of silently shifting the event",()=>{
  assert.ok(!T.validDay("2027-02-29"))
  assert.ok(T.validDay("2028-02-29"))
  assert.equal(T.limits(whole("2028-02-29")).leaveFrom,"2028-03-01T03:00")
  assert.equal(T.limits(whole("2027-01-01")).arriveBy,"2026-12-31T22:30")
  for(const x of [null,whole(),whole("2027-02-29"),whole("2027-2-27"),whole(d,d),concert("24:00","09:00"),
     concert("01:03","02:60"),concert("08:00",""),{...whole(d),buffer:0}]){
    assert.equal(T.validVisit(x),false)
    assert.throws(()=>T.limits(x))
  }
})

test("Compare nearby date pairs on both sides. Only actual compatible seller receipts can lead",()=>{
  const visit=whole(d)
  const keys=options(visit)
  assert.equal(keys[0],"2027-02-26/2027-02-28")
  assert.ok(keys[1].split("/").every((s,i)=>s!==keys[0].split("/")[i]))
  const receipt={legs,type:"seller",price:1850}
  const other=go("2027-02-20","19:55","2027-02-21","00:45")
  const offers=[{legs:other,price:900,type:"market"},{legs:other,price:1000,type:"seller",previousFlight:true},
     {...receipt,legs:go("2027-02-26","19:55",d,"00:45"),price:1200},receipt]
  const order=options(visit,{offers})
  assert.equal(order[0],"2027-02-25/2027-03-01")
  assert.equal(order[1],keys[0])
  assert.equal(new Set(order).size,order.length)
  for(const date of order){
    assert.ok(H.eligible(date,today))
    assert.ok(H.validSearch(T.limits(visit),[date]))
  }
})

test("Candidate planning respects horizon, length, clock, work and public holiday limits",()=>{
  const multi=whole("2027-02-24","2027-02-25",d)
  assert.deepEqual(options(multi).slice(0,2),["2027-02-23/2027-02-28","2027-02-22/2027-03-01"])
  assert.deepEqual(options(multi,{filters:{leave:0}}),[])
  assert.deepEqual(options(multi,{filters:{maxDays:5}}),[])
  assert.deepEqual(options(multi,{filters:{publicHoliday:true}}),[])
  assert.ok(options(multi,{filters:{publicHoliday:true},holidays:["2027-02-25"]}).length)
  assert.deepEqual(options(whole("2026-12-31")),[])
  assert.deepEqual(options(whole("2027-02-01","2027-03-20")),[])
  assert.deepEqual(options(whole("2027-05-03")),[])
  assert.ok(options(whole("2027-05-02"),{filters:{leave:100}}).length)
  const v=whole(d)
  const time=T.limits(v,["20:00-23:59","","00:00-02:59",""])
  assert.ok(options(v,{time}).every(s=>s.slice(0,10)<"2027-02-26"&&s.slice(11)>"2027-02-28"))
  const office=options(v,{filters:{office:true}})
  assert.ok(office.length&&office.every(s=>s.slice(0,10)<"2027-02-26"))
  const pair="2027-02-25/2027-02-28"
  const possible=rules=>options(v,{filters:{leave:0},rules}).includes(pair)
  assert.ok(possible({allowWFH:true}))
  assert.ok(!possible({allowWFH:false}))
  assert.ok(!possible({allowWFH:true,busyWeeks:["2027-02-22"]}))
})
