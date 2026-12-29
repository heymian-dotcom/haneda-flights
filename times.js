"use strict";
// Shared by the public comparison page and both browser search lanes.
// The four ranges are HKG departure, HND arrival, HND departure and HKG
// arrival. Each is interpreted on its own airport clock, endpoints included.
globalThis.hanedaTimes=(()=>{
  const clock=s=>typeof s==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
  const slots=r=>Array.isArray(r)&&r.length===4&&r.every(s=>
    s===""||typeof s==="string"&&s.length===11&&s[5]==="-"&&s.split("-").every(clock));
  const valid=r=>slots(r)&&r.some(Boolean);
  const stamp=t=>typeof t==="string"&&/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(t)&&clock(t.slice(11))&&
    Number.isFinite(Date.parse(t+"Z"))&&new Date(t+"Z").toISOString().slice(0,16)===t;
  // These two date-times are both on the Tokyo clock. No individual
  // event dates, descriptions or work details travel with a fare request.
  const stay=r=>!!r&&typeof r==="object"&&!Array.isArray(r)&&Object.keys(r).sort().join()==="arriveBy,clocks,leaveFrom"&&
    stamp(r.arriveBy)&&stamp(r.leaveFrom)&&r.arriveBy<=r.leaveFrom&&slots(r.clocks);
  function validSearch(r,dates){
    if(r===undefined)return true;
    if(!Array.isArray(dates)||!dates.length||dates.length>2)return false;
    if(valid(r))return dates.length===1;
    return stay(r)&&dates.every(key=>typeof key==="string"&&key.slice(0,10)<=r.arriveBy.slice(0,10)&&key.slice(11)>=r.leaveFrom.slice(0,10));
  }
  function pack(fields){
    if(!Array.isArray(fields)||fields.length!==8||fields.some(s=>s!==""&&!clock(s)))throw Error("time");
    const values=Array.from({length:4},(_,i)=>{
      const from=fields[i*2]||"00:00",to=fields[i*2+1]||"23:59";
      return from==="00:00"&&to==="23:59"?"":from+"-"+to;
    });
    return values.some(Boolean)?values:undefined;
  }
  function within(t,bounds){
    if(!clock(t))return false;
    if(!bounds)return true;
    const [from,to]=bounds.split("-");
    return from<=to?t>=from&&t<=to:t>=from||t<=to;
  }
  function legFits(l,i,r){
    if(r===undefined)return true;
    const hours=Array.isArray(r)?r:r.clocks;
    if(!within(l.dep,hours[i*2])||!within(l.arr,hours[i*2+1]))return false;
    if(Array.isArray(r))return true;
    const at=i?l.date+"T"+l.dep:l.arrive+"T"+l.arr;
    return stamp(at)&&(i?at>=r.leaveFrom:at<=r.arriveBy);
  }
  // Apply the constraint to the fare list before selecting the cheapest
  // card. Recheck actual dated legs once the seller opens.
  function fits(times,r,d){
    if(r===undefined)return true;
    if(!Array.isArray(times)||times.length!==4)return false;
    if(valid(r))return times.every((t,i)=>within(t,r[i]));
    if(!stay(r)||!d||!stamp(d.depart+"T00:00"))return false;
    const next=times[1]<times[0];
    const arrive=next?new Date(Date.parse(d.depart)+86400000).toISOString().slice(0,10):d.depart;
    return legFits({dep:times[0],arr:times[1],arrive},0,r)&&legFits({dep:times[2],arr:times[3],date:d.back},1,r);
  }
  const matches=(legs,r)=>r===undefined||(valid(r)||stay(r))&&Array.isArray(legs)&&legs.length===2&&legs.every((l,i)=>legFits(l,i,r));
  function eligible(key,today){
    if(typeof key!=="string"||!/^20\d\d-\d\d-\d\d\/20\d\d-\d\d-\d\d$/.test(key))return false;
    const [a,b]=key.split("/");
    if(![a,b].every(d=>Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d))return false;
    return a>today&&Date.parse(a)-Date.parse(today)<=90*86400000&&b>a&&Date.parse(b)-Date.parse(a)<=34*86400000;
  }
  return Object.freeze({valid,stay,validSearch,pack,within,legFits,fits,matches,eligible});
})();
