// Account display is independent from the public market feed and paper engine.
export function initDemoAccount({doc=globalThis.document,win=globalThis.window,fetcher=globalThis.fetch,
  now=()=>Math.floor(Date.now()/1000),timers=globalThis}={}){
  const el=id=>doc.getElementById(id);
  const card=el("demo-account");if(!card)return;
  const sign=el("demo-sign-in"),logout=el("demo-sign-out"),summary=el("demo-balance"),status=el("demo-account-status"),info=el("demo-account-detail");
  let current=null,generation=0;
  function display(data){
    current=data;
    sign.disabled=true;logout.disabled=true;summary.textContent="—";
    if(data?.status==="demo_snapshot"&&Number.isSafeInteger(data.expiresAt)&&data.expiresAt>now()&&
      Number.isSafeInteger(data.asOf)&&Array.isArray(data.accounts)&&data.accounts.length>0&&data.accounts.length<=5&&
      data.accounts.every(a=>typeof a.label==="string"&&/^••••[A-Za-z0-9_-]{4}$/.test(a.label)&&Number.isFinite(a.balance)&&/^[A-Z]{3}$/.test(a.currency))){
      status.textContent="DEMO SNAPSHOT";summary.textContent=data.accounts.map(a=>a.label+" · "+a.balance.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})+" "+a.currency).join(" | ");
      info.textContent="Verified at "+new Date(data.asOf*1000).toISOString().replace("T"," ").replace(".000Z"," UTC")+". Virtual funds. Snapshot only, not a live balance; refresh via Deriv.";
      sign.disabled=false;logout.disabled=false;sign.textContent="Refresh demo account";return;
    }
    sign.textContent="Connect Deriv demo";
    const state=(data?.status==="demo_snapshot")?"signed_out":data?.status;
    const copy={
      not_configured:["SETUP REQUIRED","Secure Deriv sign-in is not configured yet. Public analysis still works."],
      wrong_origin:["SETUP REQUIRED","Use the registered dashboard address to connect."],
      signed_out:["NOT CONNECTED","Sign in privately on Deriv to view a demo account snapshot."],
      no_demo:["NO DEMO ACCOUNT","No active demo account was returned. No real accounts are displayed."],
      sign_in_cancelled:["SIGN-IN CANCELLED","Nothing was connected. Try again when ready."],
      sign_in_failed:["SIGN-IN FAILED","No account shown. Try again or check the integration setup."],
      unavailable:["UNAVAILABLE","Account service unavailable. Public market data remains separate."]
    };
    [status.textContent,info.textContent]=copy[state]??copy.unavailable;
    sign.disabled=!["signed_out","no_demo","sign_in_cancelled","sign_in_failed"].includes(state);
    logout.disabled=!["no_demo","sign_in_cancelled","sign_in_failed"].includes(state);
  }
  async function refresh(){
    const g=++generation;display({status:"unavailable"});
    try{
      const r=await fetcher("/api/deriv-account/status",{method:"GET",credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
      if(!r.ok)throw new Error("unavailable");
      const data=await r.json();if(g===generation)display(data);
    }catch{if(g===generation)display({status:"unavailable"})}
  }
  doc.addEventListener("visibilitychange",()=>{if(doc.visibilityState==="visible")refresh()});
  win.addEventListener("pageshow",refresh);
  timers.setInterval(()=>{if(current?.status==="demo_snapshot"&&current.expiresAt<=now())display({status:"signed_out"})},1000);
  refresh();
}
