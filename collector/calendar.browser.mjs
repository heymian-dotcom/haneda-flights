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
  const assets=new Set(["index.html","style.css","favicon.svg","fuji.webp","app.js","calendar.js","fares.js","schedule.js","live.js","planner.js","times.js"])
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
  assert.ok(await el("#proposals").evaluate(n=>!!(n.compareDocumentPosition(document.getElementById("openTrip"))&Node.DOCUMENT_POSITION_FOLLOWING)))
  await press(el("#openTrip"))
  await el(".day").first().waitFor()
  for(let i=0;i<4&&!await el('.day:not(.adjacent)[data-day="'+a+'"]').count();i++){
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
})
