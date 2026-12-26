"""Public exact exported APK resources/signatures only; no APK execution or private key access."""
from pathlib import Path
import base64,hashlib,json,os,re,ssl,subprocess,zipfile
from urllib.parse import urlparse
from PIL import Image
from io import BytesIO
def digest(b):return hashlib.sha256(b).hexdigest()
def insist(x,message):
    if not x:raise AssertionError(message)
def inspect(root,out,data,dirs,expected_name):
    tools=root/'runtime/android/build-tools'
    if not (tools/'aapt2.exe').is_file():tools=tools/'35.0.0'
    env=dict(os.environ,JAVA_HOME=str(root/'runtime/jdk'),PATH=str(root/'runtime/jdk/bin')+os.pathsep+os.environ['PATH'])
    def run(args):
        p=subprocess.run(args,env=env,capture_output=True,timeout=90,encoding='utf-8',errors='replace')
        insist(p.returncode==0,'Actual APK public tool rejected output');return p.stdout
    exact=digest(ssl.PEM_cert_to_DER_cert((data/'server.crt').read_text(encoding='ascii')))
    results=[]
    for d in dirs:
        path=d/'apk-exports'/(d.name+'.apk')
        receipt=json.loads(path.with_suffix('.apk.json').read_text(encoding='utf-8-sig'))
        insist(digest(path.read_bytes())==receipt['sha256'].lower() and path.stat().st_size==receipt['bytes'],'Exact exported bytes receipt mismatch')
        badging=run([str(tools/'aapt2.exe'),'dump','badging',str(path)])
        p=re.search(r"package: name='([^']+)' versionCode='([0-9]+)'",badging)
        insist(p and ("application-label:'"+expected_name+"'") in badging,'Actual APK native label/package unavailable')
        signer=run([str(root/'runtime/jdk/bin/java.exe'),'-jar',str(tools/'lib/apksigner.jar'),'verify','--print-certs',str(path)])
        certs=re.findall(r'Signer #\d+ certificate SHA-256 digest:\s*([a-fA-F0-9]{64})',signer)
        insist(len(certs)==1 and certs[0].lower()==receipt['certificateSha256'].lower(),'Actual APK signature mismatch')
        resources=run([str(tools/'aapt2.exe'),'dump','resources',str(path)])
        insist(all(x in resources for x in ('brand_background','brand_foreground','brand_surface','MrasimBrandTheme','ic_launcher','ic_foreground','ic_monochrome')),'Actual compiled branded theme/icon resources missing')
        manifest=run([str(tools/'aapt2.exe'),'dump','xmltree','--file','AndroidManifest.xml',str(path)])
        insist('org.mrasim.app.MobileFileProvider' in manifest and '.mobilefiles' in manifest,'Actual APK manifest missing scoped native file provider')
        provider=manifest.split('E: provider',1)[-1]
        insist('org.mrasim.app.MobileFileProvider' in provider and re.search(r'android:exported[^\n]*0x0(?:\s|$)',provider),'Actual native provider is not demonstrably non-exported')
        insist('MANAGE_EXTERNAL_STORAGE' not in manifest and 'READ_EXTERNAL_STORAGE' not in manifest,'Actual APK must not request broad storage permissions')
        with zipfile.ZipFile(path) as z:
            dex=z.read('classes.dex')
            insist(b'Lorg/mrasim/app/MobileFileProvider;' in dex and b'Lorg/mrasim/app/MobileFilePolicy;' in dex,'Actual APK DEX lacks native picker policy/provider')
            insist(b'MRASIM_FILES_V1:' in dex and b'MrasimFiles.arm(' in dex,'Actual APK DEX lacks exact document challenge')
            insist(b'#/catalog' in dex and b'android.intent.action.OPEN_DOCUMENT' in dex and b'android.intent.action.CREATE_DOCUMENT' in dex,'Actual APK DEX lacks ORG catalog or SAF intent implementation')
            insist(z.read('assets/site/js/native-files.js')==(root/'public/js/native-files.js').read_bytes(),'Actual APK native capability client differs from exact source')
            insist(b'native-files.js' in z.read('assets/site/index.html'),'Actual packaged shell lacks native file capability client')
            for asset in ('branch-external-ui.js','portal-public.js','portals.js'):
                insist(z.read('assets/site/js/'+asset)==(root/'public/js'/asset).read_bytes(),'Actual bundled portal module differs from installed Build46: '+asset)
            insist(b'MrasimFiles.saveBytes' in z.read('assets/site/js/branch-external-ui.js') and b'unified-catalog' in z.read('assets/site/js/portal-public.js'),'Actual APK lacks unified catalog or signed native save hook')
            cfg=json.loads(z.read('assets/site/installation.json'));logo=z.read('assets/site/icons/organization.png')
            css=z.read('assets/site/css/organization-brand.css');html=z.read('assets/site/index.html')
            insist(b'organization-brand.css' in html,'Actual package HTML missing brand stylesheet')
            insist(cfg['name']==receipt['name']==expected_name and cfg['targetKind']=='ORG' and cfg['orgId']==cfg['targetId']==receipt['targetId'],'Actual unified organization scope mismatch')
            insist(p.group(1)==cfg['package']==receipt['package']=='org.mrasim.i'+cfg['orgId'] and int(p.group(2))==receipt['versionCode'],'Actual stable ORG app identity mismatch')
            insist(base64.b64decode(cfg['pin'],validate=True).hex()==exact and urlparse(cfg['endpoint']).scheme=='https' and urlparse(cfg['endpoint']).port==43790,'Exact live TLS pin or endpoint mismatch')
            palette=[cfg['brandBackground'],cfg['brandForeground'],cfg['brandSurface']]
            insist(all(re.fullmatch(r'#[0-9A-F]{6}',x) and x.encode() in css for x in palette),'Actual palette CSS/config mismatch')
            image=Image.open(BytesIO(logo)).convert('RGBA')
            insist(image.size==(512,512) and image.getpixel((0,0))[3]==0,'Actual packaged logo transparency/size mismatch')
            red,green,blue,alpha=image.getpixel((256,256))
            insist(alpha>230 and ((red>blue+80 and red>green+80) if d.name.startswith('org-a') else (blue>red+80 and blue>green+80)),'Actual APK pixels do not match selected synthetic red/blue logo')
            icon_hashes={}
            for density,size,fg in [('mdpi',48,108),('hdpi',72,162),('xhdpi',96,216),('xxhdpi',144,324),('xxxhdpi',192,432)]:
                for kind,dim in [('ic_launcher',size),('ic_foreground',fg)]:
                    names=[n for n in z.namelist() if re.fullmatch(r'res/mipmap-'+density+r'(?:-[^/]+)?/'+kind+r'\.png',n)]
                    insist(len(names)==1,'Actual density icon resource missing: '+density+'/'+kind)
                    bits=z.read(names[0]);im=Image.open(BytesIO(bits)).convert('RGBA')
                    insist(im.size==(dim,dim) and im.getpixel((0,0))[3]==0,'Actual density icon size/alpha mismatch')
                    icon_hashes[density+'/'+kind]=digest(bits)
        result={'id':d.name,'name':expected_name,'org_id':cfg['orgId'],'target_kind':cfg['targetKind'],'package_id':cfg['package'],'version_code':int(p.group(2)),'signer_sha256':certs[0].lower(),'logo_sha256':digest(logo),'brand_css_sha256':digest(css),'palette':palette,'density_icon_sha256':icon_hashes,'endpoint_leaf_sha256':exact,'apk_sha256':digest(path.read_bytes())}
        print('PASS actual native APK public identity/resources '+d.name,flush=True);results.append(result)
    if len(results)==2:
        a,u=results
        for k in ('name','org_id','target_kind','package_id','signer_sha256','logo_sha256','brand_css_sha256','palette','density_icon_sha256','endpoint_leaf_sha256'):
            insist(a[k]==u[k],'Fresh management update lost persisted '+k)
        insist(u['version_code']>a['version_code'],'Same organization update did not advance version')
    (out/'organization-apk-identities.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
    return results
