// Next-observation paper-only Match trials. No broker orders or money model.
// Fixed 1s and 2s Volatility indices only. Boom/Crash cadence isn't assumed.
export const PAPER_CADENCE=Object.freeze({
  R_10:2,R_25:2,R_50:2,R_75:2,R_100:2,
  "1HZ10V":1,"1HZ25V":1,"1HZ50V":1,"1HZ75V":1,"1HZ100V":1
});
export const paperSupported=symbol=>typeof symbol==="string"&&Object.hasOwn(PAPER_CADENCE,symbol);
export function lockTrial(symbol,digit,anchor,now){
  const cadence=PAPER_CADENCE[symbol];
  if(!paperSupported(symbol)||!Number.isInteger(digit)||digit<0||digit>9||
    !Number.isSafeInteger(anchor?.epoch)||!Number.isFinite(now)||
    anchor.epoch>now||now>=anchor.epoch+cadence||!Number.isInteger(anchor.digit)||anchor.digit<0||anchor.digit>9)
    return null;
  return Object.freeze({symbol,digit,anchorUTC:anchor.epoch,lockedAt:now,expectedUTC:anchor.epoch+cadence});
}
export function voidTrial(trial,reason="Feed disconnected or market changed"){
  return {...trial,outcome:"VOID",observedDigit:null,observedUTC:null,reason};
}
export function settleTrial(trial,symbol,tick,now){
  if(symbol!==trial.symbol)return voidTrial(trial,"Wrong market");
  if(!Number.isSafeInteger(tick?.epoch)||tick.epoch<=trial.anchorUTC)return null;
  if(!Number.isFinite(now)||now<tick.epoch||now>trial.expectedUTC+5)return voidTrial(trial,"Next tick timestamp outside paper timing limit");
  if(tick.epoch!==trial.expectedUTC||tick.epoch<=trial.lockedAt)
    return voidTrial(trial,"Expected next tick missing or predates lock");
  if(!Number.isInteger(tick.digit)||tick.digit<0||tick.digit>9)
    return voidTrial(trial,"Invalid next digit");
  return {...trial,outcome:tick.digit===trial.digit?"WIN":"LOSS",observedDigit:tick.digit,observedUTC:tick.epoch,reason:"Observed next tick; simulated result only"};
}
export function paperStats(records){
  const wins=records.filter(r=>r.outcome==="WIN").length;
  const losses=records.filter(r=>r.outcome==="LOSS").length;
  const voids=records.filter(r=>r.outcome==="VOID").length;
  return {wins,losses,voids,n:wins+losses,hitRate:wins+losses?wins/(wins+losses):null};
}
