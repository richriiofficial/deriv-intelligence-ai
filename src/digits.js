// Data-only statistical helpers for Deriv Options public ticks.
export const SYMBOL = "R_100";
// Confirmed on Deriv's public active_symbols endpoint on 2026-12-27.
export const MARKETS = Object.freeze({
  R_10:"Volatility 10 Index",R_25:"Volatility 25 Index",R_50:"Volatility 50 Index",
  R_75:"Volatility 75 Index",R_100:"Volatility 100 Index",
  "1HZ10V":"Volatility 10 (1s) Index","1HZ25V":"Volatility 25 (1s) Index",
  "1HZ50V":"Volatility 50 (1s) Index","1HZ75V":"Volatility 75 (1s) Index",
  "1HZ100V":"Volatility 100 (1s) Index",BOOM500:"Boom 500 Index",CRASH500:"Crash 500 Index"
});
export const isMarket = symbol => typeof symbol==="string" && Object.hasOwn(MARKETS,symbol);
// Expected cadence for the confirmed Volatility markets only. Unknown
// cadence must not be interpreted as continuous broker-tick coverage.
export const TICK_CADENCE=Object.freeze({
  R_10:2,R_25:2,R_50:2,R_75:2,R_100:2,
  "1HZ10V":1,"1HZ25V":1,"1HZ50V":1,"1HZ75V":1,"1HZ100V":1
});
export const WINDOW_LIMIT = 1000;
export const FRESH_SECONDS = 15;
export const PUBLIC_URL = "wss://api.derivws.com/trading/v1/options/ws/public";
export function historyRequest(symbol=SYMBOL){
  if(!isMarket(symbol))throw new RangeError("Unsupported symbol");
  return Object.freeze({ticks_history:symbol,end:"latest",style:"ticks",count:WINDOW_LIMIT,subscribe:1,req_id:1});
}
export const HISTORY_REQUEST=historyRequest();

const validPip = pip => Number.isInteger(pip) && pip >= 0 && pip <= 10;
export function lastDigit(quote, pip) {
  if (typeof quote !== "number" || !Number.isFinite(quote) || quote <= 0 ||
      !validPip(pip) || quote * 10 ** pip > Number.MAX_SAFE_INTEGER) return null;
  const formatted = quote.toFixed(pip);
  // Prices must already lie on the published quote precision; never round a
  // genuinely off-grid price into a different digit or treat missing as zero.
  if (Number(formatted) !== quote || !/^\d+(\.\d+)?$/.test(formatted)) return null;
  return Number(formatted.at(-1));
}

function row(quote, epoch, pip, now) {
  const digit = lastDigit(quote, pip);
  if (digit === null || !Number.isSafeInteger(epoch) || epoch <= 0 || epoch > now + 5) return null;
  return {quote, epoch, digit, pip};
}

export function parseHistory(message, now = Date.now()/1000, symbol=SYMBOL) {
  const {history, pip_size: pip, echo_req: echo, subscription} = message ?? {};
  if (!isMarket(symbol) || message?.msg_type !== "history" || echo?.ticks_history !== symbol ||
      message.req_id !== 1 || typeof subscription?.id !== "string" || !subscription.id ||
      !validPip(pip) || !Array.isArray(history?.prices) ||
      !Array.isArray(history?.times) || !history.prices.length ||
      history.prices.length !== history.times.length || history.prices.length > WINDOW_LIMIT) return null;
  const rows = [];
  for (let i=0; i<history.prices.length; i++) {
    const tick = row(history.prices[i], history.times[i], pip, now);
    if (!tick || (i && tick.epoch <= rows[i-1].epoch)) return null;
    rows.push(tick);
  }
  return {rows, subscriptionId: subscription.id, pip};
}

export function parseTick(message, subscriptionId, pip, now = Date.now()/1000, symbol=SYMBOL) {
  const tick=message?.tick;
  if (!isMarket(symbol) || message?.msg_type !== "tick" || message.subscription?.id !== subscriptionId ||
      !tick || tick.symbol !== symbol || tick.pip_size !== pip) return null;
  return row(tick.quote,tick.epoch,pip,now);
}

export function appendTick(rows, tick) {
  if (!tick) return {rows, accepted:false, gap:false};
  const previous=rows.at(-1);
  if (previous && tick.epoch <= previous.epoch) return {rows, accepted:false, gap:false};
  // Do not mix separated history/stream segments after a connection gap.
  const gap=!!previous && tick.epoch-previous.epoch>10;
  return {rows:(gap?[tick]:[...rows,tick]).slice(-WINDOW_LIMIT),accepted:true,gap};
}
export function isFresh(epoch,now=Date.now()/1000) {
  return Number.isSafeInteger(epoch) && now-epoch>=-5 && now-epoch<=FRESH_SECONDS;
}
export function summarize(rows, window=WINDOW_LIMIT, reference=0, symbol=SYMBOL) {
  if (![100,250,1000].includes(window)) throw new RangeError("Unsupported window");
  if (!Number.isInteger(reference)||reference<0||reference>9) throw new RangeError("Unsupported digit");
  if(!isMarket(symbol))throw new RangeError("Unsupported symbol");
  const cadence=TICK_CADENCE[symbol]??null;
  const sample=rows.slice(-window);
  const counts=Array(10).fill(0);
  let gaps=0,rise=0,fall=0,unchanged=0,pairs=0;
  for(let i=0;i<sample.length;i++){
    counts[sample[i].digit]++;
    if(i){
      const interval=sample[i].epoch-sample[i-1].epoch;
      if(cadence!==null&&interval!==cadence){gaps++;continue}
      // Unknown cadence: compare adjacent observed quotes only.
      pairs++;
      if(sample[i].quote>sample[i-1].quote)rise++;
      else if(sample[i].quote<sample[i-1].quote)fall++;
      else unchanged++;
    }
  }
  const even=counts.reduce((n,c,i)=>n+(i%2===0?c:0),0);
  return {n:sample.length,counts,even,odd:sample.length-even,match:counts[reference],differ:sample.length-counts[reference],
    over:counts.slice(reference+1).reduce((a,b)=>a+b,0),under:counts.slice(0,reference).reduce((a,b)=>a+b,0),equal:counts[reference],
    rise,fall,unchanged,pairs,gaps,cadence,recent:sample.slice(-20).reverse().map(x=>x.digit),
    last:sample.at(-1)??null,first:sample[0]??null};
}

// Frozen descriptive study; no forecast or strategy choice.
export function analysisRows(s, family, reference){
  switch(family){
    case "parity": return [["Even",s.even,s.n],["Odd",s.odd,s.n]];
    case "overUnder": return [["Over "+reference,s.over,s.n],["Under "+reference,s.under,s.n],["Equal "+reference,s.equal,s.n]];
    case "match": return [["Match "+reference,s.match,s.n],["Other digits",s.differ,s.n]];
    case "differ": return [["Differ "+reference,s.differ,s.n],["Equal "+reference,s.match,s.n]];
    case "riseFall": return [["Rise",s.rise,s.pairs],["Fall",s.fall,s.pairs],["Unchanged",s.unchanged,s.pairs]];
    default: throw new RangeError("Unsupported research family");
  }
}
