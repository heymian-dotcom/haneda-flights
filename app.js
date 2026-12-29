"use strict";
(() => {
  const $ = selector => document.querySelector(selector);
  const day = 86400000;
  const airline = {UO:"香港快運",CX:"國泰航空",NH:"全日空 ANA",JL:"日本航空 JAL",HB:"大灣區航空",HX:"香港航空",GK:"Jetstar Japan",JQ:"Jetstar"};
  const icons = {
    heart:'<path d="M20.8 4.7a5.55 5.55 0 0 0-7.85 0L12 5.8l-1-1.1a5.55 5.55 0 0 0-7.85 7.85L12 21l8.8-8.45a5.55 5.55 0 0 0 0-7.85Z"/>',
    share:'<path d="M12 15V3m-4 4 4-4 4 4M6 10H4v11h16V10h-2"/>',
    refresh:'<path d="M21 5v6h-6M3 19v-6h6M4.2 8a8.5 8.5 0 0 1 14-1.5L21 11M3 13l2.8 4.5a8.5 8.5 0 0 0 14-1.5"/>',
    plane:'<path d="m21 2-2 .5L13 8 3 6 1 8l9 5-4 5-3-1-1 1 4 4 1-1-1-3 5-4 5 9 2-2-2-10 5.5-6 .5-2Z"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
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
  const fresh = q => Date.now()-q.observedAt < 900000;
  const names = q => [...new Set(q.legs.map(l=>airline[l.op]||l.op))].join(" / ");
  const numbers = q => q.legs.map(l=>l.number).join("、");
  const search = q => "https://www.skyscanner.com.hk/transport/flights/hkg/hnd/"+
    q.legs.map(l=>l.date.replaceAll("-","")).join("/")+
    "?adultsv2=1&cabinclass=economy&currency=HKD&locale=zh-HK&market=HK&preferdirects=true&stops=!oneStop,!twoPlusStops&sortby=cheapest&rtn=1";
  const normalize = q => {
    const [go,back] = q.legs;
    let work = 0;
    for(let d=Date.parse(go.date); d<=Date.parse(back.arrive); d+=day){
      const dt = new Date(d);
      if(dt.getUTCDay()%6 && !window.haneda.holidays.includes(dt.toISOString().slice(0,10)))work++;
    }
    return {...q,id:key(q),work,days:1+(Date.parse(back.arrive)-Date.parse(go.date))/day};
  };
  const quotes = (window.haneda?.quotes||[]).map(normalize);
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
    const text=q?md(q.legs[0].date)+"去，"+md(q.legs[1].date)+"返 · "+numbers(q)+" · "+stamp(q.observedAt)+" 查到連稅 HK$"+cash(q.price)+"，以訂票頁為準。":title;
    const url = u.protocol==="file:"?"https://heymian-dotcom.github.io/haneda-flights/"+u.search:u.href;
    if(navigator.share){
      try {await navigator.share({title,text,url});return;}catch(e){if(e.name==="AbortError")return;}
    }
    try {await navigator.clipboard.writeText(url);feedback("已複製分享連結");}
    catch {window.prompt("複製分享連結",url);}
  }
  function leg(l,i){
    const late=l.date!==l.arrive;
    return `<div class="leg">
      <div class="legDay"><span class="way">${i?"回":"去"}</span><div><strong>${md(l.date)}<span>(${week(l.date)})</span></strong><b>${l.number}</b></div></div>
      <div class="localtime"><div>${l.dep}</div><span>${i?"HND":"HKG"}</span></div>
      <div class="path"><div><span></span>${icon("plane",16,true)}<span></span></div><small>${duration(l,i)}</small></div>
      <div class="localtime"><div>${l.arr}${late?'<sup title="'+md(l.arrive)+'抵達">+1</sup>':""}</div><span>${i?"HKG":"HND"}${late?"<em> · 翌日</em>":""}</span></div>
    </div>`;
  }
  const legs = q => q.legs.map(leg).join('<div class="sep"></div>');
  const price = q => '<div class="price"><small>HK$</small>'+cash(q.price)+'</div>';
  function ticket(q,tag){
    const on=saved.has(q.id);
    const current=fresh(q);
    return `<article class="ticket${current?"":" past"}" data-id="${q.id}" aria-label="${numbers(q)} HK$${cash(q.price)}">
     <div class="ticketTop">
      <div class="airName">${names(q)}</div>
      ${tag?'<span class="badge">'+tag+'</span>':""}
      <span class="summary">${q.days} 日行程<span class="dot"></span>${q.work} 個工作日</span>
      <button class="iconBtn star${on?" isOn":""}" aria-pressed="${on}" aria-label="${on?"取消收藏":"收藏"} ${md(q.legs[0].date)} ${numbers(q)}">${icon("heart",20,on)}</button>
     </div>
     <div class="ticketBody">
      <div class="directions">${legs(q)}</div>
      <div class="ticketPrice"><div><p class="priceNote">${current?"來回連稅":"上次連稅價"}</p>${price(q)}</div>
      <button class="primary detailButton" aria-label="睇 ${numbers(q)} 詳情">睇詳情</button></div>
     </div>
     <div class="when"><span>${icon("time",16)}${stamp(q.observedAt)} 查價 · 香港時間</span><span>${current?"TeaFlight · Saver":"舊報價 · 需再確認"}</span></div>
    </article>`;
  }
  function visibleQuotes(){
    const now=Date.now(), today=hk(now).slice(0,10);
    return quotes.filter(q=>q.legs[0].date>today&&q.observedAt<=now&&now-q.observedAt<2*day);
  }
  function olderDates(){
    const now=Date.now();
    const choices=quotes.filter(q=>q.legs[0].date>hk(now).slice(0,10)&&now-q.observedAt>=2*day);
    if(!choices.length)return "";
    return '<h3 class="group">過往查過嘅行程</h3><p class="scope">舊價已經過期。可以按日期重新查同一程直航，班號同時間以最新班表為準。</p>'+
      choices.slice(0,5).map(q=>`<article class="ticket past">
        <div class="ticketTop"><div class="airName">${names(q)}</div><span class="summary">${q.days} 日行程</span></div>
        <div class="ticketBody"><div class="directions">${legs(q)}</div>
         <div class="ticketPrice"><span class="legend">票價已過期</span><a class="secondary" href="${search(q)}" rel="noopener noreferrer" target="_blank">查同日直航</a></div>
        </div>
        <div class="when"><span>${stamp(q.observedAt)} 上次核對 · 香港時間</span><span>班表只供參考</span></div>
      </article>`).join("");
  }
  function render(){
    const all=visibleQuotes();
    const count=all.filter(q=>saved.has(q.id)).length;
    const visible=onlySaved?all.filter(q=>saved.has(q.id)):all;
    const recent=visible.filter(fresh), earlier=visible.filter(q=>!fresh(q));
    $("#favorites").innerHTML=icon("heart",18,onlySaved)+'收藏<span class="count">'+(count||"")+'</span>';
    $("#favorites").setAttribute("aria-pressed",String(onlySaved));
    $("#title").textContent=onlySaved?"收藏航班":recent.length?"推薦航班":"上次查到嘅航班";
    $(".sortline").hidden=!visible.length;
    if(!onlySaved&&!visible.length)$("#title").textContent="香港直飛羽田";
    $("#count").textContent=visible.length+" 組來回";
    document.querySelectorAll("[data-sort]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.sort===sort)));
    $("#scope").textContent=recent.length?"近 15 分鐘核對過 "+recent.length+" 組報價，均為直航及非聯營。":visible.length?"以下係過往 48 小時內嘅報價，未確認現時仍可購買。":"";
    const score=q=>sort==="work"?q.work:sort==="days"?Math.abs(q.days-10):q.price;
    function group(items,current){
      items.sort((a,b)=>score(a)-score(b)||a.price-b.price||a.legs[0].date.localeCompare(b.legs[0].date));
      const label=sort==="price"?(current?"近期最低":"上次最低"):sort==="work"?"最慳假":items.length&&score(items[0])<=2?"約十日":"";
      return items.map((q,i)=>ticket(q,i===0&&items.length>1?label:"")).join("");
    }
    list.innerHTML=group(recent,true)+(recent.length&&earlier.length?'<h3 class="group">過往報價 · 需再確認</h3>':"")+group(earlier,false);
    if(!visible.length){
      list.innerHTML=onlySaved?'<div class="zero"><h3>暫時未有收藏</h3><p>撳心形就可以儲起航班。</p><button class="secondary" id="all">睇全部航班</button></div>':'<div class="zero"><h3>暫時未有近期報價</h3><p>未能確認最新票價。超過 48 小時嘅報價已經隱藏。</p></div>'+olderDates();
    }
  }
  function details(q){
    if(dialog.open)return;
    dialog.innerHTML=`<div class="paper">
      <div class="sheetHead"><h2 id="dialogTitle">${names(q)} · ${q.days} 日行程</h2><button class="iconBtn" id="close" aria-label="關閉">${icon("close")}</button></div>
      <div class="detailMain">
       <div class="leadPrice">${price(q)}<p>${fresh(q)?"來回連稅":"上次來回連稅價"} · 1 位成人</p></div>
       <p class="legend">${q.legs[0].date.slice(0,4)} 年 · 起降均為當地時間</p>
       ${legs(q)}
       <p class="note">抵達羽田 ${md(q.legs[0].arrive)} · 抵達香港 ${md(q.legs[1].arrive)} · 共 ${q.work} 個香港工作日</p>
       <h3>TeaFlight · Saver</h3>
       <div class="breakdown"><span>來回票價</span>HK$${cash(q.base)}</div>
       <div class="breakdown"><span>稅項及強制費用</span>HK$${cash(q.taxes)}</div>
       <div class="breakdown"><span>連稅總額</span>HK$${cash(q.price)}</div>
       <div class="lines"><p>隨身小物按航司規定。登機行李${q.carryOn===0?"兩程不包":"額度待核實"}，寄艙行李兩程均為 0 kg。</p>
       <p>不設退款 · ${q.legs.every(l=>l.op==="UO")?"機上不提供上網":"機上 Wi-Fi 及收費待核實"}</p></div>
       <p class="note">${stamp(q.observedAt)}（香港時間）查到。已對照兩程班表及售票頁，未核對航空公司官網價。開啟 Skyscanner 後請認準 ${numbers(q)} 同連稅總額，票價及餘位可能有變。</p>
      </div>
      <div class="sheetFoot"><button class="dialogShare" id="one">${icon("share")}分享呢班</button><a class="primary" href="${search(q)}" target="_blank" rel="noopener noreferrer">去 Skyscanner 核價</a></div>
    </div>`;
    $("#one").onclick=()=>share(q);
    $("#close").onclick=()=>dialog.close();
    dialog.dataset.id=q.id;
    dialog.showModal();
    dialog.scrollTop=0;
  }
  dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
  dialog.onclose=()=>{
    const box=$("#feedback");
    if(box){box.hidden=true;document.body.append(box);}
    if(location.protocol!=="file:"&&location.search.includes("flight=")){
      const url=new URL(location.href);
      url.searchParams.delete("flight");
      history.replaceState(null,"",url);
    }
  };
  list.onclick=e=>{
    if(e.target.closest("#all")){$("#favorites").click();return;}
    const id=e.target.closest("article")?.dataset.id;
    const q=visibleQuotes().find(v=>v.id===id);
    if(!q)return;
    if(e.target.closest(".detailButton"))details(q);
    if(e.target.closest(".star")){
      if(saved.has(id))saved.delete(id);else saved.add(id);
      try {localStorage.setItem("haneda_favorites",JSON.stringify([...saved]));}
      catch {feedback("收藏暫時只喺呢頁有效");}
      render();
      document.querySelector('[data-id="'+id+'"] .star')?.focus({preventScroll:true});
    }
  };
  $("#favorites").onclick=()=>{onlySaved=!onlySaved;render();};
  $("#share").innerHTML=icon("share")+"分享";
  $("#share").onclick=()=>share();
  $("#refresh").innerHTML=icon("refresh",17)+"重新載入";
  $("#refresh").onclick=()=>location.reload();
  document.querySelectorAll("[data-sort]").forEach(b=>b.onclick=()=>{sort=b.dataset.sort;render();});
  render();
  if(params.has("flight")){
    const chosen=visibleQuotes().find(q=>q.id===params.get("flight"));
    if(chosen)details(chosen);else feedback("分享嘅報價已過期，請參考最新航班");
  }
  const ageState=()=>hk(Date.now()).slice(0,10)+visibleQuotes().map(q=>q.id+fresh(q)).join();
  let state=ageState();
  function expire(){
    const next=ageState();
    if(state===next)return;
    state=next;
    if(dialog.open)dialog.close();
    render();
  }
  document.addEventListener("visibilitychange",expire);
  setInterval(expire,15000);
})();
