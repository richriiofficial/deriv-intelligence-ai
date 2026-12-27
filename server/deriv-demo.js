// Deriv OAuth is used for one read-only account-list request. The provider
// requires trade scope even here. Never request an account WebSocket, expose
// a provider token to the browser, or implement any order/transfer operation.
import {createCipheriv,createDecipheriv,createHash,randomBytes,timingSafeEqual} from "node:crypto";

const AUTH_URL="https://auth.deriv.com/oauth2/auth";
const TOKEN_URL="https://auth.deriv.com/oauth2/token";
const ACCOUNTS_URL="https://api.derivws.com/trading/v1/options/accounts";
const FLOW_COOKIE="__Host-di-oauth";
const VIEW_COOKIE="__Host-di-demo-view";
const FLOW_TTL=300, VIEW_TTL=600;
const B64=/^[A-Za-z0-9_-]+$/;
const nowSeconds=()=>Math.floor(Date.now()/1000);

export function readConfig(env){
  if(env.DERIV_DEMO_ACCOUNT_ENABLED!=="1")return null;
  const origin=env.DERIV_DEMO_ORIGIN,clientId=env.DERIV_OAUTH_CLIENT_ID,keyText=env.DERIV_DEMO_COOKIE_KEY;
  if(typeof origin!=="string"||typeof clientId!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(clientId)
    ||typeof keyText!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(keyText))return null;
  let url;try{url=new URL(origin)}catch{return null}
  if(url.protocol!=="https:"||url.origin!==origin||url.username||url.password||url.port||url.hostname==="localhost")return null;
  const key=Buffer.from(keyText,"base64url");
  if(key.length!==32||key.toString("base64url")!==keyText)return null;
  return {origin,host:url.host,clientId,key,callback:origin+"/api/deriv-account/callback"};
}
function seal(data,key,purpose){
  const iv=randomBytes(12),c=createCipheriv("aes-256-gcm",key,iv);
  c.setAAD(Buffer.from(purpose));
  const ciphertext=Buffer.concat([c.update(JSON.stringify(data),"utf8"),c.final()]);
  return [iv,c.getAuthTag(),ciphertext].map(x=>x.toString("base64url")).join(".");
}
function unseal(value,key,purpose,now){
  if(typeof value!=="string"||value.length>3800)return null;
  try{
    const parts=value.split(".");
    if(parts.length!==3||parts.some(p=>!B64.test(p)))return null;
    const [iv,tag,body]=parts.map(p=>Buffer.from(p,"base64url"));
    if(iv.length!==12||tag.length!==16)return null;
    const d=createDecipheriv("aes-256-gcm",key,iv);
    d.setAAD(Buffer.from(purpose));d.setAuthTag(tag);
    const obj=JSON.parse(Buffer.concat([d.update(body),d.final()]).toString("utf8"));
    if(!obj||!Number.isSafeInteger(obj.exp)||obj.exp<=now)return null;
    return obj;
  }catch{return null}
}
function getCookie(req,name){
  const raw=req.headers?.cookie;
  if(typeof raw!=="string"||raw.length>16000)return null;
  const found=raw.split(";").map(x=>x.trim()).filter(x=>x.startsWith(name+"="));
  return found.length===1?found[0].slice(name.length+1):null;
}
function cookie(name,value,ttl){
  return name+"="+value+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age="+ttl;
}
function clear(name){return cookie(name,"",0)}
function equal(a,b){
  if(typeof a!=="string"||typeof b!=="string")return false;
  const aa=Buffer.from(a),bb=Buffer.from(b);
  return aa.length===bb.length&&timingSafeEqual(aa,bb);
}
function baseHeaders(res){
  res.setHeader("Cache-Control","no-store, private, max-age=0");
  res.setHeader("Vary","Cookie");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("X-Frame-Options","DENY");
}
function json(res,status,value){
  res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");
  res.end(JSON.stringify(value));
}
function redirect(res,url,cookies){
  res.statusCode=303;res.setHeader("Location",url);
  if(cookies)res.setHeader("Set-Cookie",cookies);
  res.end();
}
function snapshotRedirect(res,cfg,now,status,accounts=[],diagnostic=null){
  // Only masked demo data, never the token or raw account response, is sealed.
  const snap=seal({status,accounts,asOf:now,exp:now+VIEW_TTL,...(diagnostic?{diagnostic}:{})},cfg.key,VIEW_COOKIE);
  redirect(res,cfg.origin+"/#demo-account",[clear(FLOW_COOKIE),cookie(VIEW_COOKIE,snap,VIEW_TTL)]);
}
export function extractDemoAccounts(body){
  if(!body||!Array.isArray(body.data)||body.data.length>1000)throw new Error("invalid_account_response");
  const demos=[];
  for(const a of body.data){
    if(a?.account_type!=="demo"||a.status!=="active")continue;
    if(typeof a.account_id!=="string"||!/^[A-Za-z0-9_-]{5,80}$/.test(a.account_id)
      ||typeof a.currency!=="string"||!(/^[A-Z]{3}$/.test(a.currency))
      ||typeof a.group!=="string"||!a.group||typeof a.balance!=="number")throw new Error("invalid_demo_account");
    const balance=a.balance;
    if(!Number.isFinite(balance)||Math.abs(balance)>1e12)throw new Error("invalid_demo_balance");
    demos.push({label:"••••"+a.account_id.slice(-4),balance,currency:a.currency});
  }
  // Keep the encrypted cookie small; never send raw identifiers, real balances
  // or credentials to the browser. Explicitly report when more exist.
  if(demos.length>5)throw new Error("too_many_demo_accounts");
  return demos;
}
// Only a fixed stage/category is returned, never provider text, URLs or credentials.
class ReadFailure extends Error {
  constructor(category){super("provider_request_failed");this.category=category}
}
async function readJson(fetcher,url,opts){
  const response=await fetcher(url,{...opts,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
  // Bound payloads; only known OAuth error names or selected HTTP status
  // categories are retained. No response body is returned to the browser.
  const payload=await response.text();
  if(payload.length>500000)throw new ReadFailure("response_format");
  if(!response.ok){
    if(url===TOKEN_URL){
      let e;try{e=JSON.parse(payload)?.error}catch{}
      if(["invalid_client","invalid_grant","invalid_scope","unauthorized_client"].includes(e))throw new ReadFailure(e);
    }
    throw new ReadFailure([400,401,403,404,429,500,502,503,504].includes(response.status)?"http_"+response.status:"http_other");
  }
  try{return JSON.parse(payload)}catch{throw new ReadFailure("response_format")}

}
export function createDemoHandler(action,{env=process.env,fetcher=globalThis.fetch,now=nowSeconds}={}){
  return async function handle(req,res){
    baseHeaders(res);
    const cfg=readConfig(env),ts=now();
    if(!["status","start","callback","logout"].includes(action))return json(res,404,{status:"not_found"});
    const expectedMethod=["start","logout"].includes(action)?"POST":"GET";
    if(req.method!==expectedMethod){res.setHeader("Allow",expectedMethod);return json(res,405,{status:"method_not_allowed"})}
    if(!cfg)return json(res,action==="status"?200:503,{status:"not_configured"});
    if(req.headers?.host!==cfg.host)return json(res,action==="status"?200:403,{status:"wrong_origin"});
    if(expectedMethod==="POST"&&req.headers?.origin!==cfg.origin)return json(res,403,{status:"invalid_origin"});
    if(action==="status"){
      const snap=unseal(getCookie(req,VIEW_COOKIE),cfg.key,VIEW_COOKIE,ts);
      if(!snap)return json(res,200,{status:"signed_out"});
      return json(res,200,{status:snap.status,accounts:snap.accounts,asOf:snap.asOf,expiresAt:snap.exp,...(snap.diagnostic?{diagnostic:snap.diagnostic}:{})});
    }
    if(action==="logout")return redirect(res,cfg.origin+"/#demo-account",[clear(FLOW_COOKIE),clear(VIEW_COOKIE)]);
    if(action==="start"){
      const state=randomBytes(32).toString("base64url"),verifier=randomBytes(48).toString("base64url");
      const challenge=createHash("sha256").update(verifier).digest("base64url");
      const flow=seal({state,verifier,exp:ts+FLOW_TTL},cfg.key,FLOW_COOKIE);
      const url=new URL(AUTH_URL);
      url.search=new URLSearchParams({response_type:"code",client_id:cfg.clientId,redirect_uri:cfg.callback,
        scope:"trade",state,code_challenge:challenge,code_challenge_method:"S256"}).toString();
      return redirect(res,url.toString(),[cookie(FLOW_COOKIE,flow,FLOW_TTL),clear(VIEW_COOKIE)]);
    }
    // Callback: fail closed on absent, duplicate, expired, or mismatched state.
    // Query data is not reflected. The authorization code is single-use at Deriv.
    let params;try{params=new URL(req.url,cfg.origin).searchParams}catch{return snapshotRedirect(res,cfg,ts,"sign_in_failed",[],"callback_invalid")}
    const flow=unseal(getCookie(req,FLOW_COOKIE),cfg.key,FLOW_COOKIE,ts);
    const state=params.get("state"),code=params.get("code");
    if(!flow)return snapshotRedirect(res,cfg,ts,"sign_in_failed",[],"session_missing");
    if(params.getAll("state").length!==1||!equal(flow.state,state))return snapshotRedirect(res,cfg,ts,"sign_in_failed",[],"state_mismatch");
    if(params.has("error"))return snapshotRedirect(res,cfg,ts,"sign_in_cancelled");
    if(params.getAll("code").length!==1||typeof code!=="string"||code.length<1||code.length>4096||/[\x00-\x20\x7f]/.test(code))
      return snapshotRedirect(res,cfg,ts,"sign_in_failed",[],"code_missing");
    let stage="token",token;
    try{
      token=await readJson(fetcher,TOKEN_URL,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"},
        body:new URLSearchParams({grant_type:"authorization_code",client_id:cfg.clientId,code,code_verifier:flow.verifier,redirect_uri:cfg.callback})});
      if(!token||typeof token.access_token!=="string"||token.access_token.length<1||token.access_token.length>16384||/\s/.test(token.access_token)
        ||typeof token.token_type!=="string"||token.token_type.toLowerCase()!=="bearer")throw new ReadFailure("response_format");
      if(token.scope!==undefined&&token.scope!=="trade")throw new ReadFailure("unexpected_scope");
      stage="accounts";
      const data=await readJson(fetcher,ACCOUNTS_URL,{method:"GET",headers:{Authorization:"Bearer "+token.access_token,Accept:"application/json"}});
      // Drop the credential immediately after the only provider read, including
      // the refresh token if the provider ever returns one. Nothing is persisted.
      delete token.access_token;delete token.refresh_token;
      stage="account_format";const demos=extractDemoAccounts(data);
      return snapshotRedirect(res,cfg,now(),demos.length?"demo_snapshot":"no_demo",demos);
    }catch(e){
      const diagnostic=stage==="account_format"?"account_format":stage+"_"+(e instanceof ReadFailure?e.category:"network");
      return snapshotRedirect(res,cfg,now(),"sign_in_failed",[],diagnostic);
    }finally{
      if(token&&typeof token==="object"){delete token.access_token;delete token.refresh_token}
    }
  };
}
