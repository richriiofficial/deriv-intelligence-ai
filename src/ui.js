import {PUBLIC_URL, MARKETS, SYMBOL, isMarket, historyRequest, analysisRows, parseHistory, parseTick,
  appendTick, summarize, isFresh} from "./digits.js";
import {paperSupported,lockTrial,settleTrial,voidTrial,paperStats} from "./paper.js";

export function initDashboard({doc=globalThis.document, win=globalThis.window, 
  Socket=globalThis.WebSocket, now=()=>Date.now()/1000, timers=globalThis}={}) {
const navLinks = doc.querySelectorAll(".nav[href^='#']");
navLinks.forEach(link => link.addEventListener("click", () => {
  navLinks.forEach(item => item.classList.remove("active"));
  link.classList.add("active");
}));

const el=id=>doc.getElementById(id);
let socket=null, rows=[], subscriptionId=null, pip=null, receivedLive=false;
let state="idle", detail="Connect to request public Volatility 100 tick history.", rejected=0, timer=null, generation=0;
let symbol=isMarket(el("market-symbol").value)?el("market-symbol").value:SYMBOL;
let snapshot=null;
let pendingTrial=null,paperRecords=[],paperMessage="Generate a fresh Matches analysis to enable a paper trial.";
const hidden=()=>doc.visibilityState==="hidden";
const windowSize=()=>Number(el("tick-window").value);
const reference=()=>Number(el("reference-digit").value);
const pct=(c,n)=>n===0?"—":(100*c/n).toFixed(1)+"%";
const timestamp=t=>t?new Date(t.epoch*1000).toISOString().replace("T"," ").replace(".000Z"," UTC"):"—";
function recordPaper(result){
  if(!result)return;
  paperRecords=[...paperRecords,result].slice(-200);pendingTrial=null;
  paperMessage=result.outcome+" — "+result.reason;
}
function render(){
  const s=summarize(rows,windowSize(),reference(),symbol);
  const fresh=!hidden()&&state==="stream" && receivedLive && isFresh(s.last?.epoch,now());
  const labels={idle:"Not connected",connecting:"Connecting…",history:"History received",stream:fresh?"Public feed connected":"Stale feed",stopped:"Disconnected",paused:"Paused",error:"Feed unavailable"};
  el("feed-status").textContent=labels[state]??"Not connected";
  el("feed-dot").className="dot "+(fresh?"green":state==="error"?"amber":"grey");
  el("feed-meta").textContent=fresh?"Public read-only Deriv Options data":state==="stream"?"Last sample retained; no fresh tick.":detail;
  el("market-value").textContent=s.last?s.last.quote.toFixed(s.last.pip):"Awaiting ticks";
  el("market-meta").textContent=s.last?(MARKETS[symbol]+" · "+timestamp(s.last)+(fresh?"":" · not live")):"No fabricated values";
  el("digit-status").textContent=fresh?"LIVE DATA · RESEARCH ONLY":state==="history"?"HISTORY ONLY":s.n?"DATA NOT LIVE":"AWAITING DATA";
  el("sample-n").textContent=s.n+" / "+windowSize()+" observed";
  el("sample-from").textContent=timestamp(s.first);
  el("sample-time").textContent=timestamp(s.last);
  el("last-digit").textContent=s.last?s.last.digit:"—";
  el("even-rate").textContent=pct(s.even,s.n);
  el("odd-rate").textContent=pct(s.odd,s.n);
  el("match-rate").textContent=pct(s.match,s.n);
  el("differ-rate").textContent=pct(s.differ,s.n);
  el("data-note").textContent=(s.n?"Historical frequencies, not odds of the next tick. ":"")+
    (s.gaps?"Unexpected tick intervals: "+s.gaps+". Excluded from Rise/Fall pairs. ":"")+
    (s.cadence===null&&s.n?"Tick cadence unknown; Rise/Fall compares adjacent observed quotes only. ":"")+
    (rejected?"Rejected or duplicate live updates: "+rejected+". ":"")+
    (fresh?"": "No fresh live tick verified. ")+(state==="stream"&&!fresh?"Reconnect to refresh the sample.":detail);
  el("connect-feed").disabled=hidden()||state==="connecting"||state==="history"||(state==="stream"&&fresh);
  el("disconnect-feed").disabled=!socket;
  el("generate-analysis").disabled=!fresh||s.n!==windowSize();
  if(pendingTrial&&now()>pendingTrial.expectedUTC+5)recordPaper(voidTrial(pendingTrial,"Expected next observation timed out"));
  const matchReady=!!snapshot&&snapshot.family==="match"&&snapshot.symbol===symbol&&snapshot.reference===reference()
    &&el("contract-family").value==="match"&&fresh&&s.n===windowSize()&&paperSupported(symbol);
  const canLock=matchReady&&!pendingTrial&&!!lockTrial(symbol,reference(),s.last,now());
  el("paper-lock").disabled=!canLock;
  el("paper-reset").disabled=!!pendingTrial||!paperRecords.length;
  const ps=paperStats(paperRecords);
  el("paper-settled").textContent=String(ps.n);el("paper-wins").textContent=String(ps.wins);
  el("paper-losses").textContent=String(ps.losses);el("paper-voids").textContent=String(ps.voids);
  el("paper-rate").textContent=pct(ps.wins,ps.n);
  doc.querySelectorAll("[data-market]").forEach(button=>button.setAttribute("aria-pressed",String(button.getAttribute("data-market")===symbol)));
  doc.querySelectorAll("[data-family]").forEach(button=>button.setAttribute("aria-pressed",String(button.getAttribute("data-family")===el("contract-family").value)));
  el("paper-status").textContent=pendingTrial
    ? "PAPER TRIAL LOCKED: "+MARKETS[pendingTrial.symbol]+" · Match "+pendingTrial.digit+" · awaiting exact next observation."
    : !paperSupported(symbol)?"This market's tick cadence is not modelled; paper trials disabled.":paperMessage;
  el("paper-journal").textContent=paperRecords.length?paperRecords.slice(-20).reverse().map(r=>
    new Date(r.lockedAt*1000).toISOString()+" | "+r.symbol+" | Match "+r.digit+" | "+r.outcome+
    (r.observedDigit===null?"":" (observed "+r.observedDigit+")")+" | "+r.reason).join("\n"):"No trials recorded.";
  el("recent-digits").textContent=s.recent.length?s.recent.join("  ·  "):"—";
  if(snapshot){
    el("analysis-summary").textContent=snapshot.market+" | historical snapshot through "+timestamp(snapshot.last)+" | "+snapshot.n+" ticks. "+(snapshot.pairNote?snapshot.pairNote+" ":"")+"Not a next-tick forecast.";
    el("analysis-values").textContent=snapshot.outcomes.map(([label,count,n])=>label+": "+count+" / "+n+" ("+pct(count,n)+")").join("  •  ");
  }else{
    el("analysis-summary").textContent="Connect to a fresh, full sample to generate a historical snapshot.";
    el("analysis-values").textContent="";
  }
  doc.querySelectorAll("[data-digit]").forEach((box,i)=>{
    const count=s.counts[i];box.querySelector("small").textContent=pct(count,s.n);
    box.querySelector(".digit-count").textContent=s.n?count+" ticks":"—";
    box.querySelector(".digit-bar").style.width=s.n?100*count/s.n+"%":"0%";
    box.classList.toggle("recent",s.last?.digit===i);
  });
}
function clearConnection(reason){
  if(pendingTrial)recordPaper(voidTrial(pendingTrial,reason));
  else if(snapshot)paperMessage="Reconnect and generate a fresh Matches analysis.";
  snapshot=null;
  generation++;timers.clearTimeout(timer);timer=null;
  const old=socket;socket=null;
  if(old){try{old.close()}catch{}}
}
function fail(message){
  clearConnection();state="error";detail=message;render();
}
function deadline(ms,message){
  timers.clearTimeout(timer);const id=generation;
  timer=timers.setTimeout(()=>{if(id===generation)fail(message)},ms);
}
function connect(){
  if(hidden()){pause();return}
  clearConnection(); rows=[];subscriptionId=null;pip=null;rejected=0;receivedLive=false;snapshot=null;
  state="connecting";detail="Requesting up to 1,000 public historical ticks plus live updates.";render();
  const id=generation;
  try{socket=new Socket(PUBLIC_URL)}catch{fail("Could not open public Deriv data endpoint.");return}
  const w=socket;
  deadline(20000,"Deriv public connection timed out. Retry when online.");
  w.addEventListener("open",()=>{
    if(id!==generation)return;
    if(hidden()){pause();return}
    try{w.send(JSON.stringify(historyRequest(symbol)))}catch{fail("Could not request public history.");return}
    deadline(15000,"Public tick history timed out. No sample fabricated.");
  });
  w.addEventListener("message",event=>{
    if(id!==generation)return;
    if(hidden()){pause();return}
    let message;
    try{message=JSON.parse(event.data)}catch{fail("Malformed provider response.");return}
    if(message?.error){fail("Deriv rejected the public data request. Reconnect to try again.");return}
    if(message?.msg_type==="history"){
      if(subscriptionId!==null){fail("Unexpected duplicate history response.");return}
      const result=parseHistory(message,now(),symbol);
      if(!result){fail("History rejected: invalid symbol, precision, timestamps or sample.");return}
      rows=result.rows;subscriptionId=result.subscriptionId;pip=result.pip;
      state="history"; detail="Provider returned "+rows.length+" historical ticks; waiting for a fresh live tick.";
      deadline(20000,"No fresh live tick arrived. Reconnect to request a new history.");
      render();return;
    }
    if(message?.msg_type!=="tick")return;
    if(!subscriptionId){fail("Tick arrived before valid history.");return}
    const tick=parseTick(message,subscriptionId,pip,now(),symbol);
    // On stale or corrupt messages the feed cannot claim fresh data.
    if(!tick||!isFresh(tick.epoch,now())){rejected++;render();return}
    const next=appendTick(rows,tick);
    if(!next.accepted){rejected++;render();return}
    rows=next.rows;receivedLive=true;state="stream";
    if(next.gap){snapshot=null;if(!pendingTrial)paperMessage="Connection gap: generate a fresh Matches analysis when the sample is full."; }
    if(pendingTrial){const result=settleTrial(pendingTrial,symbol,tick,now());if(result)recordPaper(result)}
    detail=next.gap?"Detected a connection gap; restarted the observed sample.":"Receiving observed ticks from Deriv; no broker account connected.";
    deadline(20000,"No new valid tick for 20 seconds. Reconnect for fresh history.");
    render();
  });
  w.addEventListener("error",()=>{if(id===generation)fail("Public WebSocket failed. Check your internet connection.")});
  w.addEventListener("close",()=>{if(id===generation){clearConnection();state="stopped";detail="Public feed closed. Reconnect to load a fresh sample.";render()}});
}
function pause(){
  if(!socket&&state!=="stream"&&state!=="history"&&state!=="connecting"){render();return}
  clearConnection("Page hidden; pending paper trial voided");
  receivedLive=false;state="paused";
  detail="Paused when page left foreground. Reconnect for a fresh sample.";
  render();
}
function disconnect(){
  clearConnection();receivedLive=false;state="stopped";detail="Stopped. Last observed sample is retained, not live.";render();
}
el("connect-feed").addEventListener("click",connect);
el("disconnect-feed").addEventListener("click",disconnect);
function selectionChanged(){snapshot=null;render()}
el("tick-window").addEventListener("change",selectionChanged);
el("reference-digit").addEventListener("change",selectionChanged);
el("contract-family").addEventListener("change",selectionChanged);
function selectMarket(){
  const next=el("market-symbol").value;
  if(!isMarket(next)){el("market-symbol").value=symbol;return}
  if(next===symbol)return;
  clearConnection();symbol=next;rows=[];subscriptionId=null;pip=null;rejected=0;receivedLive=false;snapshot=null;
  state="idle";detail="Selected "+MARKETS[symbol]+". Connect to load a separate sample.";render();
}
el("market-symbol").addEventListener("change",selectMarket);
doc.querySelectorAll("[data-market]").forEach(button=>button.addEventListener("click",()=>{
  const value=button.getAttribute("data-market");
  if(isMarket(value)){el("market-symbol").value=value;selectMarket();}
}));
doc.querySelectorAll("[data-family]").forEach(button=>button.addEventListener("click",()=>{
  const value=button.getAttribute("data-family");
  if(["parity","overUnder","match","differ","riseFall"].includes(value)){el("contract-family").value=value;selectionChanged();}
}));
el("generate-analysis").addEventListener("click",()=>{
  const s=summarize(rows,windowSize(),reference(),symbol);
  if(hidden()||state!=="stream"||!receivedLive||!isFresh(s.last?.epoch,now())||s.n!==windowSize())return;
  snapshot={market:MARKETS[symbol],symbol,family:el("contract-family").value,reference:reference(),last:s.last,n:s.n,outcomes:analysisRows(s,el("contract-family").value,reference()),
    pairNote:el("contract-family").value==="riseFall"?(s.cadence===null?s.pairs+" adjacent observed quote pairs; cadence unknown.":s.pairs+" eligible "+s.cadence+"s pairs; "+s.gaps+" skipped."):null};
  paperMessage=snapshot.family==="match"?"Matches analysis saved. Select Lock next-tick paper trial when ready.":"Matches analysis is required for this paper simulator.";
  render();
});
el("paper-lock").addEventListener("click",()=>{
  const s=summarize(rows,windowSize(),reference(),symbol);
  if(hidden()||pendingTrial||state!=="stream"||!receivedLive||!isFresh(s.last?.epoch,now())||s.n!==windowSize()||
    !snapshot||snapshot.symbol!==symbol||snapshot.reference!==reference()||snapshot.family!=="match"||el("contract-family").value!=="match")return;
  pendingTrial=lockTrial(symbol,reference(),s.last,now());
  if(!pendingTrial)paperMessage="No eligible next observation. Wait for a fresh tick.";
  render();
});
el("paper-reset").addEventListener("click",()=>{if(!pendingTrial){paperRecords=[];paperMessage="Session journal cleared.";render()}});
doc.addEventListener("visibilitychange",()=>{if(hidden())pause();else render()});
win.addEventListener("pagehide",pause);
win.addEventListener("pageshow",render);
win.addEventListener("online",render);
win.addEventListener("offline",()=>{if(socket)fail("Internet disconnected. Reconnect when online.")});
const refresh=timers.setInterval(()=>{if(state==="stream")render()},1000);
render();
return {dispose(){clearConnection();timers.clearInterval(refresh);}};
}
