"use strict";
// Browser only. No key, provider response, booking token or account identifier
// is ever submitted to the public queue, local history or the share link.
globalThis.hanedaPersonalAPI=(()=>{
  const source=globalThis.hanedaSource, origin="https://www.searchapi.io";
  const labels={
    UO:/^(?:UO|HK Express|Hong Kong Express(?: Airways)?|香港快運(?:航空)?)$/i,
    CX:/^(?:CX|Cathay Pacific(?: Airways)?|國泰(?:航空)?)$/i,
    JL:/^(?:JL|JAL|Japan Airlines(?: \(JAL\))?|日本航空)$/i,
    NH:/^(?:NH|ANA|All Nippon Airways|ANA \(All Nippon Airways\)|All Nippon Airways \(ANA\)|全日空(?:航空)?)$/i
  };
  const code=s=>Object.keys(labels).find(k=>labels[k].test(String(s).trim()))||"";
  const restricted=text=>/separate tickets|self[- ]transfer|split (ticket|booking)|code.?share|members? only|credit card only|excluding tax|tax(?:es)? (?:are )?not included|rewards only|cardholders? only|premium economy|business class|first class/i.test(text);
  const error=code=>Object.assign(Error(code),{code});
  const validKey=s=>typeof s==="string"&&/^[a-zA-Z0-9._~+\/=:-]{8,512}$/.test(s);
  const age=86400000;
  const limit=(n,m)=>Number.isSafeInteger(n)&&n>=0?Math.min(n,m):m;
  async function fetchData(key,url,signal,fetchImpl=fetch,serpRequest){
    if(!validKey(key))throw error("auth");
    if(serpRequest){
      if(!window.liveFares.local||location.hostname!=="127.0.0.1")throw error("desktop");
      url=new URL("/check/serpapi",location.origin);
    }else if(url.origin!==origin||!["/api/v1/me","/api/v1/search"].includes(url.pathname))throw error("scope");
    const control=new AbortController(),end=()=>control.abort();
    if(signal?.aborted)throw error("cancelled");
    signal?.addEventListener("abort",end,{once:true});
    const stop=setTimeout(end,serpRequest?50000:url.pathname==="/api/v1/me"?9500:30000);
    try{
      const res=await fetchImpl(url.href,{headers:{Authorization:"Bearer "+key},credentials:"omit",
        ...serpRequest?{method:"POST",body:JSON.stringify(serpRequest)}:{},
        redirect:"error",cache:"no-store",referrerPolicy:"no-referrer",signal:control.signal});
      if([401,403].includes(res.status))throw error("auth");
      if([402,429].includes(res.status))throw error("quota");
      if(!res.ok)throw error("unavailable");
      if(Number(res.headers?.get("content-length"))>3000000)throw error("invalid");
      const data=await res.json();
      if(!data||typeof data!=="object"||data.error)throw error("invalid");
      return data;
    }catch(e){
      if(signal?.aborted)throw error("cancelled");
      throw error(["auth","quota","invalid"].includes(e.code)?e.code:control.signal.aborted?"timeout":"unavailable");
    }finally{
      clearTimeout(stop);
      signal?.removeEventListener("abort",end);
    }
  }
  async function quota(key,signal,fetchImpl,provider="searchapi"){
    if(!["searchapi","serpapi"].includes(provider))throw error("scope");
    const data=await fetchData(key,new URL("/api/v1/me",origin),signal,fetchImpl,provider==="serpapi"?{account:true}:null);
    const left=data.account?.remaining_searches;
    if(!Number.isSafeInteger(left)||left<0)throw error("quotaUnknown");
    const hourly=data.api_usage?.hourly_rate_limit,used=data.api_usage?.searches_this_hour;
    const available=Number.isSafeInteger(hourly)&&Number.isSafeInteger(used)?Math.min(left,Math.max(0,hourly-used)):left;
    return {left,available,lanes:Math.max(1,limit(data.api_usage?.concurrency_limit??1,2))};
  }
  function parserFor(calendar,d,now){
    const days=[d.depart,d.back].map((date,i)=>calendar.find(x=>x.i===i&&x.date===date&&
      Number.isSafeInteger(x.checked)&&x.checked<=now&&now-x.checked<age&&x.rows?.length));
    if(!days.every(Boolean))return;
    const minute=t=>Number(t.slice(0,2))*60+Number(t.slice(-2));
    const makeLeg=(_,i,number,op,dep,arr,minutes)=>{
      if(!/^[A-Z0-9]{2} ?\d{1,4}$/i.test(number))return;
      const id=op+Number(number.replace(" ","").slice(2));
      if(number.slice(0,2).toUpperCase()!==op)return;
      const matches=days[i].rows.filter(l=>l.op===op&&l.number===id&&l.date===days[i].date&&l.dep===dep&&l.arr===arr);
      const elapsed=minute(arr)-minute(dep)+(i?60:-60)+(arr<dep?1440:0);
      if(matches.length!==1||minutes!==undefined&&minutes!==elapsed)return;
      return matches[0];
    };
    return {...source.parser({code,makeLeg,restricted,carriers:Object.keys(labels)}),checked:Math.min(...days.map(t=>t.checked))};
  }
  async function run({key,provider="searchapi",dates,time,calendar,previous=[],update=()=>{},signal,fetchImpl,cap=10}){
    const live=window.liveFares,T=globalThis.hanedaTimes;
    const started=Date.now(),today=new Date(started+8*3600000).toISOString().slice(0,10);
    if(!Array.isArray(dates)||!dates.length||dates.length>2||new Set(dates).size!==dates.length||
        !dates.every(d=>live.pairOK(d)&&T.eligible(d,today))||!T.validSearch(time,dates))throw error("dates");
    const rows=dates.flatMap(date=>live.operators.map(op=>{
      const checked=previous.find(r=>r.date===date&&r.op===op&&r.quote&&r.phase==="verified");
      return checked?{...checked}:{date,op,phase:"waiting"};
    }));
    let used=0,remaining=0,problem="",stop=false;
    const state=status=>({started,updated:Date.now(),status,dates,time,rows:structuredClone(rows),personal:true,used,problem});
    const emit=()=>{if(!signal?.aborted)update(state("running"));};
    if(live.local&&dates.some(date=>date.split("/").some((s,i)=>
        !calendar.some(d=>d.date===s&&d.i===i&&d.checked<=started&&started-d.checked<age)))){
      // Local mode can verify new dates in its own fresh Chrome context.
      // This request contains no API key or private account information.
      rows.forEach(r=>{if(!r.quote)r.phase="schedule";});emit();
      try{
        const res=await fetch("/check/calendar",{method:"POST",body:JSON.stringify({dates}),signal,credentials:"omit",redirect:"error",cache:"no-store"});
        if(res.ok)calendar=[...live.readDays((await res.json()).calendar,dates),...calendar];
      }catch{if(signal?.aborted)throw error("cancelled");}
    }
    const groups=[];
    for(const date of dates){
      const [depart,back]=date.split("/"),d={depart,back};
      const target=rows.filter(r=>r.date===date&&!r.quote);
      if(!target.length)continue;
      const parser=parserFor(calendar,d,Date.now());
      if(!parser){target.forEach(r=>r.phase="unmatched");problem="timetable";continue;}
      groups.push({d,parser,target});
    }
    if(!groups.length)return state("done");
    emit();
    const {available,lanes}=await quota(key,signal,fetchImpl,provider);
    remaining=Math.min(available,limit(cap,10),groups.length*5);
    if(remaining<2)throw error("quota");
    const query=async(d,token)=>{
      if(signal?.aborted)throw error("cancelled");
      if(stop||remaining<1)throw error(problem||"quota");
      remaining--;used++;
      const since=Date.now();
      const url=source.buildSearchURL({name:"searchapi"},d,token);
      const json=await fetchData(key,url,signal,fetchImpl,provider==="serpapi"?{pair:d.depart+"/"+d.back,token}:null);
      source.validateScope(json,d,since);
      const created=json.search_metadata?.created_at;
      if(created&&Date.parse(created)<since-1000)throw error("stale");
      return json;
    };
    function failed(e,pending){
      if(signal?.aborted||e.code==="cancelled")throw error("cancelled");
      const code=["auth","quota","scope","stale","invalid","timeout"].includes(e.code)?e.code:"unavailable";
      if(code==="auth"||code==="quota")stop=true;
      if(!problem||stop)problem=code;
      pending.forEach(r=>{if(!r.quote)r.phase=code==="timeout"?"timeout":stop?"paused":code==="stale"?"expired":"unavailable";});
      emit();
    }
    for(const {d,parser,target} of groups){
      if(stop||remaining<2){failed(error(problem||"quota"),target);continue;}
      target.forEach(r=>r.phase="search");emit();
      let options;
      try{options=parser.parseFlightsResponse(await query(d,""),d,0);}
      catch(e){failed(e,target);continue;}
      const pending=[];
      for(const row of target){
        const out=options.find(x=>x.op===row.op&&x.departureToken&&T.legFits(x.leg,0,time));
        row.phase=out?"flights":time?"time":"notListed";
        if(out)pending.push({out,row});
      }
      pending.sort((a,b)=>a.out.price-b.out.price);
      emit();
      const lane=async()=>{
        while(pending.length){
          const {out,row}=pending.shift();
          try{
            const response=await query(d,out.departureToken);
            if(response.selected_flights!==undefined){
              const selected=response.selected_flights;
              const chosen=Array.isArray(selected)&&selected.length===1&&parser.parseLegOption({...selected[0],price:out.price},d,0);
              if(!chosen||chosen.leg!==out.leg){row.phase="unmatched";emit();continue;}
            }
            const ret=parser.parseFlightsResponse(response,d,1).find(x=>x.op===row.op&&x.bookingToken&&T.matches([out.leg,x.leg],time));
            if(!ret){row.phase=time?"time":"notListed";emit();continue;}
            const carryOn=[out.carryOn,ret.carryOn];
            const quote=live.validate({legs:[out.leg,ret.leg],price:ret.price,observedAt:Date.now(),source:"google",
              carryOn:carryOn.includes(0)?0:carryOn.every(b=>b===1)?1:"unknown",checkedBags:"unknown"},row.op,row.date,started);
            if(!quote||Date.now()-parser.checked>=age){row.phase="unmatched";emit();continue;}
            Object.assign(row,{quote,scheduleAt:parser.checked,phase:"reference"});emit();
          }catch(e){failed(e,[row]);}
        }
      };
      await Promise.all(Array.from({length:lanes},lane));
    }
    if(signal?.aborted)throw error("cancelled");
    return state("done");
  }
  return Object.freeze({validKey,quota,run});
})();
