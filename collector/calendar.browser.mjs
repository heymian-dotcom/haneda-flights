// Optional end-to-end regression. Loads the app from disk in a temporary
// browser context and intercepts every HTTP request. No fare search is sent.
import assert from "node:assert/strict"
import {test} from "node:test"
import {existsSync} from "node:fs"
import {fileURLToPath} from "node:url"
import {chromium} from "playwright-core"

const executablePath=process.env.CHROMIUM_PATH||["/usr/bin/chromium","/usr/bin/google-chrome"].find(existsSync)
const hk=new Date(Date.now()+8*3600000)
const when=n=>new Date(Date.UTC(hk.getUTCFullYear(),hk.getUTCMonth()+2,n)).toISOString().slice(0,10)
const a=when(-2),b=when(2) // Four nights across next month's boundary.
const center=async locator=>{
  const r=await locator.boundingBox()
  return {x:r.x+r.width/2,y:r.y+r.height/2}
}
for(const mobile of [true,false])test("Calendar and time ranges on "+(mobile?"touch":"desktop"),async t=>{
  const browser=await chromium.launch({executablePath})
  t.after(()=>browser.close())
  const p=await browser.newPage({hasTouch:mobile,isMobile:mobile,viewport:{width:mobile?390:1280,height:850}})
  p.setDefaultTimeout(8000)
  const requests=[],errors=[]
  p.on("pageerror",e=>errors.push(e.message))
  const origin="http://localhost"
  const assets=new Set(["index.html","redirect.js","style.css","favicon.svg","mark.svg","icon.png","cover.png","app.js","tokyo.js","calendar.js","fares.js","schedule.js","live.js","fare-source.js","vault.js","personal-api.js","personal.js","planner.js","times.js","quota.js"])
  await p.route(/^https?:/,r=>{
    const url=new URL(r.request().url()),name=url.pathname.slice(1)
    if(url.origin===origin&&assets.has(name))return r.fulfill({path:fileURLToPath(new URL("../"+name,import.meta.url))})
    if(url.pathname==="/search")requests.push(r.request().postDataJSON())
    return r.abort()
  })
  await p.goto(origin+"/index.html")
  const el=s=>p.locator(s),day=d=>el('[data-day="'+d+'"]')
  const press=locator=>mobile?locator.tap():locator.click()
  const read=()=>Promise.all(["#departDay","#returnDay"].map(s=>el(s).inputValue()))
  assert.ok(await el("#tripForm").isHidden())
  // Recommendations lead the page, and the first price shows without scrolling.
  assert.ok(await el("#proposals").evaluate(n=>!!(n.compareDocumentPosition(document.getElementById("openTrip"))&Node.DOCUMENT_POSITION_FOLLOWING)))
  const firstPrice=await el(".dealPrice").first().boundingBox()
  assert.ok(firstPrice.y+firstPrice.height<(mobile?420:600))
  await press(el("#openTrip"))
  await el(".day").first().waitFor()
  // Both ends must be on screen. Which months open first follows the fares.
  const shown=async()=>await el('.day:not(.adjacent)[data-day="'+a+'"]').count()&&await day(b).count()
  for(let i=0;i<4&&!await shown();i++){
    const first=await el(".day:not(.adjacent)").first().getAttribute("data-day")
    await press(el(first>a?"#prevMonth":"#nextMonth"))
  }
  const cdp=await p.context().newCDPSession(p)
  const touch=(type,point)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:point?[point]:[]})
  async function drag(start,end,preview){
    if(mobile)await touch("touchStart",start)
    else{await p.mouse.move(start.x,start.y);await p.mouse.down()}
    for(let i=1;i<=6;i++){
      const x=start.x+(end.x-start.x)*i/6,y=start.y+(end.y-start.y)*i/6
      if(mobile)await touch("touchMove",{x,y})
      else await p.mouse.move(x,y)
    }
    if(preview)await preview()
    if(mobile)await touch("touchEnd")
    else await p.mouse.up()
  }
  await drag(await center(day(a)),await center(day(b)),async()=>assert.equal(await el(".inRange").count(),5))
  // A fast drag must not suppress the next tap.
  await press(el("#clockControl summary"))
  await el(".timeRail").first().waitFor()
  assert.deepEqual(await read(),[a,b])
  const rail=el(".timeRail").first()
  await rail.scrollIntoViewIfNeeded()
  const rect=await rail.boundingBox()
  const pt=hour=>({x:rect.x+rect.width*hour/24,y:rect.y+rect.height/2})
  await drag(pt(18),pt(22.5))
  assert.equal(await el("#clock0Start").inputValue(),"18:00")
  assert.equal(await el("#clock0End").inputValue(),"22:30")
  await press(el("#beforeWork"))
  await press(el("#clockControl summary"))
  await press(day(a))
  assert.ok(await el("#tripGo").isDisabled())
  await press(day(b))
  assert.deepEqual(await read(),[a,b])
  assert.equal(requests.length,0)
  const sent=p.waitForRequest(r=>r.url().endsWith("/search"))
  await press(el("#tripGo"))
  await sent
  await p.waitForFunction(()=>!document.getElementById("refresh").disabled)
  assert.deepEqual(requests,[{dates:[a+"/"+b],time:["18:00-22:30","","","00:00-07:30"]}])
  assert.deepEqual(errors,[])

  // Switch modes without changing exact dates. A drag and a separate
  // tap must keep the gap and work across a month boundary on a phone.
  await press(el("#openTrip"))
  await press(el("#clockControl summary"))
  await press(el("#resetTimes"))
  await press(el("#clockControl summary"))
  await press(el("#visitMode"))
  assert.ok(await el(".rangeSummary").isHidden())
  assert.ok(await el("#tripGo").isDisabled())
  await el("#months").scrollIntoViewIfNeeded()
  await drag(await center(day(a)),await center(day(when(-1))),async()=>assert.equal(await el(".mustDay").count(),2))
  await press(day(b))
  if(mobile)assert.equal(await day(b).innerText(),Number(b.slice(5,7))+"/2")
  const marked=()=>el(".mustDay").evaluateAll(cells=>cells.map(c=>c.dataset.day))
  assert.deepEqual(await marked(),[a,when(-1),b])
  assert.equal(await day(when(0)).getAttribute("aria-pressed"),"false")
  await press(el('[data-remove="'+when(-1)+'"]'))
  assert.deepEqual(await marked(),[a,b])
  await day(when(-1)).press("Enter")
  assert.deepEqual(await marked(),[a,when(-1),b])
  await press(el("#fixedMode"))
  assert.deepEqual(await read(),[a,b])
  await press(el("#visitMode"))
  assert.deepEqual(await marked(),[a,when(-1),b])
  await press(el("#visitHours summary"))
  const start=el('[data-event="'+b+'"] [data-hour="start"]')
  const end=el('[data-event="'+b+'"] [data-hour="end"]')
  await start.fill("19:30")
  await end.fill("01:15")
  assert.match(await el("#airportLimits").innerText(),/04:15/)
  await press(el("#visitBuffer"))
  assert.match(await el("#airportLimits").innerText(),/01:15/)
  await press(el("#visitBuffer"))
  await press(el("#visitHours summary"))
  assert.equal(requests.length,1)
  const query=async button=>{
    const search=p.waitForRequest(r=>r.url().endsWith("/search"))
    await press(el(button))
    await search
    await p.waitForFunction(()=>!document.getElementById("refresh").disabled)
    return requests.at(-1)
  }
  const body=await query("#tripGo")
  assert.deepEqual(Object.keys(body).sort(),["dates","time"])
  assert.deepEqual(body.time,{arriveBy:when(-3)+"T22:30",leaveFrom:when(3)+"T04:15",clocks:["","","",""]})
  assert.equal(body.dates.length,2)
  assert.ok(body.dates.every(s=>s.slice(0,10)<=when(-3)&&s.slice(11)>=when(3)))
  assert.ok(await el("#tripForm").isHidden())
  assert.match(await el("#tripSelection").innerText(),/必須喺東京/)
  assert.match(await el("#visitCoverage").innerText(),/04:15/)
  const more=await query("#visitMore")
  assert.deepEqual(more.time,body.time)
  assert.ok(more.dates.every(s=>!body.dates.includes(s)))
  await press(el("#filters"))
  assert.match(await el("#filterForm").innerText(),/必須喺東京/)
  await press(el("#filterTrip"))
  assert.equal(await end.inputValue(),"01:15")
  // A low previously seen on the second page should move into the
  // first live request on the next run. A receipt alone is not a
  // successful new check. The live request is still intercepted.
  const promoted=more.dates[0],reads=[]
  await p.route("**/recent",r=>{
    const {dates,time}=r.request().postDataJSON()
    reads.push(...dates)
    const [depart,back]=promoted.split("/")
    const now=Date.now()
    const quote={base:230,taxes:970,price:1200,carryOn:0,observedAt:now-2000,legs:[
      {op:"CX",number:"CX548",date:depart,arrive:depart,dep:"08:55",arr:"13:45"},
      {op:"CX",number:"CX543",date:back,arrive:back,dep:"10:10",arr:"14:25"}
    ]}
    const rows=dates.includes(promoted)?[{date:promoted,op:"CX",started:now-60000,scheduleAt:now-3000,quote,phase:"verified"}]:[]
    return r.fulfill({headers:{"access-control-allow-origin":"*"},json:{dates,time,rows,online:true}})
  })
  const improved=await query("#tripGo")
  assert.deepEqual(new Set(reads),new Set([...body.dates,...more.dates]))
  assert.ok(improved.dates.includes(promoted))
  assert.equal(improved.dates.length,2)
  assert.deepEqual(improved.time,body.time)
  assert.match(await el("#runText").innerText(),/手動查價暫未開通/)
  await press(el("#openTrip"))
  await press(el("#visitHours summary"))
  await press(el("#allDay"))
  assert.equal(await end.inputValue(),"23:59")
  await press(el("#clearRange"))
  assert.deepEqual(await marked(),[])
  assert.ok(await el("#tripGo").isDisabled())
  await press(el("#autoDates"))
  assert.ok(await el("#visitSearch").isHidden())
  assert.ok(await el("#tripSelection").isHidden())
  await press(el("#openTrip"))
  assert.equal(await el("#fixedMode").getAttribute("aria-pressed"),"true")
  assert.deepEqual(errors,[])
})
