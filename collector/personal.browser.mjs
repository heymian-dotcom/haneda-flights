// Entirely local Playwright contract checks. No API credentials or genuine
// provider requests are required, and no volatile sample price is published.
import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {readFile} from "node:fs/promises"
import {fileURLToPath} from "node:url"
import {chromium} from "playwright-core"
import {localApp} from "./desktop.mjs"
import {plus,localDay} from "./segments.ts"
const date=n=>plus(localDay(Date.now()),n)
const origin="http://localhost"
const permitted=new Set(["index.html","redirect.js","style.css","favicon.svg","fuji.webp","app.js","tokyo.js","calendar.js","fares.js","schedule.js","live.js","planner.js","times.js","quota.js","vault.js","personal.js","fare-source.js","personal-api.js"])
const executablePath=process.env.CHROMIUM_PATH||["/usr/bin/chromium","/usr/bin/google-chrome"].find(existsSync)
const pair=date(21)+"/"+date(25),legs=pair.split("/").map((date,i)=>({
  date,arrive:date,op:"CX",number:i?"CX543":"CX542",dep:i?"10:10":"16:30",arr:i?"14:25":"21:15"
}))
const observedAt=Date.now()-1000000
const publicQuote={legs,observedAt,price:4300,base:3000,taxes:1300,carryOn:"unknown"}
const calendar=legs.map((l,i)=>({i,date:l.date,checked:Date.now()-120000,rows:[l]}))
const cssOrFile=name=>fileURLToPath(new URL("../"+name,import.meta.url))
const responses=i=>{
 const l=legs[i]
 return {type:"Round trip",price:i?4231:3900,...i?{booking_token:"issued"}:{departure_token:"choice"},
  flights:[{airline:"Cathay Pacific",travel_class:"Economy",flight_number:l.number,
   departure_airport:{id:i?"HND":"HKG",time:l.dep,date:l.date},arrival_airport:{id:i?"HKG":"HND",time:l.arr,date:l.arrive}}]}
}
test("Mobile private key, automatic fallback, manual searches, history and encrypted export and restore",async t=>{
 const browser=await chromium.launch({executablePath})
 t.after(()=>browser.close())
 const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:852},acceptDownloads:true})
 p.setDefaultTimeout(9000)
 const key=crypto.randomUUID(),password=crypto.randomUUID(),leaks=[],errors=[],personal=[],publicQueries=[]
 let publicOnline=false
 p.on("pageerror",e=>errors.push(e.name))
 p.on("console",msg=>{if([password,key].some(secret=>msg.text().includes(secret)))leaks.push("console")})
 await p.route(/^https?:/,async r=>{
    const req=r.request(),url=new URL(req.url()),name=url.pathname.slice(1),auth=req.headers().authorization
    if([key,password].some(s=>(req.url()+(req.postData()||"")).includes(s)))leaks.push("request")
    if(url.origin==="https://www.searchapi.io"){
      if(auth!=="Bearer "+key)leaks.push("auth")
      personal.push(url.pathname)
      if(name==="api/v1/me")return r.fulfill({json:{account:{remaining_searches:88},api_usage:{concurrency_limit:1}}})
      const i=Number(url.searchParams.has("departure_token"))
      return r.fulfill({json:{best_flights:[responses(i)],...i?{selected_flights:[responses(0)]}:{}}})
    }
    if(auth)leaks.push("wrong destination")
    if(url.origin===origin&&permitted.has(name)){
      if(name==="fares.js")return r.fulfill({contentType:"application/javascript",body:"window.haneda = "+JSON.stringify({quotes:[publicQuote],holidays:[]})+";\n"})
      if(name==="schedule.js")return r.fulfill({contentType:"application/javascript",body:"window.flightBoard = "+JSON.stringify({calendar,offers:[]})+";\n"})
      return r.fulfill({path:cssOrFile(name)})
    }
    if(url.pathname==="/recent")return r.fulfill({json:{dates:req.postDataJSON().dates,online:publicOnline,busy:false,rows:[]}})
    if(url.pathname==="/search"){
      publicQueries.push(req.postDataJSON().dates)
      if(publicOnline)return r.fulfill({json:{status:"done",id:crypto.randomUUID(),dates:[pair],started:Date.now()-5000,updated:Date.now(),
        rows:[{op:"CX",date:pair,phase:"verified",scheduleAt:Date.now()-10000,quote:{...publicQuote,observedAt:Date.now()}}]}})
      return r.fulfill({status:503,json:{error:"offline"}})
    }
    return r.abort()
 })
 await p.goto(origin+"/index.html")
 const click=sel=>p.locator(sel).first().click()
 const apiTab=async()=>{await click("#mine");await click('[data-tab="api"]')}
 const fresh=async()=>p.waitForFunction(()=>!document.querySelector("#refresh").disabled&&document.querySelector("#runText").innerText.includes("參考價"))
 await click(".star")
 await apiTab()
 await p.fill("#personalKey",key)
 await click("#rememberKey")
 await p.fill("#savePassword",password)
 await click("#apiForm button[type=submit]")
 await p.locator("#lockKey").waitFor()
 assert.equal(personal.length,1)
 await click("#changeMode")
 assert.equal(await p.innerText("#refresh"),"私人查四間")
 await click("#changeMode")
 assert.equal(await p.innerText("#refresh"),"即時查四間")
 assert.equal(personal.length,1)
 await click("#close")
 await click("#refresh")
 await fresh()
 assert.ok((await p.innerText("#proposals")).includes("4,231"))
 assert.ok((await p.innerText("#proposals")).includes("參考"))
 assert.ok(!(await p.innerText("#proposals")).includes("3,900"))
 assert.deepEqual(publicQueries,[[pair]])
 assert.equal(personal.filter(p=>p.endsWith("/search")).length,2)
 await click("#mine")
 await p.locator(".mineRows li").waitFor()
 assert.ok((await p.innerText(".mineRows")).includes("CX542"))
 await click('[data-tab="backup"]')
 await click("#includeKey")
 await p.fill("#backupPass",password)
 const [download]=await Promise.all([p.waitForEvent("download"),click('button[value="export"]')])
 const raw=await readFile(await download.path(),"utf8")
 assert.ok(![key,password,"CX542","api_key","busyWeeks"].some(x=>raw.includes(x)))
 const checkStorage=async()=>{
   const leaked=await p.evaluate(([key,password])=>[JSON.stringify(localStorage),JSON.stringify(sessionStorage),location.href].some(s=>s.includes(key)||s.includes(password)),[key,password])
   assert.equal(leaked,false)
 }
 await checkStorage()
 await p.reload()
 const spent=personal.length
 await apiTab()
 await p.locator("#unlockKey").waitFor()
 assert.equal(personal.length,spent)
 await p.fill("#unlockKey",password)
 await p.selectOption("#keyMode","first")
 await click("#apiForm button[type=submit]")
 await p.locator("#lockKey").waitFor()
 await click('[data-tab="history"]')
 await click("[data-repeat]")
 await fresh()
 assert.equal(publicQueries.length,1)
 assert.equal(personal.length,spent+4)
 await apiTab()
 p.on("dialog",d=>d.accept())
 await click("#forgetKey")
 await click('[data-tab="history"]')
 await click("#clearRecords")
 assert.equal(await p.locator(".mineRows").count(),0)
 await click('[data-tab="backup"]')
 await p.fill("#backupPass",password)
 await p.locator("#backupFile").setInputFiles({name:"haneda.json",mimeType:"application/json",buffer:Buffer.from(raw)})
 await p.locator(".mineRows").waitFor()
 assert.equal(await p.locator(".mineRows li").count(),1)
 await checkStorage()
 assert.deepEqual(leaks,[])
 assert.deepEqual(errors,[])
})

test("Desktop SerpApi stays local, refreshes missing timetables, and cannot be sent to SearchAPI on restore",async t=>{
 const key=crypto.randomUUID(),password=crypto.randomUUID(),leaks=[],errors=[],requests=[]
 const app=await localApp({port:0,fetchImpl:async url=>{
    const u=new URL(url)
    if(u.origin!=="https://serpapi.com"||u.searchParams.get("api_key")!==key)leaks.push("destination")
    requests.push(u.pathname)
    if(u.pathname==="/account.json")return Response.json({plan_searches_left:20})
    const i=Number(u.searchParams.has("departure_token"))
    return Response.json({best_flights:[responses(i)],...i?{selected_flights:[responses(0)]}:{}})
  }})
 t.after(()=>app.close())
 const browser=await chromium.launch({executablePath})
 t.after(()=>browser.close())
 const p=await browser.newPage({viewport:{width:320,height:750},acceptDownloads:true})
 p.setDefaultTimeout(10000)
 p.on("pageerror",e=>errors.push(e.name))
 let loads=0,isPublic=false
 await p.route(/^https?:/,async r=>{
   const req=r.request(),url=new URL(req.url()),name=url.pathname.slice(1),auth=req.headers().authorization
   if([key,password].some(s=>(req.url()+(req.postData()||"")).includes(s)))leaks.push("request")
   if(isPublic&&auth||auth&&!(url.origin===app.origin&&name==="check/serpapi"))leaks.push("authorization")
   if(name==="fares.js")return r.fulfill({contentType:"application/javascript",body:"window.haneda = "+JSON.stringify({quotes:[publicQuote],holidays:[]})+";\n"})
   if(name==="schedule.js")return r.fulfill({contentType:"application/javascript",body:"window.flightBoard = "+JSON.stringify({calendar:[],offers:[]})+";\n"})
   if(name==="check/calendar"){loads++;return r.fulfill({json:{calendar}})}
   if(isPublic&&url.origin===origin&&permitted.has(name))return r.fulfill({path:cssOrFile(name)})
   if(isPublic&&url.pathname==="/recent")return r.fulfill({json:{dates:req.postDataJSON().dates,online:false,busy:false,rows:[]}})
   if(!isPublic&&url.origin===app.origin&&name!=="check/search")return r.continue()
   leaks.push("unexpected location");return r.abort()
 })
 await p.goto(app.origin)
 const click=sel=>p.locator(sel).first().click()
 await click("#mine")
 await click('[data-tab="api"]')
 await p.selectOption("#apiProvider","serpapi")
 await p.selectOption("#keyMode","first")
 await p.fill("#personalKey",key)
 await click("#apiForm button[type=submit]")
 await p.locator("#lockKey").waitFor()
 await click("#close")
 await click("#refresh")
 await p.waitForFunction(()=>!document.querySelector("#refresh").disabled)
 assert.equal(loads,1)
 assert.ok((await p.innerText("#proposals")).includes("4,231"))
 assert.deepEqual(requests,["/account.json","/account.json","/search.json","/search.json"])
 await click("#mine")
 await click('[data-tab="backup"]')
 await click("#includeKey")
 await p.fill("#backupPass",password)
 const [download]=await Promise.all([p.waitForEvent("download"),click('button[value="export"]')])
 const buffer=await readFile(await download.path())
 assert.ok(!buffer.includes(key))
 isPublic=true
 await p.goto(origin+"/index.html")
 await click("#mine")
 await click('[data-tab="backup"]')
 p.on("dialog",d=>d.accept())
 await p.fill("#backupPass",password)
 await p.locator("#backupFile").setInputFiles({name:"backup.json",mimeType:"application/json",buffer})
 await p.locator(".mineRows").waitFor()
 assert.match(await p.innerText("#personalMessage"),/SerpApi/)
 assert.match(await p.innerText(".mineRows"),/CX542/)
 await click('[data-tab="api"]')
 assert.equal(await p.locator("#apiProvider,#lockKey").count(),0)
 assert.equal(await p.inputValue("#personalKey"),"")
 assert.deepEqual(leaks,[])
 assert.deepEqual(errors,[])
})
