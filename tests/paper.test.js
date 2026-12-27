import test from "node:test";
import assert from "node:assert/strict";
import {lockTrial,settleTrial,voidTrial,paperStats,paperSupported} from "../src/paper.js";
const t=1000, anchor={epoch:t,digit:5,quote:100.15};
test("lock before genuine next tick; one second, two second and unsupported market",()=>{
 const p=lockTrial("1HZ10V",3,anchor,t+.2);
 assert.equal(p.expectedUTC,t+1);assert.equal(p.digit,3);assert.equal(lockTrial("1HZ10V",3,anchor,t+1),null);
 assert.equal(lockTrial("R_100",3,anchor,t+.2).expectedUTC,t+2);
 assert.equal(paperSupported("BOOM500"),false);assert.equal(lockTrial("BOOM500",3,anchor,t+.2),null);
 assert.equal(lockTrial("1HZ10V",9,anchor,t-.1),null);
});
test("wins and losses use exactly next observed locked tick",()=>{
 let p=lockTrial("1HZ10V",5,anchor,t+.2);
 assert.equal(settleTrial(p,"1HZ10V",{epoch:t+1,digit:5},t+1.1).outcome,"WIN");
 assert.equal(settleTrial(p,"1HZ10V",{epoch:t+1,digit:4},t+1.1).outcome,"LOSS");
 assert.equal(settleTrial(p,"1HZ10V",anchor,t+1.1),null);
 assert.equal(settleTrial(p,"1HZ10V",{epoch:t+2,digit:5},t+2.1).outcome,"VOID");
 assert.equal(settleTrial(p,"R_100",{epoch:t+1,digit:5},t+1.1).outcome,"VOID");
 assert.equal(settleTrial(p,"1HZ10V",{epoch:t+1,digit:5},t+7).outcome,"VOID");
 assert.equal(settleTrial(p,"1HZ10V",{epoch:t+1,digit:5},t+.9).outcome,"VOID");
 assert.equal(settleTrial(p,"1HZ10V",{epoch:t+1,digit:null},t+1.1).outcome,"VOID");
});
test("void counts separately, no stake or monetary result",()=>{
 const p=lockTrial("R_100",5,anchor,t+.2);
 const a=settleTrial(p,"R_100",{epoch:t+2,digit:5},t+2.1);
 const b=settleTrial(p,"R_100",{epoch:t+2,digit:6},t+2.1);
 const c=voidTrial(p);
 assert.equal(c.observedDigit,null);
 assert.deepEqual(paperStats([a,b,c]),{wins:1,losses:1,voids:1,n:2,hitRate:.5});
 assert.equal(paperStats([c]).hitRate,null);
 assert.equal("stake" in a,false);assert.equal("payout" in a,false);
});
