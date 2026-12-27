import assert from "node:assert/strict";
import test from "node:test";
import {lastDigit,parseHistory,parseTick,appendTick,isFresh,summarize,HISTORY_REQUEST,SYMBOL,PUBLIC_URL} from "../src/digits.js";
const now=1798355000;
const history=()=>({msg_type:"history",req_id:1,echo_req:{ticks_history:SYMBOL},pip_size:2,history:{prices:[100.12,100.1,100.09],times:[now-6,now-4,now-2]},subscription:{id:"demo-fixture"}});
const tick=()=>({msg_type:"tick",subscription:{id:"demo-fixture"},tick:{quote:100.12,pip_size:2,epoch:now,symbol:SYMBOL}});
test("public request has no auth or order fields",()=>{assert.equal(PUBLIC_URL,"wss://api.derivws.com/trading/v1/options/ws/public");assert.deepEqual(Object.keys(HISTORY_REQUEST).sort(),["count","end","req_id","style","subscribe","ticks_history"]);assert.equal(HISTORY_REQUEST.ticks_history,SYMBOL)});
test("precision and trailing zeros",()=>{assert.equal(lastDigit(100.12,2),2);assert.equal(lastDigit(100.12,3),0);assert.equal(lastDigit(1.085,5),0);assert.equal(lastDigit(100.1,2),0);assert.equal(lastDigit(5,0),5)});
test("missing, invalid, off-grid or unsafe values rejected",()=>{for(const [quote,pip] of [[null,2],[undefined,2],["100.12",2],[100.12,undefined],[100.12,2.5],[100.123,2],[Infinity,2],[-1,2],[1e12,10]])assert.equal(lastDigit(quote,pip),null)});
test("history actual count and chronology",()=>{const h=parseHistory(history(),now);assert.equal(h.rows.length,3);assert.deepEqual(h.rows.map(x=>x.digit),[2,0,9]);assert.equal(h.pip,2)});
test("history invalid symbol precision or shape rejected",()=>{let h=history();h.echo_req.ticks_history="OTHER";assert.equal(parseHistory(h,now),null);h=history();delete h.pip_size;assert.equal(parseHistory(h,now),null);h=history();h.history.times.reverse();assert.equal(parseHistory(h,now),null);h=history();h.history.prices.pop();assert.equal(parseHistory(h,now),null);h=history();delete h.subscription;assert.equal(parseHistory(h,now),null)});
test("live tick symbol, subscription, precision and UTC validated",()=>{assert.equal(parseTick(tick(),"demo-fixture",2,now).digit,2);let t=tick();t.tick.symbol="OTHER";assert.equal(parseTick(t,"demo-fixture",2,now),null);t=tick();delete t.tick.quote;assert.equal(parseTick(t,"demo-fixture",2,now),null);t=tick();t.tick.epoch=now+6;assert.equal(parseTick(t,"demo-fixture",2,now),null);assert.equal(parseTick(tick(),"wrong",2,now),null);assert.equal(parseTick(tick(),"demo-fixture",3,now),null)});
test("duplicates and out-of-order ticks not counted",()=>{const rows=parseHistory(history(),now).rows;assert.equal(appendTick(rows,rows.at(-1)).accepted,false);assert.equal(appendTick(rows,rows[0]).accepted,false);const next=appendTick(rows,parseTick(tick(),"demo-fixture",2,now));assert.equal(next.rows.length,4)});
test("gap resets retained sample",()=>{const rows=parseHistory(history(),now).rows;const t={...rows.at(-1),epoch:now+20};const next=appendTick(rows,t);assert.equal(next.gap,true);assert.deepEqual(next.rows,[t])});
test("fresh data expires; future time rejected",()=>{assert.equal(isFresh(now,now+15),true);assert.equal(isFresh(now,now+16),false);assert.equal(isFresh(now+6,now),false);assert.equal(isFresh(undefined,now),false)});
test("summary observed counts and parity, matching selected digit",()=>{const s=summarize(parseHistory(history(),now).rows,100,0);assert.equal(s.n,3);assert.equal(s.even,2);assert.equal(s.odd,1);assert.equal(s.match,1);assert.equal(s.differ,2);assert.equal(s.counts.reduce((a,b)=>a+b,0),s.n)});
test("count window is bounded and gap disclosure",()=>{const rows=Array.from({length:1000},(_,i)=>({digit:i%10,epoch:100+i*2}));const next=appendTick(rows,{digit:9,epoch:2100});assert.equal(next.rows.length,1000);assert.equal(summarize(next.rows,100,9).n,100);assert.equal(summarize([{digit:0,epoch:1},{digit:1,epoch:8}],100,0).gaps,1);assert.equal(summarize([],100,0).n,0)});

import {MARKETS,historyRequest,analysisRows} from "../src/digits.js";
test("12 known public markets, exact symbol validation and no arbitrary request",()=>{
 assert.equal(Object.keys(MARKETS).length,12);
 assert.equal(historyRequest("1HZ10V").ticks_history,"1HZ10V");
 assert.throws(()=>historyRequest("unsupported"),RangeError);
 const h=history();h.echo_req.ticks_history="1HZ10V";
 assert.equal(parseHistory(h,now),null);
 assert.equal(parseHistory(h,now,"1HZ10V").rows.length,3);
 const t=tick();t.tick.symbol="1HZ10V";
 assert.equal(parseTick(t,"demo-fixture",2,now),null);
 assert.equal(parseTick(t,"demo-fixture",2,now,"1HZ10V").digit,2);
});
test("over/under includes equality; rise/fall uses pairs including flat",()=>{
 const rows=[{digit:4,quote:1.04,epoch:now-6},{digit:5,quote:1.05,epoch:now-4},{digit:5,quote:1.05,epoch:now-2},{digit:3,quote:1.03,epoch:now}];
 const s=summarize(rows,100,4);
 assert.deepEqual(analysisRows(s,"overUnder",4),[["Over 4",2,4],["Under 4",1,4],["Equal 4",1,4]]);
 assert.deepEqual(analysisRows(s,"riseFall",4),[["Rise",1,3],["Fall",1,3],["Unchanged",1,3]]);
 assert.deepEqual(s.recent,[3,5,5,4]);
 assert.throws(()=>analysisRows(s,"unknown",4),RangeError);
});

test("Rise/Fall skips non-cadence pairs on 1s and 2s markets without dropping digit observations",()=>{
 for (const [symbol,cadence] of [["1HZ10V",1],["R_100",2]]){
   const rows=[{digit:4,quote:1.04,epoch:1000},{digit:5,quote:1.05,epoch:1000+cadence*2},{digit:3,quote:1.03,epoch:1000+cadence*3}];
   const result=summarize(rows,100,4,symbol);
   assert.equal(result.n,3);assert.equal(result.gaps,1);assert.equal(result.pairs,1);
   assert.equal(result.rise,0);assert.equal(result.fall,1);assert.equal(result.counts.reduce((a,b)=>a+b,0),3);
   const empty=summarize(rows.slice(0,2),100,4,symbol);
   assert.equal(empty.pairs,0);assert.equal(empty.rise,0);
 }
});
test("unknown cadence retains adjacent observed pairs and identifies unknown cadence",()=>{
 const result=summarize([{digit:4,quote:1.04,epoch:1000},{digit:5,quote:1.05,epoch:1004}],100,4,"BOOM500");
 assert.equal(result.cadence,null);assert.equal(result.pairs,1);assert.equal(result.rise,1);
});
