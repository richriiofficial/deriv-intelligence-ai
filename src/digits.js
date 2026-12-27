// Data-only statistical helpers for Deriv Options public ticks.
export const SYMBOL = "R_100";
export const WINDOW_LIMIT = 1000;
export const FRESH_SECONDS = 15;
export const PUBLIC_URL = "wss://api.derivws.com/trading/v1/options/ws/public";
export const HISTORY_REQUEST = Object.freeze({
  ticks_history: SYMBOL, end: "latest", style: "ticks", count: WINDOW_LIMIT,
  subscribe: 1, req_id: 1
});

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

export function parseHistory(message, now = Date.now()/1000) {
  const {history, pip_size: pip, echo_req: echo, subscription} = message ?? {};
  if (message?.msg_type !== "history" || echo?.ticks_history !== SYMBOL ||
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

export function parseTick(message, subscriptionId, pip, now = Date.now()/1000) {
  const tick=message?.tick;
  if (message?.msg_type !== "tick" || message.subscription?.id !== subscriptionId ||
      !tick || tick.symbol !== SYMBOL || tick.pip_size !== pip) return null;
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
export function summarize(rows, window=WINDOW_LIMIT, reference=0) {
  if (![100,250,1000].includes(window)) throw new RangeError("Unsupported window");
  if (!Number.isInteger(reference)||reference<0||reference>9) throw new RangeError("Unsupported digit");
  const sample=rows.slice(-window);
  const counts=Array(10).fill(0);
  let gaps=0;
  for(let i=0;i<sample.length;i++){
    counts[sample[i].digit]++;
    if(i&&sample[i].epoch-sample[i-1].epoch>2) gaps++;
  }
  const even=counts.reduce((n,c,i)=>n+(i%2===0?c:0),0);
  return {n:sample.length,counts,even,odd:sample.length-even,match:counts[reference],differ:sample.length-counts[reference],gaps,last:sample.at(-1)??null,first:sample[0]??null};
}
