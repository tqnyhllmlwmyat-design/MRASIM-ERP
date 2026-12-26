"""Structural preflight for one pinned final installer and genuine UI recordings.

No product process, installer, network call, business API, database or recording
is invoked here. Passing means evidence structure is complete for visual review,
not that a synthetic fixture or unreviewed video proves actual acceptance.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import pathlib
import re
import stat
import sys
import zipfile

REPO = "tqnyhllmlwmyat-design/MRASIM-ERP"
SCOPE = "FINAL_INSTALLER_UI"
HEX40 = re.compile(r"[a-f0-9]{40}\Z")
HEX64 = re.compile(r"[a-f0-9]{64}\Z")
METHODS = {
    "uia_click","uia_type","uia_select","uia_file_dialog","uia_key",
    "playwright_click","playwright_fill","playwright_select","playwright_file_input",
    "mouse_click","key_input","visible_navigation","visible_assertion","visible_wait",
    "adb_visible_tap","adb_visible_type","android_native_install_dialog",
    "os_network_toggle","user_physical_action","artifact_verification",
}
class ContractError(ValueError):
    pass
def require(ok, label):
    if not ok: raise ContractError(label)
def exact(obj, names, label):
    require(isinstance(obj,dict) and set(obj)==set(names),label)
def digest_file(path):
    with pathlib.Path(path).open("rb") as f: return hashlib.file_digest(f,"sha256").hexdigest()
def canonical(value):
    return json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(",",":")).encode("utf-8")
def pin_id(pin): return hashlib.sha256(canonical(pin)).hexdigest()
def read_json(path):
    try: return json.loads(pathlib.Path(path).read_text(encoding="utf-8-sig"))
    except (OSError,ValueError) as exc: raise ContractError("Missing or invalid JSON: "+pathlib.Path(path).name) from exc
def positive(value): return type(value) is int and value>0
def sha40(value): return isinstance(value,str) and bool(HEX40.fullmatch(value))
def sha64(value): return isinstance(value,str) and bool(HEX64.fullmatch(value))
def safe_member(name):
    require(isinstance(name,str) and name and "\\" not in name and ":" not in name and not name.startswith("/") and not name.endswith("/"),"Unsafe archive/evidence path")
    require(all(x not in ("",".","..") for x in name.split("/")),"Unsafe archive/evidence path")
    return pathlib.PurePosixPath(name)
def validate_plan(plan):
    require(plan.get("v")==1 and plan.get("scope")==SCOPE,"Wrong plan scope")
    legacy=plan.get("legacy_admin_actions",[])
    require(len(legacy)==66 and len(set(legacy))==66 and hashlib.sha256(canonical(sorted(legacy))).hexdigest()=="a74f333b54e0a1cfa5d62c9f606612dc9773cde140c5590d924efde5f874ffd0","Historical 66 command baseline altered")
    new=plan.get("known_new_admin_actions",[]);mapping=plan.get("new_action_cases",{})
    require(len(new)==len(set(new)) and not set(new)&set(legacy) and set(new)==set(mapping),"New command coverage incomplete")
    require(plan.get("lanes") and len({l["id"] for l in plan["lanes"]})==len(plan["lanes"]),"Duplicate/missing lanes")
    required_lanes={"windows-core","portal-00","portal-01","portal-10","portal-11","portal-session","branch-activation","branch-sync","android-lan"}
    require(required_lanes<=set(l["id"] for l in plan["lanes"]),"Required lane omitted")
    cases={}
    for lane in plan["lanes"]:
        require(lane.get("environment") and lane.get("cases"),"Empty lane")
        for case in lane["cases"]:
            k=case.get("id")
            require(isinstance(k,str) and k not in cases and isinstance(case.get("required"),bool),"Duplicate or invalid case")
            cases[k]=case
    require(all("command:"+k in cases for k in legacy),"Legacy command omitted")
    require(all(v in cases and cases[v]["required"] for v in mapping.values()),"New command missing required case")
    for i in range(1,70):require(f"functional:{i:02}" in cases,"Historical functional case omitted")
    for i in range(1,7):require(f"role:{i:02}" in cases,"Historical role omitted")
    exclusions={"command:gov-backup":"NOT_APPLICABLE","functional:69":"NOT_APPLICABLE","management:live_database_restore":"NOT_APPROVED"}
    require({k:c.get("exclusion_status") for k,c in cases.items() if not c["required"]}==exclusions,"Unapproved scope exclusion")
    return cases
def validate_pin(pin,plan_path):
    exact(pin,("v","repository","scope","status","recorder_commit","plan_sha256","candidate"),"Unexpected pin fields")
    require(pin["v"]==1 and pin["repository"]==REPO and pin["scope"]==SCOPE and pin["status"]=="PINNED","Final candidate not pinned")
    require(sha40(pin["recorder_commit"]) and sha64(pin["plan_sha256"]),"Recorder or plan digest missing")
    require(pin["plan_sha256"]==digest_file(plan_path),"Pinned plan changed")
    validate_plan(read_json(plan_path))
    c=pin["candidate"]
    exact(c,("build_run_id","build_commit","build_tree","artifact_id","artifact_name","zip_sha256","zip_bytes","exe_sha256","exe_bytes","metadata_member","exe_member"),"Unexpected candidate fields")
    require(all(positive(c[x]) for x in ("build_run_id","artifact_id","zip_bytes","exe_bytes")),"Missing exact final run/artifact/size")
    require(sha40(c["build_commit"]) and sha40(c["build_tree"]) and sha64(c["zip_sha256"]) and sha64(c["exe_sha256"]),"Missing exact final digest")
    require(isinstance(c["artifact_name"],str) and bool(re.fullmatch(r"[A-Za-z0-9_.-]{1,128}",c["artifact_name"])),"Invalid artifact name")
    e=safe_member(c["exe_member"]);m=safe_member(c["metadata_member"])
    require(e.name=="MRASIM_Setup_Offline_QA.exe" and m.name=="offline-installer-build.json" and e.parent==m.parent,"Wrong installer/metadata member")
    return c
def check_zip(z):
    seen=set()
    for info in z.infolist():
        name=info.filename.rstrip("/") if info.is_dir() else info.filename
        path=safe_member(name)
        key=path.as_posix().casefold()
        require(key not in seen,"Duplicate ZIP member")
        seen.add(key)
        require(not stat.S_ISLNK(info.external_attr>>16),"ZIP symlink rejected")
def verify_candidate(*,pin,plan_path,archive,run_meta,artifact_meta,commit_meta,recorder_commit,dest):
    c=validate_pin(pin,plan_path)
    require(recorder_commit==pin["recorder_commit"],"Recorder checkout is not pinned")
    require(run_meta.get("id")==c["build_run_id"] and run_meta.get("head_sha")==c["build_commit"] and run_meta.get("status")=="completed" and run_meta.get("conclusion")=="success" and run_meta.get("repository",{}).get("full_name")==REPO and run_meta.get("head_branch")=="release/mrasim-expanded-final-recovery" and run_meta.get("event")=="push" and run_meta.get("run_attempt")==1,"Unverified final build run")
    require(commit_meta.get("sha")==c["build_commit"] and commit_meta.get("tree",{}).get("sha")==c["build_tree"],"Build source tree mismatch")
    wr=artifact_meta.get("workflow_run",{})
    require(artifact_meta.get("id")==c["artifact_id"] and artifact_meta.get("name")==c["artifact_name"] and artifact_meta.get("expired") is False and artifact_meta.get("digest")=="sha256:"+c["zip_sha256"] and artifact_meta.get("size_in_bytes")==c["zip_bytes"] and wr.get("id")==c["build_run_id"] and wr.get("head_sha")==c["build_commit"] and wr.get("head_branch")=="release/mrasim-expanded-final-recovery","Artifact provenance mismatch")
    archive=pathlib.Path(archive);dest=pathlib.Path(dest)
    require(archive.is_file() and not archive.is_symlink() and archive.stat().st_size==c["zip_bytes"] and digest_file(archive)==c["zip_sha256"],"Artifact ZIP mismatch")
    require(not dest.exists() and not dest.is_symlink(),"Destination must be fresh")
    with zipfile.ZipFile(archive) as z:
        check_zip(z)
        exes=[n for n in z.namelist() if pathlib.PurePosixPath(n).name=="MRASIM_Setup_Offline_QA.exe"]
        metas=[n for n in z.namelist() if pathlib.PurePosixPath(n).name=="offline-installer-build.json"]
        require(exes==[c["exe_member"]] and metas==[c["metadata_member"]],"Expected exactly one pinned EXE and metadata")
        mi=z.getinfo(c["metadata_member"]);ei=z.getinfo(c["exe_member"])
        require(mi.file_size<=65536 and ei.file_size==c["exe_bytes"],"Embedded installer metadata or size mismatch")
        raw=z.read(mi)
        try: meta=json.loads(raw.decode("utf-8-sig"))
        except ValueError as exc: raise ContractError("Invalid embedded installer metadata") from exc
        require(str(meta.get("runId"))==str(c["build_run_id"]) and meta.get("commit")==c["build_commit"] and meta.get("bytes")==c["exe_bytes"] and meta.get("sha256")==c["exe_sha256"] and meta.get("tree")==c["build_tree"] and meta.get("ref")=="refs/heads/release/mrasim-expanded-final-recovery" and str(meta.get("runAttempt"))=="1" and meta.get("distributionApproved") is False and meta.get("published") is False,"Embedded final installer metadata mismatch")
        # Verify stream hash before creating output. A second verified copy
        # prevents a partially extracted candidate being used as ready.
        with z.open(ei) as f: require(hashlib.file_digest(f,"sha256").hexdigest()==c["exe_sha256"],"Installer EXE hash mismatch")
        dest.mkdir(parents=False,exist_ok=False)
        with z.open(ei) as src,(dest/ei.filename.rsplit("/",1)[-1]).open("xb") as out:
            h=hashlib.sha256()
            while data:=src.read(4*1024*1024): h.update(data);out.write(data)
        require(h.hexdigest()==c["exe_sha256"],"Copied installer EXE hash mismatch")
        (dest/"offline-installer-build.json").write_bytes(raw)
    report={"v":1,"pin_id":pin_id(pin),"candidate":c,"recorder_commit":pin["recorder_commit"],"verified":True,"scope":SCOPE}
    (dest/"source-identity.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    return report
def safe_path(root,name):
    rel=safe_member(name);root=pathlib.Path(root).resolve()
    p=root.joinpath(*rel.parts)
    q=p
    while q!=root:
        require(not q.is_symlink() and not (hasattr(os.path,"isjunction") and os.path.isjunction(q)),"Redirected evidence path")
        q=q.parent
    require(p.resolve().is_relative_to(root),"Evidence escaped root")
    return p
def proof_file(root,ref,extensions=None):
    require(isinstance(ref,dict) and all(k in ref for k in ("path","sha256","bytes")) and sha64(ref["sha256"]) and positive(ref["bytes"]),"Invalid evidence file reference")
    p=safe_path(root,ref["path"])
    require(p.is_file() and p.stat().st_size==ref["bytes"] and digest_file(p)==ref["sha256"],"Evidence file missing or altered")
    if extensions:require(p.suffix.lower() in extensions,"Wrong evidence file type")
    return p
def utc(value):
    require(isinstance(value,str),"Missing UTC chronology")
    try:x=dt.datetime.fromisoformat(value.replace("Z","+00:00"))
    except ValueError as exc:raise ContractError("Invalid UTC chronology") from exc
    require(x.utcoffset()==dt.timedelta(0),"Chronology must be UTC")
    return x
def check_secret_files(root):
    forbidden={".dpapi",".p12",".pfx",".jks",".keystore",".key",".pem",".sqlite",".sqlite3",".db",".sql",".mrasimseed",".mrasimcred",".mrasimlease",".mrasimaccept",".mrasimbindrequest",".mrasimbind",".mrasimgrant",".mrasimproof",".enc"}
    for p in pathlib.Path(root).rglob("*"):
        require(not p.is_symlink() and not (hasattr(os.path,"isjunction") and os.path.isjunction(p)),"Redirected evidence artifact")
        if p.is_file():
            require(p.suffix.lower() not in forbidden and p.name.lower() not in {"branch-node.json","organization-seed-signer.json","branch-runtime.json","app.key"},"Private database, onboarding/signing or backup artifact retained")
def check_apk(root,ref):
    p=proof_file(root,ref,{".apk"})
    require(isinstance(ref.get("package_id"),str) and bool(re.fullmatch(r"[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+",ref["package_id"])) and positive(ref.get("version_code")) and sha64(ref.get("signer_sha256")) and sha64(ref.get("endpoint_leaf_sha256")),"APK public identity evidence missing")
    require(ref.get("provenance")=="native_ui_export","APK not exported via installed native UI")
    with zipfile.ZipFile(p) as z:
        check_zip(z);require("AndroidManifest.xml" in z.namelist() and "classes.dex" in z.namelist(),"APK structure missing")
    return ref
def gate_evidence(pin,plan_path,evidence_root,sessions):
    candidate=validate_pin(pin,plan_path);plan=read_json(plan_path);cases=validate_plan(plan)
    lanes={l["id"]:l for l in plan["lanes"]};root=pathlib.Path(evidence_root)
    if root.exists():check_secret_files(root)
    seen_sessions=set();seen_videos=set();results={};timeline=[];registry=None;exports={};android_inputs=[];android_leaves=set();extra_failures=[];pdf_seen=False;branch_topology=None
    for session in sessions:
        require(session.get("v")==1 and session.get("pin_id")==pin_id(pin) and session.get("candidate")==candidate and session.get("recorder_commit")==pin["recorder_commit"] and session.get("source_scope")==SCOPE,"Mixed candidate, stale or engineering-only evidence")
        lane=lanes.get(session.get("lane_id"))
        require(lane and session.get("environment") in lane["environment"] and positive(session.get("run_id")),"Unsupported lane environment")
        coverage_lanes={lane["id"]}
        combined=session.get("additional_lanes",[])
        require(isinstance(combined,list),"Malformed combined-lane evidence")
        for extra in combined:
            exact(extra,("lane_id","environment"),"Malformed combined-lane evidence")
            other=lanes.get(extra["lane_id"])
            require(lane["id"]=="windows-core" and other and other["id"] in {"portal-session","android-lan"} and other["id"] not in coverage_lanes and extra["environment"] in other["environment"],"Only actual same-host portal/Android lanes may share core recording")
            coverage_lanes.add(other["id"])
        sid=session.get("session_id")
        require(isinstance(sid,str) and sid and sid not in seen_sessions,"Repeated recording session");seen_sessions.add(sid)
        start=utc(session.get("started_utc"));end=utc(session.get("ended_utc"));require(end>start,"Recording chronology reversed")
        source=read_json(proof_file(root,session.get("source_identity"),{".json"}))
        require(source=={"v":1,"pin_id":pin_id(pin),"candidate":candidate,"recorder_commit":pin["recorder_commit"],"verified":True,"scope":SCOPE},"Session lacks exact verified installer provenance")
        video=session.get("video",{});proof_file(root,video,{".mp4",".mkv",".webm"})
        duration=video.get("duration_seconds");require(isinstance(duration,(int,float)) and not isinstance(duration,bool) and duration>0 and duration<=(end-start).total_seconds()+5 and video.get("continuous") is True and video["sha256"] not in seen_videos,"Video not distinct continuous recording or invalid duration")
        seen_videos.add(video["sha256"]);timeline.append({"lane_id":lane["id"],"covered_lanes":sorted(coverage_lanes),"session_id":sid,"started_utc":session["started_utc"],"ended_utc":session["ended_utc"],"video":video["path"]})
        if lane["id"]=="windows-core":
            if "registered_actions" in session:
                require(registry is None,"Duplicate registry inventory")
                registry=session["registered_actions"];require(isinstance(registry,list) and len(registry)==len(set(registry)) and session.get("registry_source")=="installed-js-read-only","Registry inventory provenance invalid")
            for item in session.get("apk_exports",[]):
                require(item.get("id") in {"venue-a-first","venue-a-update","venue-b-first"} and item["id"] not in exports,"Duplicate/unknown APK export")
                exports[item["id"]]=check_apk(root,item)
            if "pdf_output" in session:
                pdf=proof_file(root,session["pdf_output"],{".pdf"})
                with pdf.open("rb") as f:require(f.read(5)==b"%PDF-","Native PDF output not PDF")
                pdf_seen=True
        if "android-lan" in coverage_lanes:
            android_inputs.extend(session.get("apk_inputs",[]))
            require(session.get("network_scope") in {"physical-private-lan","emulated-private-lan","emulator-actual-private-endpoint"} and session.get("endpoint_scheme")=="https" and sha64(session.get("pinned_leaf_sha256")),"Android real endpoint/provenance not established")
            android_leaves.add(session['pinned_leaf_sha256'])
        if lane["id"] in {"branch-activation","branch-sync"}:
            h=session.get("hosts",[])
            require(isinstance(h,list) and len(h)==3 and {x.get("role") for x in h}=={"center","branch-a","branch-b"} and len({x.get("host_id") for x in h})==3 and len({x.get("server_uuid_sha256") for x in h})==3 and all(x.get("installer_sha256")==candidate["exe_sha256"] and sha64(x.get("server_uuid_sha256")) and isinstance(x.get("host_id"),str) and x["host_id"] for x in h),"Independent installed host provenance missing")
            topology=sorted((x['role'],x['host_id'],x['server_uuid_sha256']) for x in h)
            require(branch_topology is None or topology==branch_topology,"Branch activation and synchronization used different host/store topology")
            branch_topology=topology
        allowed_ids={x["id"] for l in coverage_lanes for x in lanes[l]["cases"]}
        for item in session.get("cases",[]):
            k=item.get("case_id");require(k in allowed_ids and k not in results,"Unknown, wrong-lane or duplicate case")
            status=item.get("status");require(status in {"PASS","FAIL","BLOCKED","NOT_RUN","NOT_APPLICABLE","NOT_APPROVED"},"Invalid case status")
            definition=cases[k]
            if not definition["required"]:
                require(status==definition["exclusion_status"] and item.get("reason")==definition["exclusion_reason"],"Mode-specific/unapproved case misrepresented")
            elif status=="PASS":
                require(item.get("mutation_origin") in {"visible_ui","product_automatic","none"} and isinstance(item.get("visible_result"),str) and item["visible_result"].strip(),"PASS needs actual visible outcome")
                actions=item.get("actions",[])
                require(isinstance(actions,list) and actions and all(isinstance(a,dict) and a.get("method") in METHODS and isinstance(a.get("visible_control"),str) and a["visible_control"].strip() for a in actions),"Backend, hidden or unrecorded action cannot prove UI acceptance")
                require(all(a["method"]!="artifact_verification" for a in actions) or definition["proof"]=="artifact-integrity","Artifact verification is not business UI proof")
                if definition["proof"]=="artifact-integrity":
                    require(item["mutation_origin"]=="none" and len(actions)==1 and actions[0]["method"]=="artifact_verification","Prelaunch integrity proof must not claim UI mutation")
                    receipt=read_json(proof_file(root,item.get("official_receipt"),{".json"}))
                    require(receipt.get("commit")==candidate["build_commit"] and receipt.get("tree")==candidate["build_tree"] and str(receipt.get("runId"))==str(candidate["build_run_id"]) and str(receipt.get("runAttempt"))=="1" and receipt.get("ref")=="refs/heads/release/mrasim-expanded-final-recovery","Official release receipt provenance missing")
                    p=receipt.get("package",{});exe=receipt.get("installer",{})
                    require(str(p.get("artifactId"))==str(candidate["artifact_id"]) and p.get("sha256")==candidate["zip_sha256"] and p.get("bytes")==candidate["zip_bytes"] and exe.get("sha256")==candidate["exe_sha256"] and exe.get("bytes")==candidate["exe_bytes"],"Official release receipt bytes mismatch")
                else:
                    b=proof_file(root,item.get("before"),{".png",".jpg",".jpeg"});a=proof_file(root,item.get("after"),{".png",".jpg",".jpeg"})
                    require(b!=a and item["before"]["sha256"]!=item["after"]["sha256"],"Distinct visible before/after evidence required")
                    s=item.get("video_start_seconds");e=item.get("video_end_seconds")
                    require(type(s) in (int,float) and type(e) in (int,float) and 0<=s<e<=duration,"Case video interval missing/outside recording")
            else:
                require(status in {"FAIL","BLOCKED","NOT_RUN"} and isinstance(item.get("reason"),str) and item["reason"].strip(),"Required case cannot be silently excluded")
            results[k]=status
    expected_registry=set(plan["legacy_admin_actions"])|set(plan["known_new_admin_actions"])
    if registry is None:extra_failures.append("Final installed registry inventory absent")
    elif set(registry)!=expected_registry:extra_failures.append("Final registered actions differ from pinned plan; update plan and repin before any further recordings")
    if sessions:
        if not pdf_seen:extra_failures.append('native PDF output not supplied in Windows evidence')
        if set(exports)!={"venue-a-first","venue-a-update","venue-b-first"}:extra_failures.append("Final native APK export evidence incomplete")
        else:
            a=exports["venue-a-first"];u=exports["venue-a-update"];b=exports["venue-b-first"]
            require(a["package_id"]==u["package_id"] and a["signer_sha256"]==u["signer_sha256"] and u["version_code"]>a["version_code"] and b["package_id"]!=a["package_id"] and b["signer_sha256"]!=a["signer_sha256"],"Per-venue APK identity/update invariant failed")
            got={}
            for x in android_inputs:
                k=x.get('id');require(k not in got or got[k]==x,'Conflicting repeated Android APK identity');got[k]=x
            require(not android_leaves or android_leaves=={x['endpoint_leaf_sha256'] for x in exports.values()},'Actual Android TLS leaf differs from final exported APK endpoint')
            if set(got)!=set(exports):extra_failures.append("Android did not identify all exact exported APKs")
            else:
                for k,x in got.items():
                    require(all(x.get(f)==exports[k][f] for f in ("sha256","package_id","signer_sha256","version_code","endpoint_leaf_sha256")),"Android APK evidence substituted or mismatched")
    missing=[k for k,x in cases.items() if x["required"] and k not in results]
    unpassed=[k for k,x in cases.items() if x["required"] and k in results and results[k]!="PASS"]
    expected_exclusions=[k for k,x in cases.items() if not x["required"] and results.get(k)!=x["exclusion_status"]]
    legacy_ok=sum(results.get("command:"+k)=="PASS" for k in plan["legacy_admin_actions"] if cases["command:"+k]["required"])
    complete=not missing and not unpassed and not expected_exclusions and not extra_failures
    return {"structural_complete":complete,"status":"EVIDENCE_COMPLETE_REQUIRES_VISUAL_REVIEW" if complete else "INCOMPLETE_OR_BLOCKED",
            "pin_id":pin_id(pin),"legacy_admin":{"historical_total":66,"applicable":65,"verified":legacy_ok,"mode_specific_sqlite":results.get("command:gov-backup","NOT_RECORDED")},
            "legacy_functional":{"historical_total":69,"applicable":68,"verified":sum(results.get(f"functional:{i:02}")=="PASS" for i in range(1,69))},
            "registered_admin":{"total":len(expected_registry),"mode_specific":1,"applicable":len(expected_registry)-1,"verified":legacy_ok+sum(results.get(v)=='PASS' for v in plan['new_action_cases'].values())},
            "live_restore":results.get("management:live_database_restore","NOT_RECORDED"),"required_total":sum(x["required"] for x in cases.values()),"required_passed":sum(x["required"] and results.get(k)=="PASS" for k,x in cases.items()),
            "missing_required":len(missing),"missing_cases":missing,"blocked_or_failed":unpassed,"missing_disclosures":expected_exclusions,
            "additional_blockers":extra_failures,"timeline":sorted(timeline,key=lambda x:(x["started_utc"],x["session_id"])),
            "note":"Structural integrity is not semantic visual review. Distinct sessions are not a fake continuous combined recording. No release authorized."}
def main(argv=None):
    p=argparse.ArgumentParser();sub=p.add_subparsers(dest="cmd",required=True)
    v=sub.add_parser("verify")
    for name in ("pin","plan","archive","run-metadata","artifact-metadata","commit-metadata","recorder-commit","out"):v.add_argument("--"+name,required=True)
    g=sub.add_parser("gate");g.add_argument("--pin",required=True);g.add_argument("--plan",required=True);g.add_argument("--evidence-root",required=True);g.add_argument("--session",action="append",default=[]);g.add_argument("--out",required=True)
    a=p.parse_args(argv)
    try:
        if a.cmd=="verify":
            report=verify_candidate(pin=read_json(a.pin),plan_path=a.plan,archive=a.archive,run_meta=read_json(a.run_metadata),artifact_meta=read_json(a.artifact_metadata),commit_meta=read_json(a.commit_metadata),recorder_commit=a.recorder_commit,dest=a.out)
        else:
            report=gate_evidence(read_json(a.pin),a.plan,a.evidence_root,[read_json(x) for x in a.session])
            pathlib.Path(a.out).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
        print(json.dumps(report,ensure_ascii=False,indent=2))
        return 0 if a.cmd=="verify" or report["structural_complete"] else 2
    except (ContractError,OSError,zipfile.BadZipFile) as exc:
        print("PREFLIGHT REFUSED: "+str(exc),file=sys.stderr);return 2
if __name__=="__main__":sys.exit(main())
