import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {initDashboard} from "../src/ui.js";
import {HISTORY_REQUEST,PUBLIC_URL} from "../src/digits.js";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
class Control {
  constructor(value=""){this.value=value;this.textContent="";this.disabled=false;this.className="";this.events={};this.attrs={};this.style={};this.classList={toggle(){},add(){},remove(){}}}
  addEventListener(name,fn){this.events[name]=fn}
  emit(name,data={}){this.events[name]?.(data)}
  setAttribute(key,value){this.attrs[key]=String(value)}
  getAttribute(key){return this.attrs[key]??null}
}
function fixture(){
 const els=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Control()]));
 els["tick-window"].value="1000";els["reference-digit"].value="0";els["market-symbol"].value="R_100";els["contract-family"].value="match";
 const boxes=[...html.matchAll(/data-digit="(\d+)"/g)].map(()=>{let node=new Control();const children={"small":new Control(),".digit-count":new Control(),".digit-bar":new Control()};node.querySelector=key=>children[key];return node});
 const marketChips=[...html.matchAll(/data-market="([^"]+)"/g)].map(m=>{const n=new Control();n.setAttribute("data-market",m[1]);return n});
 const familyChips=[...html.matchAll(/data-family="([^"]+)"/g)].map(m=>{const n=new Control();n.setAttribute("data-family",m[1]);return n});
 const doc=Object.assign(new Control(),{visibilityState:"visible",getElementById:id=>els[id]??null,querySelectorAll:q=>q==="[data-digit]"?boxes:q==="[data-market]"?marketChips:q==="[data-family]"?familyChips:[]});
 const win=new Control();let current=1798355000,refresh=null,deadline=null;
 const timers={setInterval:f=>(refresh=f,1),clearInterval(){refresh=null},setTimeout:f=>(deadline=f,2),clearTimeout(){deadline=null}};
 const sockets=[];
 class Socket extends Control {constructor(url){super();this.url=url;this.sent=[];sockets.push(this)} send(s){this.sent.push(JSON.parse(s))}close(){this.closed=true}message(data){this.emit("message",{data:JSON.stringify(data)})}}
 const ui=initDashboard({doc,win,Socket,now:()=>current,timers});
 const h={msg_type:"history",req_id:1,echo_req:{ticks_history:"R_100"},pip_size:2,history:{prices:[100.12,100.1,100.09],times:[current-6,current-4,current-2]},subscription:{id:"fixture"}};
 const live={msg_type:"tick",subscription:{id:"fixture"},tick:{quote:100.12,pip_size:2,epoch:current,symbol:"R_100"}};
 return {doc,els,boxes,marketChips,familyChips,sockets,ui,h,live,win,advance(seconds){current+=seconds;refresh?.()},timeout(){deadline?.()}};
}
test("dashboard starts empty, requests only public history, and displays data without prediction",()=>{
 const f=fixture(),e=f.els;assert.equal(e["digit-status"].textContent,"AWAITING DATA");assert.equal(e["sample-n"].textContent,"0 / 1000 observed");assert.equal(f.boxes.length,10);
 e["connect-feed"].emit("click");const s=f.sockets[0];assert.equal(s.url,PUBLIC_URL);assert.equal(e["feed-status"].textContent,"Connecting…");
 s.emit("open");assert.deepEqual(s.sent,[HISTORY_REQUEST]);
 s.message(f.h);assert.equal(e["digit-status"].textContent,"HISTORY ONLY");assert.equal(e["sample-n"].textContent,"3 / 1000 observed");assert.equal(e["last-digit"].textContent,9);
 s.message(f.live);assert.equal(e["digit-status"].textContent,"LIVE DATA · RESEARCH ONLY");assert.equal(e["sample-n"].textContent,"4 / 1000 observed");assert.equal(e["even-rate"].textContent,"75.0%");assert.equal(e["match-rate"].textContent,"25.0%");
 e["reference-digit"].value="2";e["reference-digit"].emit("change");assert.equal(e["match-rate"].textContent,"50.0%");
 e["tick-window"].value="100";e["tick-window"].emit("change");assert.equal(e["sample-n"].textContent,"4 / 100 observed");
 s.message(f.live);assert.equal(e["sample-n"].textContent,"4 / 100 observed");assert.match(e["data-note"].textContent,/Rejected or duplicate live updates: 1/);
 f.advance(16);assert.equal(e["feed-status"].textContent,"Stale feed");assert.equal(e["digit-status"].textContent,"DATA NOT LIVE");
 e["disconnect-feed"].emit("click");assert.equal(s.closed,true);assert.equal(e["feed-status"].textContent,"Disconnected");assert.equal(e["connect-feed"].disabled,false);
 e["connect-feed"].emit("click");assert.equal(e["sample-n"].textContent,"0 / 100 observed");assert.equal(f.sockets.length,2);
 s.message(f.live);assert.equal(e["sample-n"].textContent,"0 / 100 observed");f.ui.dispose();
});
test("invalid history and connection timeout fail closed",()=>{const f=fixture(),e=f.els;e["connect-feed"].emit("click");let s=f.sockets[0];s.emit("open");delete f.h.pip_size;s.message(f.h);assert.equal(e["feed-status"].textContent,"Feed unavailable");assert.equal(e["sample-n"].textContent,"0 / 1000 observed");assert.equal(s.closed,true);e["connect-feed"].emit("click");f.timeout();assert.equal(e["feed-status"].textContent,"Feed unavailable");assert.equal(f.sockets[1].closed,true);f.ui.dispose()});

test("snapshot requires fresh full sample and switching symbols invalidates old stream",()=>{
 const f=fixture(),e=f.els;
 e["tick-window"].value="100";e["tick-window"].emit("change");
 e["connect-feed"].emit("click");const s=f.sockets[0];s.emit("open");
 f.h.history.prices=Array.from({length:100},()=>100.15);
 f.h.history.times=Array.from({length:100},(_,i)=>f.live.tick.epoch-200+i*2);
 s.message(f.h);
 assert.equal(e["generate-analysis"].disabled,true);
 s.message(f.live);
 assert.equal(e["generate-analysis"].disabled,false);
 e["reference-digit"].value="5";e["reference-digit"].emit("change");
 e["generate-analysis"].emit("click");
 assert.match(e["analysis-values"].textContent,/Match 5: 99 \/ 100 \(99.0%\)/);
 assert.match(e["analysis-summary"].textContent,/Not a next-tick forecast/);
 const saved=e["analysis-values"].textContent;
 f.live.tick.epoch+=2;f.advance(2);s.message(f.live);
 assert.equal(e["analysis-values"].textContent,saved);
 e["market-symbol"].value="1HZ10V";e["market-symbol"].emit("change");
 assert.equal(s.closed,true);assert.equal(e["sample-n"].textContent,"0 / 100 observed");
 assert.equal(e["analysis-values"].textContent,"");
 e["connect-feed"].emit("click");const s2=f.sockets[1];s2.emit("open");
 assert.equal(s2.sent[0].ticks_history,"1HZ10V");
 s.message(f.live);assert.equal(e["sample-n"].textContent,"0 / 100 observed");f.ui.dispose();
});

test("paper match is locked before next tick, settles once, voids on switch",()=>{
 const f=fixture(),e=f.els;
 e["tick-window"].value="100";e["tick-window"].emit("change");
 e["connect-feed"].emit("click");const s=f.sockets[0];s.emit("open");
 f.h.history.prices=Array.from({length:100},()=>100.15);
 f.h.history.times=Array.from({length:100},(_,i)=>f.live.tick.epoch-200+i*2);
 s.message(f.h);s.message(f.live);
 assert.equal(e["paper-lock"].disabled,true);
 e["reference-digit"].value="5";e["reference-digit"].emit("change");
 e["generate-analysis"].emit("click");
 assert.equal(e["paper-lock"].disabled,false);
 e["paper-lock"].emit("click");assert.match(e["paper-status"].textContent,/PAPER TRIAL LOCKED/);
 assert.equal(e["paper-lock"].disabled,true);
 // Reference selection during the trial does not edit the locked value.
 e["reference-digit"].value="2";e["reference-digit"].emit("change");
 f.live.tick.epoch+=2;f.live.tick.quote=100.15;f.advance(2);s.message(f.live);
 assert.equal(e["paper-wins"].textContent,"1");assert.equal(e["paper-settled"].textContent,"1");
 assert.match(e["paper-journal"].textContent,/Match 5 \| WIN/);
 s.message(f.live);assert.equal(e["paper-wins"].textContent,"1");
 e["generate-analysis"].emit("click");e["paper-lock"].emit("click");
 assert.match(e["paper-status"].textContent,/PAPER TRIAL LOCKED/);
 e["market-symbol"].value="1HZ10V";e["market-symbol"].emit("change");
 assert.equal(e["paper-voids"].textContent,"1");assert.equal(e["paper-rate"].textContent,"100.0%");
 assert.match(e["paper-journal"].textContent,/Match 2 \| VOID/);f.ui.dispose();
});

test("market and contract chips preserve selected state and safe switching",()=>{
 const f=fixture(),e=f.els;assert.equal(f.marketChips.length,12);assert.equal(f.familyChips.length,5);
 const v100=f.marketChips.find(x=>x.getAttribute("data-market")==="R_100");
 const v10=f.marketChips.find(x=>x.getAttribute("data-market")==="1HZ10V");
 assert.equal(v100.getAttribute("aria-pressed"),"true");
 e["connect-feed"].emit("click");const s=f.sockets[0];s.emit("open");s.message(f.h);s.message(f.live);
 v10.emit("click");assert.equal(s.closed,true);assert.equal(v10.getAttribute("aria-pressed"),"true");
 assert.equal(v100.getAttribute("aria-pressed"),"false");assert.equal(e["sample-n"].textContent,"0 / 1000 observed");
 const parity=f.familyChips.find(x=>x.getAttribute("data-family")==="parity");parity.emit("click");
 assert.equal(e["contract-family"].value,"parity");assert.equal(parity.getAttribute("aria-pressed"),"true");f.ui.dispose();
});

test("hidden tab voids a locked trial, ignores queued ticks, and requires reconnect and new analysis",()=>{
 const f=fixture(),e=f.els;
 e["tick-window"].value="100";e["tick-window"].emit("change");
 e["connect-feed"].emit("click");const s=f.sockets[0];s.emit("open");
 f.h.history.prices=Array.from({length:100},()=>100.15);
 f.h.history.times=Array.from({length:100},(_,i)=>f.live.tick.epoch-200+i*2);
 s.message(f.h);s.message(f.live);
 e["reference-digit"].value="5";e["reference-digit"].emit("change");
 e["generate-analysis"].emit("click");e["paper-lock"].emit("click");
 assert.match(e["paper-status"].textContent,/PAPER TRIAL LOCKED/);
 f.doc.visibilityState="hidden";f.doc.emit("visibilitychange");
 assert.equal(s.closed,true);assert.equal(e["feed-status"].textContent,"Paused");
 assert.equal(e["paper-voids"].textContent,"1");assert.equal(e["paper-settled"].textContent,"0");
 assert.match(e["paper-journal"].textContent,/Page hidden/);
 assert.equal(e["analysis-values"].textContent,"");
 assert.equal(e["connect-feed"].disabled,true);
 f.live.tick.epoch+=2;f.live.tick.quote=100.15;f.advance(2);s.message(f.live);
 assert.equal(e["paper-wins"].textContent,"0");
 f.doc.visibilityState="visible";f.doc.emit("visibilitychange");
 assert.equal(e["feed-status"].textContent,"Paused");assert.equal(e["connect-feed"].disabled,false);
 assert.equal(e["paper-lock"].disabled,true);
 e["connect-feed"].emit("click");assert.equal(f.sockets.length,2);
 assert.equal(e["sample-n"].textContent,"0 / 100 observed");assert.equal(e["generate-analysis"].disabled,true);
 f.ui.dispose();
});
test("queued tick in hidden document voids even before visibility event; repeated pagehide is safe",()=>{
 const f=fixture(),e=f.els;
 e["tick-window"].value="100";e["tick-window"].emit("change");
 e["connect-feed"].emit("click");const s=f.sockets[0];s.emit("open");
 f.h.history.prices=Array.from({length:100},()=>100.15);
 f.h.history.times=Array.from({length:100},(_,i)=>f.live.tick.epoch-200+i*2);
 s.message(f.h);s.message(f.live);e["generate-analysis"].emit("click");e["paper-lock"].emit("click");
 f.doc.visibilityState="hidden";f.live.tick.epoch+=2;f.advance(2);s.message(f.live);
 assert.equal(e["paper-voids"].textContent,"1");assert.equal(e["paper-settled"].textContent,"0");
 f.win.emit("pagehide");assert.equal(e["paper-voids"].textContent,"1");
 f.ui.dispose();
});
test("Rise/Fall labels eligible and skipped pairs and a gap reset clears snapshot",()=>{
 const f=fixture(),e=f.els;
 e["tick-window"].value="100";e["tick-window"].emit("change");
 e["contract-family"].value="riseFall";e["contract-family"].emit("change");
 e["connect-feed"].emit("click");const s=f.sockets[0];s.emit("open");
 f.h.history.prices=Array.from({length:100},()=>100.15);
 f.h.history.times=Array.from({length:100},(_,i)=>f.live.tick.epoch-202+i*2);
 s.message(f.h);s.message(f.live);
 e["generate-analysis"].emit("click");
 assert.match(e["analysis-summary"].textContent,/98 eligible 2s pairs; 1 skipped/);
 assert.match(e["analysis-values"].textContent,/Fall: 0 \/ 98/);
 f.live.tick.epoch+=12;f.advance(12);s.message(f.live);
 assert.equal(e["analysis-values"].textContent,"");
 assert.equal(e["generate-analysis"].disabled,true);
 f.ui.dispose();
});

function autoFixture(){
 const f=fixture(),e=f.els;
 e["tick-window"].value="100";e["tick-window"].emit("change");
 e["reference-digit"].value="5";e["reference-digit"].emit("change");
 e["connect-feed"].emit("click");const s=f.sockets[0];s.emit("open");
 f.h.history.prices=Array.from({length:100},()=>100.15);
 f.h.history.times=Array.from({length:100},(_,i)=>f.live.tick.epoch-200+i*2);
 s.message(f.h);s.message(f.live);
 const tick=(quote=100.15,seconds=2)=>{f.live.tick.epoch+=seconds;f.live.tick.quote=quote;f.advance(seconds);s.message(f.live)};
 return {...f,e,s,tick};
}
test("auto runner only starts with full fresh Match sample and stops at 30 attempts",()=>{
 const empty=fixture();empty.els["auto-start"].emit("click");
 assert.equal(empty.els["auto-state"].textContent,"STOPPED");empty.ui.dispose();
 const {e,s,tick,ui}=autoFixture();
 assert.equal(e["auto-start"].disabled,false);e["auto-start"].emit("click");
 assert.equal(e["auto-state"].textContent,"RUNNING");
 assert.equal(e["auto-progress"].textContent,"1 / 30 attempts");
 assert.equal(e["paper-lock"].disabled,true);
 assert.match(e["analysis-values"].textContent,/Match 5:/);
 for(let i=0;i<30;i++)tick(i%2?100.12:100.15);
 assert.equal(e["auto-state"].textContent,"COMPLETE");
 assert.equal(e["auto-progress"].textContent,"30 / 30 attempts");
 assert.equal(e["paper-settled"].textContent,"30");
 assert.equal(e["paper-wins"].textContent,"15");
 assert.equal(e["paper-losses"].textContent,"15");
 assert.match(e["paper-journal"].textContent,/AUTO #1 Match 5/);
 tick();assert.equal(e["paper-settled"].textContent,"30");
 assert.deepEqual(s.sent,[HISTORY_REQUEST]);ui.dispose();
});
test("pause voids pending attempt, prevents duplicate anchor, resumes explicitly, stops manually",()=>{
 const {e,tick,ui}=autoFixture();e["auto-start"].emit("click");e["auto-pause"].emit("click");
 assert.equal(e["auto-state"].textContent,"PAUSED");assert.equal(e["paper-voids"].textContent,"1");
 assert.equal(e["auto-start"].disabled,true);e["auto-start"].emit("click");
 assert.equal(e["auto-state"].textContent,"PAUSED");
 tick();assert.equal(e["paper-settled"].textContent,"0");
 assert.equal(e["auto-start"].disabled,false);e["auto-start"].emit("click");
 assert.equal(e["auto-progress"].textContent,"2 / 30 attempts");
 tick();e["auto-stop"].emit("click");assert.equal(e["auto-state"].textContent,"STOPPED");
 assert.equal(e["paper-voids"].textContent,"2");tick();
 assert.equal(e["paper-settled"].textContent,"1");ui.dispose();
});
test("missing next observation ends auto run without rearming",()=>{
 const {e,tick,ui}=autoFixture();e["auto-start"].emit("click");tick(100.15,4);
 assert.equal(e["auto-state"].textContent,"STOPPED");
 assert.equal(e["paper-voids"].textContent,"1");
 assert.equal(e["paper-settled"].textContent,"0");assert.equal(e["auto-start"].disabled,true);tick();
 assert.equal(e["auto-progress"].textContent,"1 / 30 attempts");ui.dispose();
});
test("auto run stops on hidden tab and selection changes",()=>{
 const f=autoFixture();f.e["auto-start"].emit("click");f.doc.visibilityState="hidden";f.doc.emit("visibilitychange");
 assert.equal(f.e["auto-state"].textContent,"STOPPED");assert.equal(f.e["paper-voids"].textContent,"1");
 f.tick();assert.equal(f.e["paper-settled"].textContent,"0");f.ui.dispose();
 const g=autoFixture();g.e["auto-start"].emit("click");g.e["reference-digit"].value="3";g.e["reference-digit"].emit("change");
 assert.equal(g.e["auto-state"].textContent,"STOPPED");
 assert.equal(g.e["paper-voids"].textContent,"1");g.tick();
 assert.equal(g.e["paper-settled"].textContent,"0");g.ui.dispose();
});
test("non-Match or unsupported market cannot start automatic runner",()=>{
 const f=autoFixture();f.e["contract-family"].value="parity";f.e["contract-family"].emit("change");
 assert.equal(f.e["auto-start"].disabled,true);f.e["auto-start"].emit("click");
 assert.equal(f.e["auto-state"].textContent,"STOPPED");f.ui.dispose();
});

test("automatic results isolate consecutive runs and retain pause/resume attempt identity",()=>{
 const {e,tick,ui}=autoFixture();
 e["generate-analysis"].emit("click");e["paper-lock"].emit("click");tick(100.15);
 assert.equal(e["paper-wins"].textContent,"1");
 e["auto-start"].emit("click");
 for(let i=0;i<30;i++)tick(i<8?100.15:100.12);
 assert.equal(e["auto-state"].textContent,"COMPLETE");
 assert.equal(e["auto-wins"].textContent,"8");assert.equal(e["auto-losses"].textContent,"22");
 assert.equal(e["auto-rate"].textContent,"26.7%");
 assert.equal(e["paper-wins"].textContent,"9");
 e["reference-digit"].value="2";e["reference-digit"].emit("change");
 e["auto-start"].emit("click");assert.equal(e["auto-wins"].textContent,"0");
 e["auto-pause"].emit("click");assert.equal(e["auto-voids"].textContent,"1");
 tick(100.15);e["auto-start"].emit("click");
 for(let i=0;i<29;i++)tick(i<2?100.12:100.15);
 assert.equal(e["auto-state"].textContent,"COMPLETE");
 assert.equal(e["auto-settled"].textContent,"29");
 assert.equal(e["auto-wins"].textContent,"2");assert.equal(e["auto-losses"].textContent,"27");
 assert.equal(e["auto-voids"].textContent,"1");assert.equal(e["auto-rate"].textContent,"6.9%");
 assert.equal(e["paper-wins"].textContent,"11");assert.equal(e["paper-settled"].textContent,"60");
 assert.equal(e["paper-rate"].textContent,"18.3%");assert.match(e["paper-journal"].textContent,/AUTO #2 Match 2/);
 e["paper-reset"].emit("click");assert.equal(e["paper-settled"].textContent,"0");
 assert.equal(e["auto-wins"].textContent,"2");ui.dispose();
});

test("visible historical summary matches frozen report and rejects failed research rules",()=>{
 const r=JSON.parse(readFileSync(new URL("../research/option-digit/results.json",import.meta.url),"utf8"));
 assert.equal(r.full_coverage,true);
 for(const [k,values] of Object.entries(r.pooled)){
  const m=values["8.33"];
  assert.equal(m.n,30000);
  assert.ok(html.includes(m.hit_rate_pct.toFixed(2)+"% hits"));
  assert.ok(html.includes("−"+Math.abs(m.expectancy_units).toFixed(4)+" units/attempt"));
  assert.match(r.verdict[k],/^reject/);
 }
 assert.match(html,/NO EDGE FOUND/);
});
