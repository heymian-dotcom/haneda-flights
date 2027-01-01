"use strict";
window.liveFares=(()=>{
  const local=globalThis.location?.hostname==="127.0.0.1"&&globalThis.document?.querySelector('meta[name="haneda-local"]')?.content==="v1";
  const endpoint=local?location.origin+"/check":"https://haneda-live-fares.naoiyuki.chatgpt.site";
  const operators=["UO","CX","JL","NH"];
  const phases={
    waiting:"等候查價",retry:"重新核對",search:"搜尋直航",airline:"篩選班次",flights:"核對班號",checkout:"核實連稅價",schedule:"對照班表",reference:"比價網參考",
    unavailable:"來源未連上",timeout:"查價逾時",incomplete:"資料未齊",operator:"班號未吻合",unmatched:"班表未吻合",
    window:"班表時段不符",time:"未見時段報價",notListed:"未見直航報價",tax:"稅費未確認",expired:"票價已變",challenge:"網站要求驗證",paused:"暫停查價",verified:"已核價"
  };
  const ongoing=["waiting","retry","search","airline","flights","checkout","schedule"];
  const dateOK=d=>typeof d==="string"&&/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  const pairOK=s=>typeof s==="string"&&s.length===21&&s[10]==="/"&&s.split("/").every(dateOK)&&s.slice(0,10)<s.slice(11);
  const idOK=id=>typeof id==="string"&&/^[0-9a-f-]{36}$/.test(id);
  const marketingNumbers=new Set(["CX5622","CX5624","CX5628","CX6320","CX6329","JL7030","JL7032","CX5623","CX5625","CX5629","CX6321","CX6325","JL7031","JL7039"]);
  const min=t=>60*Number(t.slice(0,2))+Number(t.slice(3));
  const total=v=>Number.isFinite(v)&&v>0&&v<200000&&Math.round(100*v)/100===v;
  function varint(n){
    const out=[];let v=n>>>0;
    while(v>127){out.push((v&0x7f)|0x80);v>>>=7;}
    out.push(v);return out;
  }
  const pbVarint=(f,v)=>[...varint((f<<3)|0),...varint(v)];
  const pbBytes=(f,d)=>[...varint((f<<3)|2),...varint(d.length),...d];
  const pbStr=(f,s)=>pbBytes(f,Array.from(new TextEncoder().encode(s)));
  const b64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  function googleFlightsURL(depart,back,op){
    if(!dateOK(depart)||!dateOK(back))return "https://www.google.com/travel/flights?curr=HKD&hl=zh-HK&gl=hk";
    const leg=(date,from,to)=>[
      ...pbStr(2,date),...pbVarint(5,0),
      ...(op&&/^[A-Z0-9]{2}$/.test(op)?pbStr(6,op):[]),
      ...pbBytes(13,[...pbVarint(1,1),...pbStr(2,from)]),
      ...pbBytes(14,[...pbVarint(1,1),...pbStr(2,to)])
    ];
    const tfs=b64url([
      ...pbVarint(1,28),...pbVarint(2,2),
      ...pbBytes(3,leg(depart,"HKG","HND")),
      ...pbBytes(3,leg(back,"HND","HKG")),
      ...pbVarint(8,1),...pbVarint(9,1),...pbVarint(14,1),...pbVarint(17,1),...pbVarint(19,1)
    ]);
    const tfu=b64url(pbBytes(2,[...pbVarint(1,2),...pbVarint(4,2),...pbVarint(5,19)]));
    return "https://www.google.com/travel/flights/search?tfs="+tfs+"&tfu="+tfu+"&curr=HKD&hl=zh-HK&gl=hk";
  }
  function validate(q,op,date,start){
    if(!operators.includes(op)||!pairOK(date)||!q||!Array.isArray(q.legs)||q.legs.length!==2||
       !Number.isSafeInteger(q.observedAt)||q.observedAt<start||q.observedAt>Date.now()+30000)return;
    const google=q.source==="google";
    if(!google&&q.source!==undefined)return;
    if(google){
      if(!total(q.price)||q.base!==undefined||q.taxes!==undefined||q.singleSaver!==undefined||
         ![0,1,"unknown"].includes(q.carryOn)||(q.checkedBags!==undefined&&![0,"unknown"].includes(q.checkedBags)))return;
    }else{
      if(![q.price,q.base,q.taxes].every(total)||Math.round(100*q.price)!==Math.round(100*q.base)+Math.round(100*q.taxes)||
         ![0,"unknown"].includes(q.carryOn))return;
      if(q.singleSaver&&![0,"unknown"].includes(q.checkedBags))return;
    }
    if(q.bagInfo&&(!Array.isArray(q.bagInfo)||q.bagInfo.length!==2||q.bagInfo.some(x=>typeof x!=="string"||!/^(?:[1-9]×[1-9][0-9]?|\?)\/(?:[1-9]×[1-9][0-9]?|\?)$/.test(x))))return;
    const legs=[];
    for(const [i,l] of q.legs.entries()){
      if(!l||l.op!==op||marketingNumbers.has(l.number)||typeof l.number!=="string"||l.number.slice(0,2)!==op||!/^..[1-9]\d{0,3}$/.test(l.number)||
        l.date!==date.split("/")[i]||!dateOK(l.arrive)||![l.dep,l.arr].every(t=>typeof t==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)))return;
      const extra=Number(l.arr<l.dep);
      const minutes=min(l.arr)-min(l.dep)+(i?60:-60)+1440*extra;
      if(minutes<150||minutes>410||Date.parse(l.arrive)-Date.parse(l.date)!==extra*86400000)return;
      legs.push({op,number:l.number,date:l.date,arrive:l.arrive,dep:l.dep,arr:l.arr});
    }
    if(legs[1].date<legs[0].arrive||legs[1].date===legs[0].arrive&&legs[1].dep<=legs[0].arr)return;
    if(google){
      return {legs,price:q.price,carryOn:q.carryOn,observedAt:q.observedAt,source:"google",
        ...q.checkedBags!==undefined?{checkedBags:q.checkedBags}:{},...q.bagInfo?{bagInfo:q.bagInfo}:{}};
    }
    return {legs,price:q.price,base:q.base,taxes:q.taxes,carryOn:q.carryOn,observedAt:q.observedAt,
      singleSaver:q.singleSaver===true,checkedBags:q.checkedBags,bagInfo:q.bagInfo};
  }
  const requestBody=(dates,time)=>{
    if(time===undefined)return {dates};
    if(!globalThis.hanedaTimes.validSearch(time,dates))throw Error("time");
    return {dates,time};
  };
  function parse(res,expected,time){
    if(!idOK(res?.id)||!Number.isSafeInteger(res.started)||!Number.isSafeInteger(res.updated)||
      !["queued","running","done"].includes(res.status)||!Array.isArray(res.dates)||
      res.dates.length<1||res.dates.length>2||!res.dates.every(pairOK)||
      JSON.stringify(expected)!==JSON.stringify(res.dates)||JSON.stringify(time)!==JSON.stringify(res.time))throw Error("invalid");
    const rows=res.dates.flatMap(date=>operators.map(op=>{
      const row=res.rows?.find(v=>v.op===op&&v.date===date);
      const phase=row&&Object.hasOwn(phases,row.phase)?row.phase:"waiting";
      const quote=phase==="verified"?validate(row.quote,op,date,res.started):null;
      if(quote&&(!Number.isSafeInteger(row.scheduleAt)||row.scheduleAt<res.started-86400000||row.scheduleAt>res.updated+10000))return {date,op,phase:"unmatched"};
      if(quote&&time&&!globalThis.hanedaTimes.matches(quote.legs,time))return {date,op,phase:"time"};
      if(quote)quote.scheduleAt=row.scheduleAt;
      return {date,op,phase:(phase==="verified"&&!quote)||(ongoing.includes(phase)&&res.status==="done")?"incomplete":phase,quote};
    }));
    return {id:res.id,started:res.started,updated:res.updated,status:res.status,dates:res.dates,...time?{time}:{},rows};
  }
  async function request(path,method="GET",body){
    const ctrl=new AbortController(),stop=setTimeout(()=>ctrl.abort(),path==="/recent"?3800:path==="/calendar"?105000:15000);
    try{
      const response=await fetch(endpoint+path,{method,body,cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal:ctrl.signal});
      const data=await response.json();
      if(!response.ok)throw Error(data.error||"offline");
      return data;
    }finally{clearTimeout(stop);}
  }
  const memory="haneda.current";
  function remember(value){
    try{if(value)sessionStorage.setItem(memory,JSON.stringify(value));else sessionStorage.removeItem(memory);}catch{}
  }
  function restore(){
    try{
      const data=JSON.parse(sessionStorage.getItem(memory));
      if(idOK(data.id)&&Array.isArray(data.dates)&&data.dates.length>=1&&data.dates.length<=2&&
        (data.time===undefined||globalThis.hanedaTimes.validSearch(data.time,data.dates))&&data.dates.every(pairOK)&&data.at>Date.now()-840000)return data;
    }catch{}
  }
  // A second visitor can arrive while the single browser is serving
  // other dates. Wait in this tab only. Never resubmit a completed job.
  async function openSearch(dates,options){
    const until=Date.now()+720000;
    const pause=options.pause||((ms)=>new Promise(done=>setTimeout(done,ms)));
    let waiting=options.busy,recovered=false;
    for(;;){
      if(waiting){
        if(!options.waiting||Date.now()>=until)throw Error("busy");
        options.waiting();
        await pause(9000);
        if(Date.now()>=until)throw Error("busy");
        if(options.cancel?.())throw Error("cancelled");
        const state=await recent(dates,options.time);
        if(state.active)return state.active;
        if(state.busy)continue;
        if(!state.online&&!state.active)throw Error("offline");
      }
      if(options.obsolete?.())throw Error("cancelled");
      try{return await request("/search","POST",JSON.stringify(requestBody(dates,options.time)));}
      catch(err){
        // A lost POST response may still have started the job. Rejoin
        // that exact job, or retry once only after a healthy read.
        if(!recovered&&!["busy","cooldown","invalid","dates","time","access"].includes(err.message)){
          recovered=true;
          if(options.obsolete?.())throw Error("cancelled");
          const state=await recent(dates,options.time).catch(()=>null);
          if(state?.active)return state.active;
          if(state?.online&&!state.busy){await pause(650);continue;}
        }
        if(!options.waiting||!["busy","cooldown"].includes(err.message))throw err;
        waiting=true;
      }
    }
  }
  async function run(dates,update,resume=null,options={}){
    if(!Array.isArray(dates)||!dates.length||dates.length>2||new Set(dates).size!==dates.length||!dates.every(pairOK))throw Error("dates");
    const time=resume?.time||options.time;
    requestBody(dates,time);
    if(!resume)remember(null);
    const start=resume||await openSearch(dates,options);
    if(options.obsolete?.())throw Error("cancelled");
    if(!idOK(start.id))throw Error("invalid");
    const bookmark={id:start.id,dates,...time?{time}:{},at:resume?.at||Date.now()};
    remember(bookmark);
    let result=resume?null:parse(start,dates,time),failures=0;
    let lastChange="",rejoined=false;
    const pause=options.pause||((ms)=>new Promise(resolve=>setTimeout(resolve,ms)));
    for(;;){
      if(options.obsolete?.())throw Error("cancelled");
      if(result){
        if(result.id!==bookmark.id)throw Error("invalid");
        const fingerprint=JSON.stringify([result.status,result.rows]);
        if(lastChange!==fingerprint)update(result);
        lastChange=fingerprint;
        if(result.status==="done"){remember(null);return result;}
        if(Date.now()-result.updated>80000)throw Error("offline");
        await pause(result.rows.some(r=>r.quote)?3200:1800);
      }
      if(options.obsolete?.())throw Error("cancelled");
      if(Date.now()-bookmark.at>=840000)throw Error("expired");
      try{
        result=parse(await request("/result?id="+bookmark.id),dates,time);
        failures=0;
      }catch(e){
        if(e.message==="invalid")throw e;
        if(e.message==="expired"||++failures>=3){
          if(rejoined)throw e;
          rejoined=true;
          const state=await recent(dates,time).catch(()=>null);
          if(options.obsolete?.())throw Error("cancelled");
          if(state?.active?.id===bookmark.id){result=state.active;failures=0;continue;}
          throw e;
        }
        await pause(1800*failures);
      }
    }
  }
  // Previously checked receipts can render immediately. They never promote
  // themselves to rows in a new job or acquire another observation time.
  function history(rows,dates,now=Date.now()){
    const seen=new Map();
    if(!Array.isArray(rows))return [];
    for(const row of rows.slice(0,160)){
      if(!row||row.phase!=="verified"||!Number.isSafeInteger(row.started)||row.started<=0||
        !Number.isSafeInteger(row.scheduleAt)||row.scheduleAt<row.started-86400000||
        (dates&&!dates.includes(row.date)))continue;
      const {op,date,started,scheduleAt}=row;
      const quote=validate(row.quote,op,date,started);
      if(!quote||now-quote.observedAt>=172800000||quote.observedAt-started>900000||
        scheduleAt>quote.observedAt+900000||scheduleAt>now+30000)continue;
      const id=op+date;
      if((seen.get(id)?.quote.observedAt||0)<quote.observedAt)seen.set(id,{op,date,quote,started,scheduleAt,phase:"verified"});
    }
    return [...seen.values()].sort((a,b)=>b.quote.observedAt-a.quote.observedAt).slice(0,64);
  }
  const key="haneda.checked.v1";
  function stored(){
    try{return history(JSON.parse(localStorage.getItem(key)));}catch{return []}
  }
  function cache(rows){
    const receipts=history([...rows,...stored()]);
    try{localStorage.setItem(key,JSON.stringify(receipts));}catch{}
    return receipts;
  }
  async function recent(dates,time,exact){
    const body=requestBody(dates,time);
    if(exact)body.exact=exact;
    const x=await request("/recent","POST",JSON.stringify(body));
    if(!x||JSON.stringify(x.dates)!==JSON.stringify(dates)||JSON.stringify(time)!==JSON.stringify(x.time)||!Array.isArray(x.rows))throw Error("invalid");
    const rows=history(x.rows,dates).filter(r=>(!time||globalThis.hanedaTimes.matches(r.quote.legs,time))&&
      (!exact||r.quote.legs.map(l=>l.date+"-"+l.number).join("_")===exact));
    return {rows,calendar:readDays(x.calendar,dates),online:x.online===true,busy:x.busy===true,active:x.active?parse(x.active,dates,time):null};
  }
  // Personal fare requests need an independent operating timetable first.
  // Send just the two airport dates. Never attach an API key, time window,
  // Tokyo events or a fare to this request. Do not use the fare bookmark.
  async function timetable(dates,{obsolete=()=>false,pause=ms=>new Promise(done=>setTimeout(done,ms))}={}){
    if(!Array.isArray(dates)||!dates.length||dates.length>2||!dates.every(pairOK))throw Error("dates");
    const until=Date.now()+110000;
    let x=await request("/calendar","POST",JSON.stringify({dates}));
    if(local)return readDays(x.calendar,dates);
    const id=x?.id;
    while(!obsolete()){
      if(x?.calendarOnly!==true||JSON.stringify(x.dates)!==JSON.stringify(dates)||x.id!==id||x.time!==undefined)throw Error("invalid");
      if(x.status==="done")return readDays(x.audit?.calendar||x.calendar,dates);
      if(!idOK(id)||!["queued","running"].includes(x.status)||Date.now()>until)throw Error("invalid");
      await pause(2200);
      if(obsolete())break;
      x=await request("/result?id="+id);
    }
    return [];
  }
  function readDays(input,dates,now=Date.now()){
    if(!Array.isArray(input)||input.length>4)return [];
    const days=[];
    for(const day of input){
      if(!day||![0,1].includes(day.i)||!dates.some(d=>d.split("/")[day.i]===day.date)||
         !Number.isSafeInteger(day.checked)||day.checked>now||now-day.checked>=86400000||
         !Array.isArray(day.rows)||!day.rows.length||day.rows.length>40)continue;
      const rows=[];
      for(const l of day.rows){
        if(!l||l.date!==day.date||!dateOK(l.arrive)||!operators.includes(l.op)||marketingNumbers.has(l.number)||
           typeof l.number!=="string"||!l.number.startsWith(l.op)||!/^..[1-9]\d{0,3}$/.test(l.number)||
           ![l.dep,l.arr].every(t=>typeof t==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)))continue;
        const extra=Number(l.arr<l.dep),duration=min(l.arr)-min(l.dep)+(day.i?60:-60)+1440*extra;
        if(duration<150||duration>410||Date.parse(l.arrive)-Date.parse(l.date)!==extra*86400000)continue;
        rows.push({date:l.date,op:l.op,number:l.number,dep:l.dep,arr:l.arr,arrive:l.arrive});
      }
      if(rows.length)days.push({i:day.i,date:day.date,checked:day.checked,rows});
    }
    return days;
  }
  function recentlyChecked(rows,dates,now=Date.now()){
    // Most recent full scan only. A missing carrier still gets a new try.
    return dates.length>0&&dates.every(date=>operators.every(op=>rows.some(r=>r.op===op&&r.date===date&&
      r.quote&&now-r.quote.observedAt<300000)));
  }
  // A new search can find a different itinerary for the same airline
  // and dates. The older flight can still be opened, but its fare must
  // not compete with the latest supplier result on a subsequent visit.
  function latest(offers){
    const times=new Map(),group=q=>q.legs[0].op+"/"+q.legs[0].date+"/"+q.legs[1].date;
    for(const q of offers)times.set(group(q),Math.max(q.observedAt,times.get(group(q))||0));
    return offers.filter(q=>q.observedAt===times.get(group(q)));
  }
  // A completed background run and subsequent user checks are comparable.
  // A failed or much older run cannot make an earlier receipt look current.
  function onBoard(q,log,now=Date.now()){
    if(!q||q.previousFlight||!Number.isSafeInteger(q.observedAt)||q.observedAt>now)return false;
    if(now-q.observedAt<900000)return true;
    if(!log||log.finished>now+30000||now-log.finished>18*3600000)return false;
    if(q.observedAt>log.finished)return true;
    const date=q.legs.map(l=>l.date).join("/");
    return q.observedAt>=log.began-720000&&log.results.some(r=>r.date===date&&r.status[q.legs[0].op]==="verified");
  }
  function serviceMap(board,now=Date.now()){
    const today=new Date(now+28800000).toISOString().slice(0,10);
    const route=new Map();
    const seen=new Map((board.log?.routes||[]).map(r=>[r.i+r.number,r.first]));
    for(const d of board.calendar){
      if(d.date<=today||d.checked>now||now-d.checked>=14*86400000)continue;
      for(const l of d.rows){
        const key=d.i+l.number,first=seen.get(key);
        const prev=route.get(key);
        // Display an actual dated departure, never a synthesized daily
        // frequency or an inferred return for a one-way route listing.
        if(prev&&(prev.checked>d.checked||prev.checked===d.checked&&prev.date<=d.date))continue;
        route.set(key,{...l,i:d.i,checked:d.checked,added:!!first&&first<=now&&now-first<14*86400000});
      }
    }
    return [...route.values()].sort((a,b)=>a.i-b.i||Number(b.added)-Number(a.added)||a.dep.localeCompare(b.dep));
  }
  // A phone can restore an old tab instead of doing a new navigation.
  // Read the public data files as JSON only. Keep the old display until
  // the calendar and all current receipts belong to one complete publish.
  async function publishedAfter(finished){
    async function read(path,prefix){
      const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),6000);
      try{
        const version=globalThis.location?.hostname==="heymian-dotcom.github.io"?"?check="+Math.floor(Date.now()/60000):"";
        const response=await fetch(path+version,{cache:"no-store",redirect:"error",credentials:"omit",signal:controller.signal});
        if(!response.ok)throw Error("offline");
        const raw=await response.text();
        if(raw.length>2000000||!raw.startsWith(prefix)||!raw.endsWith(";\n"))throw Error("invalid");
        return JSON.parse(raw.slice(prefix.length,-2));
      }finally{clearTimeout(timeout);}
    }
    const board=await read("./schedule.js","window.flightBoard = ");
    const log=board?.log,now=Date.now();
    if(!Number.isSafeInteger(log?.finished)||log.finished<=finished||log.finished>now+30000)return;
    if(!Number.isSafeInteger(log.began)||log.began>log.finished||log.began<log.finished-3600000||
      !Array.isArray(log.results)||!log.results.every(r=>pairOK(r?.date)&&operators.every(op=>
        Object.hasOwn(phases,r.status?.[op])||r.status?.[op]==="skipped"))||
      !Array.isArray(log.routes)||!log.routes.every(r=>typeof r?.number==="string"&&/^[A-Z0-9]{2}[1-9]\d{0,3}$/.test(r.number))||
      !Array.isArray(log.history)||!log.history.every(r=>pairOK(r?.date))||
      !Array.isArray(board.calendar)||board.calendar.length>260||!Array.isArray(board.offers))return;
    const legOK=l=>l&&!marketingNumbers.has(l.number)&&typeof l.op==="string"&&/^[A-Z0-9]{2}$/.test(l.op)&&typeof l.number==="string"&&l.number.startsWith(l.op)&&
      /^[A-Z0-9]{2}[1-9]\d{0,3}$/.test(l.number)&&dateOK(l.date)&&dateOK(l.arrive)&&
      [l.dep,l.arr].every(t=>typeof t==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t));
    if(!board.calendar.every(d=>[0,1].includes(d?.i)&&dateOK(d.date)&&Number.isSafeInteger(d.checked)&&
        d.checked<=now+30000&&Array.isArray(d.rows)&&d.rows.length<=40&&d.rows.every(l=>legOK(l)&&l.date===d.date)))return;
    if(!board.offers.every(q=>Array.isArray(q?.legs)&&q.legs.length===2&&q.legs.every(legOK)&&
        total(q.price)&&Number.isSafeInteger(q.observedAt)))return;
    const data=await read("./fares.js","window.haneda = ");
    if(!Array.isArray(data?.quotes)||!Array.isArray(data.holidays)||!data.holidays.every(dateOK))return;
    const quotes=data.quotes.map(q=>q?.legs?.length===2&&Array.isArray(q.legs)&&q.legs.every(legOK)&&
      validate(q,q.legs[0].op,q.legs.map(l=>l.date).join("/"),0));
    if(quotes.some(q=>!q))return;
    for(const r of log.results)for(const op of operators){
      if(r.status[op]!=="verified")continue;
      const match=quotes.some(q=>q.observedAt>=log.began-720000&&q.observedAt<=log.finished+10000&&q.legs[0].op===op&&
        q.legs.map(l=>l.date).join("/")===r.date&&q.legs.every((l,i)=>board.calendar.some(d=>d.i===i&&d.date===l.date&&
        d.rows.some(s=>s.number===l.number&&s.dep===l.dep&&s.arr===l.arr&&s.arrive===l.arrive))));
      if(!match)return;
    }
    return {board,quotes,holidays:data.holidays};
  }
  function pick(choices){
    const price=[...choices].sort((a,b)=>a.price-b.price||a.p.leave-b.p.leave||b.days-a.days);
    const leave=[...price].sort((a,b)=>a.p.leave-b.p.leave||a.price-b.price);
    const result=[];
    const used=q=>result.some(x=>x.q.id===q.id);
    const push=(q,tag)=>{
      if(q&&!used(q)&&result.length<3)result.push({q,tag});
    };
    const first=price[0];
    if(!first)return result;
    if(price.length===1){push(first,"已核價");return result;}
    push(first,first===leave[0]?"最平兼慳假":"最低價");
    // Show the useful intermediate choice too. The lowest-leave ticket
    // may cost thousands more than a flight saving almost as much leave.
    if(leave[0].p.leave+1<first.p.leave){
      const saving=q=>first.p.leave-q.p.leave;
      const cost=q=>(q.price-first.price)/saving(q);
      const middle=price.filter(q=>saving(q)>0&&q.p.leave>leave[0].p.leave&&
        q.price<leave[0].price&&q.price<=first.price*1.2&&cost(q)<cost(leave[0]))
        .sort((a,b)=>cost(a)-cost(b)||saving(b)-saving(a));
      push(middle[0],"平又慳假");
    }
    // On phones both tied low fares should be visible together. Keep
    // the last slot for the lowest leave option if it costs more.
    if(first.legs&&result.length===1)push(price.find(q=>q.price===first.price&&q.p.leave===first.p.leave&&
      q.legs&&q.legs[0].date!==first.legs[0].date),"同樣最低");
    push(leave[0],"最慳假");
    // For flexible dates, look for a meaningfully longer trip for a small
    // fare difference. Otherwise show a day flight or a work-ready return.
    const longer=price.filter(q=>!used(q)&&q.days>=first.days+2&&q.price<=first.price*1.2&&q.p.leave<=first.p.leave+2)
      .sort((a,b)=>(a.price-first.price)/(a.days-first.days)-(b.price-first.price)/(b.days-first.days)||
        Math.abs(10-a.days)-Math.abs(10-b.days)||a.price-b.price);
    push(longer[0],"玩多幾日");
    if(first.p.inRed||first.p.outRed)push(price.find(q=>!q.p.inRed&&!q.p.outRed),"唔搭紅眼");
    if(first.p.returnKind!=="office")push(price.find(q=>q.p.returnKind==="office"),"落機返工");
    for(const q of price)if(!result.some(x=>x.q.op===q.op))push(q,"另一航司");
    for(const q of price)if(!result.some(x=>x.q.days===q.days))push(q,"另一行程");
    return result;
  }
  // The shared monthly allowance. A press asks this site's own server to
  // start one refresh. Fares arrive only through the published board.
  async function ask(query="",body){
    const ctrl=new AbortController(),stop=setTimeout(()=>ctrl.abort(),15000);
    try{
      const response=await fetch("./press"+query,{method:body?"POST":"GET",cache:"no-store",credentials:"omit",redirect:"error",signal:ctrl.signal,
        ...body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{}});
      const reply=await response.json();
      if(!response.ok)throw Error(reply.error||"offline");
      return reply;
    }finally{clearTimeout(stop);}
  }
  async function pressOpen(){
    if(local||!/^https?:$/.test(globalThis.location?.protocol||""))return false;
    try{return (await ask()).enabled===true;}catch{return false;}
  }
  async function press(date,{obsolete=()=>false,pause=ms=>new Promise(done=>setTimeout(done,ms))}={}){
    if(!pairOK(date))throw Error("dates");
    const {at}=await ask("",{date});
    if(!Number.isSafeInteger(at))throw Error("invalid");
    let failures=0;
    for(const until=Date.now()+600000;Date.now()<until;){
      await pause(8000);
      if(obsolete())throw Error("cancelled");
      try{
        const {status}=await ask("?at="+at);
        failures=0;
        if(status==="done")return;
        if(status==="failed")throw Error("failed");
      }catch(e){
        if(e.message==="failed"||++failures>=4)throw e;
      }
    }
    throw Error("expired");
  }
  return {local,pressOpen,press,timetable,readDays,run,restore,remember,operators,ongoing,phases,latest,onBoard,serviceMap,publishedAfter,pick,parse,pairOK,validate,history,stored,cache,recent,recentlyChecked,googleFlightsURL};
})();
