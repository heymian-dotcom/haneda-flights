import {writeFileSync,renameSync} from "node:fs"
import {saleQuote} from "./browser.ts"
import {holidays} from "./holidays.ts"

// Only publish fully matched offers. The latest observed price replaces an
// earlier price even when the previous fare was cheaper.
export function publish(sales,now=Date.now()){
 const pairs=new Map()
 for(const sale of sales){
   const q=saleQuote(sale,now,true)
   if(!q)continue
   const key=q.legs.map(l=>l.date).join("/")
   const prev=pairs.get(key)
   if(!prev||q.observedAt>prev.observedAt)pairs.set(key,q)
 }
 const quotes=[...pairs.values()].sort((a,b)=>a.price-b.price)
 if(!quotes.length)throw new Error("No verified quote. Keeping the existing file with its original timestamps.")
 const data={quotes,holidays:Object.keys(holidays)}
 const file=new URL("../fares.js",import.meta.url)
 const tmp=new URL("../fares.js.tmp",import.meta.url)
 writeFileSync(tmp,"window.haneda = "+JSON.stringify(data,null,2)+";\n")
 renameSync(tmp,file)
 return quotes
}

import {readFileSync} from "node:fs"
import {compare} from "./segments.ts"
export function summary(quotes){
 const path=new URL("../README.md",import.meta.url)
 const md=readFileSync(path,"utf8")
 const header="<!-- board -->",end="<!-- end board -->"
 if(!md.includes(header)||!md.includes(end))throw Error("Missing public board markers")
 const time=t=>new Date(t+28800000).toISOString().slice(0,16).replace("T"," ")
 const leg=l=>l.number+"　"+l.dep+"–"+l.arr+(l.date===l.arrive?"":" +1")
 const rows=quotes.map(q=>{
   const [a,b]=q.legs
   return "| ["+a.date+" 至 "+b.date+"]("+compare(a.date,b.date)+") | "+leg(a)+" | "+leg(b)+" | **HK$"+q.price.toLocaleString("en-HK")+"** | "+time(q.observedAt)+" |"
 })
 const table=[
  "### 香港 ⇄ 東京羽田 · 已查報價",
  "",
  "以下為查價當刻嘅紀錄。按日期可到 Skyscanner 再查，價格及餘位隨時會變。起降為當地時間，+1 即翌日。",
  "",
  "| 出發及回程日期 | 去程 HKG → HND | 回程 HND → HKG | 來回連稅 | 查價時間（香港） |",
  "| --- | --- | --- | ---: | --- |",
  ...rows
 ].join("\n")
 writeFileSync(path,md.split(header)[0]+header+"\n"+table+"\n"+end+md.split(end)[1])
}
