"use strict";
globalThis.createHanedaProfile=({dialog,sheet,feedback,snapshot,restore,repeat,isBusy,stamp,md,cash,statusChanged})=>{
  const vault=globalThis.hanedaVault,sync=globalThis.hanedaSync,api=globalThis.hanedaPersonalAPI;
  const $=s=>dialog.querySelector(s),local=window.liveFares.local;
  let active=null,control=null,usage=null,revision=0,usingSaved=false;
  // Every visitor to the public site shares one allowance. Only the desktop
  // copy, which has no shared service behind it, takes a key of its own.
  const locked=()=>{if(!local)return false;try{return !!localStorage.getItem(vault.keySlot);}catch{return false;}};
  function lock(){
    active=null;usage=null;usingSaved=false;control?.abort();revision++;
    statusChanged();
  }
  function info(){
    return active?(active.mode==="first"?"私人查價":"後備已啟用"):locked()?"API 已鎖上":"毋須登入";
  }
  function reason(code){
    return ({
      desktop:"SerpApi key 只可喺電腦本機版使用。",auth:"未能驗證 API key，請檢查後再試。",quota:"搜尋額度不足或已達每小時上限。",
      quotaUnknown:"未能確認剩餘額度，今次冇用私人 API 查價。",timetable:"未有兩程最新班表，未能用私人 API 核對班號。",
      timeout:"私人查價逾時。",unavailable:"暫時連唔到私人 API 供應商。",stale:"來源回傳舊價，已略過。",
      scope:"航線、日期或幣別唔吻合，已略過。",password:"請輸入最少 8 個字嘅備份密碼。",
      conflict:"雲端檔案有變，請先讀取最新備份。",empty:"呢個帳戶未有羽田便備份。",
      drive:"暫時讀寫唔到 Google Drive。",invalid:"收到嘅資料唔完整，未有採用。",cancelled:"操作已取消。",
      storage:"呢個瀏覽器未能儲存設定。",locked:"請先解鎖已保存嘅 key。"
    })[code]||"未能完成，請再試。";
  }
  function status(text,ok=false){
    const el=$("#personalMessage");if(!el)return;
    el.textContent=text;el.hidden=!text;el.classList.toggle("ok",ok);
  }
  function show(tab="history"){
    const tabs=[["history","查價紀錄"],...(local?[["api","私人 API"]]:[]),["backup","加密備份"]];
    if(tab==="api"&&!local)tab="history";
    const head='<div class="mineTabs" role="group" aria-label="我的羽田便">'+tabs.map(([id,label])=>
      '<button type="button" class="plain" data-tab="'+id+'" aria-pressed="'+(tab===id)+'">'+label+'</button>').join("")+'</div>';
    sheet("我的羽田便",head+'<div class="mineBody"><p id="personalMessage" role="status" hidden></p><div id="minePage"></div></div>',"mine");
    for(const b of dialog.querySelectorAll("[data-tab]"))b.onclick=()=>show(b.dataset.tab);
    if(tab==="api")keys();
    else if(tab==="backup")backups();
    else records();
  }
  function records(){
    const entries=vault.history();
    const today=new Date(Date.now()+28800000).toISOString().slice(0,10);
    const summary=snapshot();
    $("#minePage").innerHTML='<div class="mineOverview"><div><strong>呢部裝置</strong><p>已收藏 '+summary.favorites.length+' 班 · '+(summary.work.allowWFH?"每週 1 日 WFH":"不安排 WFH")+'</p></div>'+(local?'<button class="plain" id="goKey">'+info()+' ›</button>':"")+'</div>'+
      (entries.length?'<div class="mineHeading"><h3>最近查過</h3><button id="clearRecords" class="plain">清除紀錄</button></div><ol class="mineRows">'+entries.map((r,i)=>{
        const q=r.quote,when=r.date.split("/").map(md).join(" – ");
        const text=q?(q.source==="google"?"參考 ":"連稅 ")+"HK$"+cash(q.price)+" · "+q.legs.map(l=>l.number).join(" / "):"未有新價";
        const tag=r.visit?" · 東京行程":r.time?" · 指定時間":"";
        return '<li><div><b>'+when+'</b><p>'+text+'</p><small>'+stamp(q?.observedAt||r.at)+' 查'+tag+'</small></div>'+
          (globalThis.hanedaTimes.eligible(r.date,today)?'<button class="secondary" data-repeat="'+i+'" aria-label="再查 '+when+'">再查</button>':'<small>已過期</small>')+'</li>';
      }).join("")+'</ol><p class="mineFine">最多保留 24 組最近手動查過嘅日期。上面係當時最低報價，按「再查」會重新核價。</p>':
      '<div class="mineEmpty"><h3>仲未有查價紀錄</h3><p>撳「查最新價」後，日期、班號同當時嘅最低報價會留喺呢度。</p></div>')+
      '<p class="mineFine">紀錄、收藏同返工設定留喺呢部裝置。你可以自行加密備份。</p>';
    if(local)$("#goKey").onclick=()=>show("api");
    for(const btn of dialog.querySelectorAll("[data-repeat]"))btn.onclick=()=>{
      if(isBusy()){status("有查價進行中，請等今輪完成。");return;}
      dialog.close();repeat(entries[Number(btn.dataset.repeat)]);
    };
    if($("#clearRecords"))$("#clearRecords").onclick=()=>{
      if(!confirm("清除呢部機嘅查價紀錄？收藏同返工設定會保留。"))return;
      try{localStorage.removeItem(vault.recordKey);records();status("已清除查價紀錄。",true);}catch{status(reason("storage"));}
    };
  }
  function working(form,value){
    form.querySelectorAll("button,input,select").forEach(el=>el.disabled=value);
    form.setAttribute("aria-busy",String(value));
  }
  const password=(id,label,auto="current-password")=>'<label class="mineInput"><span>'+label+'</span><input id="'+id+'" type="password" minlength="8" maxlength="512" autocomplete="'+auto+'" required placeholder="最少 8 個字"></label>';
  function keys(){
    const exists=locked();
    const note='<p class="mineFine">只喺手動查價時使用。每組日期最多 5 次搜尋，每輪最多 10 次。用量同收費按你嘅方案計。</p>';
    const badge=active?"已啟用":exists?"已上鎖":"自選";
    const providerName=active?.provider==="serpapi"?"SerpApi":local&&!active?"本機私人查價":"SearchAPI.io";
    const heading='<div class="mineHeading"><h3>'+providerName+'</h3><span class="mineTag">'+badge+'</span></div>';
    const privacy=local?'<p class="mineFine">本機版只會將 key 傳去你揀嘅供應商。查價經自己電腦處理，唔經羽田便公開服務。</p>':'<p class="mineFine">瀏覽器直接將 key 交畀 SearchAPI，由供應商處理航線同日期。只用私人 API 時，如要補查營運班表，只會向羽田便提交來回日期。伺服器收唔到你嘅 key、收藏或返工設定。</p>';
    const mode='<label class="mineInput"><span>幾時使用</span><select id="keyMode"><option value="fallback">售票頁有缺價時自動補查</option><option value="first">只用私人 API 查參考價</option></select></label>';
    const clear=exists||active?'<button type="button" id="forgetKey" class="plain">移除 key</button>':"";
    if(active){
      $("#minePage").innerHTML=heading+'<div class="mineOverview"><div><strong>'+(active.mode==="first"?"私人 API 查價":"缺價時自動補查")+'</strong><p>'+(usage!==null?"估計剩餘 "+usage+" 次搜尋 · ":"")+(usingSaved?"已加密保存":"只限今次開啟")+'</p></div><button id="recheckKey" class="plain">查額度</button></div>'+note+
        '<div class="mineActions"><button class="secondary" id="lockKey">'+(usingSaved?"鎖上":"停用")+'</button><button id="changeMode" class="plain">'+(active.mode==="first"?"改為缺價先補查":"改為只用私人 API")+'</button>'+(exists&&!usingSaved?"":clear)+'</div>'+privacy;
      $("#lockKey").onclick=()=>{lock();keys();status("私人 API 已停用。",true);};
      $("#changeMode").onclick=()=>{
        if(isBusy()){status("請等今輪完成，再更改查價方式。");return;}
        const mode=active.mode==="first"?"fallback":"first";
        if(usingSaved){
          try{localStorage.setItem("haneda.keyMode",mode);}catch{status(reason("storage"));return;}
        }
        active={...active,mode};keys();statusChanged();status("下次手動查價會用新設定。",true);
      };
      $("#recheckKey").onclick=async e=>{
        const btn=e.currentTarget,rev=revision;
        btn.disabled=true;
        try{
          const value=await api.quota(active.key,undefined,undefined,active.provider);
          if(rev===revision&&btn.isConnected){usage=value.left;keys();status("已更新剩餘額度。",true);}
        }catch(e){if(btn.isConnected)status(reason(e.code));}finally{btn.disabled=false;}
      };
    }else{
      const providerChoice=local&&!exists?'<label class="mineInput"><span>API 供應商</span><select id="apiProvider"><option value="searchapi">SearchAPI.io</option><option value="serpapi">SerpApi</option></select></label>':"";
      const credential=exists?password("unlockKey","本機解鎖密碼"):
        '<label class="mineInput"><span id="keyTitle">你嘅 SearchAPI key</span><input type="password" id="personalKey" spellcheck="false" autocomplete="off" autocapitalize="off" maxlength="512" placeholder="貼上私人 key" required></label>';
      $("#minePage").innerHTML=heading+'<p class="mineCopy">'+(exists?"輸入密碼解鎖儲存喺呢部裝置嘅 key。":"有自己嘅 key 可以補查 Google Flights 來回參考價。冇 key 都可以照用公開查價。")+'</p>'+
        '<form id="apiForm" autocomplete="off">'+providerChoice+credential+mode+(exists?"":'<label class="mineCheck"><input type="checkbox" id="rememberKey">用密碼加密，留喺呢部裝置</label><div id="keyPassword" hidden></div>')+
        '<div class="mineActions"><button class="primary" type="submit">'+(exists?"解鎖並啟用":"驗證並啟用")+'</button>'+clear+'</div></form>'+note+privacy+
        '<a class="mineLink" id="planLink" href="https://www.searchapi.io/" target="_blank" rel="noopener noreferrer">到 SearchAPI.io 查看方案 ↗</a>';
      if($("#apiProvider"))$("#apiProvider").onchange=e=>{
        $("#planLink").href=e.target.value==="serpapi"?"https://serpapi.com/":"https://www.searchapi.io/";
        $("#planLink").textContent=e.target.value==="serpapi"?"到 SerpApi 查看方案 ↗":"到 SearchAPI.io 查看方案 ↗";
        $("#keyTitle").textContent=e.target.value==="serpapi"?"你嘅 SerpApi key":"你嘅 SearchAPI key";
        $("#personalKey").value="";
      };
      if(!exists)$("#rememberKey").onchange=e=>{
        $("#keyPassword").hidden=!e.target.checked;
        $("#keyPassword").innerHTML=e.target.checked?password("savePassword","設定本機解鎖密碼","new-password"):"";
      };
      if(exists)try{const mode=localStorage.getItem("haneda.keyMode");if(mode==="first")$("#keyMode").value=mode;}catch{}
      $("#apiForm").onsubmit=async e=>{
        e.preventDefault();
        const form=e.currentTarget,mode=$("#keyMode").value,remember=!!$("#rememberKey")?.checked;
        const rev=++revision;
        let provider=$("#apiProvider")?.value||"searchapi",key=$("#personalKey")?.value.trim(),pass=$("#savePassword")?.value||$("#unlockKey")?.value;
        working(form,true);status("正在驗證剩餘額度…",true);
        try{
          if(exists){
            try{const saved=vault.secret(await vault.unseal(localStorage.getItem(vault.keySlot),pass));key=saved.key;provider=saved.provider||"searchapi";}
            catch{throw Error("unlock");}
          }
          if(!api.validKey(key))throw Error("auth");
          const q=await api.quota(key,undefined,undefined,provider);
          if(!form.isConnected||!dialog.open||rev!==revision)return;
          const value={key,mode,provider};
          if(remember||exists){
            const encrypted=await vault.seal(value,pass);
            if(!form.isConnected||!dialog.open||rev!==revision)return;
            try{localStorage.setItem(vault.keySlot,encrypted);localStorage.setItem("haneda.keyMode",mode);}
            catch{throw Error("storage");}
          }
          active=value;usingSaved=remember||exists;usage=q.left;keys();status(q.available<2?reason("quota"):"已連接，查額度唔會送出行程。",q.available>=2);statusChanged();
        }catch(e){
          if(form.isConnected&&dialog.open&&rev===revision)status(e.message==="unlock"?"密碼唔啱，或者檔案已受損。":reason(e.code||e.message));
        }finally{working(form,false);}
      };
    }
    if($("#forgetKey"))$("#forgetKey").onclick=()=>{
      if(exists&&!confirm("移除呢部裝置上保存嘅加密 key？其他備份唔受影響。"))return;
      lock();
      try{localStorage.removeItem(vault.keySlot);localStorage.removeItem("haneda.keyMode");}
      catch{status(reason("storage"));return;}
      keys();status("已移除私人 API key。",true);
    };
  }
  function backups(){
    const connected=sync.connected();
    $("#minePage").innerHTML='<h3>保留自己嘅設定</h3><p class="mineCopy">備份包括收藏、查價紀錄、篩選同返工設定。檔案會喺你部機加密，記得保管好密碼。</p>'+
      '<form id="backupForm">'+password("backupPass","備份密碼","off")+
      (active?'<label class="mineCheck"><input type="checkbox" id="includeKey">一併加密備份私人 API key</label>':"")+
      (connected?'<div class="mineActions"><button type="submit" class="primary" value="save">儲存到 Google Drive</button><button type="submit" class="secondary" value="load">從雲端還原</button></div>':"")+
      '<div class="mineActions"><button class="'+(connected?'secondary':'primary')+'" type="submit" value="export">下載加密備份</button><button class="secondary" type="submit" value="import">從檔案還原</button></div>'+
      '<input id="backupFile" type="file" accept=".json,application/json" hidden></form>'+
      '<p class="mineFine">'+(connected?"雲端只會讀寫你自己 Google Drive 嘅羽田便應用程式資料夾。":"Google 登入未接通。你可以將加密檔儲存到自己嘅 Google Drive，再喺另一部機還原。")+'</p>';
    const form=$("#backupForm"),input=$("#backupFile");
    const run=async(action,file)=>{
      const pass=$("#backupPass").value,include=!!$("#includeKey")?.checked;
      const rev=revision,valid=()=>form.isConnected&&dialog.open&&rev===revision;
      working(form,true);status(["import","load"].includes(action)?"正在解密…":"正在加密…",true);
      try{
        if(action==="export"||action==="save"){
          const data=vault.profile({...snapshot(),version:1,history:vault.history(),api:include?active:null});
          const raw=await vault.seal(data,pass);
          if(!valid())return;
          if(action==="export"){
            const link=document.createElement("a");
            link.href=URL.createObjectURL(new Blob([raw],{type:"application/json"}));
            link.download="haneda-"+new Date().toISOString().slice(0,10)+".json";
            link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
          }else await sync.save(raw,pass,()=>valid()&&confirm("取代 Google Drive 內嘅羽田便備份？"));
          if(valid())status(action==="save"?"已加密儲存到 Google Drive。":"已建立加密備份。",true);
        }else{
          if(file?.size>vault.maxSize)throw Error("invalid");
          const raw=action==="import"?await file.text():await sync.load();
          const data=vault.profile(await vault.unseal(raw,pass));
          if(!valid())return;
          if(isBusy())throw Error("busy");
          if(!confirm("還原 "+data.favorites.length+" 個收藏同 "+data.history.length+" 組查價紀錄，並取代本機設定？"+(data.api&&local?"備份內嘅 key 只會喺今次開啟期間使用。":"")))throw Error("cancelled");
          // Imported settings are typed and validated before any state changes.
          restore(data);
          const desktopOnly=!!data.api&&!local;
          if(data.api){lock();if(!desktopOnly)active=data.api;statusChanged();}
          show("history");status(desktopOnly?"已還原紀錄。私人 key 只可喺本機版使用。":"已還原備份。",true);
        }
        if(valid())$("#backupPass").value="";
      }catch(e){
        if(!valid())return;
        const code=e.message;
        status(code==="busy"?"請等查價完成後再還原。":["cancelled","conflict","empty","drive","auth","storage"].includes(code)?reason(code):"請檢查備份檔案同密碼。");
      }finally{working(form,false);input.value="";}
    };
    input.onchange=()=>{if(input.files?.[0])run("import",input.files[0]);};
    form.onsubmit=e=>{e.preventDefault();const act=e.submitter?.value||"export";if(act==="import")input.click();else run(act);};
  }
  function isOpen(){return dialog.open&&dialog.dataset.mode==="mine";}
  window.addEventListener("haneda-account-changed",()=>{lock();if(isOpen())show("backup");});
  dialog.addEventListener("close",()=>{
    if(dialog.dataset.mode==="mine")for(const field of dialog.querySelectorAll("input[type=password]"))field.value="";
  });
  async function check(options){
    if(!active)throw Error("locked");
    const signal=(control=new AbortController()).signal,rev=revision;
    try{
      const result=await api.run({...options,key:active.key,provider:active.provider,signal});
      if(rev!==revision)throw Error("cancelled");
      if(usage!==null)usage=Math.max(0,usage-result.used);
      return result;
    }finally{if(control?.signal===signal)control=null;}
  }
  return {show,check,record:vault.record,reason,mode:()=>active?.mode,locked:()=>!active&&locked(),cancel:()=>control?.abort()};
};
