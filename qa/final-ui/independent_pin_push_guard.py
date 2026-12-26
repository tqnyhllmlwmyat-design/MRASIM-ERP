"""Fail-closed first exact recorder-pin push guard; never builds or launches."""
import hashlib,json,os,pathlib,re,subprocess,sys,zipfile
from final_ui_contract import validate_pin
PIN_PATH="qa/final-ui/independent-local-candidate-pin.json"
REF="refs/heads/qa/final-independent-branch-ui-build46-renewal-replay"
RELEASE_REF="refs/heads/release/mrasim-attachment-final"
EXPECTED_PRODUCT_COMMIT="5509c4d65bddb174127dcc218ff0dd174cb6332c"
EXPECTED_PRODUCT_TREE="82b90273e843d6ed0eb4555abd1d39ea1b9edc78"
EXPECTED_CANDIDATE={
    "build_run_id": 51978226031,
    "build_commit": "5509c4d65bddb174127dcc218ff0dd174cb6332c",
    "build_tree": "82b90273e843d6ed0eb4555abd1d39ea1b9edc78",
    "artifact_id": 17923748722,
    "artifact_name": "mrasim-offline-web-v2-private-qa",
    "zip_sha256": "04cb8755fb3e3bb2c9f9b49cb0e425d46c136feb20ebd4639f1643d2466242a5",
    "zip_bytes": 1196421349,
    "exe_sha256": "13ee211cd23c6d565bdb169d1088b132bd57b84621e5804a60c71d4e1dffe829",
    "exe_bytes": 1149532672,
    "metadata_member": "offline-review/offline-installer-build.json",
    "exe_member": "offline-review/MRASIM_Setup_Offline_QA.exe"
}
def verify_exact_package(candidate):
    require(candidate==EXPECTED_CANDIDATE,"Only exact verified Build46 source, run, archive and EXE may be pinned")
def verify_exact_run(run,candidate):
    require(run.get("id")==candidate["build_run_id"] and run.get("head_sha")==candidate["build_commit"] and run.get("head_branch")==RELEASE_REF.removeprefix("refs/heads/") and run.get("event")=="push" and run.get("run_attempt")==1 and run.get("status")=="completed" and run.get("conclusion")=="success","Package is not the single controlled final Build46")
SHA=re.compile(r"[a-f0-9]{40}\Z")
def require(ok,message):
    if not ok:raise ValueError(message)
def git(*args):
    return subprocess.check_output(["git",*args],text=True).strip()
PLAN_PATH=pathlib.Path("qa/final-ui/acceptance-plan.json")
def materialize_exact_plan(expected,path=PLAN_PATH):
    # Git blob bytes, not checkout-translated text, are the pinned contract.
    raw=subprocess.check_output(["git","show","HEAD:qa/final-ui/acceptance-plan.json"])
    require(hashlib.sha256(raw).hexdigest()==expected,"Pinned Git plan blob changed")
    before=path.read_bytes()
    require(before==raw or (b"\r\n" not in raw and before==raw.replace(b"\n",b"\r\n")),"Checkout plan differs beyond exact CRLF conversion")
    if before!=raw:path.write_bytes(raw)
    require(path.read_bytes()==raw and hashlib.sha256(path.read_bytes()).hexdigest()==expected,"Materialized plan digest mismatch")
    print(f"Exact Git plan bytes verified: checkout={len(before)} sha256={hashlib.sha256(before).hexdigest()} blob={len(raw)} sha256={expected}")
    return path
def verify_push(event,env,parents,diff,history,pin):
    require(env.get("GITHUB_EVENT_NAME")=="push" and env.get("GITHUB_REF")==REF and env.get("GITHUB_RUN_ATTEMPT")=="1","Only first explicit QA recorder pin push is authorized")
    current=env.get("GITHUB_SHA");before=event.get("before")
    require(isinstance(current,str) and SHA.fullmatch(current) and isinstance(before,str) and SHA.fullmatch(before) and event.get("after")==current and event.get("ref")==REF and event.get("created") is False and event.get("forced") is False,"Invalid immutable recorder pin push")
    commits=event.get("commits");head=event.get("head_commit")
    require(isinstance(commits,list) and len(commits)==1 and commits[0].get("id")==current and isinstance(head,dict) and head.get("id")==current,"Recorder pin push must be one exact commit")
    # Actions may omit commit file arrays in the push payload. The actual
    # checked-out Git diff below is always authoritative; if arrays are
    # present, reject contradiction as well.
    for key,expected in (("added",[PIN_PATH]),("modified",[]),("removed",[])):
        require(key not in head or head[key]==expected,"Push event contradicts exact single-file diff")
    require(parents==[current,before] and diff==["A\t"+PIN_PATH] and history==[current],"Pin file has prior history or checkout/diff differs")
    require(pin.get("recorder_commit")==before,"Pin must reference the sole pre-pin recorder parent, not the pin commit")
    return before
def verify_delivery_receipt(receipt,candidate):
    require(receipt.get("commit")==candidate["build_commit"] and receipt.get("tree")==candidate["build_tree"] and receipt.get("ref")==RELEASE_REF and str(receipt.get("runId"))==str(candidate["build_run_id"]) and str(receipt.get("runAttempt"))=="1","Official delivery receipt source mismatch")
    require(receipt.get("installer")=={"name":"MRASIM_Setup_Offline_QA.exe","bytes":candidate["exe_bytes"],"sha256":candidate["exe_sha256"]},"Official delivery receipt EXE mismatch")
    p=receipt.get("package",{})
    require(str(p.get("artifactId"))==str(candidate["artifact_id"]) and p.get("name")==candidate["artifact_name"] and p.get("bytes")==candidate["zip_bytes"] and p.get("sha256")==candidate["zip_sha256"],"Official delivery receipt package mismatch")
    require(receipt.get("engineeringInstalledUiOperationsPassed") is True and receipt.get("finalRecordedUIAcceptance")=="NOT_PERFORMED_BY_THIS_BUILD" and receipt.get("physicalDeviceAcceptance")=="NOT_VERIFIED" and receipt.get("syntheticTestDataPackaged") is False,"Official delivery receipt qualification missing")
def download_gh(api,path):
    with path.open("xb") as f:subprocess.run(["gh","api",api],stdout=f,check=True,timeout=1200)
def run():
    env=os.environ;event=json.loads(pathlib.Path(env["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
    pin=json.loads(pathlib.Path(PIN_PATH).read_text(encoding="utf-8-sig"))
    before=verify_push(event,env,git("rev-list","--parents","-n","1","HEAD").split(),git("diff-tree","--no-commit-id","--name-status","-r","HEAD").splitlines(),git("log","--format=%H","--",PIN_PATH).splitlines(),pin)
    c=validate_pin(pin,materialize_exact_plan(pin["plan_sha256"]))
    verify_exact_package(c)
    require(git("rev-parse","HEAD:src")==git("rev-parse",EXPECTED_PRODUCT_COMMIT+":src"),"QA recorder changed product source")
    dest=pathlib.Path(env["RUNNER_TEMP"])/"final-branch-pin";dest.mkdir(exist_ok=False);(dest/"pin.json").write_text(json.dumps(pin,ensure_ascii=False),encoding="utf-8")
    subprocess.run(["git","checkout","--detach",before],check=True)
    require(git("rev-parse","HEAD")==pin["recorder_commit"] and not pathlib.Path(PIN_PATH).exists(),"Actual recorder parent checkout mismatch")
    validate_pin(pin,materialize_exact_plan(pin["plan_sha256"]))
    repo=pin["repository"];base=f"repos/{repo}"
    download_gh(f"{base}/actions/workflows/final-independent-branch-preflight.yml/runs?head_sha={before}&event=push&per_page=100",dest/"recorder-preflight.json")
    pre=json.loads((dest/"recorder-preflight.json").read_text());rows=pre.get("workflow_runs",[])
    require(pre.get("total_count")==len(rows) and any(x.get("head_sha")==before and x.get("head_branch")==REF.removeprefix("refs/heads/") and x.get("event")=="push" and x.get("run_attempt")==1 and x.get("status")=="completed" and x.get("conclusion")=="success" for x in rows),"Exact pre-pin recorder source preflight not independently GREEN")
    for leaf,api in [("run.json",f"{base}/actions/runs/{c['build_run_id']}"),("artifact.json",f"{base}/actions/artifacts/{c['artifact_id']}"),("commit.json",f"{base}/git/commits/{c['build_commit']}"),("artifacts.json",f"{base}/actions/runs/{c['build_run_id']}/artifacts?per_page=100")]:
        download_gh(api,dest/leaf)
    run_meta=json.loads((dest/"run.json").read_text());verify_exact_run(run_meta,c)
    listing=json.loads((dest/"artifacts.json").read_text());items=listing.get("artifacts",[])
    require(listing.get("total_count")==len(items),"Official artifact list incomplete")
    receipts=[a for a in items if a.get("name")=="MRASIM-Verified-Delivery" and a.get("expired") is False]
    require(len(receipts)==1,"Official verified-delivery receipt absent/ambiguous");receipt_id=receipts[0]["id"]
    download_gh(f"{base}/actions/artifacts/{receipt_id}",dest/"receipt-meta.json");a=json.loads((dest/"receipt-meta.json").read_text())
    require(a.get("id")==receipt_id and a.get("name")=="MRASIM-Verified-Delivery" and a.get("expired") is False and a.get("workflow_run",{}).get("id")==c["build_run_id"] and a.get("workflow_run",{}).get("head_sha")==c["build_commit"] and isinstance(a.get("size_in_bytes"),int) and 0<a["size_in_bytes"]<=1048576 and isinstance(a.get("digest"),str) and re.fullmatch(r"sha256:[a-f0-9]{64}",a["digest"]),"Official verified-delivery artifact provenance invalid")
    download_gh(f"{base}/actions/artifacts/{a['id']}/zip",dest/"receipt.zip")
    blob=(dest/"receipt.zip").read_bytes();require(len(blob)==a["size_in_bytes"] and "sha256:"+hashlib.sha256(blob).hexdigest()==a["digest"],"Official verified-delivery archive mismatch")
    with zipfile.ZipFile(dest/"receipt.zip") as z:
        members=[x for x in z.infolist() if not x.is_dir()]
        require(len(members)==1 and pathlib.PurePosixPath(members[0].filename).name=="MRASIM_Verified_Delivery.json" and members[0].file_size<=65536,"Unexpected verified-delivery receipt contents")
        receipt=json.loads(z.read(members[0]).decode("utf-8-sig"))
    verify_delivery_receipt(receipt,c)
    download_gh(f"{base}/actions/artifacts/{c['artifact_id']}/zip",dest/"artifact.zip")
    subprocess.run([sys.executable,"qa/final-ui/final_ui_contract.py","verify","--pin",str(dest/"pin.json"),"--plan","qa/final-ui/acceptance-plan.json","--archive",str(dest/"artifact.zip"),"--run-metadata",str(dest/"run.json"),"--artifact-metadata",str(dest/"artifact.json"),"--commit-metadata",str(dest/"commit.json"),"--recorder-commit",before,"--out",str(dest/"verified")],check=True)
    meta=json.loads((dest/"verified/offline-installer-build.json").read_text(encoding="utf-8-sig"))
    require(meta.get("tree")==c["build_tree"] and meta.get("ref")==RELEASE_REF and str(meta.get("runAttempt"))=="1" and meta.get("distributionApproved") is False and meta.get("published") is False,"Embedded official build receipt differs")
    print("Exact final artifact, official delivery receipt, and pre-pin recorder parent verified; no package build.")
if __name__=="__main__":run()
