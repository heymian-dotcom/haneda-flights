"use strict";
// Portable, authenticated backups. Only the encrypted envelope may leave
// this document for storage. The unlock password is never persisted.
globalThis.hanedaVault=(()=>{
  const context="haneda.hk/private/v1",maxSize=384*1024;
  const fail=reason=>{throw Error(reason);};
  const bytes=s=>new TextEncoder().encode(s);
  const b64=array=>{
    let binary="";
    for(let i=0;i<array.length;i+=8192)binary+=String.fromCharCode(...array.subarray(i,i+8192));
    return btoa(binary);
  };
  function decode(s){
    if(typeof s!=="string"||s.length>maxSize||!/^[A-Za-z\d+/]+={0,2}$/.test(s))fail("invalid");
    return Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  }
  async function derive(password,salt){
    if(typeof password!=="string"||password.length<8||password.length>512)fail("password");
    const material=await crypto.subtle.importKey("raw",bytes(password),"PBKDF2",false,["deriveKey"]);
    return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:600000},material,
      {name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
  }
  async function seal(value,password){
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await derive(password,salt);
    const plain=bytes(JSON.stringify(value));
    if(plain.length>maxSize*.74)fail("invalid");
    const data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:bytes(context)},key,plain);
    return JSON.stringify({format:context,salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(data))});
  }
  function envelope(raw){
    if(typeof raw!=="string"||raw.length>maxSize)fail("invalid");
    const parsed=JSON.parse(raw);
    if(parsed?.format!==context||Object.keys(parsed).sort().join(",")!=="data,format,iv,salt")fail("invalid");
    const salt=decode(parsed.salt),iv=decode(parsed.iv),data=decode(parsed.data);
    if(salt.length!==16||iv.length!==12||data.length<17)fail("invalid");
    return {salt,iv,data};
  }
  async function unseal(raw,password){
    const {salt,iv,data}=envelope(raw),key=await derive(password,salt);
    const value=await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:bytes(context)},key,data);
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(value));
  }
  const recordKey="haneda.history.v1",keySlot="haneda.credential.v1";
  const modeOk=v=>["fallback","first"].includes(v);
  function secret(value){
    if(!globalThis.hanedaPersonalAPI.validKey(value?.key)||!modeOk(value.mode))fail("invalid");
    if(value.provider!==undefined&&!["serpapi","searchapi"].includes(value.provider))fail("invalid");
    return {key:value.key,mode:value.mode,...value.provider?{provider:value.provider}:{}};
  }
  const favPattern=/^20\d\d-\d\d-\d\d-[A-Z0-9]{2}[1-9]\d{0,3}_20\d\d-\d\d-\d\d-[A-Z0-9]{2}[1-9]\d{0,3}$/;
  function validEntry(r){
    const {liveFares:live}=window,T=globalThis.hanedaTimes,V=globalThis.hanedaTokyo;
    if(!live.pairOK(r?.date)||!Number.isSafeInteger(r.at)||r.at<1||r.at>Date.now()+30000||
      !T.validSearch(r.time,[r.date]))fail("invalid");
    const entry={date:r.date,at:r.at};
    if(T.stay(r.time)){
      if(!V.validVisit(r.visit))fail("invalid");
      const visit={buffer:r.visit.buffer,events:r.visit.events.map(({date,start,end})=>({date,start,end}))};
      const time=V.limits(visit,r.time.clocks);
      if(time.arriveBy!==r.time.arriveBy||time.leaveFrom!==r.time.leaveFrom)fail("invalid");
      Object.assign(entry,{time,visit});
    }else if(r.time)entry.time=[...r.time];
    if(r.quote){
      const q=live.validate(r.quote,r.quote.legs?.[0]?.op,r.date,0);
      if(!q||!T.matches(q.legs,entry.time)||q.observedAt>entry.at+30000||entry.at-q.observedAt>900000)fail("invalid");
      entry.quote=q;
    }
    return entry;
  }
  function history(){
    try{return JSON.parse(localStorage.getItem(recordKey)||"[]").slice(0,24).map(validEntry);}catch{return [];}
  }
  function record(dates,time,visit,rows){
    const at=Date.now(),list=history();
    for(const date of dates){
      const eligible=rows.filter(r=>r.date===date&&r.quote&&at-r.quote.observedAt<900000)
        .sort((a,b)=>Number(a.quote.source==="google")-Number(b.quote.source==="google")||a.quote.price-b.quote.price);
      const quote=eligible[0]?.quote;
      const entry=validEntry({date,time,visit,at,quote});
      list.unshift(entry);
    }
    localStorage.setItem(recordKey,JSON.stringify(list.slice(0,24)));
  }
  function profile(p){
    if(!p||p.version!==1||!Array.isArray(p.favorites)||p.favorites.length>1500||
       !p.favorites.every(id=>typeof id==="string"&&favPattern.test(id))||!Array.isArray(p.history)||p.history.length>24)fail("invalid");
    const work={},filters={},clock=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
    const take=(out,src,name,test)=>{
      const v=src?.[name];
      if(!test(v))fail("invalid");
      out[name]=v;
    };
    const integer=max=>n=>Number.isInteger(n)&&n>=0&&n<=max;
    const bool=b=>typeof b==="boolean";
    for(const k of ["start","finish"])take(work,p.work,k,v=>typeof v==="string"&&clock.test(v));
    if(work.start>=work.finish)fail("invalid");
    for(const k of ["commute","airport","returnBuffer"])take(work,p.work,k,integer(1440));
    for(const k of ["allowWFH","wifi"])take(work,p.work,k,bool);
    take(work,p.work,"busyWeeks",v=>Array.isArray(v)&&v.length<=104&&v.every(globalThis.hanedaTokyo.validDay));
    for(const [k,max] of Object.entries({max:200000,leave:14,minDays:35,maxDays:35}))take(filters,p.filters,k,integer(max));
    if(filters.minDays<3||filters.maxDays&&filters.maxDays<filters.minDays)fail("invalid");
    for(const k of ["office","offline","official","publicHoliday"])take(filters,p.filters,k,bool);
    for(const [k,allowed] of Object.entries({source:["any","priced","seller","google","teaflight","market","fresh","table"],
        red:["any","none","either","out","in","noBack"],arrival:["any","office","noLeave","wfh"]}))
      take(filters,p.filters,k,v=>allowed.includes(v));
    take(filters,p.filters,"op",v=>v===""||typeof v==="string"&&/^[A-Z0-9]{2}$/.test(v));
    return {version:1,work,filters,favorites:[...new Set(p.favorites)],history:p.history.map(validEntry),
      ...(p.api?{api:secret(p.api)}:{})};
  }
  return Object.freeze({seal,unseal,envelope,profile,secret,history,record,keySlot,recordKey,maxSize});
})();

// Antigravity owns sign-in and consent. The only input to this adapter
// is its short-lived token callback, bound to a single signed-in user.
// Never accept a token via query string, postMessage or web storage.
globalThis.hanedaSync=(()=>{
  const filename="haneda-private-v1.json",api="https://www.googleapis.com",vault=globalThis.hanedaVault;
  let current=null;
  const notify=()=>globalThis.dispatchEvent(new Event("haneda-account-changed"));
  function disconnect(){
    if(current){current.abort();current=null;notify();}
  }
  function connectDrive({getAccessToken}={}){
    if(typeof getAccessToken!=="function")throw Error("auth");
    disconnect();
    const session=new AbortController();
    current={session,abort:()=>session.abort(),getAccessToken};
    notify();
    return ()=>{if(current?.session===session)disconnect();};
  }
  async function request(account,path,init={}){
    if(!account||account!==current)throw Error("auth");
    const token=await account.getAccessToken();
    if(account!==current||typeof token!=="string"||!token)throw Error("auth");
    const ctrl=new AbortController(),end=()=>ctrl.abort(),timer=setTimeout(end,15000);
    account.session.signal.addEventListener("abort",end,{once:true});
    try{
      const res=await fetch(api+path,{...init,headers:{...init.headers,Authorization:"Bearer "+token},
        credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store",redirect:"error",signal:ctrl.signal});
      if(res.status===412)throw Error("conflict");
      if(!res.ok||Number(res.headers.get("content-length"))>vault.maxSize)throw Error("drive");
      const raw=await res.text();
      if(account!==current||raw.length>vault.maxSize)throw Error("drive");
      return {raw,etag:res.headers.get("etag")};
    }finally{clearTimeout(timer);account.session.signal.removeEventListener("abort",end);}
  }
  async function locate(account){
    const params=new URLSearchParams({spaces:"appDataFolder",q:"trashed = false and name = '"+filename+"'",
      fields:"nextPageToken,files(id)",pageSize:"2"});
    const data=JSON.parse((await request(account,"/drive/v3/files?"+params)).raw);
    if(!Array.isArray(data.files)||data.files.length>1||data.nextPageToken)throw Error("conflict");
    if(!data.files.length)return "";
    const id=data.files[0]?.id;
    if(typeof id!=="string"||!/^[-_a-zA-Z0-9]+$/.test(id))throw Error("drive");
    return id;
  }
  async function load(){
    const account=current,id=await locate(account);
    if(!id)throw Error("empty");
    const {raw}=await request(account,"/drive/v3/files/"+id+"?alt=media");
    vault.envelope(raw);
    return raw;
  }
  // Require explicit confirmation to replace an existing backup, and
  // authenticate its password before writing any replacement.
  async function save(encrypted,password,approve){
    vault.envelope(encrypted);
    const account=current,id=await locate(account),upload="/upload/drive/v3/files";
    if(id){
      const {raw,etag}=await request(account,"/drive/v3/files/"+id+"?alt=media");
      vault.profile(await vault.unseal(raw,password));
      if(!approve?.())throw Error("cancelled");
      await request(account,upload+"/"+id+"?uploadType=media",{method:"PATCH",body:encrypted,
        headers:{"Content-Type":"application/json",...etag?{"If-Match":etag}:{}}});
    }else{
      const boundary="haneda_"+crypto.randomUUID();
      const part=s=>"--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+s+"\r\n";
      const body=part(JSON.stringify({name:filename,parents:["appDataFolder"]}))+part(encrypted)+"--"+boundary+"--";
      await request(account,upload+"?uploadType=multipart",{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body});
    }
  }
  return Object.freeze({connectDrive,disconnect,connected:()=>!!current,load,save});
})();
