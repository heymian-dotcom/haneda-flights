import {readFileSync,writeFileSync} from "node:fs"
import {makeLeg,isPair} from "./browser.ts"
import {sameLeg,validDate,localDay} from "./segments.ts"
import {checkLog} from "./maintenance.mjs"
const file=new URL("../schedule.js",import.meta.url)
const expected=(item,keys)=>item&&Object.keys(item).sort().join(",")===keys.split(" ").sort().join(",")
const guard=ok=>{if(!ok)throw Error("Unexpected calendar or reference price")}
const time=n=>Number.isSafeInteger(n)&&n>0&&n<=Date.now()+60000
const leg=(l,i,date)=>{
 guard(expected(l,"op number date arrive dep arr")&&l.date===date&&Object.values(l).every(v=>typeof v==="string"))
 const v=makeLeg({depart:date,back:date},i,l.number,l.op,l.dep,l.arr)
 guard(v&&sameLeg(v,l))
}
export function checkBoard(data){
 guard((expected(data,"calendar offers")||expected(data,"calendar offers log"))&&Array.isArray(data.calendar)&&Array.isArray(data.offers))
 if(data.log!==undefined)checkLog(data.log)
 guard(data.calendar.length<=260&&data.offers.length<=200&&new Set(data.calendar.map(x=>x.i+x.date)).size===data.calendar.length)
 for(const x of data.calendar){
   guard(expected(x,"i date checked rows")&&[0,1].includes(x.i)&&validDate(x.date)&&time(x.checked)&&Array.isArray(x.rows)&&x.rows.length&&x.rows.length<=40)
   x.rows.forEach(l=>leg(l,x.i,x.date))
 }
 for(const q of data.offers){
   guard(expected(q,"legs price observedAt")&&time(q.observedAt)&&Number.isFinite(q.price)&&q.price>0&&q.price<200000)
   guard(q.legs.length===2&&q.legs[0].op===q.legs[1].op&&isPair({depart:q.legs[0].date,back:q.legs[1].date},localDay(q.observedAt)))
   q.legs.forEach((l,i)=>{
     leg(l,i,l.date)
     guard(data.calendar.find(x=>x.i===i&&x.date===l.date)?.rows.filter(y=>sameLeg(y,l)).length===1)
   })
 }
 return data
}
const format=(data,indent)=>"window.flightBoard = "+JSON.stringify(data,null,indent)+";\n"
export function readBoard(){
 const source=readFileSync(file,"utf8")
 const result=JSON.parse(source.slice("window.flightBoard = ".length,-2))
 guard(format(result)===source||format(result,2)===source)
 return checkBoard(result)
}
export function combine(board,calendar,offer){
 const now=Date.now()
 for(const row of calendar){
   const current=board.calendar.find(x=>x.i===row.i&&x.date===row.date)
   if(current?.checked>=row.checked)continue
   board.calendar=board.calendar.filter(x=>x.i!==row.i||x.date!==row.date)
   board.calendar.push(row)
 }
 board.calendar=board.calendar.filter(x=>now-x.checked<14*86400000&&x.date>localDay(now))
 if(offer)board.offers.unshift(offer)
 const seen=new Set()
 board.offers=board.offers.filter(q=>{
   const key=q.legs.map(l=>l.date+l.number).join("/")
   if(seen.has(key)||now-q.observedAt>=172800000||q.legs.some((l,i)=>!board.calendar.find(x=>x.i===i&&x.date===l.date)?.rows.some(y=>sameLeg(y,l))))return false
   seen.add(key)
   return true
 })
 return checkBoard(board)
}
export const saveBoard=board=>writeFileSync(file,format(checkBoard(board)))
