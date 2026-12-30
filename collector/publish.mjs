import {compare,googleFlightsURL,localDay} from "./segments.ts"
import {readFileSync,writeFileSync,renameSync} from "node:fs"
import {saleQuote} from "./browser.ts"
import {holidays} from "./holidays.ts"

// Only publish fully matched offers. The latest observed price replaces an
// earlier price even when the previous fare was cheaper.
const file=new URL("../fares.js",import.meta.url)
export const previous=()=>JSON.parse(readFileSync(file,"utf8").replace(/^window\.haneda = /,"").replace(/;\s*$/,"")).quotes
export function merge(sales,archive,expired,now){
 const keyFor=q=>q.legs.map(l=>l.date+"-"+l.number).join("/")
 const today=localDay(now)
 const pairs=new Map()
 let accepted=false
 for(const old of archive){
   if(old.legs[0].date>today&&old.observedAt<=now&&now-old.observedAt<172800000&&!expired.has(old.legs.map(l=>l.date).join("/"))){
     pairs.set(keyFor(old),old)
   }
 }
 for(const sale of sales){
   const q=saleQuote(sale,now,true)
   if(!q)continue
   accepted=true
   const key=keyFor(q)
   const prev=pairs.get(key)
   if(!prev||q.observedAt>prev.observedAt)pairs.set(key,q)
 }
 if(!accepted)throw new Error("No verified quote. Keeping the existing file with its original timestamps.")
 return [...pairs.values()].sort((a,b)=>a.price-b.price)
}
export function publish(sales,now=Date.now(),expired=new Set()){
 const quotes=merge(sales,previous(),expired,now)
 const data={quotes,holidays:Object.keys(holidays)}
 const tmp=new URL("../fares.js.tmp",import.meta.url)
 writeFileSync(tmp,"window.haneda = "+JSON.stringify(data,null,2)+";\n")
 renameSync(tmp,file)
 return quotes
}

// Show only the latest checked departure for a carrier and trip on the
// public board. Keep other dated flights for saved links and history.
export function latestByCarrier(quotes){
 const key=q=>q.legs[0].op+"/"+q.legs.map(l=>l.date).join("/")
 const times=new Map()
 for(const q of quotes)times.set(key(q),Math.max(q.observedAt,times.get(key(q))||0))
 return quotes.filter(q=>q.observedAt===times.get(key(q)))
}
export function summary(quotes){
 const path=new URL("../README.md",import.meta.url)
 const md=readFileSync(path,"utf8")
 const header="<!-- board -->",end="<!-- end board -->"
 if(!md.includes(header)||!md.includes(end))throw Error("Missing public board markers")
 const time=t=>new Date(t+28800000).toISOString().slice(0,16).replace("T"," ")
 const leg=l=>l.number+"　"+l.dep+"–"+l.arr+(l.date===l.arrive?"":" +1")
 const rows=latestByCarrier(quotes).map(q=>{
   const [a,b]=q.legs
   const source=q.source==="google"?"Google Flights":"TeaFlight"
   const link=q.source==="google"?googleFlightsURL(a.date,b.date,a.op):compare(a.date,b.date)
   return "| ["+a.date+" 至 "+b.date+"]("+link+") | "+leg(a)+" | "+leg(b)+" | **HK$"+q.price.toLocaleString("en-HK")+"** | "+source+" · "+time(q.observedAt)+" |"
 })
 const table=[
  "### 香港 ⇄ 東京羽田 · 已查報價",
  "",
  "以下為查價當刻嘅紀錄。按日期可到 Google Flights 或 Skyscanner 再查，價格及餘位隨時會變。起降為當地時間，+1 即翌日。",
  "",
  "| 出發及回程日期 | 去程 HKG → HND | 回程 HND → HKG | 來回連稅 | 來源及查價時間（香港） |",
  "| --- | --- | --- | ---: | --- |",
  ...rows
 ].join("\n")
 writeFileSync(path,md.split(header)[0]+header+"\n"+table+"\n"+end+md.split(end)[1])
}
