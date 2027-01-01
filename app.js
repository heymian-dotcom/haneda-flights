"use strict";
(() => {
  const $ = selector => document.querySelector(selector);
  const day = 86400000;
  const airline = {UO:"香港快運",CX:"國泰航空",NH:"全日空 ANA",JL:"日本航空 JAL",HB:"大灣區航空",HX:"香港航空",GK:"Jetstar Japan",JQ:"Jetstar"};
  const icons = {
    filter:'<path d="M3 6h4m4 0h10M3 18h10m4 0h4"/><circle cx="9" cy="6" r="2.5"/><circle cx="15" cy="18" r="2.5"/>',
    office:'<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M8 7V3h8v4M2 12q10 4 20 0M12 13v3"/>',
    compare:'<rect x="2" y="4" width="8" height="16" rx="2"/><rect x="14" y="4" width="8" height="16" rx="2"/>',
    heart:'<path d="M20.8 4.7a5.55 5.55 0 0 0-7.85 0L12 5.8l-1-1.1a5.55 5.55 0 0 0-7.85 7.85L12 21l8.8-8.45a5.55 5.55 0 0 0 0-7.85Z"/>',
    share:'<path d="M12 15V3m-4 4 4-4 4 4M6 10H4v11h16V10h-2"/>',
    refresh:'<path d="M21 5v6h-6M3 19v-6h6M4.2 8a8.5 8.5 0 0 1 14-1.5L21 11M3 13l2.8 4.5a8.5 8.5 0 0 0 14-1.5"/>',
    plane:'<path d="m21 2-2 .5L13 8 3 6 1 8l9 5-4 5-3-1-1 1 4 4 1-1-1-3 5-4 5 9 2-2-2-10 5.5-6 .5-2Z"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
    more:'<path d="m9 5 7 7-7 7"/>',
    time:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>'
  };
  const icon = (name,size=18,fill=false) => '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="'+(fill?"currentColor":"none")+'" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">'+icons[name]+'</svg>';
  const hk = n => new Date(n+28800000).toISOString();
  const stamp = n => hk(n).slice(5,10).replace("-","/")+" "+hk(n).slice(11,16);
  const md = d => Number(d.slice(5,7))+"月"+Number(d.slice(8))+"日";
  const week = d => "日一二三四五六"[new Date(d).getUTCDay()];
  const cash = p => p.toLocaleString("en-HK",{maximumFractionDigits:2});
  const minute = t => Number(t.slice(0,2))*60+Number(t.slice(3));
  const duration = (l,i) => {
    const m = (minute(l.arr)-minute(l.dep)+(i?60:-60)+1440)%1440;
    return Math.floor(m/60)+" 小時"+(m%60?" "+m%60+" 分":"");
  };
  const key = q => q.legs.map(l=>l.date+"-"+l.number).join("_");
  const fresh = q => !q.previousFlight && q.price>0 && q.observedAt<=Date.now() && Date.now()-q.observedAt < 900000;
  const checkout=q=>q.type==="seller"&&q.source!=="google";
  const names = q => [...new Set(q.legs.map(l=>airline[l.op]||l.op))].join(" / ");
  const numbers = q => q.legs.map(l=>l.number).join("、");
  const search = q => "https://www.skyscanner.com.hk/transport/flights/hkg/hnd/"+
    q.legs.map(l=>l.date.replaceAll("-","")).join("/")+
    "?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1";
  const googleSearch = q => window.liveFares.googleFlightsURL(q.legs[0].date,q.legs[1].date,q.legs[0].op);
  const googleDates = pairStr => {const [a,b]=pairStr.split("/");return window.liveFares.googleFlightsURL(a,b);};
  const sourceName = q => q.type==="seller"?(q.source==="google"?"Google Flights":"TeaFlight"):q.type==="market"?"Skyscanner":"核對班表";
  let saved = new Set();
  try {saved = new Set(JSON.parse(localStorage.getItem("haneda_favorites")||"[]"));}catch{}
  const dialog = $("#dialog");
  const list = $("#tickets");
  const params = new URLSearchParams(location.search);
  let sort = ["price","work","days"].includes(params.get("sort"))?params.get("sort"):"price";
  let onlySaved = false;
  let feedbackTimer;
  function feedback(text){
    const box = $("#feedback");
    (dialog.open?dialog:document.body).append(box);
    box.hidden=false;
    box.textContent=text;
    clearTimeout(feedbackTimer);
    feedbackTimer=setTimeout(()=>{box.hidden=true},3000);
  }
  async function share(q){
    const u = new URL(location.href);
    u.search=u.hash="";
    if(sort!=="price")u.searchParams.set("sort",sort);
    if(q)u.searchParams.set("flight",q.id);
    const title="羽田便 · 香港來回東京羽田";
    const text=q?md(q.legs[0].date)+"去，"+md(q.legs[1].date)+"返 · "+numbers(q)+(q.price?" · "+stamp(q.observedAt)+(checkout(q)?" 來回連稅":" 比價網參考")+" HK$"+cash(q.price)+"，以訂票頁為準。":" · 班表參考，未確認票價。"):title;
    const url = u.protocol==="file:"||live.local||u.hostname==="heymian-dotcom.github.io"?"https://haneda.cloud.run/"+u.search:u.href;
    if(navigator.share){
      try {await navigator.share({title,text,url});return;}catch(e){if(e.name==="AbortError")return;}
    }
    try {await navigator.clipboard.writeText(url);feedback("已複製分享連結");}
    catch {window.prompt("複製分享連結",url);}
  }
  function leg(l,i){
    const late=l.date!==l.arrive;
    return `<div class="leg">
      <div class="legDay"><strong>${md(l.date)} <span>(${week(l.date)})</span></strong><small>${i?"回程":"去程"} ${l.number}</small></div>
      <div class="localtime"><div>${l.dep}</div><span>${i?"HND":"HKG"}</span></div>
      <div class="path"><small>${duration(l,i)}</small><i></i><small>直航</small></div>
      <div class="localtime"><div>${l.arr}${late?'<sup title="'+md(l.arrive)+'抵達">+1</sup>':""}</div><span>${i?"HKG":"HND"}${late?" 翌日":""}</span></div>
    </div>`;
  }
  const legs = q => q.legs.map(leg).join('<div class="sep"></div>');
  const price = q => '<div class="price"><small>HK$</small>'+cash(q.price)+'</div>';
  const P=window.workPlanner;
  const defaults={op:"",date:"",out:"",back:"",max:0,leave:14,minDays:3,maxDays:0,red:"any",arrival:"any",source:"any",office:false,offline:false,official:false,publicHoliday:false};
  function load(name,base){
    try {return {...base,...JSON.parse(localStorage.getItem("hnd_"+name)||"{}")};}
    catch{return {...base};}
  }
  function store(name,value){
    try{localStorage.setItem("hnd_"+name,JSON.stringify(value));}catch{feedback("設定只喺今次開啟有效");}
  }
  // Dates are a one-off choice. Keep preferences like WFH and red-eye
  // filters, but start each new visit with flexible dates.
  let filters={...load("filters",defaults),date:"",out:"",back:""},rules=load("work",P.initial);
  let selected=new Set();
  const data=window.flightBoard||{calendar:[],offers:[]};
  const live=window.liveFares;
  // Keep an explicit date/time comparison local to its view. It must not
  // replace a lower unrestricted price when the user switches back.
  const clockRanges=globalThis.hanedaTimes,T=globalThis.hanedaTokyo;
  let trip=null,tripPrices=[],revision=0,profile,privatePrices=[],usingPrivate=false,loadingTimetable=false;
  const todayHK=()=>hk(Date.now()).slice(0,10);
  const forTrip=q=>!trip||((trip.visit||pair(q)===trip.date)&&clockRanges.matches(q.legs,trip.time));
  const recommended=q=>live.onBoard(q,data.log);
  const original=[...(window.haneda?.quotes||[])];
  function mergePrices(rows,target=original){
    let changed=false;
    for(const {quote:q} of rows){
      if(!q)continue;
      const idx=target.findIndex(x=>key(x)===key(q));
      if(idx<0)target.push(q);
      else if(target[idx].observedAt<q.observedAt)target[idx]=q;
      else continue;
      changed=true;
    }
    return changed;
  }
  mergePrices(live.stored());
  const pair=q=>q.legs.map(l=>l.date).join("/");
  const weekTag=d=>'<span class="wk'+(P.isRed(d)?" isRed":"")+'">('+week(d)+')</span>';
  // "2月28日、3月7日 (日)". A shared month is written once.
  const dayList=ds=>ds.map((d,i)=>i&&d.slice(0,7)===ds[i-1].slice(0,7)?Number(d.slice(8))+"日":md(d)).join("、");
  const redLine=q=>{
    const {named,sundays}=P.redDays(q.legs[0].date,q.legs[1].arrive);
    const until=r=>r.from===r.to?" ("+week(r.from)+")":"至"+(r.from.slice(0,7)===r.to.slice(0,7)?Number(r.to.slice(8))+"日":md(r.to));
    const items=[...named.map(r=>"<span>"+md(r.from)+until(r)+"</span> <span>"+r.name+"</span>"),
      ...sundays.length?["<span>"+dayList(sundays)+" (日)</span>"]:[]];
    return items.length?'<span class="dealRed"><span class="redLabel">紅日</span><span class="redList">'+items.map(t=>'<span class="redDay">'+t+'</span>').join("")+'</span></span>':"";
  };
  const labelDates=s=>s.split("/").map(md).join(" – ");
  let dateKeys,timetable;
  function rebuildDates(){
    const recentDates=(data.log?.history||[]).map(x=>x.date);
    dateKeys=[...new Set([...original.map(pair),...data.offers.map(pair),...recentDates])]
      .filter(d=>clockRanges.eligible(d,todayHK())).sort();
    if(filters.date&&!dateKeys.includes(filters.date))filters.date="";
    if(filters.out&&filters.out<=todayHK())filters.out="";
    if(filters.back&&filters.back<=todayHK())filters.back="";
    timetable=[];
    for(const dates of dateKeys){
      const [a,b]=dates.split("/");
      const out=data.calendar.find(x=>x.i===0&&x.date===a);
      const back=data.calendar.find(x=>x.i===1&&x.date===b);
      if(!out||!back)continue;
      for(const go of out.rows){
        for(const ret of back.rows){
          if(go.op!==ret.op||go.arrive>ret.date||go.arrive===ret.date&&go.arr>=ret.dep)continue;
          timetable.push({legs:[go,ret],observedAt:Math.min(out.checked,back.checked)});
        }
      }
    }
  }
  rebuildDates();
  const proof={CX:"https://flights.cathaypacific.com/en_JP/offers/japan-hong-kong-schedule.html",JL:"https://www.jal.co.jp/jp/ja/info/2026/inter/east-asia/second/",NH:"https://www.ana.co.jp/ja/jp/guide/plan/airinfo/int-routeinfo/"};
  const verifiedOfficial=q=>q.legs.every(l=>l.date>="2026-10-25"&&l.date<="2027-03-27"&&
    ({CX548:"08:55-13:45",CX542:"16:30-21:15",CX543:"10:10-14:25",CX549:"16:00-20:15",JL26:"15:35-20:25",JL29:"09:35-13:50",JL28:"00:10-05:00",JL27:"23:55-04:10"})[l.number]===l.dep+"-"+l.arr&&
    (l.number!=="JL28"||["2027-01-31","2027-02-28"].includes(l.date))&&(l.number!=="JL27"||["2027-02-05","2027-02-08"].includes(l.date)));
  const cleanPrices=(includeTrip=true)=>{
    const now=Date.now(),today=hk(now).slice(0,10),map=new Map();
    const receipts=includeTrip&&(trip||privatePrices.length)?
      [...original.filter(forTrip),...tripPrices,...privatePrices].sort((a,b)=>a.observedAt-b.observedAt):original;
    for(const [group,type] of [[timetable,"table"],[data.offers,"market"],[receipts,"seller"]]){
      for(const row of group){
        const id=key(row);
        if(row.legs[0].date<=today||row.observedAt>now||now-row.observedAt>14*day)continue;
        if(type!=="table"&&row.legs.some((l,i)=>{
          const calendar=data.calendar.find(x=>x.i===i&&x.date===l.date);
          return calendar&&calendar.checked>row.observedAt&&!calendar.rows.some(t=>t.op===l.op&&t.number===l.number&&t.dep===l.dep&&t.arr===l.arr);
        }))continue;
        const stale=now-row.observedAt>=2*day;
        if(stale&&map.has(id))continue;
        const q=stale?{legs:row.legs,observedAt:row.observedAt}:{...row};
        q.id=id;q.type=stale?"table":type;q.p=P.plan(q,rules);q.days=q.p.days;
        q.op=q.legs[0].op;q.official=verifiedOfficial(q);
        if(q.days>=3)map.set(q.id,q);
      }
    }
    const entries=[...map.values()];
    const sellers=entries.filter(q=>q.type==="seller");
    const latest=new Set(live.latest(sellers));
    for(const q of sellers)if(!latest.has(q))q.previousFlight=true;
    return entries;
  };
  let all=cleanPrices();
  const ops=[...new Set(["UO","CX","JL","NH",...all.map(q=>q.op)])];
  const opName=op=>airline[op]||op;
  // Exact shared itineraries can originate from a private time filter.
  // Show that receipt only in the named dialog, never as a global low.
  let sharedQuote;
  const byId=id=>{
    const item=all.find(q=>q.id===id);
    if(!sharedQuote||key(sharedQuote)!==id||Date.now()-sharedQuote.observedAt>=2*day||
        sharedQuote.legs[0].date<=todayHK()||item?.type==="seller"&&item.observedAt>=sharedQuote.observedAt)return item;
    const p=P.plan(sharedQuote,rules);
    return {...sharedQuote,type:"seller",id,p,days:p.days,op:sharedQuote.legs[0].op,official:verifiedOfficial(sharedQuote)};
  };
  const countFilters=f=>Object.keys(defaults).filter(k=>f[k]!==defaults[k]).length;
  function matches(q,f,ignoreTrip=false){
    if(!ignoreTrip&&!forTrip(q))return false;
    const p=q.p,[a,b]=q.legs;
    if(f.op&&q.legs.some(l=>l.op!==f.op)||f.date&&pair(q)!==f.date||f.out&&a.date!==f.out||f.back&&b.date!==f.back)return false;
    if(f.max&&(!q.price||q.price>f.max)||p.leave>f.leave||p.days<f.minDays||f.maxDays&&p.days>f.maxDays)return false;
    if(f.source==="seller"&&!checkout(q)||f.source==="google"&&(q.type!=="seller"||q.source!=="google")||f.source==="teaflight"&&(q.type!=="seller"||q.source==="google")||f.source==="priced"&&!q.price||f.source==="fresh"&&(!fresh(q)||q.type!=="seller")||f.source==="market"&&q.type!=="market"||f.source==="table"&&q.type!=="table")return false;
    if(f.red==="none"&&(p.outRed||p.inRed)||f.red==="out"&&!p.outRed||f.red==="in"&&!p.inRed||f.red==="either"&&!p.outRed&&!p.inRed||f.red==="noBack"&&p.inRed)return false;
    if(f.arrival==="office"&&p.returnKind!=="office"||f.arrival==="noLeave"&&p.returnKind==="leave"||f.arrival==="wfh"&&p.returnKind!=="wfh")return false;
    if(f.office&&minute(a.dep)<P.rules(rules).ready||f.offline&&p.wifiDays||f.publicHoliday&&!p.holidays||f.official&&!q.official)return false;
    return true;
  }
  const score=q=>sort==="work"?q.p.leave:sort==="days"?Math.abs(q.days-10):q.price??Infinity;
  const order=(a,b)=>score(a)-score(b)||(a.price??Infinity)-(b.price??Infinity)||a.p.leave-b.p.leave||a.legs[0].date.localeCompare(b.legs[0].date)||a.id.localeCompare(b.id);
  const quality=q=>q.type==="seller"?(fresh(q)?0:1):q.type==="market"?2:3;
  const redText=p=>p.outRed&&p.inRed?"來回紅眼":p.inRed?"回程紅眼":p.outRed?"去程紅眼":"非紅眼";
  const homeText=p=>({office:"落機返工",weekend:"週末抵港",holiday:"公假抵港",wfh:"到港 WFH",wifi:"機上 WFH",leave:"抵港要請假"})[p.returnKind];
  const priceLabel=q=>q.type==="table"?"班表參考":(fresh(q)?"":"上次")+(checkout(q)?"來回連稅":"比價網參考");
  const priceText=q=>q.price?"HK$"+cash(q.price):"未核價";
  const priceBlock=q=>q.price?price(q):'<strong class="noPrice">未核價</strong>';
  const marked=(yes,attribute="selected")=>yes?" "+attribute:"";
  const short=d=>Number(d.slice(5,7))+"/"+Number(d.slice(-2));
  const btnClose='<button class="iconBtn" id="close" type="button" aria-label="關閉">'+icon("close")+'</button>';
  function sheet(title,body,mode=""){
    const box=$("#feedback");
    if(box)document.body.append(box);
    dialog.className="sheet "+mode;
    dialog.dataset.mode=mode;
    dialog.innerHTML='<div class="paper"><div class="sheetHead"><h2 id="dialogTitle">'+title+'</h2>'+btnClose+'</div>'+body+'</div>';
    $("#close").onclick=()=>dialog.close();
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
  }
  function ticket(q,tag){
    const on=saved.has(q.id),picked=selected.has(q.id),p=q.p;
    const line=l=>`<div class="hop"><span><b>${md(l.date)}</b> <span class="wk${P.isRed(l.date)?" isRed":""}">${week(l.date)}</span></span><span>${l.dep} – ${l.arr}${l.date!==l.arrive?"<sup>+1</sup>":""}</span><small>${l.number}</small></div>`;
    return `<article class="ticket${fresh(q)?"":" past"}${picked?" picked":""}" data-id="${q.id}" aria-label="${names(q)} ${numbers(q)} ${priceText(q)}">
      <div class="airInfo"><h3 class="airName">${names(q)}</h3>${tag?'<span class="badge">'+tag+'</span>':""}</div>
      <div class="hops">${q.legs.map(line).join("")}</div>
      <p class="leave">請 ${p.leave} 日假</p>
      <div class="ticketPrice">${priceBlock(q)}${q.price?'<p class="priceNote">'+mark(q)+'</p>':""}</div>
      <div class="acts">
        <button class="iconBtn pick" aria-pressed="${picked}" aria-label="${picked?"移除比較":"加入比較"} ${numbers(q)}" title="比較">${icon("compare",19,picked)}</button>
        <button class="iconBtn star${on?" isOn":""}" aria-pressed="${on}" aria-label="${on?"取消收藏":"收藏"} ${md(q.legs[0].date)} ${numbers(q)}" title="收藏">${icon("heart",19,on)}</button>
        <button class="iconBtn detailButton" aria-label="睇 ${numbers(q)} 詳情">${icon("more",19)}</button>
      </div>
    </article>`;
  }
  function updateTray(){
    for(const id of selected)if(!byId(id))selected.delete(id);
    $("#compare").innerHTML=icon("compare",20)+(selected.size?'<span class="count">'+selected.size+'</span>':"");
    $("#tray").hidden=!selected.size;
    $("#selection").textContent="已揀 "+selected.size+" / 3 組";
    $("#openCompare").textContent=selected.size===1?"比較同日航班":"比較航班";
  }
  let initiated=0,booting=false,elapseTimer=0,waiting=false;
  let batch=null,liveView=false,busy=false,failure="",queries=[],limitLive=3;
  const currentRows=()=>batch?.rows||[];
  const liveKey=q=>trip?.confirmed?.get(q.id)===q.observedAt||
    currentRows().some(r=>r.quote&&key(r.quote)===q.id&&r.quote.observedAt===q.observedAt);
  const hasLivePrice=()=>currentRows().some(r=>r.quote&&fresh(r.quote))||
    !!trip?.visit&&all.some(q=>liveKey(q)&&fresh(q));
  function scoped(){
    if(onlySaved)return all.filter(q=>saved.has(q.id));
    return liveView?all.filter(q=>liveKey(q)&&fresh(q)):all;
  }
  const eligibleDates=()=>{
    if(trip?.visit)return [...trip.dates];
    if(trip)return [trip.date];
    if(filters.date)return [filters.date];
    if(filters.out&&filters.back)return [filters.out+"/"+filters.back];
    const relax={...filters,source:"any",max:0};
    const within=q=>(!filters.out||q.legs[0].date===filters.out)&&(!filters.back||q.legs[1].date===filters.back);
    const candidates=all.filter(q=>matches(q,relax));
    const quoted=candidates.filter(q=>q.type==="seller"&&q.price&&!q.previousFlight);
    const shortlist=quoted.length?quoted:candidates;
    const sorted=shortlist.filter(q=>q.price).sort((a,b)=>a.price-b.price||a.p.leave-b.p.leave);
    const quick=[...shortlist].sort((a,b)=>a.p.leave-b.p.leave||(a.price??Infinity)-(b.price??Infinity)||Math.abs(a.days-10)-Math.abs(b.days-10));
    const ready=sorted.length||quick.length?sorted:all.filter(q=>q.price&&!q.previousFlight&&within(q)).sort((a,b)=>a.price-b.price);
    const featured=[...live.pick(quoted.filter(recommended)),...live.pick(quoted)].map(p=>p.q);
    const lowest=ready.find(checkout)||ready[0];
    const picks=[lowest,...featured,quick.find(q=>!lowest||pair(q)!==pair(lowest)),...ready,...quick].filter(Boolean);
    const keys=[...new Set(picks.map(pair))].slice(0,2);
    if(keys.length)return keys;
    const possible=dateKeys.filter(d=>(!filters.out||d.startsWith(filters.out))&&(!filters.back||d.endsWith(filters.back)));
    if(possible.length)return possible.slice(0,2);
    const day=hk(Date.now()).slice(0,10);
    const length=Math.max(filters.minDays,Math.min(filters.maxDays||10,10))-1;
    return [28,56].map(n=>P.add(day,n)+"/"+P.add(day,n+length));
  };
  // One press checks one date pair. Unless a person chose the dates, take
  // the cheapest pair, then the one needing least leave, that the shared
  // job would accept. Nobody is told "just checked" while others wait.
  function pressDate(){
    const dates=eligibleDates();
    if(trip||filters.date||filters.out&&filters.back)return dates[0];
    const log=data.log?.history||[];
    const due=d=>{
      const last=log.find(r=>r.date===d);
      return !(last?.count>0&&Date.now()-last.at<(last.count===4?6:1)*3600000);
    };
    const relax={...filters,source:"any",max:0};
    const more=all.filter(q=>matches(q,relax))
      .sort((a,b)=>(a.price??Infinity)-(b.price??Infinity)||a.p.leave-b.p.leave||Math.abs(a.days-10)-Math.abs(b.days-10)).map(pair);
    return [...new Set([...dates,...more])].find(d=>due(d)&&clockRanges.eligible(d,todayHK()))||dates[0];
  }
  const phaseText=(row)=>live.phases[row.phase]||"未核實";
  function reasons(q){
    const f=filters,p=q.p,bad=[];
    if(f.max&&q.price>f.max)bad.push("超過 HK$"+cash(f.max)+" 上限");
    if(f.date&&pair(q)!==f.date||f.out&&q.legs[0].date!==f.out||f.back&&q.legs[1].date!==f.back)bad.push("日期不符");
    if(p.leave>f.leave)bad.push("要請 "+p.leave+" 日假，超過 "+f.leave+" 日上限");
    if(p.days<f.minDays||f.maxDays&&p.days>f.maxDays)bad.push("行程日數不符");
    if(f.office&&minute(q.legs[0].dep)<P.rules(rules).ready)bad.push("早過收工後最早起飛時間 "+P.clock(P.rules(rules).ready));
    if(f.offline&&p.wifiDays)bad.push("要靠機上 Wi-Fi 返工");
    if(f.arrival!=="any"&&!matches(q,{...defaults,arrival:f.arrival}))bad.push("抵港返工條件不符");
    if(f.publicHoliday&&!p.holidays)bad.push("無跨公假");
    if(f.red!=="any"&&!matches(q,{...defaults,red:f.red}))bad.push("紅眼機條件不符");
    if(f.official&&!q.official)bad.push("無兩程官網班表對照");
    if(f.source!=="any"&&!matches(q,{...defaults,source:f.source}))bad.push("報價來源或時效不符");
    return bad;
  }
  function airlineButtons(){
    const group=scoped().filter(forTrip);
    $("#airlines").innerHTML=["",...ops].map(op=>{
      const rows=currentRows().filter(r=>!op||r.op===op);
      const candidates=group.filter(q=>q.price&&q.type==="seller"&&(!op||q.op===op));
      const offers=candidates.filter(q=>matches(q,{...filters,op})).sort((a,b)=>Number(fresh(b))-Number(fresh(a))||a.price-b.price);
      const best=offers.find(q=>!q.previousFlight)||offers[0];
      const pending=rows.find(r=>live.ongoing.includes(r.phase)&&r.phase!=="waiting")||rows.find(r=>r.phase==="waiting");
      let text;
      if(best)text="$"+cash(best.price);
      else if(candidates.length)text="篩選已隱藏";
      else if(liveView&&failure)text="未能確認";
      else if(liveView&&busy&&pending)text=phaseText(pending);
      else if(liveView&&busy)text="等候查價";
      else if(liveView&&rows.length)text=rows.some(r=>r.quote)?"報價已過期":phaseText(rows[0]);
      else if(group.some(q=>q.op===op&&q.type==="market"))text="有參考價";
      else text="未核價";
      return `<button data-op="${op}" aria-pressed="${filters.op===op}">
       <span class="longName">${op?opName(op):"全部航司"}</span><span class="shortName">${({UO:"快運",CX:"國泰",JL:"日航",NH:"ANA"})[op]||op||"全部"}</span>
       <small>${text}</small></button>`;
    }).join("");
  }
  const timeOf=n=>hk(n).slice(0,10)===hk(Date.now()).slice(0,10)?hk(n).slice(11,16):stamp(n);
  const knownPrices=()=>new Map(all.filter(q=>q.type==="seller"&&!q.previousFlight)
    .map(q=>[q.op+pair(q),{id:q.id,price:q.price,at:q.observedAt}]));
  let beforeCheck=knownPrices();
  // Two words that must stay beside a price: what kind it is and its age.
  const mark=q=>(checkout(q)?fresh(q)?"連稅":"舊價":"參考價")+" "+timeOf(q.observedAt);
  function flightStamp(q){
    const time=timeOf(q.observedAt);
    if(!fresh(q))return "上次 "+time;
    const old=beforeCheck.get(q.op+pair(q));
    if(old&&old.at<q.observedAt){
      if(old.id!==q.id)return "班號更新 "+time;
      return (old.price===q.price?"同價 ":"新價 ")+time;
    }
    return "已核 "+time;
  }
  function proposal(q,tag,anchor,old=false){
    const [a,b]=q.legs,p=q.p;
    const when=old||busy&&!liveKey(q)?"上次 "+timeOf(q.observedAt):q.source==="google"?"參考 "+timeOf(q.observedAt):flightStamp(q);
    if(q.source==="google"&&tag==="已核價")tag="最新價";
    const line=(l,i)=>'<span class="tripLeg"><span class="tripCode">'+(i?"回":"去")+'</span><span class="legDate">'+md(l.date)+" "+weekTag(l.date)+'</span><span class="tripTime">'+l.dep+'<span class="dash"> – </span>'+l.arr+(l.date!==l.arrive?'<sup>+1</sup>':"")+"</span></span>";
    return `<button class="deal${old?" earlier":""}" data-flight="${q.id}" aria-label="${tag}，${names(q)}，${md(a.date)}星期${week(a.date)}至${md(b.date)}星期${week(b.date)}，${numbers(q)}，${checkout(q)?"連稅":"比價網參考"} ${priceText(q)}，請假 ${p.leave} 日，${when}，睇詳情">
      <span class="dealTag">${tag}</span>
      <span class="dealPrice"><small>HK$</small>${cash(q.price)}</span>
      <span class="asOf">${old||busy&&!liveKey(q)||q.source==="google"?mark(q):when}</span>
      <span class="dealDates">${md(a.date)} ${weekTag(a.date)} – ${md(b.date)} ${weekTag(b.date)}</span>
      <span class="dealAir">${names(q)}</span>
      <span class="dealTrip">${line(a,0)}${line(b,1)}</span>
      ${trip?.visit?'<span class="stayProof">羽田 · '+short(a.arrive)+' '+a.arr+' 到　'+short(b.date)+' '+b.dep+' 走</span>':""}
      ${redLine(q)}
      <span class="dealLeave">請 ${p.leave} 日假</span>
      <span class="dealGo" aria-hidden="true">睇詳情</span>
    </button>`;
  }
  function backgroundInfo(){
    const panel=$("#daily"),log=data.log;
    panel.hidden=live.local||!log||!!trip||busy||liveView;
    if(panel.hidden)return;
    const states=log.results.filter(d=>!d.evening).flatMap(d=>Object.values(d.status));
    const extra=log.results.find(d=>d.evening);
    const count=states.filter(s=>s==="verified").length;
    const old=Date.now()-log.finished>18*3600000;
    $("#dailyLabel").textContent=(count?"":"未核到新價 · ")+timeOf(log.finished)+" 更新";
    panel.classList.toggle("late",old||!count);
    if(!panel.open)return;
    const days=log.results.map(r=>{
      const lines=live.operators.map(op=>{
        const status=r.status[op];
        const receipt=(window.haneda?.quotes||[]).find(q=>pair(q)===r.date&&q.legs[0].op===op&&q.observedAt>=log.began-720000&&q.observedAt<=log.finished+10000);
        const expired=!receipt||Date.now()-receipt.observedAt>=2*day||receipt.legs[0].date<=todayHK();
        const caption=status==="verified"?(expired?"已過期":"HK$"+cash(receipt.price)+" · "+timeOf(receipt.observedAt)):
          status==="skipped"?"今輪未查":live.phases[status]||"未核實";
        return '<li><b>'+opName(op)+'</b><span>'+caption+'</span></li>';
      }).join("");
      return '<section class="dailyDay"><h3>'+labelDates(r.date)+(r.evening?" · 晚去早返":"")+'</h3><ul>'+lines+'</ul></section>';
    }).join("");
    const coverage=log.history.filter(x=>Date.now()-x.at<14*day).length;
    $("#dailyBody").innerHTML='<div class="dailyGrid">'+days+'</div>'+(extra?'<p>另查星期四 18:00 或之後由香港出發、星期一 07:30 或之前抵港嘅航班。實際扣假會跟你嘅返工同 WFH 設定計。</p>':"")+'<p>每日約 08:17、12:17、20:17 喺後台輪換查價，唔使開住呢頁。最近 14 日後台查過 '+coverage+' 組日期。時間以香港時間顯示，未核到價唔代表冇機位。</p><a href="https://github.com/heymian-dotcom/haneda-flights/actions/workflows/prices.yml" target="_blank" rel="noopener noreferrer">查看更新紀錄</a>';
  }
  // The allowance is read from the last published check. Never present an
  // estimate as the provider's own count, and always say when it was read.
  // A narrow screen moves a whole sentence down before it splits one.
  const sentences=list=>list.filter(Boolean).map(s=>'<span class="line">'+s+'</span>').join("");
  let pressReady=false,pressing="";
  function manualLeft(){
    const q=data.log?.quota;
    return globalThis.hanedaQuota?.valid(q)&&!hanedaQuota.renewed(q)?hanedaQuota.split(q).manual:0;
  }
  function quotaInfo(){
    const box=$("#quota"),q=data.log?.quota;
    box.hidden=live.local||onlySaved||!globalThis.hanedaQuota?.valid(q);
    if(box.hidden)return;
    const {reserved,manual,presses}=hanedaQuota.split(q);
    const renew=q.resetAt>Date.now()?md(hk(q.resetAt).slice(0,10)):"";
    const over=hanedaQuota.renewed(q),none=manual<hanedaQuota.AUTO;
    box.className=over?"":none?"out":presses<=3?"low":"";
    $("#quotaText").textContent=over?"Google Flights 查價額度已經續期":
      "今個月用咗 "+Math.max(0,q.limit-q.left)+" 次，仲剩 "+q.left+" 次";
    $("#quotaBar").hidden=over;
    $("#quotaBar i").style.width=Math.min(100,100*q.left/q.limit)+"%";
    const again=renew?"，"+renew+"續期後再有":"，續期後再有";
    const notes=over?["下次自動更新之後會顯示新數字。"]:
      none?["手動額度已經用完"+again+"。",reserved&&"餘下留畀每日三次自動更新。"]:
      [pressReady?presses<=3&&"手動大約仲可以查 "+presses+" 組日期。":"手動查價暫未開通。"];
    $("#quotaNote").innerHTML=sentences(notes);
    box.title=timeOf(q.checked)+" 讀取";
  }
  function serviceInfo(){
    const routes=live.serviceMap(data),section=$("#routeLog");
    section.hidden=!routes.length;
    if(section.hidden)return;
    const added=routes.filter(l=>l.added).length;
    $("#routeStatus").textContent="羽田直航班表 · "+routes.length+" 個班號"+(added?" · 新見 "+added+" 個":"");
    if(!section.open)return;
    const direction=i=>'<section><h3>'+(i?"羽田 HND → 香港 HKG":"香港 HKG → 羽田 HND")+'</h3>'+
      routes.filter(l=>l.i===i).map(l=>'<div class="flightRow"><b>'+l.number+(l.added?"<em>新見</em>":"")+'<small>'+opName(l.op)+'</small></b><span>'+short(l.date)+' ('+week(l.date)+')</span><span>'+l.dep+' – '+l.arr+(l.arrive!==l.date?'<sup>+1</sup>':'')+'<small>'+stamp(l.checked)+' 查</small></span></div>').join("")+'</section>';
    $("#services").innerHTML='<p>每個班號列出最近查到嘅一個航班日期，起降時間以當地為準。「新見」指過去 14 日首次喺班表見到，實際首航日可能更早。班表未確認餘位同票價。</p><div class="serviceCols">'+direction(0)+direction(1)+'</div>';
  }
  $("#daily").ontoggle=backgroundInfo;
  $("#routeLog").ontoggle=serviceInfo;
  function recommend(){
    const el=$("#proposals");
    $("#spotlight").hidden=$("#search").hidden=onlySaved;
    const eligible=all.filter(q=>q.type==="seller"&&q.price&&!q.previousFlight&&matches(q,filters));
    const active=eligible.filter(q=>liveKey(q)&&fresh(q));
    const recent=eligible.filter(recommended);
    // Rank only comparable prices. While waiting for the first receipt, keep
    // earlier options visible with their real timestamp. Never overwrite a
    // live response with an older price for the same airline and dates.
    const current=liveView?active:recent;
    // Preserve the opening choices until a real quote arrives. If an
    // explicit date was selected, keep the list scoped to those dates.
    const sameDates=liveView&&(!busy||filters.date||filters.out||filters.back)?eligible.filter(q=>queries.includes(pair(q))):[];
    const waitingFor=sameDates.length?sameDates:eligible;
    const checked=waitingFor.filter(fresh);
    const pool=current.length?current:checked.length?checked:waitingFor;
    const chosen=pool.some(checkout)?pool.filter(checkout):pool;
    const cards=live.pick(chosen);
    // The latest rotating check may concern more expensive dates. Keep
    // a previously cheaper receipt visible and put it in the next refresh.
    if(!liveView&&!busy&&!trip&&cards.length){
      const cheaper=eligible.filter(q=>checkout(q)&&!chosen.includes(q)&&q.price<cards[0].q.price)
        .sort((a,b)=>a.price-b.price||b.observedAt-a.observedAt)[0];
      if(cheaper)cards.splice(1,cards.length===3?1:0,{q:cheaper,tag:"上次更平"});
    }
    const past=!!failure&&!busy&&!active.length||!current.length&&(busy||!recent.length||liveView);
    const title=onlySaved?"收藏航班":filters.op?(opName(filters.op)+"精選"):"低價推介";
    $("#pickTitle").textContent=trip?.visit?"東京行程推介":trip?"自訂行程":cards.length?title:"精選來回";
    $("#pickIntro").textContent="";
    let html=cards.map(({q,tag})=>proposal(q,tag==="已核價"&&past?"上次報價":tag,cards[0].q,past||tag==="上次更平")).join("");
    if(chosen.length&&cards.length<3&&(busy||!liveView)){
      const backup=eligible.filter(q=>!chosen.includes(q)&&!cards.some(c=>c.q===q)&&!currentRows().some(r=>r.op===q.op&&r.date===pair(q)&&r.quote));
      const pending=q=>busy&&queries.includes(pair(q));
      const next=[...live.pick(backup.filter(pending)),...live.pick(backup.filter(q=>!pending(q)))];
      for(const {q} of next.slice(0,3-cards.length))html+=proposal(q,pending(q)?"待覆核":"上次報價",null,true);
    }
    if(!html){
      const alternative=filters.max&&all.filter(q=>q.type==="seller"&&!q.previousFlight&&q.price>filters.max&&matches(q,{...filters,max:0})).sort((a,b)=>Number(fresh(b))-Number(fresh(a))||a.price-b.price)[0];
      if(alternative){
        $("#pickIntro").textContent="暫時超出預算";
        html=proposal(alternative,"高 $"+cash(alternative.price-filters.max),null,!fresh(alternative));
      }else{
        const msg=busy?"正在核對來回連稅價。第一個符合條件嘅結果會即時出現。":
          trip?.visit?"暫時未有已核價嘅航班可以配合所有日子同篩選條件。試吓其他來回日子，或者調整時段。":
          trip?"呢組日期同時段暫時未有符合條件嘅已核價航班。可以更改時段或查看查價明細。":countFilters(filters)?"暫時未有符合你條件嘅已核價航班。":"暫時未有近期可核實嘅連稅價。";
        html='<p class="noDeal">'+msg+"</p>";
      }
    }
    if(el._markup!==html){
      const focus=document.activeElement?.dataset.flight;
      el.innerHTML=html;el._markup=html;
      if(focus)Array.from(el.children).find(b=>b.dataset.flight===focus)?.focus({preventScroll:true});
    }
    el.dataset.count=el.childElementCount;
  }
  function runClock(){
    const s=Math.max(0,Math.floor((Date.now()-initiated)/1000));
    $("#elapsed").textContent=busy?Math.floor(s/60)+":"+String(s%60).padStart(2,"0"):"";
    if(busy&&s>=120&&$("#runText").textContent.includes("首個新價約需")){
      $("#runText").textContent=$("#runText").textContent.split(" · ")[0]+" · 比平時耐，仍在核實";
    }
  }
  function statusPanel(){
    const bar=$("#refresh");
    bar.disabled=busy;
    bar.innerHTML=(busy?'<span class="loader"></span>':"")+(busy?"查價中":profile?.mode()==="first"?"私人查價":"查最新價");
    const rows=currentRows(),dates=busy||liveView?queries:eligibleDates();
    bar.title="查價日期 "+dates.map(s=>s.split("/").map(short).join(" – ")).join("、");
    const complete=rows.filter(x=>!live.ongoing.includes(x.phase)).length;
    const got=rows.filter(x=>x.quote&&fresh(x.quote)).length;
    const currentPhase=["schedule","checkout","flights","airline","search","retry"].find(k=>rows.some(r=>r.phase===k));
    const stage=live.phases[currentPhase]||"正連接報價";
    const progressText=got===rows.length&&got?"已核齊 "+got+" 個連稅價":got?("已核 "+got+" / "+rows.length+" 個價 · "+stage):
      (rows.length?stage+" · 首個新價約需 1–2 分鐘":"正連接四間航司嘅報價…");
    const ref=rows.filter(r=>r.quote?.source==="google"&&fresh(r.quote)).length;
    const doneLabel=ref?"今輪 "+(got-ref)+" 個售票頁連稅價 · "+ref+" 個參考價":
      got?"今輪核到 "+got+" / "+rows.length+" 個連稅價。":"";
    const label=busy&&pressing?"Google Flights 查緊 "+pressing.split("/").map(short).join(" – ")+" · 大約要 2 至 3 分鐘":busy&&loadingTimetable?"核對兩程營運班表 · 未用私人額度":busy&&usingPrivate?"私人 API 查價中 · 已有 "+got+" / "+rows.length+" 個報價":busy?(waiting?"另一組日期查緊 · 會自動接住查":progressText):
      [doneLabel,failure].filter(Boolean).join(" ");
    const recovery=$("#runRecovery");
    recovery.hidden=!live.local||busy||!failure;
    $("#runProfile").textContent=profile?.locked()?"解鎖私人 API":profile?.mode()?"檢查私人 API":"設定私人 API 做後備";
    $("#runStatus").hidden=!label;
    $("#runText").textContent=label;
    const fb=$("#runFallback");
    if(fb){
      const fallbackDates=!busy&&failure?(queries.length?queries:dates).filter(live.pairOK).slice(0,1):[];
      fb.hidden=!fallbackDates.length;
      fb.innerHTML=fallbackDates.map(d=>'<a href="'+googleDates(d)+'" target="_blank" rel="noopener noreferrer">去 Google Flights 睇 '+d.split("/").map(short).join("–")+'</a>').join("");
    }
    const steps={waiting:0,retry:0.1,search:0.18,airline:0.34,flights:0.5,checkout:0.72,schedule:0.9};
    const progress=complete+rows.reduce((n,r)=>n+(steps[r.phase]||0),0);
    $("#barFill").style.width=(busy?Math.min(99,Math.max(4,100*progress/(rows.length||1))):100)+"%";
    $("#meter").hidden=!busy;
    $("#runMore").hidden=!rows.length;
    $("#history").hidden=!got;
    $("#history").textContent=liveView?"睇埋過往報價":trip?.visit?"只睇今次新價":"只睇今輪結果";
    $("#runTable").hidden=!rows.length;
    const open=$("#runTable").open;
    $("#runTable").innerHTML=rows.length?'<summary>查價明細</summary>'+rows.map(row=>
       `<div class="checkRow"><span>${opName(row.op)}</span><span>${row.date.split("/").map(short).join(" – ")}</span><b>${row.quote?(fresh(row.quote)?(row.quote.source==="google"?"參考 ":"")+"HK$"+cash(row.quote.price):"報價已過期"):!busy&&live.ongoing.includes(row.phase)?"未完成":phaseText(row)}</b></div>`).join(""):"";
    $("#runTable").open=open;
    runClock();
  }
  function explain(visible){
    const el=$("#explain"),op=filters.op;
    el.replaceChildren();el.hidden=true;
    if(onlySaved||visible.some(q=>q.type==="seller"&&q.price))return;
    const possible=scoped().filter(q=>forTrip(q)&&q.type==="seller"&&q.price&&(!op||q.op===op)).sort((a,b)=>a.price-b.price);
    const hidden=possible[0];
    const why=hidden&&reasons(hidden);
    if(why?.length){
      const msg=document.createElement("span");
      msg.textContent=names(hidden)+" "+numbers(hidden)+" · "+priceLabel(hidden)+" "+priceText(hidden)+"，"+why.join("、")+"。";
      const clear=document.createElement("button");
      clear.textContent=op?"睇返"+opName(op):"放寬篩選";
      clear.className="textBtn";
      clear.onclick=()=>{filters={...defaults,op};store("filters",filters);render();};
      el.append(msg,clear);el.hidden=false;
    }else if(op){
      const row=currentRows().find(r=>r.op===op);
      el.textContent=liveView&&row?(opName(op)+" · "+(row.quote?"已過 15 分鐘，請再查價。":phaseText(row)+"。未核到價唔代表冇航班。")):
        "暫時未有符合條件嘅"+opName(op)+"售票頁總額。可以撳「查最新價」再核價。";
      el.hidden=false;
    }
  }
  function refreshOffers(rows){
    const prior=dialog.open&&dialog.dataset.mode==="flight"?byId(dialog.dataset.id):null;
    if(mergePrices(rows,trip?tripPrices:original)){
      all=cleanPrices();
      if(prior){
        const updated=byId(prior.id);
        if(updated&&(prior.observedAt!==updated.observedAt||prior.previousFlight!==updated.previousFlight)){
          const scroll=dialog.scrollTop;
          details(updated,!!$("#returnCompare"));
          dialog.scrollTop=scroll;
        }
      }else if(dialog.open&&dialog.dataset.mode==="comparison")compare(lastComparison);
    }
  }
  function accept(next){
    waiting=false;batch=next;
    const rows=next.rows.filter(r=>r.quote).map(r=>({...r,started:next.started}));
    if(rows.length){
      if(trip?.visit)for(const {quote} of rows)trip.confirmed.set(key(quote),quote.observedAt);
      const receipts=rows.filter(r=>r.quote.source!=="google");
      if(!trip?.time&&!next.personal)live.cache(receipts);
      if(next.personal&&mergePrices(rows.filter(r=>r.quote.source==="google"),privatePrices))all=cleanPrices();
      refreshOffers(receipts);
    }
    render();
  }
  function failText(e){
    const messages={offline:"即時查價服務暫停，未有新價。",time:"請檢查指定時段。",dates:"呢組日期暫時未能查價。",busy:"另一組日期查緊，保留上次核價時間。",cooldown:"啱啱查過，請稍等片刻再試。",expired:"查價逾時，未能核實新價。",invalid:"資料未能核實，未有新價。",
      quota:"今個月嘅手動查價額度已經用完。",recent:"呢組日期啱啱查過，唔使再用額度。",limit:"今日手動查價次數已滿，聽日再試。",failed:"Google Flights 今次查唔到價。"};
    return messages[e.message]||"暫時連唔到查價服務，未能核實新價。";
  }
  const dateSelection=()=>JSON.stringify([filters.date,filters.out,filters.back,trip?.date,trip?.dates,trip?.time]);
  function leaveSearch(){
    revision++;clearInterval(elapseTimer);profile?.cancel();
    usingPrivate=false;loadingTimetable=false;privatePrices=[];
    busy=false;waiting=false;pressing="";liveView=false;batch=null;failure="";queries=[];
    selected.clear();onlySaved=false;live.remember(null);
  }
  // A cheaper combination found in a previous "more dates" round can
  // now lead the first live check. These lookups only read receipts.
  // They never count as new results or delay a search indefinitely.
  function mergeCalendar(days=[]){
    let changed=false;
    for(const day of days){
      const i=data.calendar.findIndex(x=>x.i===day.i&&x.date===day.date);
      if(i<0)data.calendar.push(day);
      else if(data.calendar[i].checked<day.checked)data.calendar[i]=day;
      else continue;
      changed=true;
    }
    if(changed){rebuildDates();all=cleanPrices();serviceInfo();}
  }
  async function readEarlier(dates,time,obsolete){
    try{
      const state=await live.recent(dates,time);
      if(obsolete())return;
      mergeCalendar(state.calendar);
      if(!state.rows.length)return;
      refreshOffers(state.rows);render();
    }catch{/* Offline reads must not prevent a new price check. */}
  }
  async function shortlistVisit(time,obsolete){
    const extra=planVisit(time).filter(d=>!queries.includes(d)).slice(0,2).sort();
    const groups=extra.length?[queries,extra]:[queries];
    const receipts=Promise.all(groups.map(dates=>readEarlier(dates,time,obsolete)));
    let timer;
    try{
      await Promise.race([receipts,new Promise(done=>{timer=setTimeout(done,1800);})]);
    }finally{clearTimeout(timer);}
    if(obsolete())return;
    const considered=new Set(groups.flat());
    const ranked=planVisit(time).filter(d=>considered.has(d)).slice(0,2);
    if(ranked.length)trip.dates=ranked;
    trip.matching=false;
    queries=[...trip.dates].sort();
    beforeCheck=knownPrices();
  }
  function noPrices(rows){
    const has=phase=>rows.some(r=>r.phase===phase);
    const msg=has("challenge")?"售票網站要求驗證，已停止查價。":
      has("timeout")?"售票頁逾時，未核到新價。":
      rows.length&&rows.every(r=>["window","time"].includes(r.phase))?"未見符合指定時間嘅報價。":
      has("unmatched")||has("operator")?"班號或時間未能同當日班表核對。":
      has("tax")?"售票頁未列齊稅費。":has("unavailable")?"報價來源未能連上。":"今輪未核到新價。";
    return msg+" 之前嘅價錢保留原有查價時間。";
  }
  async function checkNow(resume,autoDates,queued=false){
    if(busy)return;
    const token=++revision,obsolete=()=>token!==revision;
    queries=resume?.dates||autoDates||eligibleDates().sort();
    const time=trip?.time;
    const manual=!resume&&!autoDates;
    const personal=manual?profile?.mode():null,privateOnly=personal==="first";
    if(privatePrices.length){privatePrices=[];all=cleanPrices();}
    usingPrivate=privateOnly;
    if(!queries.length||!queries.every(d=>clockRanges.eligible(d,todayHK()))){
      failure="請揀聽日起 90 日內出發，回程最多相隔 34 晚。";render();return;
    }
    if(trip?.visit){
      saveVisit(trip.visit);
      trip.matching=!resume&&!trip.tried.size;
      for(const q of tripPrices)if(queries.includes(pair(q)))trip.confirmed.delete(key(q));
    }
    busy=true;waiting=queued;batch=null;failure="";liveView=true;limitLive=3;
    if(!autoDates&&!resume){beforeCheck=knownPrices();onlySaved=false;selected.clear();}
    initiated=Date.now();
    elapseTimer=setInterval(runClock,1000);
    render();
    let cancelled=false,pressed=false;
    try{
      if(trip?.matching&&!privateOnly){
        await shortlistVisit(time,obsolete);
        if(obsolete())return;
        render();
      }else if(trip&&!resume&&!privateOnly)readEarlier(queries,time,obsolete);
      if(trip?.visit&&privateOnly)trip.matching=false;
      if(trip?.visit)for(const d of queries)trip.tried.add(d);
      const selection=dateSelection();
      const update=next=>{if(!obsolete())accept(next);};
      let publicFailure="";
      if(!privateOnly){
        // Fetch any newer published board concurrently. It can improve
        // history, but only the live job can provide a fresh result.
        if(manual)pullBoard(obsolete).catch(()=>{});
        try{
          if(resume?.rows)accept(resume);
          await live.run(queries,update,resume,{
            busy:queued,time,obsolete,
            waiting:personal?undefined:()=>{if(!obsolete()&&!waiting){waiting=true;statusPanel();}},
            cancel:()=>obsolete()||selection!==dateSelection()||document.hidden||onlySaved
          });
        }catch(e){
          if(obsolete()||e.message==="cancelled")throw Error("cancelled");
          live.remember(null);
          publicFailure=failText(e);
          // The press may have opened since this page was loaded.
          if(manual&&!personal&&!pressReady&&!live.local){
            pressReady=await live.pressOpen();
            if(obsolete())throw Error("cancelled");
            if(pressReady)quotaInfo();
            else if(!["busy","cooldown"].includes(e.message))publicFailure="手動查價暫未開通，今次冇用到額度。下面係最近自動查到嘅價。";
          }
          // The live browser is away. A person's own press, and only that,
          // may use the shared allowance for one date pair.
          if(manual&&!personal&&time&&pressReady)publicFailure="共用額度只可以查全日航班。清除指定時段之後再撳一次。";
          if(manual&&!personal&&!time&&pressReady&&manualLeft()<hanedaQuota.AUTO&&data.log?.quota)publicFailure=failText(Error("quota"));
          if(manual&&!personal&&!time&&pressReady&&manualLeft()>=hanedaQuota.AUTO&&!["busy","cooldown"].includes(e.message)){
            const chosen=pressDate();
            queries=[chosen];pressing=chosen;statusPanel();
            try{
              await live.press(chosen,{obsolete});
              if(obsolete())throw Error("cancelled");
              await pullBoard(obsolete);
              publicFailure=all.some(q=>pair(q)===chosen&&q.price&&fresh(q))?"":failText(Error("failed"));
              if(!publicFailure){pressed=true;return;}
            }catch(err){
              if(obsolete()||err.message==="cancelled")throw Error("cancelled");
              publicFailure=failText(err);
            }finally{if(!obsolete())pressing="";}
          }
          // Recover signed receipts from a dropped connection without
          // crediting a different job or any prior search to this one.
          await readEarlier(queries,time,obsolete);
        }
      }
      if(obsolete())return;
      const missing=currentRows().filter(r=>r.quote&&fresh(r.quote)).length<queries.length*4;
      if(personal&&missing&&profile.mode()===personal&&!document.hidden){
        // If the live job returned only a subset, its newly checked
        // calendars may now cover a previously unseen date pair.
        if(!privateOnly&&!publicFailure)await readEarlier(queries,time,obsolete);
        // An API-only search may be for entirely new dates. Fetch just the
        // missing timetables first. Do not repeat a failed public fare job.
        const needsSchedule=queries.filter(pair=>pair.split("/").some((date,i)=>
          !data.calendar.some(d=>d.date===date&&d.i===i&&d.checked<=Date.now()&&Date.now()-d.checked<86400000&&d.rows?.length)));
        if((live.local||privateOnly)&&needsSchedule.length&&!obsolete()&&profile.mode()===personal&&!document.hidden){
          loadingTimetable=true;statusPanel();
          const cancel=()=>obsolete()||profile.mode()!==personal||document.hidden;
          const days=await live.timetable(needsSchedule,{obsolete:cancel}).catch(()=>[]);
          if(!obsolete()){loadingTimetable=false;mergeCalendar(days);}
        }
        if(obsolete())return;
        if(document.hidden||profile.mode()!==personal)throw Error("cancelled");
        usingPrivate=true;waiting=false;statusPanel();
        try{
          const result=await profile.check({dates:queries,time,calendar:data.calendar,previous:currentRows(),update});
          if(obsolete())return;
          accept(result);
          if(result.problem)failure=profile.reason(result.problem);
        }catch(e){
          if(e.message==="cancelled"||obsolete())throw Error("cancelled");
          failure=profile.reason(e.code||e.message);
        }
      }else if(publicFailure)failure=publicFailure;
      if(!currentRows().some(r=>r.quote&&fresh(r.quote))&&!failure)failure=noPrices(currentRows());
      else if(missing&&!personal&&currentRows().some(r=>r.phase==="challenge"))failure="其他報價需要網站驗證，已停止餘下查價。";
    }catch(e){
      if(!obsolete()){
        cancelled=e.message==="cancelled";
        if(cancelled){if(document.hidden)firstVisit=true;}
        else failure=failText(e);
        live.remember(null);
      }
    }finally{
      if(!obsolete()){
        busy=false;waiting=false;usingPrivate=false;loadingTimetable=false;clearInterval(elapseTimer);
        if(manual&&!cancelled){
          try{profile.record(queries,time,trip?.visit,currentRows());}
          catch{feedback("呢部裝置未能保存查價紀錄。");}
        }
        if(trip?.visit){trip.matching=false;saveVisit(null);}
        if(pressed||!hasLivePrice())liveView=false;
        render();
        if(pressed)feedback("已更新 "+queries[0].split("/").map(short).join(" – ")+" 嘅參考價");
      }
    }
  }
  async function startBackground(readOnly=false){
    if(booting||busy||dialog.open||onlySaved||trip)return;
    booting=true;
    const targets=eligibleDates().sort(),token=revision;
    try{
      // This read runs after the static recommendations have painted.
      // Opening a populated board must never start a four-minute search.
      const state=await live.recent(targets);
      if(busy||token!==revision||onlySaved||trip)return;
      mergeCalendar(state.calendar);
      if(state.rows.length){live.cache(state.rows);refreshOffers(state.rows);render();}
      if(readOnly||all.some(q=>q.type==="seller"&&q.price&&!q.previousFlight))return;
      if(!document.hidden&&!dialog.open&&(state.online||state.active)){
        await checkNow(state.active,targets,state.busy);
      }
    }catch{/* An offline service cannot hide the last published board. */}
    finally{booting=false;}
  }
  let shown=6,tableLimit=0;
  function render(){
    const filtered=scoped().filter(q=>matches(q,filters));
    const active=countFilters(filters);
    const count=all.filter(q=>saved.has(q.id)).length;
    airlineButtons();statusPanel();recommend();explain(filtered);tripPanel();backgroundInfo();quotaInfo();
    $("#favorites").innerHTML=icon("heart",20,onlySaved)+'<span class="count">'+(count||"")+'</span>';
    $("#favorites").setAttribute("aria-pressed",String(onlySaved));
    $("#title").textContent=onlySaved?"收藏航班":filters.op?({UO:"快運",CX:"國泰",JL:"日航",NH:"ANA"})[filters.op]||"航班詳情":liveView?(trip?.visit?"已核價航班":"今輪航班"):"全部航班";
    $("#filters").innerHTML="篩選"+(active?" ("+active+")":"");
    $("#quickText").textContent=rules.start+" – "+rules.finish;
    $("#quick").title="更改返工同 WFH 設定";
    $("#clear").hidden=!active;
    $("#count").textContent=filtered.length+" 組";
    document.querySelectorAll("[data-sort]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.sort===sort)));
    const priced=filtered.filter(q=>q.price).sort((a,b)=>
      (sort==="price" ? Number(quality(a)!==0)-Number(quality(b)!==0)||Number(!!a.previousFlight)-Number(!!b.previousFlight) : 0)||order(a,b));
    const unpriced=filtered.filter(q=>!q.price).sort(order);
    $("#scope").textContent="";
    let html="";
    if(liveView&&!onlySaved){
      const picks=live.pick(priced);
      const top=picks.map(x=>x.q.id);
      const results=sort==="price"?[...picks.map(x=>x.q),...priced.filter(q=>!top.includes(q.id))]:priced;
      html=results.slice(0,limitLive).map(q=>ticket(q,picks.find(x=>x.q.id===q.id)?.tag||"")).join("");
      if(results.length>limitLive)html+='<button class="secondary expand" id="moreLive">再睇 '+(results.length-limitLive)+' 組即時報價</button>';
      if(!results.length){
        const heading=busy?"正在逐間核對航班":failure?"未能完成查價":scoped().length?"今輪未有符合條件嘅航班":"今輪暫時未有已核實票價";
        const info=busy?"有新結果就會即刻顯示，你可以繼續改篩選。":failure?"上次報價保留喺過往紀錄。":"可以睇查價明細，或者更改日期再查。";
        html='<div class="zero"><h3>'+heading+'</h3><p>'+info+'</p></div>';
      }
      list.innerHTML=html;updateTray();return;
    }
    if(priced.length){
      // Include each operator in the default preview, including CX even
      // when several cheaper departures occupy the first page.
      const preview=priced.filter((q,i)=>priced.findIndex(x=>x.op===q.op)===i);
      const arranged=sort==="price"&&!filters.op&&!onlySaved?[...preview,...priced.filter(q=>!preview.includes(q))]:priced;
      const displayed=arranged.slice(0,shown);
      html=displayed.map(q=>ticket(q,"")).join("");
      if(priced.length>shown)html+='<button class="secondary expand" id="more">再睇 '+(priced.length-shown)+' 組</button>';
    }
    if(unpriced.length){
      const first=[],rest=[],seen=new Set();
      for(const q of unpriced){
        if(!seen.has(q.op)){first.push(q);seen.add(q.op);}else rest.push(q);
      }
      const ordered=sort==="price"&&!filters.op?[...first,...rest]:unpriced;
      // With no fare to show, the timetable is the answer and opens by itself.
      const open=priced.length?tableLimit:Math.max(4,tableLimit);
      if(open)html+='<div class="tableTitle"><h3>未有票價嘅班次</h3></div>'+ordered.slice(0,open).map(q=>ticket(q,"")).join("");
      if(unpriced.length>open)html+='<button class="secondary expand" id="moreTable">'+(open?"再睇多啲班次":"睇未有票價嘅班次")+'</button>';
    }
    list.innerHTML=html||'<div class="zero"><h3>'+(onlySaved?"未有符合條件嘅收藏":"暫時未有符合條件嘅航班")+'</h3><p>'+(filters.out||filters.back?"呢組日期未必已查過。你可以放寬日期，或者比較其他已查行程。":"試吓放寬篩選條件，或者睇其他航空公司。")+'</p><button class="secondary" id="all">睇全部航班</button></div>';
    updateTray();
  }
  const clockFields=["香港起飛","羽田到埗","羽田起飛","香港到埗"];
  const tripForm=$("#tripForm"),depField=$("#departDay"),retField=$("#returnDay");
  let visitMode=false,visitDraft={events:[],buffer:true},eventRails=[];
  function describeTrip(a,b){
    const hint=a&&b&&P.add(a,1)===b?"只計跨夜抵港、玩足 3 日嘅航班。":
      !a||!b?"聽日起 90 日內出發，最少玩 3 個曆日。":
      "起飛日相隔 "+((Date.parse(b)-Date.parse(a))/day)+" 晚 · "+(rules.allowWFH?"已計年假同 WFH":"已計返工時間同年假");
    if($("#tripHint").textContent!==hint)$("#tripHint").textContent=hint;
  }
  const calendar=globalThis.hanedaCalendar.mount($("#datePicker"),{
    today:todayHK,describe:describeTrip,
    change(a,b){depField.value=a;retField.value=b;draft();},
    onDays(days){
      const old=new Map(visitDraft.events.map(e=>[e.date,e]));
      visitDraft.events=days.map(d=>old.get(d)||T.fullDay(d));
      renderEvents();draft();
    }
  });
  const clockInput=(i,end)=>'<div class="clockFace"><input type="time" step="60" id="clock'+i+(end?"End":"Start")+
    '" aria-label="'+clockFields[i]+(end?"最遲時間，留空到 23:59":"最早時間，留空由 00:00 起")+'"><span aria-hidden="true"></span></div>';
  const rail='<div class="timeRail" aria-hidden="true"><i></i><b></b><b></b>'+
    '<div class="railMarks"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div></div>';
  const clockLine=i=>'<div class="clockRow"><span>'+clockFields[i]+'</span>'+
    clockInput(i,false)+'<span>至</span>'+clockInput(i,true)+rail+'</div>';
  $("#timeSets").innerHTML=["去程 · 香港去羽田","回程 · 羽田返香港"].map((title,i)=>
    '<fieldset><legend>'+title+'</legend>'+clockLine(i*2)+clockLine(i*2+1)+'</fieldset>').join("");
  const clocks=Array.from($("#timeSets").querySelectorAll("input"));
  const rails=Array.from(document.querySelectorAll(".timeRail"),(track,i)=>
    globalThis.hanedaCalendar.timeRail(track,clocks[2*i],clocks[2*i+1],draft));
  const tripLabel=(time,empty="全日")=>time?time.map((value,i)=>{
    if(!value)return "";
    const [a,b]=value.split("-");
    const range=a==="00:00"?b+" 前":b==="23:59"?a+" 後":a+"–"+b+(a>b?"（跨午夜）":"");
    return clockFields[i]+" "+range;
  }).filter(Boolean).join(" · "):empty;
  const readTimes=()=>clockRanges.pack(clocks.map(input=>input.value));
  const presetTimes=()=>{
    const settings=P.rules(rules);
    const day=visitMode?visitDraft.events[0]?.date:depField.value;
    const wfh=rules.allowWFH&&day&&!rules.busyWeeks.includes(P.monday(day));
    return [wfh?rules.finish:settings.ready<1440?P.clock(settings.ready):null,settings.cutoff>=0?P.clock(settings.cutoff):null];
  };
  const stampTokyo=s=>short(s.slice(0,10))+" "+s.slice(11);
  const boundLabel=time=>["最遲 "+stampTokyo(time.arriveBy)+" 到羽田","最早 "+stampTokyo(time.leaveFrom)+" 起飛"];
  const pairLabel=dates=>dates.map(d=>d.split("/").map(short).join("–")).join("、");
  const eventLabel=e=>T.whole(e)?"全日":e.start+"–"+(e.end<e.start?"翌日 ":"")+e.end;
  function choiceLabel(x){
    if(!x.visit)return labelDates(x.date)+" · "+tripLabel(x.time);
    const {events}=x.visit;
    const days=events.every(T.whole)?events.map(e=>short(e.date)).join("、")+" 全日":
      events.map(e=>short(e.date)+" "+eventLabel(e)).join("、");
    return ["必須喺東京",days+"（日本時間）",tripLabel(x.time.clocks)].filter(Boolean).join(" · ");
  }
  const copyVisit=v=>({events:v.events.map(({date,start,end})=>({date,start,end})),buffer:v.buffer});
  const visitTrip=(visit,time,dates)=>({visit:copyVisit(visit),time,dates,tried:new Set(),confirmed:new Map()});
  let planCache,boardCache;
  function planVisit(time){
    // Changing the Tokyo dates may make a previously excluded flight
    // eligible again. Use the full board when editing another search.
    const different=trip&&JSON.stringify(trip.time)!==JSON.stringify(time);
    if(different&&boardCache?.source!==all)boardCache={source:all,offers:cleanPrices(false)};
    const pool=different?boardCache.offers:all;
    const signature=JSON.stringify([todayHK(),time,filters,rules,Math.floor(Date.now()/60000)]);
    if(planCache?.pool===pool&&planCache.signature===signature)return planCache.dates;
    const f={...filters,date:"",out:"",back:""};
    const offers=pool.filter(q=>q.type==="seller"&&matches(q,f,true)&&!q.previousFlight&&Date.now()-q.observedAt<2*day);
    const dates=T.candidates({today:todayHK(),time,filters:f,rules,holidays:window.haneda?.holidays,offers});
    planCache={signature,pool,dates};
    return dates;
  }
  function renderEvents(){
    const {events,buffer}=visitDraft;
    $("#visitBuffer").checked=buffer;
    $("#visitCount").textContent=events.length?"已揀 "+events.length+" 日":"可以揀一日或多日";
    $("#visitChips").innerHTML=events.map(e=>'<button type="button" data-remove="'+e.date+'" aria-label="移除'+md(e.date)+'">'+
      '<span>'+short(e.date)+'<span class="visitWeek"> ('+week(e.date)+')</span></span>'+icon("close",13)+'</button>').join("");
    $("#visitHours").hidden=!events.length;
    const face=(e,field)=>'<div class="clockFace"><input type="time" step="60" data-hour="'+field+'" value="'+e[field]+
      '" aria-label="'+md(e.date)+(field==="start"?"開始":"結束")+'時間，東京"><span aria-hidden="true"></span></div>';
    $("#eventTimes").innerHTML=events.map(e=>'<div class="clockRow visitRow" data-event="'+e.date+'"><span>'+
      short(e.date)+' ('+week(e.date)+')</span>'+face(e,"start")+'<span>至</span>'+face(e,"end")+rail+'</div>').join("");
    eventRails=Array.from($("#eventTimes").children,row=>{
      const [start,end]=row.querySelectorAll("input");
      const sync=globalThis.hanedaCalendar.timeRail(row.querySelector(".timeRail"),start,end,draft);
      return e=>{
        e.start=start.value;e.end=end.value;
        for(const el of [start,end])el.nextElementSibling.textContent=el.value||"––:––";
        row.children[2].textContent=e.end&&e.end<e.start?"翌":"至";
        sync();
        return !start.value||!end.value||start.validity.badInput||end.validity.badInput;
      };
    });
  }
  function setVisitMode(mode){
    visitMode=mode;
    $("#fixedMode").setAttribute("aria-pressed",String(!mode));
    $("#visitMode").setAttribute("aria-pressed",String(mode));
    $(".rangeSummary").hidden=mode;
    $("#visitSummary").hidden=$("#visitControls").hidden=!mode;
    if(mode){
      calendar.setDays(visitDraft.events.map(e=>e.date),depField.value);
      renderEvents();
    }else{
      $("#eventTimes").replaceChildren();eventRails=[];
      calendar.set(depField.value,retField.value);
    }
    draft();
  }
  $("#fixedMode").onclick=()=>{if(visitMode)setVisitMode(false);};
  $("#visitMode").onclick=()=>{
    if(!visitMode)setVisitMode(true);
    if(tripForm.getBoundingClientRect().top>45)tripForm.scrollIntoView({block:"start",behavior:"instant"});
  };
  $("#visitChips").onclick=e=>{
    const d=e.target.closest("[data-remove]")?.dataset.remove;
    if(d){calendar.remove(d);calendar.focus();}
  };
  $("#allDay").onclick=()=>{
    visitDraft.events=visitDraft.events.map(e=>T.fullDay(e.date));renderEvents();draft();
  };
  function draftVisit(clocks,message){
    const events=visitDraft.events;
    visitDraft.buffer=$("#visitBuffer").checked;
    const bad=eventRails.map((read,i)=>read(events[i])).some(Boolean);
    const full=events.every(T.whole);
    $("#visitHoursLabel").textContent=(full?"全日":events.length===1?eventLabel(events[0]):"自訂時段")+" · 日本時間";
    $("#allDay").disabled=full;
    let time,dates=[];
    if(bad)message="請填妥每一日嘅開始同結束時間，或者改為全日。";
    if(events.length&&!message){
      time=T.limits(visitDraft,clocks);
      dates=planVisit(time).slice(0,2);
      if(time.arriveBy.slice(0,10)<=todayHK())message="聽日先可以出發，趕唔切呢個時段。試吓改開始時間。";
      else if(Date.parse(time.leaveFrom.slice(0,10))-Date.parse(time.arriveBy.slice(0,10))>34*day)
        message="要配合所有日子，來回會超過 34 晚。請縮短日子嘅跨度。";
      else if(!dates.length)message="暫時配唔到來回日期。請檢查日子、時段、行程日數同請假上限。";
    }
    $("#airportLimits").hidden=!time;
    $("#airportLimits").innerHTML=time?boundLabel(time).map(x=>'<span>'+x+'</span>').join(""):"";
    $("#tripHint").textContent=!events.length?"喺日曆揀你要喺東京嘅日子，來回日期交畀我哋配。":
      dates.length?"暫配 "+pairLabel(dates)+"，會按最近核價調整。":"";
    $("#tripError").hidden=!message;
    $("#tripError").textContent=message;
    const same=trip?.visit&&JSON.stringify(trip.time)===JSON.stringify(time)&&JSON.stringify(trip.visit)===JSON.stringify(visitDraft);
    $("#tripGo").disabled=!dates.length||!!message||busy&&same;
    $("#tripGo").textContent=busy&&same?"查價中…":"配對並查價";
    return dates.length&&!message?visitTrip(visitDraft,time,dates):null;
  }
  function draft(){
    const today=todayHK(),a=depField.value,b=retField.value;
    calendar.update(a,b);
    rails.forEach(sync=>sync());
    let message="";
    if(!visitMode&&a&&(a<=today||a>P.add(today,90)))message="出發日要喺聽日起 90 日內。";
    else if(!visitMode&&a&&b&&b<=a)message="回程要遲過出發日。";
    else if(!visitMode&&a&&b&&b>P.add(a,34))message="來回起飛日最多相隔 34 晚。";
    else if(clocks.some(x=>x.validity.badInput))message="請填妥時間，或者清空唔需要嘅時段。";
    const time=readTimes();
    const [after,before]=presetTimes();
    $("#afterWork").disabled=!after;
    $("#beforeWork").disabled=!before;
    $("#afterWork").textContent=after?after+" 後出發":"翌日先趕到";
    $("#beforeWork").textContent=before?before+" 前抵港":"要前一日抵港";
    $("#afterWork").setAttribute("aria-pressed",String(time?.[0]===after+"-23:59"));
    $("#beforeWork").setAttribute("aria-pressed",String(time?.[3]==="00:00-"+before));
    $("#clockHint").textContent=tripLabel(time);
    clocks.forEach((input,i)=>{
      const value=input.value||(i%2?"23:59":"00:00");
      const face=input.nextElementSibling;
      if(face.textContent!==value)face.textContent=value;
      face.classList.toggle("unlimited",!input.value);
    });
    $("#resetTimes").disabled=!time;
    if(visitMode)return draftVisit(time,message);
    describeTrip(a,b);
    $("#tripError").hidden=!message;
    $("#tripError").textContent=message;
    const same=trip?.date===a+"/"+b&&JSON.stringify(trip.time)===JSON.stringify(time);
    $("#tripGo").disabled=!a||!b||!!message||busy&&same;
    $("#tripGo").textContent=busy&&same?"查價中…":busy?"改查呢組日期":same?"重新查四間":"查最新價";
    return !a||!b||message?null:{date:a+"/"+b,time};
  }
  function tripPanel(){
    const open=!tripForm.hidden;
    $("#openTrip").setAttribute("aria-expanded",String(open));
    $("#openTrip span").textContent=open?"收起日期":trip?.visit?"留東京 "+trip.visit.events.length+" 日":trip?trip.date.split("/").map(md).join(" – "):"自動揀低價日子";
    $("#refresh").hidden=open;
    $("#tripSelection").hidden=!trip;
    $("#visitSearch").hidden=!trip?.visit||open;
    if(trip?.visit&&!open){
      const pairs=pairLabel(trip.dates);
      $("#visitCoverage").textContent=boundLabel(trip.time).join(" · ");
      const line=document.createElement("span");
      line.textContent=trip.matching?"揀緊平又慳假嘅來回日子…":"今輪來回　"+pairs;
      $("#visitCoverage").append(line);
      $("#visitMore").hidden=busy||!planVisit(trip.time).some(d=>!trip.tried.has(d));
    }
    if(trip){
      $("#tripSelection").replaceChildren();
      const caption=document.createElement("span");
      caption.textContent=choiceLabel(trip);
      $("#tripSelection").append(caption);
      if(!open){
        const back=document.createElement("button");
        back.className="plain";back.textContent="自動推介";back.onclick=automatic;
        $("#tripSelection").append(back);
      }
    }
    if(open)draft();
  }
  function openTrip(selection,focus=true){
    tripForm.hidden=false;
    if(!depField.value||selection){
      const preset=selection||trip;
      visitMode=!!preset?.visit;
      if(visitMode)visitDraft=copyVisit(preset.visit);
      const first=byId($("#proposals .deal")?.dataset.flight);
      const dates=preset?.date||preset?.dates?.[0]||filters.date||first&&pair(first)||eligibleDates()[0];
      const [depart,back]=dates.split("/");
      depField.value=filters.out&&!selection&&!trip?filters.out:depart;
      retField.value=filters.back&&!selection&&!trip?filters.back:back;
      const ranges=preset?.time?.clocks||preset?.time;
      clocks.forEach((el,i)=>{
        const value=ranges?.[i>>1]?.split("-")[i%2]||"";
        el.value=value===(i%2?"23:59":"00:00")?"":value;
      });
      $("#clockControl").open=!!ranges?.some(Boolean);
    }
    setVisitMode(visitMode);
    tripPanel();
    if(focus)calendar.focus();
    (visitMode?tripForm:$("#openTrip")).scrollIntoView({block:"start",behavior:"instant"});
  }
  function clearCustomLink(){
    if(location.protocol!=="file:"&&(params.has("custom")||params.has("tokyo"))){
      const url=new URL(location.href);
      for(const k of ["custom","tokyo"]){url.searchParams.delete(k);params.delete(k);}
      history.replaceState(null,"",url);
    }
  }
  function saveVisit(visit){
    try{
      if(visit)sessionStorage.setItem("haneda.visit",JSON.stringify(visit));
      else sessionStorage.removeItem("haneda.visit");
    }catch{}
  }
  function closeTrip(){
    calendar.cancel();tripForm.hidden=true;tripPanel();clearCustomLink();
    $("#openTrip").focus({preventScroll:true});
  }
  function automatic(){
    leaveSearch();trip=null;tripPrices=[];tripForm.hidden=true;depField.value="";
    visitMode=false;visitDraft={events:[],buffer:true};$("#visitHours").open=false;saveVisit(null);
    clearCustomLink();
    filters={...filters,date:"",out:"",back:""};store("filters",filters);
    all=cleanPrices();shown=6;tableLimit=0;render();
    $("#spotlight").scrollIntoView({block:"start",behavior:"instant"});
    $("#refresh").focus({preventScroll:true});
  }
  function applyTrip(next){
    leaveSearch();
    if(trip?.date!==next.date||JSON.stringify(trip?.time)!==JSON.stringify(next.time))tripPrices=[];
    trip=next;
    if(!trip.visit)saveVisit(null);
    filters={...filters,date:"",out:"",back:""};
    all=cleanPrices();shown=6;tableLimit=0;
  }
  $("#openTrip").onclick=()=>{
    if(!tripForm.hidden)closeTrip();
    else openTrip();
  };
  tripForm.onkeydown=e=>{if(e.key==="Escape"){e.preventDefault();closeTrip();}};
  $("#autoDates").onclick=automatic;
  $("#visitMore").onclick=()=>{
    if(!trip?.visit||busy)return;
    const dates=planVisit(trip.time).filter(d=>!trip.tried.has(d)).slice(0,2);
    if(!dates.length)return;
    trip.dates=dates;
    checkNow();
    $("#spotlight").scrollIntoView({block:"start",behavior:"instant"});
  };
  $("#afterWork").onclick=()=>{
    clocks[0].value=$("#afterWork").getAttribute("aria-pressed")==="true"?"":presetTimes()[0];
    clocks[1].value="";draft();
  };
  $("#beforeWork").onclick=()=>{
    clocks[7].value=$("#beforeWork").getAttribute("aria-pressed")==="true"?"":presetTimes()[1];
    clocks[6].value="";draft();
  };
  $("#resetTimes").onclick=()=>{clocks.forEach(el=>{el.value="";});draft();};
  tripForm.oninput=draft;
  tripForm.onchange=draft;
  tripForm.onsubmit=e=>{
    e.preventDefault();
    const next=draft();
    if(!next)return;
    applyTrip(next);
    tripForm.hidden=true;$("#clockControl").open=false;clearCustomLink();
    checkNow();
    $("#spotlight").scrollIntoView({block:"start",behavior:"instant"});
  };
  const field=(name,label,value,choices)=>`<label class="field"><span>${label}</span><select name="${name}">${choices.map(([v,l])=>`<option value="${v}"${marked(String(v)===String(value))}>${l}</option>`).join("")}</select></label>`;
  const check=(name,label,on)=>`<label class="switch"><input type="checkbox" name="${name}"${marked(on,"checked")}><span>${label}</span></label>`;
  const range=(a,b,unit,step=1)=>Array.from({length:Math.floor((b-a)/step)+1},(_,i)=>[a+i*step,a+i*step+" "+unit]);
  const datesChoice=()=>[["","所有已查日期"],...dateKeys.map(d=>[d,labelDates(d)])];
  const dateOptions=idx=>[["","不限"],...[...new Set(dateKeys.map(s=>s.split("/")[idx]))].sort().map(d=>[d,d+" ("+week(d)+")"])];
  const footer=(action,reset="重設")=>`<div class="sheetFoot"><button type="button" id="reset" class="plain">${reset}</button><button type="submit" id="apply" class="primary">${action}</button></div>`;
  function showFilters(f=filters){
    sheet("篩選航班",`<form id="filterForm"><div class="detailMain controls">
     ${field("op","航空公司",f.op,[["","所有航空公司"],...ops.map(o=>[o,opName(o)+" · "+o])])}
     <button type="button" class="textBtn" id="filterTrip">自訂日期同時間</button>
     ${trip?'<p>'+choiceLabel(trip)+'</p><input type="hidden" name="date"><input type="hidden" name="out"><input type="hidden" name="back">':`
     <details${f.date||f.out||f.back?" open":""}><summary>篩選已查日期</summary>
       ${field("date","來回日期",f.date,datesChoice())}
       ${field("out","香港起飛",f.out,dateOptions(0))}
       ${field("back","羽田起飛",f.back,dateOptions(1))}
     </details>
`}
     ${field("source","報價來源",f.source,[["any","全部，連班表"],["priced","有報價"],["seller","已核實售票頁連稅價"],["google","Google Flights"],["teaflight","TeaFlight 售票頁"],["fresh","15 分鐘內新價"],["market","Skyscanner 參考價"],["table","只睇未核價班表"]])}
     <label class="field"><span>連稅價上限 HK$</span><input type="number" name="max" placeholder="不限" value="${Number(f.max)||""}" min="1" max="200000" step="1"></label>
     ${field("leave","最多請假",f.leave,range(0,14,"日"))}
     ${field("minDays","最短行程",f.minDays,range(3,35,"日"))}
     ${field("maxDays","最長行程",f.maxDays,[[0,"不限"],...range(3,35,"日")])}
     <h3>紅眼機同返工</h3>
     ${field("red","紅眼機",f.red,[["any","不限"],["none","兩程都唔要"],["either","至少一程紅眼"],["out","去程紅眼"],["in","回程紅眼"],["noBack","回程唔要紅眼"]])}
     ${field("arrival","返港安排",f.arrival,[["any","不限"],["office","落機直接返工"],["noLeave","抵港日唔使請假"],["wfh","抵港後 WFH"]])}
     ${check("office","只睇喺公司收工後趕得切嘅去程",f.office)}
     ${check("publicHoliday","行程要跨香港平日公假",f.publicHoliday)}
     ${check("offline","唔靠機上 Wi-Fi 返工",f.offline)}
     ${check("official","只睇有航司官網班表對照",f.official)}
     <p class="notice" id="invalid" role="alert"></p>
    </div>${footer("套用篩選","重設篩選")}</form>`,"settings");
    const form=$("#filterForm"),el=form.elements;
    $("#filterTrip").onclick=()=>{
      const key=el.date.value||(el.out.value&&el.back.value?el.out.value+"/"+el.back.value:null);
      dialog.close();onlySaved=false;render();
      openTrip(trip||key&&{date:key});
    };
    const read=()=>Object.fromEntries(Object.entries(defaults).map(([k,v])=>[k,typeof v==="boolean"?el[k].checked:typeof v==="number"?Number(el[k].value):el[k].value]));
    function preview(){
      const x=read(),bad=x.maxDays&&x.minDays>x.maxDays;
      $("#invalid").textContent=bad?"最長行程唔可以短過最短行程。":"";
      $("#apply").disabled=!!bad;
      const same=x.date===filters.date&&x.out===filters.out&&x.back===filters.back;
      const pool=liveView&&same&&!onlySaved?scoped():all;
      $("#apply").textContent="套用篩選 · "+pool.filter(q=>matches(q,x)).length+" 組";
    }
    form.oninput=e=>{
      if(e.target.name==="date")el.out.value=el.back.value="";
      if(["out","back"].includes(e.target.name))el.date.value="";
      preview();
    };
    form.onchange=form.oninput;
    $("#reset").onclick=()=>showFilters(defaults);
    form.onsubmit=e=>{e.preventDefault();const next=read();if(next.date!==filters.date||next.out!==filters.out||next.back!==filters.back)liveView=false;filters=next;onlySaved=false;store("filters",filters);shown=6;tableLimit=0;dialog.close();render();};
    preview();
  }
  function showWork(r=rules){
    const now=hk(Date.now()).slice(0,10);
    const weeks=Array.from({length:19},(_,i)=>P.add(P.monday(now),i*7));
    sheet("返工同 WFH",`<form id="workForm"><div class="detailMain controls">
      <div class="workhours">
       <label>返工時間<input type="time" required name="start" value="${P.clock(minute(r.start))}"></label>
       <label>收工時間<input type="time" required name="finish" value="${P.clock(minute(r.finish))}"></label>
      </div>
      ${field("commute","公司去機場",r.commute,range(0,240,"分鐘",15))}
      ${field("airport","起飛前預留",r.airport,range(0,240,"分鐘",15))}
      ${field("returnBuffer","落機至返到公司",r.returnBuffer,range(0,240,"分鐘",15))}
      <div class="timesPreview" id="cutoffs"></div>
      <h3>在家工作</h3>
      ${check("allowWFH","容許 WFH，每星期最多 1 日",r.allowWFH)}
      <div id="wfhExtra">
       ${check("wifi","容許機上辦公",r.wifi)}
       <h4>已用 WFH 嘅星期</h4>
       <div class="weekgrid">${weeks.map(w=>`<button type="button" data-week="${w}" aria-pressed="${r.busyWeeks.includes(w)}">${short(w)} – ${short(P.add(w,6))}</button>`).join("")}</div>
      </div>
      <p class="notice" id="invalid" role="alert"></p>
    </div>${footer("儲存並重計","回復預設")}</form>`,"settings");
    const form=$("#workForm"),el=form.elements;
    const read=()=>({start:el.start.value,finish:el.finish.value,commute:Number(el.commute.value),airport:Number(el.airport.value),returnBuffer:Number(el.returnBuffer.value),
      allowWFH:el.allowWFH.checked,wifi:el.wifi.checked,busyWeeks:[...form.querySelectorAll('[data-week][aria-pressed="true"]')].map(b=>b.dataset.week)});
    function preview(){
      const x=read(),{ready,cutoff}=P.rules(x),bad=!x.start||!x.finish||minute(x.start)>=minute(x.finish);
      $("#cutoffs").innerHTML=bad?"請檢查返工同收工時間。":`<span>收工後最早起飛 <b>${ready>=1440?"翌日 ":""}${P.clock(ready)}</b></span><span>直接返工最遲落地 <b>${cutoff<0?"前一日 ":""}${P.clock(cutoff)}</b></span>`;
      $("#wfhExtra").hidden=!x.allowWFH;
      $("#apply").disabled=bad;
    }
    form.oninput=form.onchange=preview;
    form.querySelectorAll("[data-week]").forEach(b=>b.onclick=()=>b.setAttribute("aria-pressed",b.getAttribute("aria-pressed")!=="true"?"true":"false"));
    $("#reset").onclick=()=>showWork(P.initial);
    form.onsubmit=e=>{e.preventDefault();rules=read();store("work",rules);all=cleanPrices();dialog.close();render();feedback("已按新設定重計年假");};
    preview();
  }
  function allowance(q){
    const describe=(value,which)=>{
      if(!value||value==="?")return "待核實";
      return value.split("×").join(" 件，每件 ")+" kg";
    };
    if(q.bagInfo)return q.bagInfo.map((pair,i)=>{
      const [c,b]=pair.split("/");
      return (i?"回程":"去程")+" · 登機行李 "+describe(c)+"，寄艙行李 "+describe(b);
    }).join("<br>");
    return "登機行李"+(q.carryOn===1?"包 1 件":q.carryOn===0?"兩程不包":"待核實")+"，寄艙行李"+(q.checkedBags==="unknown"?"待核實":"兩程均為 0 kg")+"。";
  }
  function details(q,backToCompare=false){
    const p=q.p,[go,ret]=q.legs;
    const money=q.type==="seller"&&q.source==="google"?`<h3>Google Flights · 來回參考價</h3>
        <div class="breakdown"><span>搜尋報價（未核實售票頁總額）</span>HK$${cash(q.price)}</div>
        <div class="lines"><p>隨身小物按航司規定。${allowance(q)}</p><p>價格取自 Google Flights 公開直航經濟艙搜尋結果（涵蓋航司官網及訂票夥伴）· ${q.op==="UO"?"機上不提供上網":"機上 Wi-Fi 收費待核實"}</p></div>`:
        q.type==="seller"?`<h3>TeaFlight · Saver</h3>
        <div class="breakdown"><span>來回票價</span>HK$${cash(q.base)}</div>
        <div class="breakdown"><span>稅項及強制費用</span>HK$${cash(q.taxes)}</div>
        <div class="breakdown"><span>連稅總額</span>HK$${cash(q.price)}</div>
        <div class="lines"><p>隨身小物按航司規定。${allowance(q)}</p><p>${q.singleSaver?"退改按售票頁條款":"不設退款"} · ${q.op==="UO"?"機上不提供上網":"機上 Wi-Fi 收費待核實"}</p></div>`:
        `<h3>${q.type==="market"?"Skyscanner 連稅參考價":"營運班表參考"}</h3><p class="note">${q.type==="market"?"比價網列出呢張來回機票嘅連稅總額，班號同當日班表吻合。未核實售票頁總額。":"去回兩程來自當日直航班表，未核實兩程可一併出票、票價或餘位。"}行李、退改條款同機上 Wi-Fi 收費待確認。</p>`;
    sheet(names(q)+"，"+p.days+" 日",`
      <div class="detailMain">
       ${backToCompare?'<button id="returnCompare" class="textBtn">返去比較</button>':""}
       <div class="leadPrice">${priceBlock(q)}<p>${q.price?mark(q):"班表參考"}</p></div>
       ${q.previousFlight?'<p class="note">同日最新報價係另一班機，呢個舊價未再核實。</p>':""}
       ${legs(q)}
       <div class="planBox">
        <h3>請 ${p.leave} 日假${p.wfh?"，WFH "+p.wfh+" 日":""}</h3>
        <div class="leaveDates">${p.leaveDates.map(d=>'<span>'+short(d)+' ('+week(d)+')</span>').join("")||"毋須扣年假"}</div>
       </div>
       <details><summary>返工安排</summary>
        <p>預計 ${p.officeETA} 到公司。唔靠機上網絡要請 ${p.withoutWifi} 日假。</p>
        ${p.rows.map(x=>`<div class="row"><span>${md(x.date)} (${week(x.date)})</span><b>${P.kinds[x.kind]}</b><small>${x.reason}</small></div>`).join("")}
        <button class="plain editWork" id="editWork">更改返工同 WFH 設定</button>
       </details>
       <details><summary>票價同行李</summary>
        ${money}
        <p>${stamp(q.observedAt)}（香港時間）核對${q.price?"報價，落單前請再核對班號同總額":"班表"}。</p>
       </details>
       <details><summary>資料來源</summary>
        <p>FlightConnections <a href="https://www.flightconnections.com/flights-from-hkg-to-hnd" target="_blank" rel="noreferrer">香港出發</a>及<a href="https://www.flightconnections.com/flights-from-hnd-to-hkg" target="_blank" rel="noreferrer">羽田出發</a>${proof[q.op]?'，<a href="'+proof[q.op]+'" target="_blank" rel="noreferrer">航空公司官網</a>':""}。${q.official?"兩程時間同冬季班表一致。":"未有兩程完整官網班表對照。"}</p>
       </details>
      </div>
      <div class="sheetFoot"><button class="dialogShare" id="one">${icon("share")}分享</button><a class="secondary" href="${search(q)}" target="_blank" rel="noopener noreferrer">Skyscanner</a><a class="primary" href="${googleSearch(q)}" target="_blank" rel="noopener noreferrer">Google Flights 核價</a></div>`,"flight");
    dialog.dataset.id=q.id;
    $("#one").onclick=()=>share(q);
    $("#editWork").onclick=()=>showWork();
    if(backToCompare)$("#returnCompare").onclick=()=>compare(lastComparison);
  }
  let lastComparison="";
  const compareLeg=l=>`<b>${l.number}</b><small>${short(l.date)} (${week(l.date)})</small><span>${l.dep} – ${l.arr}${l.date!==l.arrive?'<sup>+1</sup>':""}</span>`;
  function compare(choice){
    const manual=[...selected].map(byId).filter(Boolean);
    const eligible=scoped().filter(q=>matches(q,{...filters,op:"",date:"",out:"",back:""}));
    const dates=[...new Set([...eligible,...manual].map(pair))].sort();
    const first=manual[0]||scoped().filter(q=>matches(q,filters)).sort(order)[0]||eligible.sort(order)[0];
    if(!choice)choice=manual.length>1?"manual":manual.length===1?pair(manual[0]):trip?.date||filters.date||(filters.out||filters.back)&&first&&pair(first)||"best";
    if(!["manual","best",...dates].includes(choice))choice="best";
    lastComparison=choice;
    let items=manual;
    if(choice!=="manual"){
      const pool=eligible.filter(q=>choice==="best"||pair(q)===choice);
      items=[];
      if(manual.length===1&&pair(manual[0])===choice)items.push(manual[0]);
      for(const op of ops){
        if(items.some(q=>q.op===op))continue;
        const one=pool.filter(q=>q.op===op).sort((a,b)=>quality(a)-quality(b)||Number(!!a.previousFlight)-Number(!!b.previousFlight)||order(a,b))[0];
        if(one)items.push(one);
      }
      items.sort((a,b)=>(a.price??Infinity)-(b.price??Infinity)||a.p.leave-b.p.leave);
    }
    const row=(title,fn,style="")=>`<tr class="${style}"><th scope="row">${title}</th>${items.map(q=>"<td>"+fn(q)+"</td>").join("")}</tr>`;
    const delta=q=>{
      if(!q.price)return "未核價";
      const peers=items.filter(x=>pair(q)===pair(x)&&x.price&&x.type===q.type&&fresh(x)===fresh(q));
      if(peers.length<2)return "無同類報價";
      const diff=q.price-Math.min(...peers.map(x=>x.price));
      return diff?"多 HK$"+cash(diff):"同類最低";
    };
    const options=[...(manual.length>1?[["manual","我揀嘅航班"]]:[]),["best","各航空公司推薦"],...dates.map(d=>[d,labelDates(d)])];
    const body=items.length?`<div class="compareWrap"><table class="compareTable">
      <thead><tr><th scope="col">營運航司</th>${items.map(q=>'<th scope="col">'+names(q)+'</th>').join("")}</tr></thead>
      <tbody>
       ${row("連稅來回",q=>'<strong>'+priceText(q)+'</strong><small>'+priceLabel(q)+(q.type==="seller"?" · "+sourceName(q):"")+'</small>',"fareRow")}
       ${row("同日價差",delta)}
       ${row("去程",q=>compareLeg(q.legs[0]))}
       ${row("回程",q=>compareLeg(q.legs[1]))}
       ${row("紅眼機",q=>redText(q.p))}
       ${row("行程",q=>q.p.days+" 日")}
       ${row("年假",q=>'<strong>'+q.p.leave+' 日</strong><small>'+q.p.leaveDates.map(short).join("、")+'</small>',"fareRow")}
       ${row("WFH",q=>q.p.wfh?q.p.remote.map(x=>short(x.date)).join("、"):"不用")}
       ${row("返港",q=>homeText(q.p)+"<small>"+short(q.legs[1].arrive)+" · "+q.p.officeETA+" 到公司</small>")}
       ${row("無網絡",q=>"請假 "+q.p.withoutWifi+" 日")}
       ${row("核對時間",q=>stamp(q.observedAt))}
       ${row("詳情",q=>'<button class="secondary" data-open="'+q.id+'">睇詳情</button>')}
      </tbody></table></div>`:'<p class="note">未有符合條件嘅航班，請放寬篩選。</p>';
    sheet("航班比較",`<div class="detailMain">
      ${field("choosePair","比較組合",choice,options)}
      ${live.pairOK(choice)?'<div class="runFallback">'+(busy?"":'<button class="textBtn" id="compareLive">'+icon("refresh",16)+'即時查呢組日期嘅四間票價</button>')+'<a href="'+googleDates(choice)+'" target="_blank" rel="noopener noreferrer">去 Google Flights 查呢組日期</a></div>':""}
      <p class="note">${choice==="manual"?"逐項比較你揀嘅航班。":"每間航司列一組，優先顯示已核對票價。可喺列表加入最多三組自選航班。"}同日、同類來源、同屬新價或舊價先計價差。</p></div>
      ${body}
      <div class="sheetFoot"><button class="plain" id="compWork">返工 / WFH</button><button class="primary" id="done">返回列表</button></div>`,"comparison");
    $('select[name="choosePair"]').onchange=e=>compare(e.target.value);
    $("#done").onclick=()=>dialog.close();
    if($("#compareLive"))$("#compareLive").onclick=()=>{
      if(trip?.visit)trip.dates=[choice];
      else if(trip&&choice!==trip.date)applyTrip({date:choice});
      filters={...filters,op:"",date:trip?"":choice,out:"",back:""};
      dialog.close();
      checkNow();
    };
    $("#compWork").onclick=()=>showWork();
    dialog.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>details(byId(b.dataset.open),true));
  }
  dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
  dialog.onclose=()=>{
    sharedQuote=undefined;
    const box=$("#feedback");
    if(box){box.hidden=true;document.body.append(box);}
    if(location.protocol!=="file:"&&/flight=|compare=/.test(location.search)){
      const url=new URL(location.href);url.searchParams.delete("flight");url.searchParams.delete("compare");history.replaceState(null,"",url);
    }
  };
  function reset(){
    shown=6;tableLimit=0;onlySaved=false;filters={...defaults};store("filters",filters);render();
  }
  list.onclick=e=>{
    if(e.target.closest("#all"))return reset();
    if(e.target.closest("#more")){shown+=10;render();return;}
    if(e.target.closest("#moreLive")){limitLive+=8;render();return;}
    if(e.target.closest("#moreTable")){tableLimit+=12;render();return;}
    const id=e.target.closest("article")?.dataset.id;
    const q=byId(id);
    if(!q)return;
    if(!e.target.closest(".star,.pick")&&!String(getSelection()))details(q);
    if(e.target.closest(".star")){
      if(saved.has(id))saved.delete(id);else saved.add(id);
      try {localStorage.setItem("haneda_favorites",JSON.stringify([...saved]));}
      catch {feedback("收藏暫時只喺呢頁有效");}
      render();document.querySelector('[data-id="'+id+'"] .star')?.focus({preventScroll:true});
    }
    if(e.target.closest(".pick")){
      if(selected.has(id))selected.delete(id);
      else if(selected.size===3){feedback("最多可以比較三組航班");return;}
      else selected.add(id);
      render();document.querySelector('[data-id="'+id+'"] .pick')?.focus({preventScroll:true});
    }
  };
  $("#airlines").onclick=e=>{
    const b=e.target.closest("[data-op]");
    if(!b)return;
    filters={...filters,op:b.dataset.op};shown=6;tableLimit=0;
    store("filters",filters);render();
  };
  $("#filters").onclick=()=>showFilters();
  $("#clear").onclick=reset;
  $("#quick").onclick=()=>showWork();
  $("#compare").onclick=$("#openCompare").onclick=()=>compare();
  $("#drop").onclick=()=>{selected.clear();render();};
  $("#favorites").onclick=()=>{onlySaved=!onlySaved;render();};
  $("#share").innerHTML=icon("share",20);
  $("#share").onclick=()=>share();
  profile=globalThis.createHanedaProfile({
    dialog,sheet,feedback,stamp,md,cash,isBusy:()=>busy,
    snapshot:()=>({work:rules,filters,favorites:[...saved]}),
    restore:p=>{
      const values=[["haneda_favorites",p.favorites],["hnd_work",p.work],["hnd_filters",{...defaults,...p.filters}],
        [globalThis.hanedaVault.recordKey,p.history]];
      const before=[];
      try{
        for(const [key,value] of values){
          before.push([key,localStorage.getItem(key)]);localStorage.setItem(key,JSON.stringify(value));
        }
      }catch{
        for(const [k,old] of before)try{if(old===null)localStorage.removeItem(k);else localStorage.setItem(k,old);}catch{}
        throw Error("storage");
      }
      saved=new Set(p.favorites);rules=p.work;filters={...defaults,...p.filters};
      automatic();
    },
    repeat:r=>{
      tripForm.hidden=true;depField.value="";retField.value="";clearCustomLink();
      const next=r.visit?visitTrip(r.visit,r.time,[r.date]):{date:r.date,time:r.time};
      if(next.visit)next.tried.add(r.date);
      applyTrip(next);checkNow();
      $("#spotlight").scrollIntoView({block:"start",behavior:"instant"});
    },
    statusChanged:()=>{
      $("#mine").classList.toggle("enabled",!!profile?.mode());
      render();
    }
  });
  $("#mine").onclick=()=>profile.show();
  $("#runProfile").onclick=()=>profile.show("api");
  $("#refresh").onclick=()=>{
    checkNow();
    // Results and progress appear with the recommendations above.
    $("#spotlight").scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion:reduce)").matches?"instant":"smooth"});
  };
  $("#proposals").onclick=e=>{
    const button=e.target.closest("[data-flight]");
    if(!button)return;
    const q=byId(button.dataset.flight);
    if(q)details(q);
  };
  $("#history").onclick=()=>{liveView=!liveView;onlySaved=false;selected.clear();render();};
  document.querySelectorAll("[data-sort]").forEach(b=>b.onclick=()=>{sort=b.dataset.sort;render();});
  serviceInfo();
  render();
  const flightParam=params.get("flight");
  const exactPair=/^20\d\d-\d\d-\d\d-(CX|UO|JL|NH)[1-9]\d{0,3}_20\d\d-\d\d-\d\d-\1[1-9]\d{0,3}$/.test(flightParam||"")?
    flightParam.split("_").map(leg=>leg.slice(0,10)).join("/"):"";
  const exactAvailable=clockRanges.eligible(exactPair,todayHK());
  if(flightParam){
    const chosen=byId(flightParam);
    if(chosen)details(chosen);
    else feedback(exactAvailable?"正讀取呢班機嘅報價…":"分享嘅航班已過期，請參考最新航班");
  }
  const ageState=()=>hk(Date.now()).slice(0,10)+all.map(q=>quality(q)+":"+Number(Date.now()-q.observedAt<2*day)).join();
  let state=ageState();
  function expire(){
    if(!document.hidden&&lastVisit&&Date.now()-lastVisit>=300000&&!busy&&!dialog.open&&!trip&&!onlySaved&&!liveView){
      lastVisit=Date.now();resumeBoard();
    }
    if(state===ageState())return;
    all=cleanPrices();state=ageState();serviceInfo();
    if(liveView&&!busy&&!hasLivePrice())liveView=false;
    if(dialog.open&&dialog.dataset.mode==="flight"){
      const q=byId(dialog.dataset.id);
      if(q)details(q);else dialog.close();
    }else if(dialog.open&&dialog.dataset.mode==="comparison")compare(lastComparison);
    render();
  }
  const comparison=params.get("compare");
  if(!params.has("flight")&&dateKeys.includes(comparison)){
    compare(comparison);
  }
  const shared=dialog.open||exactAvailable;
  if(!shared&&params.has("tokyo")){
    const days=[...new Set(params.get("tokyo").split(",").filter(Boolean))].sort();
    const valid=days.length<=124&&days.every(d=>T.validDay(d)&&d>todayHK()&&d<=P.add(todayHK(),124));
    openTrip({visit:{events:valid?days.map(T.fullDay):[],buffer:true}},false);
    if(!valid)feedback("連結有無效或超出範圍嘅日子，請重新揀日期。");
  }else if(!shared&&params.get("custom")==="1")openTrip(null,false);
  const sharedDate=exactAvailable?exactPair:shared?(dialog.dataset.mode==="flight"?pair(byId(dialog.dataset.id)):comparison):null;
  async function readShared(){
    // No new search and no unrelated travel dates. A receipt for a
    // different flight never changes the flight number in the link.
    const token=revision;
    const mayOpen=!dialog.open;
    try{
      const state=await live.recent([sharedDate],undefined,exactAvailable?flightParam:undefined);
      if(busy||revision!==token||trip||!state.rows.length)return;
      if(exactAvailable){
        const q=state.rows[0].quote;
        if(key(q)!==flightParam)return;
        sharedQuote=q;
        const item=byId(flightParam);
        if(item&&(mayOpen&&!dialog.open||dialog.open&&dialog.dataset.mode==="flight"&&dialog.dataset.id===flightParam)){
          const scroll=dialog.scrollTop;details(item);dialog.scrollTop=scroll;
        }
      }else{
        live.cache(state.rows);refreshOffers(state.rows);render();
      }
    }catch{/* The original dated information remains usable offline. */}
    finally{
      if(mayOpen&&!dialog.open&&!trip&&revision===token)feedback("分享嘅航班暫時未有近期報價，請參考最新推介。");
    }
  }
  let firstVisit=true,lastVisit=0;
  async function pullBoard(obsolete){
      const update=await live.publishedAfter(data.log?.finished||0);
      if(update&&!obsolete()&&update.board.log.finished>(data.log?.finished||0)){
        data.offers=update.board.offers;data.log=update.board.log;
        const retained=data.calendar.filter(row=>Date.now()-row.checked<86400000);
        data.calendar=update.board.calendar;
        mergeCalendar(retained);
        window.haneda.quotes=update.quotes;window.haneda.holidays=update.holidays;
        mergePrices(update.quotes.map(quote=>({quote})));
        rebuildDates();all=cleanPrices();
        for(const q of all)if(!ops.includes(q.op))ops.push(q.op);
        serviceInfo();render();
      }
  }
  async function resumeBoard(){
    const token=revision;
    const idle=()=>!busy&&!onlySaved&&!dialog.open&&!trip&&!liveView&&!document.hidden&&token===revision;
    if(!idle())return;
    try{await pullBoard(()=>!idle());}catch{/* Keep published receipts usable while offline. */}
    if(idle())startBackground(true);
  }
  function onVisit(){
    if(document.visibilityState==="hidden"||typeof fetch!=="function"||location.protocol==="file:")return;
    expire();
    if(!firstVisit){
      if(Date.now()-lastVisit>=300000){lastVisit=Date.now();resumeBoard();}
      return;
    }
    lastVisit=Date.now();
    if(shared){
      firstVisit=false;
      if(live.pairOK(sharedDate))readShared();
      return;
    }
    if(dialog.open)return;
    firstVisit=false;
    const pending=live.restore();
    // Only resume a single-date job when reloading the same search. A
    // fresh visit should open on the automatic low fares.
    const reload=performance.getEntriesByType("navigation")[0]?.type==="reload";
    if(pending&&clockRanges.stay(pending.time)){
      // Keep individual days in this tab only. Never turn a Tokyo-time
      // search into an unrestricted two-date check on the next visit.
      if(reload&&tripForm.hidden&&pending.dates.every(d=>clockRanges.eligible(d,todayHK()))){
        try{
          const visit=JSON.parse(sessionStorage.getItem("haneda.visit"));
          const expected=T.limits(visit,pending.time.clocks);
          if(expected.arriveBy===pending.time.arriveBy&&expected.leaveFrom===pending.time.leaveFrom){
            applyTrip(visitTrip(visit,expected,pending.dates));
            checkNow(pending);
            return;
          }
        }catch{}
      }
      live.remember(null);saveVisit(null);startBackground();
    }else if(pending&&(pending.dates.length>1||reload)&&tripForm.hidden){
      if(pending.dates.length===1&&clockRanges.eligible(pending.dates[0],todayHK())){
        trip={date:pending.dates[0],time:pending.time};all=cleanPrices();
      }
      checkNow(pending);
    }
    else{
      const rev=revision;
      if(!data.log||Date.now()-data.log.finished>300000)pullBoard(()=>rev!==revision||busy||!!trip).catch(()=>{});
      startBackground();
    }
  }
  document.addEventListener("visibilitychange",onVisit);
  window.addEventListener("online",()=>{if(!document.hidden&&!busy)resumeBoard();});
  window.addEventListener("pageshow",e=>{if(e.persisted)onVisit();});
  setInterval(expire,15000);
  onVisit();
  live.pressOpen().then(open=>{if(open){pressReady=true;quotaInfo();}});
})();
