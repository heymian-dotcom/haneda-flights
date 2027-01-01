import {test} from "node:test"
import assert from "node:assert/strict"
import {readBoard,checkBoard} from "./board.mjs"
import {holidays} from "./holidays.ts"
globalThis.window={haneda:{holidays:Object.keys(holidays)}}
await import("../planner.js")
const {initial,plan,rules,red}=window.workPlanner
const legs=[{date:"2027-03-03",arrive:"2027-03-04",dep:"19:55",arr:"00:45"},{date:"2027-03-09",arrive:"2027-03-09",dep:"06:35",arr:"10:50"}]
test("Only matched operating numbers may carry a comparison fare",()=>{
 const board=readBoard()
 if(!board.offers.length)return
 board.offers[0].legs[0].number="CX5628"
 assert.throws(()=>checkBoard(board))
})
test("HKT thresholds and WFH availability",()=>{
 assert.deepEqual(rules(initial),{ready:1275,cutoff:450})
 const p=plan({legs},initial)
 assert.equal(p.leave,4)
 assert.equal(p.wfh,1)
 assert.equal(p.days,7)
 assert.equal(plan({legs},{...initial,allowWFH:false}).leave,5)
 assert.equal(plan({legs},{...initial,busyWeeks:["2027-03-01"]}).leave,5)
 assert.equal(red(legs[0]),true)
 assert.equal(red(legs[1]),false)
})
test("Same week prioritises return and counts a red-eye arrival",()=>{
 const trip={legs:[legs[0],{date:"2027-03-05",arrive:"2027-03-05",dep:"01:55",arr:"06:10"}]}
 const p=plan(trip,{...initial,returnBuffer:240})
 assert.equal(p.firstKind,"leave")
 assert.equal(p.returnKind,"wfh")
 assert.equal(p.wfh,1)
 assert.equal(plan(trip,initial).returnKind,"office")
 const night=plan({legs:[legs[0],{date:"2027-03-05",arrive:"2027-03-06",dep:"23:55",arr:"04:15"}]},initial)
 assert.equal(night.days,4)
 assert.equal(night.returnKind,"weekend")
 assert.equal(night.inRed,true)
})
test("No in-flight work without full internet, never use intermediate days",()=>{
 const trip={legs, internet:["messages","messages"]}
 assert.equal(plan(trip,initial).wifiDays,0)
 trip.internet[1]="internet"
 const p=plan(trip,initial)
 assert.equal(p.wifiDays,1)
 assert.equal(p.withoutWifi,p.leave+1)
 assert.ok(p.rows.slice(1,-1).every(r=>r.kind!=="wfh"&&r.kind!=="wifi"))
})
test("Red days are named, grouped and cover every published holiday",()=>{
 const {redDays,holiday,isRed}=window.workPlanner
 for(const d of Object.keys(holidays).filter(d=>d>="2027"))assert.notEqual(holiday(d),"公眾假期",d)
 assert.deepEqual(redDays("2027-03-24","2027-04-05"),{named:[
  {from:"2027-03-26",to:"2027-03-29",name:"復活節"},{from:"2027-04-04",to:"2027-04-05",name:"清明節"}],sundays:[]})
 assert.deepEqual(redDays("2027-02-05","2027-02-14"),{named:[{from:"2027-02-06",to:"2027-02-09",name:"農曆新年"}],sundays:["2027-02-14"]})
 // A break cut by the trip still carries its name.
 assert.deepEqual(redDays("2027-03-29","2027-03-30").named,[{from:"2027-03-29",to:"2027-03-29",name:"復活節"}])
 assert.deepEqual(redDays("2027-03-28","2027-03-28"),{named:[],sundays:["2027-03-28"]})
 assert.deepEqual(redDays("2027-03-01","2027-03-05"),{named:[],sundays:[]})
 assert.equal(isRed("2027-03-07"),true)
 assert.equal(isRed("2027-03-06"),false)
})
