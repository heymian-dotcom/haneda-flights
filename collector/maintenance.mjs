// Deterministic selection for the existing daily check. The public list
// has no access to a visitor's private work rules, filters or saved dates.
import "../quota.js"
import {holidays} from "./holidays.ts"
import {localDay,plus} from "./segments.ts"
import {latestByCarrier} from "./publish.mjs"
import {isPair} from "./browser.ts"
const day=86400000
const routeKey=q=>q.legs.map(l=>l.date).join("/")
const days=key=>1+(Date.parse(key.slice(11))-Date.parse(key.slice(0,10)))/day
const valid=(date,when)=>typeof date==="string"&&date.length===21&&date[10]==="/"&&isPair({depart:date.slice(0,10),back:date.slice(11)},localDay(when))
const check=(condition)=>{if(!condition)throw Error("Invalid background check summary")}
const ops=["CX","UO","JL","NH"]
const labels=["verified","timeout","operator","tax","unmatched","expired","incomplete","notListed","challenge","paused","unavailable","skipped","window","time"]
const fields=(v,list)=>v&&Object.keys(v).sort().join()===list.split(" ").sort().join()
const time=n=>Number.isSafeInteger(n)&&n>0&&n<=Date.now()+60000
export function checkLog(x){
 check((fields(x,"began finished results history routes")||fields(x,"began finished results history routes quota")&&globalThis.hanedaQuota.valid(x.quota))&&time(x.began)&&time(x.finished)&&x.began<=x.finished&&x.finished-x.began<3600000)
 check(Array.isArray(x.results)&&x.results.length<=12&&Array.isArray(x.history)&&x.history.length<=140)
 check(Array.isArray(x.routes)&&x.routes.length<=400)
 for(const r of x.results){
   check((fields(r,"date status")||fields(r,"date status evening")&&r.evening===true)&&valid(r.date,x.began)&&fields(r.status,"CX UO JL NH")&&ops.every(op=>labels.includes(r.status[op])))
 }
 for(const r of x.history){
   check(fields(r,"date at count")&&time(r.at)&&valid(r.date,r.at)&&Number.isInteger(r.count)&&r.count>=0&&r.count<=4)
 }
 for(const r of x.routes){
   check(fields(r,"i number first")&&[0,1].includes(r.i)&&typeof r.number==="string"&&/^[A-Z0-9]{2}[1-9]\d{0,3}$/.test(r.number)&&(r.first===0||time(r.first)))
 }
 for(const array of [x.history,x.results,x.routes])check(new Set(array.map(v=>v.date??v.i+v.number)).size===array.length)
 return x
}
export function plan(archive,log,now=Date.now()){
 const today=localDay(now)
 const previous=latestByCarrier(archive).filter(q=>now>=q.observedAt&&now-q.observedAt<2*day&&valid(routeKey(q),now))
   .sort((a,b)=>a.price-b.price||b.observedAt-a.observedAt)
 const available=[...new Set(previous.map(routeKey))]
 const checked=new Map((log?.history||[]).map(x=>[x.date,x.at]))
 const hour=new Date(now+28800000).getUTCHours()
 const slot=hour<11?0:hour<17?1:2
 const seed=Math.floor((now+28800000)/day)*3+slot
 const range=(from=1,to=90)=>Array.from({length:to-from+1},(_,i)=>from+i)
 const byDays=(offset,nights)=>plus(today,offset)+"/"+plus(today,offset+nights)
 function rotating(nights,holiday=false){
   const dates=range().map(n=>byDays(1+(n+seed*17)%90,nights))
   const targets=holiday?dates.filter(key=>Object.keys(holidays).some(h=>h>=key.slice(0,10)&&h<=key.slice(11))):dates
   return targets.sort((a,b)=>(checked.get(a)||0)-(checked.get(b)||0))
 }
 const selected=[]
 const add=dates=>{
   const candidate=dates.find(d=>d&&valid(d,now)&&!selected.includes(d))
   if(candidate)selected.push(candidate)
 }
 // Cover the two strongest low-fare periods first. Keep a ten-day
 // alternative and a different long/holiday trip in the active rotation.
 add([...available,...rotating(4)])
 const lowest=previous[0]?.price
 const tied=[...new Set(previous.filter(q=>q.price===lowest).map(routeKey))]
 const ten=available.filter(d=>days(d)===10)
 add([...tied,...ten,...available,...rotating(9)])
 // Revisit an inexpensive ten-day trip, but also make room for a
 // new ten-day option once the last one has full recent coverage.
 const full=d=>log?.history.some(r=>r.date===d&&r.count===4&&now-r.at<12*3600000)
 if(!selected.some(d=>days(d)===10)){
   const rotate=slot===1&&full(ten[0])
   add(rotate?rotating(9):[...ten,...rotating(9)])
 }
 else add([...rotating(4+seed%3),...rotating(9)])
 add([...rotating(14+seed%3,true),...rotating(14+seed%3)])
 // One date pair must keep moving even when the lowest fares are stable.
 // Alternate between holiday deals and non-holiday calendar coverage.
 if(seed%2===1&&selected.length===4){
   const swap=rotating(14+seed%3).find(d=>!selected.includes(d))
   const old=selected[3]
   const hasHoliday=selected.slice(0,3).some(d=>Object.keys(holidays).some(h=>h>=d.slice(0,10)&&h<=d.slice(11)))
   if(swap&&(hasHoliday||checked.has(old)))selected[3]=swap
 }
 return selected
}
// Public default profile. Thursday after work to Monday before the
// commute can save a leave day even when a cheaper daytime ticket wins
// the all-day comparison. No personal schedule is sent to the service.
export const eveningHours=["18:00-23:59","","","00:00-07:30"]
export function eveningPair(archive,log,selected,now=Date.now()){
 const today=localDay(now)
 const current=archive.filter(q=>q.observedAt<=now&&now-q.observedAt<2*day&&valid(routeKey(q),now))
 const low=Math.min(...current.map(q=>q.price))
 const anchor=current.filter(q=>q.price===low).map(q=>q.legs[0].date).sort().at(-1)||today
 const unavailable=new Set([...selected,...current.map(routeKey)])
 const checked=new Map((log?.history||[]).map(r=>[r.date,r.at]))
 const possible=[]
 for(let i=1;i<=90;i++){
   const first=plus(today,i)
   if(new Date(first).getUTCDay()!==4)continue
   const date=first+"/"+plus(first,4)
   if(!unavailable.has(date))possible.push(date)
 }
 return possible.sort((a,b)=>(checked.get(a)||0)-(checked.get(b)||0)||
   Number(a.slice(0,10)<=anchor)-Number(b.slice(0,10)<=anchor)||a.localeCompare(b))[0]
}
export function summarize(board,initial,dates,rows,began,finished=Date.now(),evening,quota){
 const old=board.log||{}
 const results=dates.map(date=>({date,...date===evening?{evening:true}:{},status:Object.fromEntries(ops.map(op=>{
   const r=rows.find(x=>x.date===date&&x.op===op)
   return [op,r&&labels.includes(r.phase)?r.phase:"skipped","window","time"]
 }))}))
 // Only the observation time of an accepted price is shown as a fare
 // timestamp. An unsuccessful attempt belongs in the coverage log only.
 const history=new Map((old.history||[]).filter(r=>began-r.at<=14*day&&valid(r.date,began)).map(r=>[r.date,r]))
 for(const r of results){
   const states=Object.values(r.status)
   if(states.every(s=>s==="skipped"))continue
   history.set(r.date,{date:r.date,at:began,count:states.filter(s=>s==="verified").length})
 }
 const routes=new Map((old.routes||[]).map(r=>[r.i+r.number,r]))
 function include(days,baseline){
  for(const x of days)for(const l of x.rows){
    const key=x.i+l.number
    if(!routes.has(key))routes.set(key,{i:x.i,number:l.number,first:baseline?0:x.checked})
  }
 }
 include(initial,true)
 include(board.calendar,false)
 board.log=checkLog({began,finished,results,history:[...history.values()].sort((a,b)=>b.at-a.at).slice(0,140),routes:[...routes.values()],
   ...quota||old.quota?{quota:quota||old.quota}:{}})
 return board.log
}
