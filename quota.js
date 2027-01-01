"use strict";
// One monthly allowance of Google Flights searches is shared by everyone.
// The collector, the web server and the page all split it here, so the
// number a visitor reads is the number the next check will obey.
globalThis.hanedaQuota=(()=>{
  const DAY=86400000,AUTO=2,PRESS=5;
  // Morning, midday and evening in Hong Kong. Keep in step with prices.yml.
  const starts=[17,257,737];
  const whole=n=>Number.isSafeInteger(n)&&n>=0;
  // Automatic runs still to start before the allowance renews. With no
  // renewal date from the provider, keep enough back for a full month.
  function runsLeft(resetAt,now=Date.now()){
    const end=resetAt>now?Math.min(resetAt,now+62*DAY):now+31*DAY;
    let count=0;
    for(let day=Math.floor(now/DAY)*DAY;day<end;day+=DAY)for(const m of starts){
      const at=day+m*60000;
      if(at>now&&at<end)count++;
    }
    return count;
  }
  function split(quota,now=Date.now()){
    const reserved=Math.min(quota.left,AUTO*runsLeft(quota.resetAt,now));
    const manual=quota.left-reserved;
    return {reserved,manual,presses:Math.floor(manual/PRESS)+Number(manual%PRESS>=AUTO)};
  }
  function valid(q,now=Date.now()){
    return !!q&&typeof q==="object"&&Object.keys(q).sort().join()==="checked,left,limit,resetAt"&&
      [q.left,q.limit,q.resetAt,q.checked].every(whole)&&q.checked>0&&q.checked<=now+60000&&q.left<=100000&&q.limit<=100000;
  }
  // A reading from before the renewal says nothing about the new month.
  const renewed=(q,now=Date.now())=>q.resetAt>0&&q.resetAt<=now&&q.checked<q.resetAt;
  return Object.freeze({AUTO,PRESS,starts,runsLeft,split,valid,renewed});
})();
