"""Read-only exact existing Build46 org APK/video artifacts; no installer or new export."""
import base64,hashlib,json,os,pathlib,re,subprocess,tempfile,zipfile
import requests
from PIL import Image
from io import BytesIO
REPO='tqnyhllmlwmyat-design/MRASIM-ERP'
RUN=51984170726
FIXTURES={'A':(17926865445,23641301,'cc8f9ed231babde24fa391f03f15ecd69841ed43859d5ebfd7a51dd869d80da9'),
          'B':(17925169317,19211999,'cabb1cdc91a20c98c55e214184b914a7d5cca686811da50175b8b42764d57ac4')}
def sha(x):return hashlib.sha256(x).hexdigest()
def require(x,msg):
    if not x:raise AssertionError(msg)
def tool(args,env=None):
    r=subprocess.run(args,env=env,capture_output=True,timeout=60,encoding='utf-8',errors='replace')
    require(r.returncode==0,'Official public APK verification tool failed')
    return r.stdout
def download(org):
    id,size,digest=FIXTURES[org]
    headers={'Authorization':'Bearer '+os.environ['QA_GITHUB_TOKEN'],'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}
    api='https://api.github.com/repos/'+REPO+'/actions/artifacts/'+str(id)
    m=requests.get(api,headers=headers,timeout=30,allow_redirects=False);m.raise_for_status();value=m.json()
    require(value['id']==id and value['size_in_bytes']==size and value['digest']=='sha256:'+digest and value['workflow_run']['id']==RUN,'Original exact artifact metadata mismatch')
    r=requests.get(api+'/zip',headers=headers,timeout=30,allow_redirects=False)
    require(r.status_code in (301,302,303,307,308) and r.headers['Location'].startswith('https://'),'Artifact redirect missing')
    z=requests.get(r.headers['Location'],timeout=120,allow_redirects=False);z.raise_for_status()
    require(len(z.content)==size and sha(z.content)==digest,'Original exact ZIP byte digest mismatch')
    return zipfile.ZipFile(BytesIO(z.content))
def read(z,name):return json.loads(z.read(name).decode('utf-8-sig'))
def norm(x):return x.replace(b'\r\n',b'\n')
def apk(z,label,report,temp):
    p=label+'/apk-exports/'+label+'.apk';bits=z.read(p);receipt=read(z,p+'.json')
    require(sha(bits)==receipt['sha256'].lower() and len(bits)==receipt['bytes'],'Actual APK byte receipt mismatch')
    path=temp/(label+'.apk');path.write_bytes(bits)
    sdk=pathlib.Path(os.environ.get('ANDROID_SDK_ROOT') or os.environ['ANDROID_HOME'])
    bt=sdk/'build-tools'/'35.0.0';require((bt/'aapt2').is_file(),'Official SDK35 tools unavailable')
    badging=tool([str(bt/'aapt2'),'dump','badging',str(path)])
    package=re.search(r"package: name='([^']+)' versionCode='([0-9]+)'",badging)
    signer=tool([str(bt/'apksigner'),'verify','--print-certs',str(path)])
    certs=re.findall(r'(?:Signer #\d+|V[0-9.]+ Signer):?\s+certificate SHA-256 digest:\s*([0-9a-fA-F]{64})',signer)
    require(package and len(certs)==1 and certs[0].lower()==receipt['certificateSha256'].lower(),'Actual signer verification mismatch')
    manifest=tool([str(bt/'aapt2'),'dump','xmltree','--file','AndroidManifest.xml',str(path)])
    provider=manifest.split('E: provider',1)[-1]
    relevant=[line.strip() for line in provider.splitlines() if any(x in line for x in ('MobileFileProvider','android:exported','.mobilefiles','grantUriPermissions'))]
    print('Actual provider manifest '+label+': '+json.dumps(relevant),flush=True)
    require('MobileFileProvider' in provider and '.mobilefiles' in provider and re.search(r'android:exported[^\n]*(?:0x0+|false)(?:\s|$)',provider),'Actual provider non-exported proof missing')
    require('MANAGE_EXTERNAL_STORAGE' not in manifest and 'READ_EXTERNAL_STORAGE' not in manifest,'Unexpected broad storage permission')
    resources=tool([str(bt/'aapt2'),'dump','resources',str(path)])
    require(all(x in resources for x in ('brand_background','brand_foreground','brand_surface','MrasimBrandTheme','ic_launcher','ic_monochrome')),'Actual compiled brand resources missing')
    with zipfile.ZipFile(BytesIO(bits)) as a:
        cfg=read(a,'assets/site/installation.json');dex=a.read('classes.dex')
        require(cfg['targetKind']=='ORG' and cfg['orgId']==cfg['targetId']==receipt['targetId'],'Actual APK unified ORG wrong')
        require(package.group(1)==cfg['package']==receipt['package']=='org.mrasim.i'+cfg['orgId'] and int(package.group(2))==receipt['versionCode'],'APK package or version mismatch')
        require(("application-label:'"+cfg['name']+"'") in badging and cfg['name']==receipt['name'],'Actual Arabic app label mismatch')
        pin=base64.b64decode(cfg['pin'],validate=True).hex();require(pin==report['checks']['trusted_tls_endpoint_pin']['detail']['leaf_sha256'],'Actual APK does not match original live TLS pin')
        markers=[b'Lorg/mrasim/app/MobileFileProvider;',b'Lorg/mrasim/app/MobileFilePolicy;',b'MRASIM_FILES_V1:',b'MrasimFiles.arm(',b'#/catalog',b'android.intent.action.OPEN_DOCUMENT',b'android.intent.action.CREATE_DOCUMENT']
        checks={x.decode():x in dex for x in markers};print('Actual DEX markers '+label+': '+json.dumps(checks),flush=True)
        require(all(checks.values()),'Actual APK DEX expected SAF/catalog marker missing')
        for asset in ('native-files.js','branch-external-ui.js','portal-public.js','portals.js'):
            actual=a.read('assets/site/js/'+asset)
            exact=subprocess.check_output(['git','show','5509c4d65bddb174127dcc218ff0dd174cb6332c:src/public/js/'+asset])
            require(norm(actual)==norm(exact),'Actual bundled module differs from exact Build46 source: '+asset)
        require(b'MrasimFiles.saveBytes' in a.read('assets/site/js/branch-external-ui.js') and b'unified-catalog' in a.read('assets/site/js/portal-public.js') and b'native-files.js' in a.read('assets/site/index.html'),'Actual unified catalog/SAF hook missing')
        logo=a.read('assets/site/icons/organization.png');css=a.read('assets/site/css/organization-brand.css')
        im=Image.open(BytesIO(logo)).convert('RGBA');r,g,b,alpha=im.getpixel((256,256))
        require(im.size==(512,512) and im.getpixel((0,0))[3]==0 and alpha>230 and ((r>b+80 and r>g+80) if label.startswith('org-a') else (b>r+80 and b>g+80)),'Actual synthetic logo pixels differ')
        palette=[cfg['brandBackground'],cfg['brandForeground'],cfg['brandSurface']]
        require(all(re.fullmatch(r'#[0-9A-F]{6}',x) and x.encode() in css for x in palette),'Actual palette CSS/config mismatch')
        icon_hashes={}
        for d,sz,fg in [('mdpi',48,108),('hdpi',72,162),('xhdpi',96,216),('xxhdpi',144,324),('xxxhdpi',192,432)]:
            for kind,n in [('ic_launcher',sz),('ic_foreground',fg)]:
                names=[x for x in a.namelist() if re.fullmatch(r'res/mipmap-'+d+r'(?:-[^/]+)?/'+kind+r'\.png',x)]
                require(len(names)==1,'Actual density resource missing');data=a.read(names[0]);image=Image.open(BytesIO(data)).convert('RGBA')
                require(image.size==(n,n) and image.getpixel((0,0))[3]==0,'Actual icon density/alpha mismatch')
                icon_hashes[d+'/'+kind]=sha(data)
    return {'id':label,'name':cfg['name'],'org_id':cfg['orgId'],'package_id':cfg['package'],'signer_sha256':certs[0].lower(),'version_code':int(package.group(2)),'logo_sha256':sha(logo),'brand_css_sha256':sha(css),'palette':palette,'density_icon_sha256':icon_hashes,'endpoint_leaf_sha256':pin,'apk_sha256':sha(bits)}
def main():
    result={'source':'READ_ONLY_ORIGINAL_BUILD46_INSTALLED_EXPORT_ARTIFACTS','run':RUN,'lanes':{},'physical_android_runtime':'NOT_PERFORMED','whole_release_accepted':False}
    out=pathlib.Path('org46-read-only-verification.json')
    try:
        with tempfile.TemporaryDirectory() as td:
            tmp=pathlib.Path(td)
            for org in ('A','B'):
                z=download(org);r=read(z,'org46-run.json');source=read(z,'source-identity.json');video=read(z,'video-summary.json')
                require(source['candidate']['artifact_id']==17923748722 and source['candidate']['build_commit']=='5509c4d65bddb174127dcc218ff0dd174cb6332c' and r['pin_id']==source['pin_id'],'Wrong original Build46 provenance')
                reason=r['checks']['actual_native_apk_public_branding_identity'].get('reason','')
                print('EXACT ORIGINAL VERIFIER FAILURE '+org+': '+reason,flush=True)
                labels=['org-a-first','org-a-update'] if org=='A' else ['org-b-first']
                require(video['continuous'] and video['joined'] and sha(z.read('MRASIM_Build46_Installed_Org_'+org+'.mp4'))==video['sha256'],'Original continuous video hash mismatch')
                for label in labels:
                    m=read(z,label+'/management-ui.json')
                    require(all(x['status']=='PASS' for x in m.values()),'Original visible management step failed')
                lane={'original_failure_reason':reason,'pin_id':r['pin_id'],'video_sha256':video['sha256'],'seconds':video['decodedSeconds'],'apks':[]}
                result['lanes'][org]=lane
                for label in labels:
                    try:lane['apks'].append(apk(z,label,r,tmp))
                    except Exception as e:
                        lane['independent_verification_failure']=str(e)[:180];print('Independent exact APK failure '+label+': '+str(e)[:180],flush=True);raise
            a,u=result['lanes']['A']['apks'];b,=result['lanes']['B']['apks']
            require(result['lanes']['A']['pin_id']==result['lanes']['B']['pin_id'],'Original pin differs')
            for k in ('org_id','name','package_id','signer_sha256','logo_sha256','brand_css_sha256','palette','density_icon_sha256','endpoint_leaf_sha256'):
                require(a[k]==u[k],'Same org update identity differs '+k)
            require(u['version_code']>a['version_code'],'Actual same org update version did not advance')
            for k in ('org_id','name','package_id','signer_sha256','logo_sha256','brand_css_sha256','palette'):
                require(a[k]!=b[k],'Independent org shares '+k)
            require(all(a['density_icon_sha256'][k]!=b['density_icon_sha256'][k] for k in a['density_icon_sha256']),'Independent density icon hashes match')
            result['public_apk_identity_independently_verified']=True
            print('PASS read-only existing actual Build46 A1/A2/B1 public signature/branding/catalog/SAF compilation verification; no new installer or phone runtime',flush=True)
    finally:out.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
if __name__=='__main__':main()
