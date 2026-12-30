import {cleanNumber,leg} from "./operator.ts"
export type Dates = {depart:string,back:string}
export type Segment = {date:string,arrive:string,op:string,number:string,dep:string,arr:string}
const DAY=86400000
const minute=(t:string)=>Number(t.slice(0,2))*60+Number(t.slice(3))
export const localDay=(t:number)=>new Date(t+8*3600000).toISOString().slice(0,10)
export const plus=(date:string,n:number)=>new Date(Date.parse(date)+n*DAY).toISOString().slice(0,10)
export function compare(depart:string,back:string){
 return "https://www.skyscanner.com.hk/transport/flights/hkg/hnd/"+depart.replaceAll("-","")+"/"+back.replaceAll("-","")+"?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1"
}
function varint(n:number):number[]{
 const out:number[]=[]
 let v=n>>>0
 while(v>127){out.push((v&0x7f)|0x80);v>>>=7}
 out.push(v)
 return out
}
const pbVarint=(field:number,val:number)=>[...varint((field<<3)|0),...varint(val)]
const pbBytes=(field:number,data:number[])=>[...varint((field<<3)|2),...varint(data.length),...data]
const pbStr=(field:number,s:string)=>pbBytes(field,Array.from(new TextEncoder().encode(s)))
const b64url=(bytes:number[])=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")
export function googleFlightsURL(depart:string,back:string,op?:string){
 const leg=(date:string,from:string,to:string)=>[
  ...pbStr(2,date),
  ...pbVarint(5,0),
  ...(op&&/^[A-Z0-9]{2}$/.test(op)?pbStr(6,op):[]),
  ...pbBytes(13,[...pbVarint(1,1),...pbStr(2,from)]),
  ...pbBytes(14,[...pbVarint(1,1),...pbStr(2,to)])
 ]
 const tfs=b64url([
  ...pbVarint(1,28),
  ...pbVarint(2,2),
  ...pbBytes(3,leg(depart,"HKG","HND")),
  ...pbBytes(3,leg(back,"HND","HKG")),
  ...pbVarint(8,1),
  ...pbVarint(9,1),
  ...pbVarint(14,1),
  ...pbVarint(17,1),
  ...pbVarint(19,1)
 ])
 const tfu=b64url(pbBytes(2,[...pbVarint(1,2),...pbVarint(4,2),...pbVarint(5,19)]))
 return "https://www.google.com/travel/flights/search?tfs="+tfs+"&tfu="+tfu+"&curr=HKD&hl=zh-HK&gl=hk"
}
export function validDate(s:string){
 return typeof s==="string"&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&plus(s,0)===s
}
export const flightId=(s:unknown)=>typeof s==="string"&&/^[A-Z0-9]{2} ?\d{1,4}$/i.test(s)&&!/^.. ?0+$/.test(s)?cleanNumber(s):""
export const sameLeg=(x:Segment,y:Segment)=>x.number===y.number&&x.op===y.op&&x.date===y.date&&x.arrive===y.arrive&&x.dep===y.dep&&x.arr===y.arr
export type Point={id?:string,date?:string,time?:string}
export function segment(p:Dates,i:0|1,n:string,operator:string,start?:Point,end?:Point,duration?:number):Segment|undefined {
  const date=i?p.back:p.depart,number=flightId(n)
  if(!number||!operator||number.slice(0,2)!==operator||!validDate(date))return
  const pair:[string,string]=[number,number]
  const mapped=leg({numbers:pair},i).actual
  if((mapped&&mapped!==number)||leg({numbers:pair},i?0:1).actual)return
  if(!start||!end||start.id!==(i?"HND":"HKG")||end.id!==(i?"HKG":"HND")||start.date!==date)return
  const dep=start.time,arr=end.time,clock=/^(?:[01]\d|2[0-3]):[0-5]\d$/
  if(!dep||!arr||!clock.test(dep)||!clock.test(arr)||end.date!==plus(date,Number(arr<dep)))return
  const elapsed=minute(arr)-minute(dep)+(i?60:-60)+(arr<dep?1440:0)
  if(elapsed<150||elapsed>410||(duration!==undefined&&duration!==elapsed))return
  return {number,op:operator,date,arrive:end.date,dep,arr}
}
export const restricted=(v:unknown)=>/separate tickets|self[- ]transfer|split (ticket|booking)|codeshare|code.share|members? only|credit card only|excluding tax|tax(?:es)? (?:are )?not included|rewards only|cardholders? only|premium economy|business class|first class/i.test(String(v??""))
