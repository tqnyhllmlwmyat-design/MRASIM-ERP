"""Get only the exact successful final release artifact. Never builds or launches it."""
import json,os,pathlib,subprocess,sys,tempfile,zipfile
import requests
HERE=pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'final-ui'))
sys.path.insert(0,str(HERE.parent/'final-installed-standard'))
from plan_blob import materialize
from final_ui_contract import validate_pin,verify_candidate,digest_file,read_json,check_zip
PIN=HERE/'candidate-pin.json'
PLAN=HERE.parent/'final-ui'/'acceptance-plan.json'
REPO='tqnyhllmlwmyat-design/MRASIM-ERP'
API='https://api.github.com/repos/'+REPO
EXPECTED_PRODUCT_COMMIT='ce4f8bda4f89194c6bc09a29a1af34e6c16daef5'
EXPECTED_PRODUCT_TREE='9aa935c6f5cb2317a07a658e9b9368798eac548a'

def git(*args):return subprocess.check_output(['git',*args],text=True).strip()
def verify_pin_commit(pin):
    parent=git('rev-parse','HEAD^')
    assert parent==pin['recorder_commit'],'Pin must be a separate single-file commit above the exact recorder revision'
    assert git('diff','--name-only','HEAD^','HEAD')=='qa/native-desktop-ux/candidate-pin.json','Pin commit modified recorder source'
    assert git('rev-parse','HEAD')==os.environ['GITHUB_SHA']
    assert os.environ['GITHUB_REF']=='refs/heads/qa/native-desktop-build43-visual-v2'
    assert os.environ['GITHUB_EVENT_NAME']=='push' and os.environ['GITHUB_RUN_ATTEMPT']=='1'
    return parent
def meta(path):
    r=requests.get(API+path,headers=headers,timeout=30,allow_redirects=False);r.raise_for_status();assert r.status_code==200
    return r.json()
def download(id,destination):
    r=requests.get(API+'/actions/artifacts/'+str(id)+'/zip',headers=headers,timeout=30,allow_redirects=False)
    assert r.status_code in (301,302,303,307,308),'Artifact archive redirect missing'
    url=r.headers.get('Location','');assert url.startswith('https://')
    # The temporary storage URL is signed; never forward GitHub credentials.
    with requests.get(url,stream=True,timeout=(30,120),allow_redirects=False) as response:
        response.raise_for_status();assert response.status_code==200
        with destination.open('xb') as out:
            for block in response.iter_content(4*1024*1024):
                if block:out.write(block)
def verify_receipt(c,tmp):
    candidates=meta('/actions/runs/'+str(c['build_run_id'])+'/artifacts?name=MRASIM-Verified-Delivery')['artifacts']
    assert len(candidates)==1,'Official delivery receipt missing or ambiguous'
    receipt=candidates[0];assert receipt['expired'] is False and receipt['workflow_run']['id']==c['build_run_id'] and receipt['workflow_run']['head_sha']==c['build_commit']
    z=tmp/'receipt.zip';download(receipt['id'],z)
    assert z.stat().st_size==receipt['size_in_bytes'] and 'sha256:'+digest_file(z)==receipt['digest']
    with zipfile.ZipFile(z) as archive:
        check_zip(archive);names=archive.namelist();assert names==['MRASIM_Verified_Delivery.json']
        value=json.loads(archive.read(names[0]))
    assert value['commit']==c['build_commit'] and value['tree']==c['build_tree'] and value['ref']=='refs/heads/release/mrasim-native-runtime-final' and str(value['runId'])==str(c['build_run_id']) and str(value['runAttempt'])=='1'
    assert value['engineeringInstalledUiOperationsPassed'] is True and value['finalRecordedUIAcceptance']=='NOT_PERFORMED_BY_THIS_BUILD'
    a=value['installer'];p=value['package']
    assert a['name']=='MRASIM_Setup_Offline_QA.exe' and a['bytes']==c['exe_bytes'] and a['sha256']==c['exe_sha256']
    assert str(p['artifactId'])==str(c['artifact_id']) and p['name']==c['artifact_name'] and p['bytes']==c['zip_bytes'] and p['sha256']==c['zip_sha256']
    return value
if __name__=='__main__':
    pin=read_json(PIN);recorder=verify_pin_commit(pin);materialize(HERE.parents[1],pin['plan_sha256']);c=validate_pin(pin,PLAN)
    assert c['build_commit']==EXPECTED_PRODUCT_COMMIT and c['build_tree']==EXPECTED_PRODUCT_TREE,'Pin must use exact corrected product candidate; no previous installer permitted'
    assert c['artifact_name']=='mrasim-offline-web-v2-private-qa'
    headers={'Authorization':'Bearer '+os.environ['MRASIM_ARTIFACT_TOKEN'],'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}
    dest=pathlib.Path(sys.argv[1]).resolve();assert not dest.exists()
    run=meta('/actions/runs/'+str(c['build_run_id']))
    assert run['head_branch']=='release/mrasim-native-runtime-final' and run['event']=='push' and run['run_attempt']==1 and run['status']=='completed' and run['conclusion']=='success'
    artifact=meta('/actions/artifacts/'+str(c['artifact_id']))
    commit=meta('/git/commits/'+c['build_commit'])
    # Recorder is a QA-only overlay on the exact final product source tree.
    # Even a valid official receipt cannot silently substitute a different src tree.
    actual_tree=meta('/git/trees/'+c['build_tree'])
    entries=[x for x in actual_tree.get('tree',[]) if x.get('path')=='src' and x.get('type')=='tree']
    assert len(entries)==1 and entries[0]['sha']==git('rev-parse','HEAD:src'),'Pinned release product source differs from the final recorder product tree'
    with tempfile.TemporaryDirectory(prefix='mrasim-final-pinned-') as path:
        tmp=pathlib.Path(path);receipt=verify_receipt(c,tmp)
        zip_path=tmp/'candidate.zip';download(c['artifact_id'],zip_path)
        verify_candidate(pin=pin,plan_path=PLAN,archive=zip_path,run_meta=run,artifact_meta=artifact,commit_meta=commit,recorder_commit=recorder,dest=dest)
    m=read_json(dest/'offline-installer-build.json')
    assert m['tree']==c['build_tree'] and m['ref']=='refs/heads/release/mrasim-native-runtime-final' and str(m['runAttempt'])=='1' and m['distributionApproved'] is False and m['published'] is False and m['sha256']==c['exe_sha256']
    (dest/'official-delivery-receipt.json').write_text(json.dumps(receipt,indent=2),encoding='utf-8')
    print('Exact final successful release ZIP/EXE and official receipt verified; no installer launched.')
