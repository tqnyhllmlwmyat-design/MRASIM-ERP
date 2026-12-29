"""Bounded concurrent real reads and duplicate command contention."""
from http_client import Client
from concurrent.futures import ThreadPoolExecutor
from time import perf_counter
import statistics,json,uuid
from pathlib import Path
actor=Client();actor.login("qaowner")
branch=next(u["id"] for u in actor.db()["org_units"] if u["unit_kind"]=="BRANCH")
clients=[Client() for _ in range(8)]
for c in clients:c.login("qaowner")
def read_worker(c):
    out=[]
    for _ in range(12):
        start=perf_counter();status,_=c.request("modular-db");out.append(perf_counter()-start)
        assert status==200
    return out
with ThreadPoolExecutor(8) as pool: samples=[t for row in pool.map(read_worker,clients) for t in row]
assert len(samples)==96 and max(samples)<45
cmd={"command":"catalog.save","data":{"unit_id":branch,"item_kind":"HALL","name":"QA concurrent hall","item_code":"QA48CONCURRENT","capacity":100,"base_price":300,"currency_code":"SAR","state":"ACTIVE","price_unit":"FIXED"},"id":None,"version":None,"requestId":uuid.uuid4().hex}
def write_worker(c):
    st,b=c.request("modular-sync",cmd,c.session()["csrf"]);assert st==200
    return b["data"]["id"]
with ThreadPoolExecutor(8) as pool: ids=list(pool.map(write_worker,clients))
assert len(set(ids))==1
assert len([x for x in actor.db()["catalog_items"] if x["item_code"]=="QA48CONCURRENT"])==1
Path("reports/load.json").write_text(json.dumps({"requests":len(samples),"concurrency":8,"p50_seconds":statistics.median(samples),"p95_seconds":sorted(samples)[90],"max_seconds":max(samples),"writes":len(ids),"unique_rows":1},indent=2))
print("PASS bounded concurrent reads and identical writes; not a production load certification")

# Independent PHP process with the same durable SQL store: hard stop and restart.
import os,subprocess,sys,time
port=subprocess.check_output([sys.executable,"qa/free-test-ports.py","1"],text=True).strip()
url="http://127.0.0.1:"+port+"/api.php?r="
def start():
    proc=subprocess.Popen(["php","-S","127.0.0.1:"+port,"-t","src/public"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    c=Client(url)
    for _ in range(40):
        try:c.session();return proc,c
        except OSError:time.sleep(.25)
    proc.kill();proc.wait();raise AssertionError("restart server did not become healthy")
proc,c=start()
try:
    c.login("qaowner")
    assert c.row("catalog_items",ids[0])["item_code"]=="QA48CONCURRENT"
finally:proc.kill();proc.wait(timeout=10)
proc,c=start()
try:
    c.login("qaowner")
    assert c.row("catalog_items",ids[0])["item_code"]=="QA48CONCURRENT"
    assert write_worker(c)==ids[0]
finally:proc.terminate();proc.wait(timeout=10)
print("PASS sudden process stop, restart, persisted row and replay")
