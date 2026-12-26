"""Inspect only public APK metadata/signatures for exact native UI exports."""
import base64,hashlib,json,os,re,ssl,subprocess,zipfile,pathlib
from urllib.parse import urlparse
def digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def inspect(root,out,data):
    tools=root/'runtime/android/build-tools'
    if not (tools/'aapt2.exe').is_file():tools=tools/'35.0.0'
    env=dict(os.environ,JAVA_HOME=str(root/'runtime/jdk'),PATH=str(root/'runtime/jdk/bin')+os.pathsep+os.environ['PATH'])
    def run(args):
        p=subprocess.run(args,env=env,capture_output=True,timeout=60,encoding='utf-8',errors='replace')
        assert p.returncode==0,'Public APK verification tool failed';return p.stdout
    exact=hashlib.sha256(ssl.PEM_cert_to_DER_cert((data/'server.crt').read_text(encoding='ascii'))).hexdigest()
    refs=[]
    for label in ('venue-a-first','venue-a-update','venue-b-first'):
        path=out/'apk-exports'/(label+'.apk')
        receipt=json.loads((path.with_suffix('.apk.json')).read_text(encoding='utf-8-sig'))
        assert digest(path)==receipt['sha256'].lower() and path.stat().st_size==receipt['bytes']
        badging=run([str(tools/'aapt2.exe'),'dump','badging',str(path)])
        m=re.search(r"package: name='([^']+)' versionCode='([0-9]+)'",badging);assert m
        signer=run([str(root/'runtime/jdk/bin/java.exe'),'-jar',str(tools/'lib/apksigner.jar'),'verify','--print-certs',str(path)])
        certs=re.findall(r'Signer #\d+ certificate SHA-256 digest:\s*([a-fA-F0-9]{64})',signer)
        assert len(certs)==1
        with zipfile.ZipFile(path) as z:
            config=json.loads(z.read('assets/site/installation.json'))
            assert z.getinfo('assets/site/icons/organization.png').file_size>0
        assert config['package']==m.group(1)==receipt['package'] and int(m.group(2))==receipt['versionCode']
        assert config['targetKind']=='HALL' and config['targetId']==receipt['targetId']
        assert certs[0].lower()==receipt['certificateSha256'].lower()
        endpoint=urlparse(config['endpoint']);assert endpoint.scheme=='https' and endpoint.port==43790
        assert base64.b64decode(config['pin'],validate=True).hex()==exact
        refs.append({'id':label,'path':str(path.relative_to(out)).replace('\\','/'),'sha256':digest(path),'bytes':path.stat().st_size,'package_id':m.group(1),'signer_sha256':certs[0].lower(),'version_code':int(m.group(2)),'endpoint_leaf_sha256':exact,'provenance':'native_ui_export','endpoint':config['endpoint'],'name':config['name']})
    a,u,b=refs
    assert a['package_id']==u['package_id'] and a['signer_sha256']==u['signer_sha256'] and u['version_code']>a['version_code']
    assert b['package_id']!=a['package_id'] and b['signer_sha256']!=a['signer_sha256']
    assert a['name']==u['name']=='قاعة الياسمين التجريبية' and b['name']=='قاعة الورد التجريبية'
    (out/'apk-public-identity.json').write_text(json.dumps(refs,ensure_ascii=False,indent=2),encoding='utf-8')
    return refs
