import assert from "node:assert/strict"
import {test} from "node:test"
import "../calendar.js"
import "../times.js"

const {limits,dragRange,tapRange,monthDays,quarter}=globalThis.hanedaCalendar
const today="2026-12-29",bounds=limits(today)

test("One gesture selects a round trip in either direction, even across months and years",()=>{
  for(const [a,b] of [["2027-02-24","2027-03-01"],["2026-12-31","2027-01-07"]]){
    assert.deepEqual(dragRange(a,b,bounds),[a,b])
    assert.deepEqual(dragRange(b,a,bounds),[a,b])
    assert.ok(globalThis.hanedaTimes.eligible(a+"/"+b,today))
  }
})

test("Tapping after a completed trip starts a new range, earlier dates restart it",()=>{
  let value=["2027-02-25","2027-03-01"]
  const tap=d=>value=tapRange(...value,d,bounds)
  assert.deepEqual(tap("2027-02-14"),["2027-02-14",""])
  assert.deepEqual(tap("2027-02-10"),["2027-02-10",""])
  assert.deepEqual(tap("2027-02-10"),["2027-02-10",""])
  assert.deepEqual(tap("2027-02-15"),["2027-02-10","2027-02-15"])
  assert.equal(tapRange("2027-01-01","","2027-02-05",bounds),null)
})

test("The picker and actual search agree on the Hong Kong day, departure horizon and last return",()=>{
  const date=i=>new Date(Date.parse(today)+i*86400000).toISOString().slice(0,10)
  for(const i of [-1,0,1,2,29,61,88,89,90,91,92]){
    for(const n of [1,2,3,11,33,34,35,36]){
      const a=date(i),b=date(i+n)
      const expected=globalThis.hanedaTimes.eligible(a+"/"+b,today)
      assert.equal(!!dragRange(a,b,bounds),expected)
      assert.equal(!!dragRange(b,a,bounds),expected)
    }
  }
  assert.equal(bounds.lastEnd,date(124))
})

test("Mobile spillover dates are consecutive, with both sides of a month in one grid",()=>{
  const days=monthDays("2027-02-01",true)
  assert.equal(days.length,42)
  assert.equal(days.at(0),"2027-01-31")
  assert.equal(days.at(-1),"2027-03-13")
  assert.equal(days.indexOf("2027-03-01")-days.indexOf("2027-02-25"),4)
  for(const first of ["2026-12-01","2027-01-01","2027-05-01","2028-02-01"]){
    const dates=monthDays(first,true)
    assert.equal(new Date(dates[0]).getUTCDay(),0)
    assert.ok(dates.slice(1).every((d,i)=>Date.parse(d)-Date.parse(dates[i])===86400000))
  }
})

test("Wide calendars have no duplicate travel dates, including leap days",()=>{
  const months=["2028-01-01","2028-02-01","2028-03-01"].flatMap(d=>monthDays(d,false)).filter(Boolean)
  assert.equal(months.length,91)
  assert.equal(new Set(months).size,91)
  assert.deepEqual(months.slice(58,61),["2028-02-28","2028-02-29","2028-03-01"])
})

test("Time axes snap to quarters, including WFH, office and airport cutoffs",()=>{
  assert.deepEqual([-.2,0,7.5,18,21.25,23.75,24,24.2].map(n=>quarter(n/24)),[0,0,450,1080,1275,1425,1439,1439])
})
