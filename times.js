"use strict";
// Shared by the public comparison page and both browser search lanes.
// The four ranges are HKG departure, HND arrival, HND departure and HKG
// arrival. Each is interpreted on its own airport clock, endpoints included.
globalThis.hanedaTimes=(()=>{
  const clock=s=>typeof s==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
  const valid=r=>Array.isArray(r)&&r.length===4&&r.some(Boolean)&&r.every(s=>
    s===""||typeof s==="string"&&s.length===11&&s[5]==="-"&&s.split("-").every(clock));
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
  const fits=(times,r)=>r===undefined||valid(r)&&times.length===4&&times.every((t,i)=>within(t,r[i]));
  const matches=(legs,r)=>r===undefined||fits(legs.flatMap(l=>[l.dep,l.arr]),r);
  function eligible(key,today){
    if(typeof key!=="string"||!/^20\d\d-\d\d-\d\d\/20\d\d-\d\d-\d\d$/.test(key))return false;
    const [a,b]=key.split("/");
    if(![a,b].every(d=>Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d))return false;
    return a>today&&Date.parse(a)-Date.parse(today)<=90*86400000&&b>a&&Date.parse(b)-Date.parse(a)<=34*86400000;
  }
  return Object.freeze({valid,pack,within,fits,matches,eligible});
})();
