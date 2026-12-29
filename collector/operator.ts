export const carriers=[["UO","香港快運"],["CX","國泰航空"],["NH","全日空 ANA"],["JL","日本航空 JAL"],["HB","大灣區航空"],["GK","Jetstar Japan"],["JQ","Jetstar"],["HX","香港航空"]] as const
export const codes=["UO","CX","NH","JL","HB","HX","JQ","GK"] as const
export type Op=string
export function code(a:string):Op|""{
 const x=a.trim()
 if(/^(GK|Jetstar Japan|捷星日本)$/i.test(x))return "GK"
 if(/^(JQ|Jetstar|捷星航空)$/i.test(x))return "JQ"
 if(/^(HX|Hong Kong Airlines|香港航空)$/i.test(x))return "HX"
 if(/^(UO|HK Express|Hong Kong Express( Airways)?|香港快運(航空)?)$/i.test(x))return "UO"
 if(/^(CX|Cathay Pacific( Airways)?|國泰(航空)?)$/i.test(x))return "CX"
 if(/^(NH|ANA|All Nippon Airways|ANA \(All Nippon Airways\)|All Nippon Airways \(ANA\)|全日空(航空)?)$/i.test(x))return "NH"
 if(/^(JL|JAL|Japan Airlines( \(JAL\))?|日本航空(（JAL）)?)$/i.test(x))return "JL"
 if(/^(HB|Greater Bay Airlines|大灣區航空)$/i.test(x))return "HB"
 return /^[A-Z0-9]{2}$/.test(x)?x:""
}
export type RouteInfo={actualNumbers?:[string,string],evidence?:[string,string],operators?:[Op|"",Op|""],numbers?:[string,string],internet?:["internet"|"none"|"messages"|"unknown","internet"|"none"|"messages"|"unknown"]}
// Only verified HKG-HND examples. An explicit operated-by field takes priority.
// No inference from the number of digits, price, marketing carrier, or time.
const outbound:Record<string,string>={NH814:"NH814",NH860:"NH860",CX5622:"UO622",CX5624:"UO624",CX5628:"UO628",CX6320:"JL26",CX6329:"JL28",JL7030:"CX548",JL7032:"CX542"}
const inbound:Record<string,string>={NH813:"NH813",NH859:"NH859",CX5623:"UO623",CX5625:"UO625",CX5629:"UO629",CX6321:"JL29",CX6325:"JL27",JL7031:"CX543",JL7039:"CX549"}
export const cleanNumber=(s:string)=>s.toUpperCase().replace(/\s/g,"").replace(/^([A-Z0-9]{2})0+(?=\d)/,"$1")
export function leg(q:RouteInfo,i:0|1){
 const number=cleanNumber(q.numbers?.[i]||"")
 const map=i===0?outbound:inbound
 const match=map[number]||(Object.values(map).includes(number)?number:"")
 const operator=q.operators?.[i]||(match.slice(0,2) as Op|"")
 const explicit=cleanNumber(q.actualNumbers?.[i]||"")
 const actual=explicit&&operator&&explicit.startsWith(operator)?explicit:match.startsWith(operator)&&operator?match:""
 const service=q.internet?.[i]
 const wifi=operator==="UO"?"none":!operator?"unknown":service&&service!=="unknown"?service:"unknown"
 return {number,actual,operator,wifi}
}
