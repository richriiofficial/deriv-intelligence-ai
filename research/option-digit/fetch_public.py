import asyncio, json, csv, datetime as dt, pathlib, sys
from decimal import Decimal
from websockets.asyncio.client import connect

URL="wss://api.derivws.com/trading/v1/options/ws/public"
SYMBOL="R_100"
OUT=pathlib.Path(__file__).parent
async def main():
    async with connect(URL,open_timeout=15,close_timeout=3,max_size=2**22) as ws:
        req_id=0
        for day in (24,25,26):
            cutoff=int(dt.datetime(2026,12,day,12,tzinfo=dt.timezone.utc).timestamp())
            end=cutoff
            rows=[]; precision=None
            for page in range(11):
                req_id+=1
                request={"ticks_history":SYMBOL,"start":end-1999,"end":end,"count":1000,"style":"ticks","req_id":req_id}
                await ws.send(json.dumps(request))
                msg=json.loads(await asyncio.wait_for(ws.recv(),timeout=20),parse_float=Decimal)
                if msg.get("error"): raise ValueError("Public history rejected: "+str(msg["error"].get("code","unknown")))
                assert msg.get("msg_type")=="history" and msg.get("req_id")==req_id and msg.get("echo_req",{}).get("ticks_history")==SYMBOL
                h=msg["history"]; pip=msg["pip_size"]
                assert type(pip) in (int,Decimal) and pip==int(pip) and 0<=pip<=10
                pip=int(pip)
                if precision is None: precision=pip
                assert pip==precision
                times=h["times"]; prices=h["prices"];assert len(times)==len(prices)==1000
                assert all(type(t)==int and t>0 for t in times)
                assert all(b-a==2 for a,b in zip(times,times[1:]))
                assert times[-1]<=end and end-times[-1]<=1
                if rows: assert times[-1]+2==rows[0][0]
                part=[]
                for epoch,price in zip(times,prices):
                    q=Decimal(str(price));assert q.is_finite() and q>0 and q==q.quantize(Decimal(10)**-pip)
                    formatted=format(q,f".{pip}f")
                    part.append((epoch,formatted,int(formatted[-1]),pip))
                rows=part+rows
                end=times[0]-1
                await asyncio.sleep(.15)
            assert len(rows)==11000 and rows[-1][0]<=cutoff and cutoff-rows[-1][0]<=1
            path=OUT/f"R_100_2026-12-{day}.csv"
            with path.open("w",newline="") as f:
                w=csv.writer(f);w.writerow(["epoch","quote","digit","pip"]);w.writerows(rows)
            print(day,"verified",len(rows),"ticks",dt.datetime.fromtimestamp(rows[0][0],dt.timezone.utc),dt.datetime.fromtimestamp(rows[-1][0],dt.timezone.utc),flush=True)
asyncio.run(main())
