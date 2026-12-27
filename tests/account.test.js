import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import {createDemoHandler,readConfig,extractDemoAccounts} from "../server/deriv-demo.js";
import {initDemoAccount} from "../src/account-ui.js";
const origin="https://deriv-demo-preview.example.test", host=new URL(origin).host;
const env={DERIV_DEMO_ACCOUNT_ENABLED:"1",DERIV_DEMO_ORIGIN:origin,DERIV_OAUTH_CLIENT_ID:"demo-fixture",DERIV_DEMO_COOKIE_KEY:randomBytes(32).toString("base64url")};
const example={data:[{account_type:"real",status:"active",account_id:"REAL9876",currency:"USD",balance:99999},
  {account_type:"demo",status:"active",account_id:"DEMO1234",currency:"USD",group:"row",balance:9865.47},
  {account_type:"demo",status:"inactive",account_id:"DEMO9999",currency:"USD",balance:20000}]};
const t=1800000000;
function fixture(options={}){
 let current=t;const calls=[];
 const fetcher=async(url,opts)=>{
   calls.push({url,opts});if(options.reject)throw new Error("provider internal error secret");
   if(url==="https://auth.deriv.com/oauth2/token"&&options.tokenError)return new Response(JSON.stringify(options.tokenError),{status:400});
   if(url==="https://api.derivws.com/trading/v1/options/accounts"&&options.accountError)return new Response(JSON.stringify({error:"private-provider-error"}),{status:options.accountError});
   if(url==="https://auth.deriv.com/oauth2/token")return new Response(JSON.stringify({access_token:"test-never-persisted",token_type:"Bearer",scope:options.scope??"trade",refresh_token:"test-never-persisted-refresh"}));
   if(url==="https://api.derivws.com/trading/v1/options/accounts")return new Response(JSON.stringify(options.body??example));
   throw new Error("unexpected URL");
 };
 const handlers=Object.fromEntries(["status","start","callback","logout"].map(action=>[action,createDemoHandler(action,{env:options.env??env,fetcher,now:()=>current})]));
 async function invoke(action,overrides={}){
   const headers={host,origin,...overrides.headers};
   const req={method:["start","logout"].includes(action)?"POST":"GET",url:"/api/deriv-account/"+action,...overrides,headers};
   const h={};const res={setHeader:(k,v)=>{h[k.toLowerCase()]=v},end:(body="")=>{res.body=body}};
   await handlers[action](req,res);return {status:res.statusCode,headers:h,body:res.body,json(){return JSON.parse(res.body)}};
 }
 return {calls,invoke,advance(n){current+=n}};
}
function cookiePair(value){return value.split(";")[0]}
async function start(f){
 const r=await f.invoke("start");
 assert.equal(r.status,303);const url=new URL(r.headers.location);
 return {url,flow:cookiePair(r.headers["set-cookie"][0])};
}
async function callback(f,s,params={}){
 const u=new URL("/api/deriv-account/callback",origin);
 u.search=new URLSearchParams({state:s.url.searchParams.get("state"),code:"test-code",...params});
 return f.invoke("callback",{url:u.pathname+u.search,headers:{cookie:s.flow}});
}
function viewCookie(r){return cookiePair(r.headers["set-cookie"][1]);}
test("disabled by default; only exact HTTPS host and 32-byte key activate",async()=>{
 assert.equal(readConfig({}),null);
 for(const patch of [{DERIV_DEMO_ACCOUNT_ENABLED:"false"},{DERIV_DEMO_ORIGIN:"http://example.test"},{DERIV_DEMO_ORIGIN:origin+"/path"},{DERIV_DEMO_COOKIE_KEY:"short"}]){
  assert.equal(readConfig({...env,...patch}),null);
 }
 const f=fixture({env:{}});assert.deepEqual((await f.invoke("status")).json(),{status:"not_configured"});
 assert.equal((await f.invoke("start")).status,503);assert.equal(f.calls.length,0);
});
test("read-only status, wrong host, cross-origin start, and wrong HTTP methods rejected",async()=>{
 const f=fixture();assert.deepEqual((await f.invoke("status")).json(),{status:"signed_out"});
 assert.equal((await f.invoke("status",{headers:{host:"other.test"}})).json().status,"wrong_origin");
 assert.equal((await f.invoke("start",{headers:{origin:"https://evil.test"}})).status,403);
 assert.equal((await f.invoke("start",{method:"GET"})).status,405);
 assert.equal((await f.invoke("logout",{headers:{origin:"https://evil.test"}})).status,403);
 assert.equal(f.calls.length,0);
});
test("OAuth state and PKCE fresh, exact callback and trade-only scope",async()=>{
 const f=fixture(),a=await start(f),b=await start(f);
 assert.equal(a.url.origin,"https://auth.deriv.com");assert.equal(a.url.pathname,"/oauth2/auth");
 assert.equal(a.url.searchParams.get("scope"),"trade");
 assert.equal(a.url.searchParams.get("redirect_uri"),origin+"/api/deriv-account/callback");
 assert.equal(a.url.searchParams.get("code_challenge_method"),"S256");
 assert.notEqual(a.url.searchParams.get("state"),b.url.searchParams.get("state"));
 assert.notEqual(a.url.searchParams.get("code_challenge"),b.url.searchParams.get("code_challenge"));
 assert.notEqual(a.flow,b.flow);
});
test("end-to-end mock reads once, discards credential and real account, masks demo balance; snapshot expires",async()=>{
 const f=fixture(),s=await start(f),r=await callback(f,s);
 assert.equal(r.status,303);assert.equal(r.headers.location,origin+"/#demo-account");
 assert.equal(r.headers["cache-control"],"no-store, private, max-age=0");
 assert.match(r.headers["set-cookie"][0],/Max-Age=0/);
 assert.match(r.headers["set-cookie"][1],/HttpOnly; Secure; SameSite=Lax/);
 assert.equal(f.calls.length,2);
 const [token,accounts]=f.calls;
 assert.equal(token.opts.method,"POST");assert.equal(token.opts.redirect,"error");
 assert.equal(token.opts.body.get("redirect_uri"),origin+"/api/deriv-account/callback");
 assert.equal(createHash("sha256").update(token.opts.body.get("code_verifier")).digest("base64url"),s.url.searchParams.get("code_challenge"));
 assert.equal(accounts.opts.method,"GET");assert.equal(accounts.url,"https://api.derivws.com/trading/v1/options/accounts");
 assert.equal(accounts.opts.headers.Authorization,"Bearer test-never-persisted");
 const view=viewCookie(r);
 assert.doesNotMatch(JSON.stringify(r.headers),/test-never-persisted|REAL9876|DEMO1234/);
 const display=await f.invoke("status",{headers:{cookie:view}});
 assert.deepEqual(display.json(),{status:"demo_snapshot",accounts:[{label:"••••1234",balance:9865.47,currency:"USD"}],asOf:t,expiresAt:t+600});
 assert.doesNotMatch(display.body,/REAL|99999|access_token|DEMO1234|refresh_token/);
 assert.equal(f.calls.length,2);
 f.advance(600);assert.deepEqual((await f.invoke("status",{headers:{cookie:view}})).json(),{status:"signed_out"});
});
test("missing, mismatched, expired, duplicate and tampered state never call provider",async()=>{
 for(const scenario of ["missing","mismatch","expired","duplicate","tampered"]){
   const f=fixture(),s=await start(f);
   let r;
   if(scenario==="missing")r=await f.invoke("callback",{url:"/api/deriv-account/callback?code=x"});
   if(scenario==="mismatch")r=await callback(f,s,{state:"wrong"});
   if(scenario==="expired"){f.advance(300);r=await callback(f,s);}
   if(scenario==="duplicate")r=await f.invoke("callback",{url:"/api/deriv-account/callback?code=x&state="+s.url.searchParams.get("state")+"&state=extra",headers:{cookie:s.flow}});
   if(scenario==="tampered"){const parts=s.flow.split("=");parts[1]="A"+parts[1].slice(1);s.flow=parts.join("=");r=await callback(f,s,{state:"wrong"});}
   assert.equal(f.calls.length,0,scenario);assert.equal((await f.invoke("status",{headers:{cookie:viewCookie(r)}})).json().status,"sign_in_failed");
 }
});
test("cancel clears flow, provider errors generic and never disclosed",async()=>{
 const f=fixture(),s=await start(f),cancel=await callback(f,s,{error:"access_denied"});
 assert.equal(f.calls.length,0);
 assert.equal((await f.invoke("status",{headers:{cookie:viewCookie(cancel)}})).json().status,"sign_in_cancelled");
 const g=fixture({reject:true}),r=await callback(g,await start(g));
 const state=await g.invoke("status",{headers:{cookie:viewCookie(r)}});
 assert.equal(state.json().status,"sign_in_failed");assert.equal(state.json().diagnostic,"token_network");assert.doesNotMatch(state.body,/secret|access_token|refresh_token|provider internal error|test-never-persisted/);
});
test("unexpected broader granted scope stops before account query",async()=>{
 const f=fixture({scope:"trade payment"}),r=await callback(f,await start(f));
 assert.equal(f.calls.length,1);
 assert.equal((await f.invoke("status",{headers:{cookie:viewCookie(r)}})).json().status,"sign_in_failed");
});
test("real-only response displays no demo and never exposes real account",async()=>{
 const f=fixture({body:{data:[example.data[0]]}}),r=await callback(f,await start(f));
 const display=await f.invoke("status",{headers:{cookie:viewCookie(r)}});
 assert.deepEqual(display.json(),{status:"no_demo",accounts:[],asOf:t,expiresAt:t+600});
});
test("invalid demo response rejected and no fake balance",()=>{
 assert.throws(()=>extractDemoAccounts({data:{}}));
 assert.throws(()=>extractDemoAccounts({data:[{...example.data[1],balance:null}]}));
 assert.throws(()=>extractDemoAccounts({data:[{...example.data[1],balance:""}]}));
 assert.throws(()=>extractDemoAccounts({data:[{...example.data[1],balance:"9865.47"}]}));
 assert.throws(()=>extractDemoAccounts({data:[{...example.data[1],group:undefined}]}));
 assert.deepEqual(extractDemoAccounts({data:[{...example.data[1],account_type:"unknown"}]}),[]);
});
test("clear is same-origin POST and removes both cookies; tampered snapshot rejected",async()=>{
 const f=fixture(),r=await callback(f,await start(f)),view=viewCookie(r);
 const [name,value]=view.split("=");
 const tampered=name+"="+(value[0]==="A"?"B":"A")+value.slice(1);
 assert.deepEqual((await f.invoke("status",{headers:{cookie:tampered}})).json(),{status:"signed_out"});
 const end=await f.invoke("logout",{headers:{cookie:view}});
 assert.equal(end.status,303);assert.equal(end.headers["set-cookie"].length,2);assert.ok(end.headers["set-cookie"].every(c=>c.includes("Max-Age=0")));
});
test("account panel fails closed when unconfigured and displays only valid fresh snapshots",async()=>{
 const ids=["demo-account","demo-sign-in","demo-sign-out","demo-balance","demo-account-status","demo-account-detail"];
 const elements=Object.fromEntries(ids.map(k=>[k,{textContent:"",disabled:false}]));
 const doc={getElementById:id=>elements[id],addEventListener(){}};
 const win={addEventListener(){}};
 let tick,dt=t;const timers={setInterval(fn){tick=fn}};
 let data={status:"not_configured"};
 const fetcher=async()=>({ok:true,json:async()=>data});
 initDemoAccount({doc,win,fetcher,timers,now:()=>dt});
 await new Promise(setImmediate);
 assert.equal(elements["demo-account-status"].textContent,"SETUP REQUIRED");
 assert.equal(elements["demo-sign-in"].disabled,true);
 const handlers={};win.addEventListener=(name,fn)=>handlers[name]=fn;
 data={status:"demo_snapshot",accounts:[{label:"••••1234",balance:9865.47,currency:"USD"}],asOf:t,expiresAt:t+600};
 initDemoAccount({doc,win,fetcher,timers,now:()=>dt});await new Promise(setImmediate);
 assert.equal(elements["demo-account-status"].textContent,"DEMO SNAPSHOT");assert.match(elements["demo-balance"].textContent,/9,865.47 USD/);
 dt+=600;tick();assert.equal(elements["demo-balance"].textContent,"—");assert.equal(elements["demo-sign-in"].disabled,false);
});

test("diagnostics distinguish missing session, mismatched state, missing code, and known provider stages",async()=>{
 const missing=fixture(),m=await missing.invoke("callback",{url:"/api/deriv-account/callback?code=test-code"});
 assert.equal((await missing.invoke("status",{headers:{cookie:viewCookie(m)}})).json().diagnostic,"session_missing");
 const mismatch=fixture(),s=await start(mismatch),sm=await callback(mismatch,s,{state:"bad"});
 assert.equal((await mismatch.invoke("status",{headers:{cookie:viewCookie(sm)}})).json().diagnostic,"state_mismatch");
 assert.equal(mismatch.calls.length,0);
 const noCode=fixture(),n=await start(noCode),nc=await callback(noCode,n,{code:""});
 assert.equal((await noCode.invoke("status",{headers:{cookie:viewCookie(nc)}})).json().diagnostic,"code_missing");
 for(const [options,expected,calls] of [
   [{tokenError:{error:"invalid_client",error_description:"private-provider-error"}},"token_invalid_client",1],
   [{tokenError:{error:"invalid_grant",error_description:"private-provider-error"}},"token_invalid_grant",1],
   [{tokenError:{error:"private-provider-error"}},"token_http_400",1],
   [{scope:"trade payment"},"token_unexpected_scope",1],
   [{accountError:403},"accounts_http_403",2],
   [{body:{data:[{...example.data[1],balance:null}]}},"account_format",2]
 ]){
   const f=fixture(options),r=await callback(f,await start(f));
   const result=await f.invoke("status",{headers:{cookie:viewCookie(r)}});
   assert.equal(result.json().diagnostic,expected);
   assert.equal(f.calls.length,calls);assert.deepEqual(result.json().accounts,[]);
   assert.doesNotMatch(result.body,/private-provider-error|test-never-persisted|test-code|DEMO1234/);
   assert.doesNotMatch(JSON.stringify(r.headers),/private-provider-error|test-never-persisted|test-code|DEMO1234/);
 }
});

test("account UI exposes only recognized safe diagnosis labels",async()=>{
 const ids=["demo-account","demo-sign-in","demo-sign-out","demo-balance","demo-account-status","demo-account-detail"];
 const elements=Object.fromEntries(ids.map(k=>[k,{textContent:"",disabled:false}]));
 const doc={getElementById:id=>elements[id],addEventListener(){}},win={addEventListener(){}},timers={setInterval(){}};
 for(const diagnostic of ["session_missing","token_invalid_client","accounts_http_403","private-provider-error"]){
   const fetcher=async()=>({ok:true,json:async()=>({status:"sign_in_failed",diagnostic})});
   initDemoAccount({doc,win,fetcher,timers,now:()=>t});
   await new Promise(setImmediate);
   const detail=elements["demo-account-detail"].textContent;
   if(diagnostic==="private-provider-error")assert.doesNotMatch(detail,/private-provider-error/);
   else assert.ok(detail.includes(diagnostic));
   assert.equal(elements["demo-balance"].textContent,"—");
   assert.equal(elements["demo-sign-in"].disabled,false);
 }
});
