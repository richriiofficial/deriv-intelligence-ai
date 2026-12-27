"""Data-only locked historical replay. No network, credentials, or order execution."""
import csv, hashlib, json, datetime as dt, math, pathlib, statistics
from collections import Counter, deque
from decimal import Decimal
HERE=pathlib.Path(__file__).parent
WARMUP=1000
N=10000
PAYOUTS=(8.33,8.0,7.5)
STRATEGIES=("fixed_5","most_frequent_1000","least_frequent_1000")

def verified_block(path, day):
    rows=list(csv.DictReader(path.open()))
    if len(rows)!=WARMUP+N: raise ValueError("wrong row count")
    end=int(dt.datetime(2026,12,day,12,tzinfo=dt.timezone.utc).timestamp())
    epochs=[int(r["epoch"]) for r in rows]
    if end-epochs[-1] not in (0,1) or any(b-a != 2 for a,b in zip(epochs,epochs[1:])):
        raise ValueError("timestamp or cadence mismatch")
    digits=[]; pips=set()
    for r in rows:
        pip=int(r["pip"]);q=Decimal(r["quote"]);digit=int(r["digit"])
        if not 0<=pip<=10 or not q.is_finite() or q<=0 or q.quantize(Decimal(10)**-pip)!=q or int(format(q,f".{pip}f")[-1])!=digit:
            raise ValueError("quote precision mismatch")
        digits.append(digit);pips.add(pip)
    if len(pips)!=1: raise ValueError("precision changed")
    return digits, {"rows":len(rows),"first_utc":dt.datetime.fromtimestamp(epochs[0],dt.timezone.utc).isoformat(),"last_utc":dt.datetime.fromtimestamp(epochs[-1],dt.timezone.utc).isoformat(),"first_scored_utc":dt.datetime.fromtimestamp(epochs[WARMUP],dt.timezone.utc).isoformat(),"pip":pips.pop(),"sha256":hashlib.sha256(path.read_bytes()).hexdigest()}

def replay(digits, window=WARMUP):
    if len(digits)<=window or any(type(d)!=int or not 0<=d<=9 for d in digits):raise ValueError("bad digits")
    history=deque(digits[:window]);counts=Counter(history)
    out={k:[] for k in STRATEGIES}
    for actual in digits[window:]:
        # No future data: choose from counts before revealing this target.
        guesses=(5,max(range(10),key=lambda d:(counts[d],-d)),min(range(10),key=lambda d:(counts[d],d)))
        for k,g in zip(STRATEGIES,guesses):out[k].append(int(g==actual))
        counts[history.popleft()]-=1;counts[actual]+=1;history.append(actual)
    return out

def metrics(hits,payout):
    n=len(hits); wins=sum(hits); losses=n-wins
    total=peak=drawdown=0.;streak=longest=0
    for hit in hits:
        total+=payout-1 if hit else -1
        peak=max(peak,total);drawdown=max(drawdown,peak-total)
        streak=0 if hit else streak+1;longest=max(longest,streak)
    return {"n":n,"wins":wins,"losses":losses,"hit_rate_pct":round(100*wins/n,4),"net_units":round(total,4),"expectancy_units":round(total/n,6),"profit_factor":round(wins*(payout-1)/losses,6) if losses else None,"max_drawdown_units":round(drawdown,4),"longest_loss_run":longest}

def main():
    blocks={};pooled={k:[] for k in STRATEGIES}
    for day in (24,25,26):
        path=HERE/f"R_100_2026-12-{day}.csv"
        if not path.exists():blocks[str(day)]={"status":"MISSING"};continue
        digits,provenance=verified_block(path,day);result=replay(digits)
        blocks[str(day)]={"status":"OK","provenance":provenance,"metrics":{k:{str(p):metrics(v,p) for p in PAYOUTS} for k,v in result.items()}}
        for k,v in result.items():pooled[k].extend(v)
    report={"protocol_sha256":hashlib.sha256((HERE/"PROTOCOL.md").read_bytes()).hexdigest(),"symbol":"R_100","market":"Deriv public Options","hypothetical_gross_payouts":PAYOUTS,"blocks":blocks,"pooled":{k:{str(p):metrics(v,p) for p in PAYOUTS} for k,v in pooled.items() if v},"full_coverage":all(b["status"]=="OK" for b in blocks.values()),"actual_fills":0,"verdict":{}}
    for k in STRATEGIES:
        report["verdict"][k]="not evaluated: incomplete coverage" if not report["full_coverage"] else ("historical screen passed; prospective validation required" if all(b["metrics"][k]["8.33"]["net_units"]>0 for b in blocks.values()) and report["pooled"][k]["7.5"]["net_units"]>0 else "reject: historical robustness screen failed")
    (HERE/"results.json").write_text(json.dumps(report,indent=2))
    print(json.dumps(report,indent=2))
if __name__=="__main__":main()
