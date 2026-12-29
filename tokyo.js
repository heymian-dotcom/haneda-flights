"use strict";
// One direct round trip is a continuous stay. Dates on the calendar are
// civil dates in Tokyo, independent of the computer's clock and time zone.
globalThis.hanedaTokyo=(()=>{
  const minute=60000,day=1440*minute;
  const iso=t=>new Date(t).toISOString().slice(0,10);
  const shift=(d,n)=>iso(Date.parse(d)+n*day);
  const validDay=d=>typeof d==="string"&&/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&iso(Date.parse(d))===d;
  const validHour=h=>typeof h==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(h);
  const minutes=h=>Number(h.slice(0,2))*60+Number(h.slice(-2));
  const local=(d,t,delta)=>new Date(Date.parse(d+"T"+t+"Z")+delta*minute).toISOString().slice(0,16);
  const whole=d=>d.start==="00:00"&&d.end==="23:59";
  const fullDay=date=>({date,start:"00:00",end:"23:59"});
  function validVisit(visit){
    return !!visit&&typeof visit.buffer==="boolean"&&Array.isArray(visit.events)&&visit.events.length>0&&visit.events.length<=124&&
      visit.events.every(e=>e&&validDay(e.date)&&validHour(e.start)&&validHour(e.end))&&
      new Set(visit.events.map(e=>e.date)).size===visit.events.length;
  }
  function limits(visit,clocks){
    if(!validVisit(visit))throw Error("visit");
    let arriveBy="",leaveFrom="";
    for(const e of visit.events){
      const start=local(e.date,e.start,visit.buffer?-90:0);
      // Interpret "whole day" through midnight. A concert spanning
      // midnight remains anchored to its start date.
      const end=local(e.date,e.end,(visit.buffer?180:0)+(e.end<e.start?1440:0)+(whole(e)?1:0));
      if(!arriveBy||start<arriveBy)arriveBy=start;
      if(!leaveFrom||end>leaveFrom)leaveFrom=end;
    }
    const time={arriveBy,leaveFrom,clocks:clocks||["","","",""]};
    if(!globalThis.hanedaTimes.stay(time))throw Error("time");
    return time;
  }
  const covers=(legs,visit,clocks)=>globalThis.hanedaTimes.matches(legs,limits(visit,clocks));

  // These are candidate search dates, never estimates of fares or flight
  // times. Penalties only determine the order in which to check them.
  function candidates({today,time,filters={},rules={},holidays=[],offers=[]}){
    if(!validDay(today)||!globalThis.hanedaTimes.stay(time))return [];
    const offset=s=>(Date.parse(s.slice(0,10))-Date.parse(today))/day;
    const by=offset(time.arriveBy),from=offset(time.leaveFrom);
    const lastMinute=minutes(time.arriveBy.slice(11)),firstMinute=minutes(time.leaveFrom.slice(11));
    const {minDays=3,maxDays=0,leave=14}=filters;
    const work=new Array(126),sums=[0],holiday=new Set(holidays);
    const earliest=time.clocks[0]?.split("-")||[];
    let earliestDepart=earliest[0]&&earliest[0]<=earliest[1]?minutes(earliest[0]):0;
    const ready=minutes(rules.finish||"18:00")+(rules.commute??75)+(rules.airport??120);
    if(filters.office)earliestDepart=Math.max(earliestDepart,ready);
    if(earliestDepart>=1440||by<1||from>124||from-by>34)return [];
    for(let i=0;i<work.length;i++){
      const d=shift(today,i);
      work[i]=new Date(d).getUTCDay()%6!==0&&!holiday.has(d);
      sums.push(sums[i]+Number(work[i]));
    }
    const known=new Map();
    for(const q of offers){
      if(q.type!=="seller"||!q.price||q.previousFlight||!globalThis.hanedaTimes.matches(q.legs,time))continue;
      const key=q.legs.map(l=>l.date).join("/");
      if(!known.has(key)||known.get(key).price>q.price)known.set(key,q);
    }
    const eligible=[];
    for(let out=Math.max(1,from-34);out<=Math.min(90,by);out++){
      // The shortest flight accepted by the verifier is 150 minutes. Add
      // the time zone difference before testing the Tokyo arrival limit.
      if((by-out)*1440+lastMinute<earliestDepart+210)continue;
      const depart=shift(today,out);
      const next=shift(today,out+1);
      const monday=shift(next,-((new Date(next).getUTCDay()+6)%7));
      // A late after-work departure can leave the next morning as the
      // first available WFH day. Don't drop it before checking real legs.
      const overnightWFH=by>out&&work[out+1]&&filters.red!=="none"&&rules.allowWFH!==false&&
        (!work[out]||ready<1440)&&!rules.busyWeeks?.includes(monday);
      for(let back=Math.max(out+1,from);back<=out+34;back++){
        const nights=back-out;
        const latestDays=nights+(["none","noBack"].includes(filters.red)?1:2);
        if(latestDays<minDays||maxDays&&nights+1>maxDays)continue;
        const interior=sums[back]-sums[out+1]-Number(overnightWFH&&back>out+1);
        if(interior>leave)continue;
        if(filters.publicHoliday&& !holidays.some(d=>d>=depart&&d<=shift(today,back+1)))continue;
        const inbound=time.clocks[2];
        if(back===from&&inbound){
          const [lo,hi]=inbound.split("-");
          if(lo<=hi&&minutes(hi)<firstMinute)continue;
        }
        const key=depart+"/"+shift(today,back);
        // Prefer nearby combinations that need fewer weekdays away. A
        // one-night trip can only meet three days by landing overnight.
        const short=nights+1<minDays;
        const edges=Number(work[out])+Number(work[back]);
        const score=nights*3+interior*4+edges+(short?15:0)+
          (back===from&&firstMinute>1320?6:0)+(out===by&&lastMinute<720?6:0);
        eligible.push({key,score,known:known.get(key)});
      }
    }
    eligible.sort((a,b)=>a.score-b.score||a.key.localeCompare(b.key));
    const priced=eligible.filter(d=>d.known).sort((a,b)=>a.known.price-b.known.price||
      (a.known.p?.leave??0)-(b.known.p?.leave??0)||a.score-b.score);
    // Lead with the lowest qualifying recent receipt, then try nearby
    // dates too. Blend the remaining alternatives for subsequent rounds.
    const order=new Set();
    if(eligible.length&&!priced.length){
      // An extra evening can open up the lower fares that land the next
      // morning. Vary both ends when no checked ticket guides the search.
      const first=eligible[0].key;
      order.add(first);
      const different=eligible.find(d=>d.key.slice(0,10)!==first.slice(0,10)&&d.key.slice(11)!==first.slice(11));
      if(different)order.add(different.key);
    }
    for(let i=0;i<eligible.length;i++){
      if(priced[i])order.add(priced[i].key);
      order.add(eligible[i].key);
    }
    return [...order];
  }
  return Object.freeze({fullDay,whole,validDay,validVisit,limits,covers,candidates});
})();
