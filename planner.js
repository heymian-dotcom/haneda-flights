"use strict";
// Calendar dates are local to the relevant airport. Work hours are always HKT.
window.workPlanner = (() => {
  const add=(s,n)=>new Date(Date.parse(s)+n*86400000).toISOString().slice(0,10);
  const weekday=s=>new Date(s).getUTCDay();
  const monday=s=>add(s,-((weekday(s)+6)%7));
  const minute=s=>Number(s.slice(0,2))*60+Number(s.slice(3));
  const clock=n=>{
    const m=(n+1440)%1440;
    return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
  };
  const initial={start:"09:30",finish:"18:00",commute:75,airport:120,returnBuffer:120,
    allowWFH:true,wifi:true,busyWeeks:[]};
  const kinds={holiday:"公假",weekend:"週末",office:"返公司",wfh:"WFH",wifi:"機上 WFH",leave:"年假"};
  // Short names for the card. Dates follow collector/holidays.ts, and a
  // test fails when a published holiday has no name here.
  const holidayNames={
    "2027-01-01":"元旦","2027-02-06":"年初一","2027-02-08":"年初三","2027-02-09":"年初四",
    "2027-03-26":"耶穌受難節","2027-03-27":"受難節翌日","2027-03-29":"復活節星期一","2027-04-05":"清明節",
    "2027-05-01":"勞動節","2027-05-13":"佛誕","2027-06-09":"端午節","2027-07-01":"回歸紀念日",
    "2027-09-16":"中秋節翌日","2027-10-01":"國慶日","2027-10-08":"重陽節","2027-12-25":"聖誕節","2027-12-27":"聖誕節補假"
  };
  const holiday=d=>window.haneda.holidays.includes(d)?holidayNames[d]||"公眾假期":"";
  const isRed=d=>weekday(d)===0||!!holiday(d);
  // Every Hong Kong red day from departure to arrival home. Holidays and
  // Sundays in a row form one break under the festival's name. Sundays on
  // their own share the last entry.
  const festival={"02":"農曆新年","03":"復活節","12":"聖誕節"};
  function redDays(from,to){
    const runs=[],sundays=[];
    for(let d=from;d<=to;d=add(d,1)){
      if(!isRed(d))continue;
      const last=runs.at(-1);
      if(last&&add(last.to,1)===d)last.to=d;
      else runs.push({from:d,to:d});
    }
    const named=[];
    for(const r of runs){
      const dates=[];
      for(let d=r.from;d<=r.to;d=add(d,1))if(holiday(d))dates.push(d);
      if(!dates.length)sundays.push(r.from);
      else named.push({...r,name:festival[dates[0].slice(5,7)]||holiday(dates[0])});
    }
    return {named,sundays};
  }
  const red=l=>l.arrive!==l.date||minute(l.dep)<360;
  const rules=r=>({ready:minute(r.finish)+r.commute+r.airport,cutoff:minute(r.start)-r.returnBuffer});
  function allocate(q,r){
    const [a,b]=q.legs;
    const days=1+(Date.parse(b.arrive)-Date.parse(a.date))/86400000;
    const rows=Array.from({length:days},(_,i)=>{
      const date=add(a.date,i);
      const isHoliday=window.haneda.holidays.includes(date);
      if(weekday(date)%6===0)return {date,kind:"weekend",reason:isHoliday?"紅日，"+holiday(date):"星期六、日"};
      if(isHoliday)return {date,kind:"holiday",reason:"紅日，"+holiday(date)};
      return {date,kind:"leave",reason:"一般工作日"};
    });
    const first=rows[0],last=rows.at(-1);
    const dep=minute(a.dep),tokyo=minute(a.arr),inbound=minute(b.dep)-60,land=minute(b.arr);
    const start=minute(r.start),finish=minute(r.finish);
    const {ready,cutoff}=rules(r);
    if(first.kind==="leave"&&dep>=ready){
      first.kind="office";first.reason=r.finish+" 收工，已預留交通同機場時間";
    }
    if(last.kind==="leave"&&land<start&&land<=cutoff){
      last.kind="office";last.reason=b.arr+" 落地，預計 "+clock(land+r.returnBuffer)+" 到公司，毋須 WFH";
    }
    const work=rows.filter(x=>x.kind==="leave"),taken=new Set(r.busyWeeks);
    function offer(row,date,reason,wifi=false){
      if(!row||row.date!==date||row.kind!=="leave")return;
      if(!r.allowWFH){row.reason="已關閉 WFH，預留年假";return;}
      const key=monday(date);
      if(wifi&&!r.wifi){row.reason="未啟用機上辦公";return;}
      if(taken.has(key)){row.reason="同一星期嘅 WFH 已用，預留年假";return;}
      taken.add(key);row.kind=wifi?"wifi":"wfh";row.reason=reason;
    }
    // Allocate the return first. The two boundary workdays are the only
    // candidates. Full connectivity must be confirmed for a working flight.
    const end=work.at(-1),begin=work[0];
    if(land<start)offer(end,b.arrive,b.arr+" 到港，"+r.start+" 前落地後 WFH");
    if(inbound>=finish)offer(end,b.date,"羽田港時 "+clock(inbound)+" 起飛，要預先到閘口");
    if(b.arrive===b.date&&land>=start&&inbound<finish&&end===last){
      if(q.internet?.[1]==="internet")offer(end,b.arrive,"回程機上辦公，起降期間可能斷線",true);
      else last.reason="抵港 "+b.arr+"，未能趕及 "+r.start+" 前落地，無已核實完整上網服務";
    }
    if(dep>=finish)offer(begin,a.date,r.finish+" 收工後起飛，須預先到登機閘口");
    if(tokyo<start+60)offer(begin,a.arrive,"羽田 "+a.arr+" 到，港時 "+(tokyo<60?"前一晚 ":"")+clock(tokyo-60));
    else if(dep<finish&&q.internet?.[0]==="internet")offer(begin,a.date,"去程機上辦公，起降期間可能斷線",true);
    const of=kind=>rows.filter(x=>x.kind===kind);
    const remote=rows.filter(x=>x.kind==="wfh"||x.kind==="wifi");
    return {days,rows,leave:of("leave").length,leaveDates:of("leave").map(x=>x.date),wfh:remote.length,remote,
      wifiDays:of("wifi").length,holidays:of("holiday").length,weekend:of("weekend").length,
      returnKind:last.kind,firstKind:first.kind,officeETA:clock(land+r.returnBuffer),
      lateReturn:land>cutoff,outRed:red(a),inRed:red(b)};
  }
  function plan(q,r){
    const p=allocate(q,r);
    const backup=p.wifiDays?allocate(q,{...r,wifi:false}):p;
    return {...p,withoutWifi:backup.leave,withoutWifiDates:backup.remote.map(x=>x.date)};
  }
  return {add,monday,minute,clock,initial,rules,kinds,red,holiday,isRed,redDays,plan};
})();
