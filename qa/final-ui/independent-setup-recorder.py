"""Visible UIA-only fallback for the actual installed local branch wizard.
Used when the production WebView2 CDP endpoint is unavailable. Every local
transition is a real visible UIA control; synthetic owner input stays separate.
"""
from pathlib import Path
import json,os,re,secrets,subprocess,time
ROOT=Path(__file__).resolve().parents[2]

class NativeSetup:
    def __init__(self,r,foreground_maximize):
        self.r=r;self.helper=ROOT/'qa/final-ui/independent-setup-uia.ps1'
        foreground_maximize(r,'setup')
    def call(self,action,id=None,name=None,kind='Any',after=None,option=None,value=None,password=False,first=False,timeout=90):
        args=[str(self.r.ps),'-NoProfile','-STA','-ExecutionPolicy','Bypass','-File',str(self.helper),'-Action',action,'-InstalledHost',str(self.r.host),'-Kind',kind,'-Timeout',str(timeout)]
        if id:args+=['-AutomationId',id]
        if name:args+=['-NamePattern',name]
        if after:args+=['-AfterButton',after]
        if option:args+=['-OptionPattern',option]
        if password:args+=['-Password']
        if first:args+=['-FirstOption']
        # Password or other text enters actual visible input via stdin and
        # clipboard; no raw password in argv, console or upload.
        result=subprocess.run(args,input=value.encode('utf-8') if value is not None else b'',capture_output=True,timeout=timeout+25,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        if result.returncode!=0:raise RuntimeError('Actual visible setup UIA action rejected: '+action+' '+(id or name or kind))
        obj=json.loads(result.stdout.decode('utf-8-sig').strip())
        assert obj['action']==action and obj['visible'] is True
        methods={'click':'uia_click','fill':'uia_type','check':'uia_click','copy':'uia_key','select':'uia_select','assert':'visible_assertion','disabled':'visible_assertion'}
        self.r.action(methods[action],id or name or kind)
        return obj
    def click(self,id=None,name=None,kind='Button',timeout=90):return self.call('click',id,name,kind,timeout=timeout)
    def fill(self,id,value,name=None,password=False):return self.call('fill',id,name,'Edit',value=value,password=password)
    def check(self,id=None,name=None,kind='CheckBox'):return self.call('check',id,name,kind)
    def visible(self,id=None,name=None,kind='Any',timeout=90):return self.call('assert',id,name,kind,timeout=timeout)
    def text(self,value,timeout=90,after=None):return self.call('assert',name=re.escape(value),kind='Text',after=after,timeout=timeout)
    def disabled(self,id):return self.call('disabled',id,kind='Button')
    def select(self,id,option,first=False):return self.call('select',id,kind='ComboBox',option=option,first=first)['value']
    def copy(self,id):return self.call('copy',id,kind='Edit')['value']
    def copy_file(self,id,path,kind):
        value=self.copy(id)
        with path.open('xb') as f:f.write(value.replace('\r\n','\n').encode('utf-8'))
        return self.r.public_file(path,kind)
    def picker(self,id,path,kind):
        prefix=self.r.evidence/('native-uia-'+id+'-'+str(len(self.r.files)))
        helper=ROOT/'qa/final-ui/independent-native-picker.ps1'
        proc=subprocess.Popen([str(self.r.ps),'-NoProfile','-STA','-ExecutionPolicy','Bypass','-File',str(helper),'-Kind',kind,'-Path',str(path),'-InstalledHost',str(self.r.host),'-EvidencePrefix',str(prefix)],stdout=subprocess.PIPE,stderr=subprocess.PIPE,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        try:
            self.click(id)
            out,_=proc.communicate(timeout=65)
            if proc.returncode!=0 or b'ACTUAL_NATIVE_PICKER_CONFIRMED' not in out:raise RuntimeError('Actual visible native file dialog failed')
            self.r.action('uia_file_dialog',kind+' real foreground installed wizard')
            for suffix in ('dialog-before','dialog-typed'):
                f=Path(str(prefix)+'-'+suffix+'.png')
                if not f.is_file():raise RuntimeError('Actual native picker screenshot absent')
                self.r.current.setdefault('native_dialogs',[]).append({'path':f.relative_to(self.r.evidence).as_posix(),'sha256':__import__('hashlib').sha256(f.read_bytes()).hexdigest(),'bytes':f.stat().st_size})
        finally:
            if proc.poll() is None:proc.kill();proc.wait(timeout=10)

def journey_uia(r,p,wait_page,foreground_maximize,load_renewal):
    ui=NativeSetup(r,foreground_maximize)
    identity=r.work/'public-identity.json';rootkey=r.work/'synthetic-owner-private.key';seed=r.work/'branch.mrasimseed';badseed=r.work/'wrong.mrasimseed'
    credrequest=r.work/'credential-request.json';credential=r.work/'staff.mrasimcred';physical=r.work/'physical.mrasimbindrequest';status_file=r.work/'physical-verified.json'
    binding=r.work/'branch.mrasimbinding';bindingproof=r.work/'proof.mrasimbindproof';grant=r.work/'branch.mrasimgrant';receipt=r.work/'receipt.mrasimaccept'
    topology=r.work/'branch.mrasimtopology';lease=r.work/'branch.mrasimlease'
    org='a'*32;branch='b'*32;password='Synthetic-'+secrets.token_hex(18)+'!'
    helper=ROOT/'qa/final-ui/independent-owner-fixture.php';seedfixture=ROOT/'qa/branch-seed-windows-fixture.php';signfixture=ROOT/'qa/staged-branch-signing-fixture.php';verifyfixture=ROOT/'qa/local-acceptance-public-verify.php';leasefixture=ROOT/'qa/final-ui/independent-renewal-owner-fixture.php'
    r.events.append({'kind':'NATIVE_UIA_SETUP_FALLBACK_CDP_UNAVAILABLE','seconds':r.sec()});r.flush()
    with r.case('local:identity') as c:
        ui.click('install-next');ui.click(name='^خادم فرع مستقل
        ui.fill(None,org,name='^معرّف المؤسسة');ui.fill(None,branch,name='^معرّف الفرع')
        ui.click(name='^متابعة$');ui.click(name='^متابعة$');ui.click(name='^إعداد الهوية$',timeout=120)
        ui.visible('branch-public-identity',kind='Edit',timeout=120);ui.copy_file('branch-public-identity',identity,'visible-public-identity')
        n=json.loads(identity.read_text(encoding='utf-8'));assert n['org']==org and n['branch']==branch and set(n)=={'org','branch','node','public_key','proof'}
        assert r.owner(helper,'identity',identity)=='PUBLIC_IDENTITY_VERIFIED'
        c['visible_result']='Actual native UIA wizard public signed identity copied; no private key export'
    s=r.owner(seedfixture,'make',identity,seed,badseed,rootkey,expect_json=True);r.public_file(seed,'synthetic-owner-sealed-seed',s['seedSha256'])
    with r.case('local:seed-preview') as c:
        ui.picker('seed-choose',seed,'SeedOpen');ui.text(seed.name)
        ui.fill('seed-root-key',s['rootPublicKey']);ui.fill('seed-root-fingerprint',s['rootFingerprint']);ui.fill('seed-sha256','0'*64)
        ui.click('seed-verify');ui.text('تعذر التحقق',120);ui.disabled('seed-import')
        ui.fill('seed-sha256',s['seedSha256']);ui.click('seed-verify');ui.text(s['seedSha256'],120);ui.text(s['rootFingerprint'])
        c['visible_result']='Native visible wrong digest denial; exact seed and signer fingerprints verified'
    with r.case('local:seed-import') as c:
        ui.check('seed-confirm');ui.click('seed-import');ui.text('تم استيراد بيانات الفرع الأولية',180);ui.text(s['seedSha256'])
        c['visible_result']='Actual native UI seed import and quarantine result visible'
    with r.case('local:credential-request') as c:
        ui.fill('staged-root-key',s['rootPublicKey']);ui.click('staged-refresh');ui.text('MySQL UUID',120)
        staff=ui.select('staged-staff',r'^Synthetic worker.*[a-f0-9]{32}$');user=re.search(r'[a-f0-9]{32}$',staff).group()
        ui.check(name='Synthetic branch role',kind='CheckBox');ui.fill('staged-username','localqa');ui.click('credential-prepare')
        ui.visible('credential-request',kind='Edit',timeout=120);ui.copy_file('credential-request',credrequest,'visible-node-signed-credential-request')
        assert r.owner(helper,'credential',identity,credrequest,s['seedSha256'],user)=='PUBLIC_CREDENTIAL_REQUEST_VERIFIED'
        c['visible_result']='Selected visible imported staff and grant; exact signed public credential request copied'
    d=r.owner(signfixture,'credential',rootkey,credrequest,identity,credential);r.public_file(credential,'synthetic-owner-credential-authorization',d)
    with r.case('local:credential-stage') as c:
        ui.picker('credential-choose',credential,'StageOpen');ui.text(credential.name,after='^اختيار موافقة إعداد اعتماد الموظف$');ui.fill('credential-sha',d);ui.click('credential-inspect');ui.text(user,120,after='^معاينة التفويض الموقّع$')
        ui.fill('credential-password',password,password=True);ui.fill('credential-confirm-password',password,password=True);ui.click('credential-stage');ui.text('اعتماد محفوظ دون تفعيل الدخول',120)
        c['visible_result']='Actual local staff masked password and suspended credential outcome through native UI'
    with r.case('local:physical-request') as c:
        ui.click('physical-binding-request');ui.visible('save-binding-request',kind='Button',timeout=120);ui.picker('save-binding-request',physical,'Save');physical_sha=r.public_file(physical,'native-saved-physical-request');ui.text(physical_sha)
        status=r.owner(helper,'physical',identity,physical,s['rootFingerprint'],s['seedSha256'],physical_sha,expect_json=True)
        with status_file.open('xb') as f:f.write(json.dumps(status,separators=(',',':')).encode())
        c['visible_result']='Actual signed physical database request saved by real native dialog and verified exact SHA/signature'
    bd=r.owner(signfixture,'binding',rootkey,status_file,binding);r.public_file(binding,'synthetic-owner-binding',bd)
    with r.case('local:binding-stage') as c:
        ui.picker('binding-choose',binding,'StageOpen');ui.text(binding.name);ui.fill('binding-sha',bd);ui.check('binding-confirm');ui.click('binding-stage');ui.visible('binding-result',kind='Edit',timeout=120)
        shown=json.loads(ui.copy('binding-result'));ui.picker('save-binding-proof',bindingproof,'Save');bpd=r.public_file(bindingproof,'native-saved-dual-signed-binding-proof');assert shown['proofSha256']==bpd
        r.owner(verifyfixture,'binding',bindingproof,identity,status_file,bpd,s['rootPublicKey'])
        c['visible_result']='Actual quarantined binding stored, real native dual-signed proof saved and verified'
    g=r.owner(signfixture,'grant',rootkey,bindingproof,binding,s['seedSha256'],grant,expect_json=True);r.public_file(grant,'synthetic-owner-grant',g['sha256'])
    with r.case('local:grant-stage') as c:
        ui.picker('grant-choose',grant,'StageOpen');ui.text(grant.name);ui.fill('grant-sha',g['sha256']);ui.fill('grant-central-key',g['centralPublicKey']);ui.fill('grant-central-fingerprint',g['centralFingerprint']);ui.check('grant-confirm');ui.click('grant-stage');ui.visible('grant-result',kind='Edit',timeout=120)
        obj=json.loads(ui.copy('grant-result'));assert obj['state']=='GRANT_STAGED' and obj['write_authority'] is False and obj['replication_enabled'] is False
        c['visible_result']='Actual signed grant staged visibly without authority or replication'
    with r.case('local:acceptance') as c:
        ui.picker('acceptance-choose',credential,'StageOpen');ui.text(credential.name,after='^اختيار موافقة اعتماد الموظف الأصلية$');ui.fill('acceptance-sha',d);ui.check('acceptance-confirm');ui.click('acceptance-stage');ui.visible('save-acceptance',kind='Button',timeout=120)
        ui.picker('save-acceptance',receipt,'Save');rd=r.public_file(receipt,'native-saved-node-signed-acceptance');ui.text(rd)
        r.owner(verifyfixture,'receipt',receipt,identity,status_file,rd)
        c['visible_result']='Actual acceptance receipt saved and verified; no login/write/replication'
    l=r.owner(leasefixture,'initial',rootkey,binding,receipt,identity,g['centralPublicKey'],r.work,expect_json=True)
    r.public_file(topology,'synthetic-owner-topology',l['topologySha256']);r.public_file(lease,'synthetic-owner-lease',l['leaseSha256'])
    with r.case('local:lease-preview') as c:
        ui.fill('activation-center-key',g['centralPublicKey']);ui.fill('activation-center-fingerprint',g['centralFingerprint'])
        ui.picker('topology-choose',topology,'StageOpen');ui.text(topology.name);ui.fill('topology-sha',l['topologySha256'])
        ui.picker('lease-choose',lease,'StageOpen');ui.text(lease.name);ui.fill('lease-sha',l['leaseSha256']);ui.click('activation-preflight');ui.text(l['leaseSha256'],120,after='^التحقق من الملفين قبل تسجيل التفعيل$');ui.text(user,after='^التحقق من الملفين قبل تسجيل التفعيل$')
        c['visible_result']='Actual native topology and lease file pickers with exact reviewed fingerprint'
    with r.case('local:activate') as c:
        ui.check('activation-confirm');ui.click('activation-commit');ui.text('تفعيل محلي مسجل',120)
        c['visible_result']='Actual local activation explicitly recorded; service remains quarantined as visibly stated'
    with r.case('local:release') as c:
        ip=ui.select('release-ip',r'^(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)[0-9.]+$',first=True)
        ui.click('release-preflight');ui.text(ip,120,after='^التحقق من النشر الآمن$');ui.check('release-confirm');ui.click('release-commit');ui.text('https://'+ip+':43790/',240)
        c['visible_result']='Actual local release and worker service shown at selected private HTTPS endpoint; no actual center connection claim'
    renewal=load_renewal()
    with r.case('local:staff-login') as c:
        ui.click('release-open');time.sleep(2)
        renewal.record_staff_uia(r,password,'initial')
        c['visible_result']='Actual installed staff login via visible native UIA; Synthetic worker, branch-specific role and branch selector observed. CDP session IDs not available in this fallback.'
    renewal.record_renewal(r,p,None,rootkey,receipt,lease,l['leaseSha256'],user,password,wait_page,foreground_maximize)
    r.flush()
,kind='Text');ui.click(name='^متابعة
        ui.fill(None,org,name='^معرّف المؤسسة');ui.fill(None,branch,name='^معرّف الفرع')
        ui.click(name='^متابعة$');ui.click(name='^متابعة$');ui.click(name='^إعداد الهوية$',timeout=120)
        ui.visible('branch-public-identity',kind='Edit',timeout=120);ui.copy_file('branch-public-identity',identity,'visible-public-identity')
        n=json.loads(identity.read_text(encoding='utf-8'));assert n['org']==org and n['branch']==branch and set(n)=={'org','branch','node','public_key','proof'}
        assert r.owner(helper,'identity',identity)=='PUBLIC_IDENTITY_VERIFIED'
        c['visible_result']='Actual native UIA wizard public signed identity copied; no private key export'
    s=r.owner(seedfixture,'make',identity,seed,badseed,rootkey,expect_json=True);r.public_file(seed,'synthetic-owner-sealed-seed',s['seedSha256'])
    with r.case('local:seed-preview') as c:
        ui.picker('seed-choose',seed,'SeedOpen');ui.text(seed.name)
        ui.fill('seed-root-key',s['rootPublicKey']);ui.fill('seed-root-fingerprint',s['rootFingerprint']);ui.fill('seed-sha256','0'*64)
        ui.click('seed-verify');ui.text('تعذر التحقق',120);ui.disabled('seed-import')
        ui.fill('seed-sha256',s['seedSha256']);ui.click('seed-verify');ui.text(s['seedSha256'],120);ui.text(s['rootFingerprint'])
        c['visible_result']='Native visible wrong digest denial; exact seed and signer fingerprints verified'
    with r.case('local:seed-import') as c:
        ui.check('seed-confirm');ui.click('seed-import');ui.text('تم استيراد بيانات الفرع الأولية',180);ui.text(s['seedSha256'])
        c['visible_result']='Actual native UI seed import and quarantine result visible'
    with r.case('local:credential-request') as c:
        ui.fill('staged-root-key',s['rootPublicKey']);ui.click('staged-refresh');ui.text('MySQL UUID',120)
        staff=ui.select('staged-staff',r'^Synthetic worker.*[a-f0-9]{32}$');user=re.search(r'[a-f0-9]{32}$',staff).group()
        ui.check(name='Synthetic branch role',kind='CheckBox');ui.fill('staged-username','localqa');ui.click('credential-prepare')
        ui.visible('credential-request',kind='Edit',timeout=120);ui.copy_file('credential-request',credrequest,'visible-node-signed-credential-request')
        assert r.owner(helper,'credential',identity,credrequest,s['seedSha256'],user)=='PUBLIC_CREDENTIAL_REQUEST_VERIFIED'
        c['visible_result']='Selected visible imported staff and grant; exact signed public credential request copied'
    d=r.owner(signfixture,'credential',rootkey,credrequest,identity,credential);r.public_file(credential,'synthetic-owner-credential-authorization',d)
    with r.case('local:credential-stage') as c:
        ui.picker('credential-choose',credential,'StageOpen');ui.text(credential.name,after='^اختيار موافقة إعداد اعتماد الموظف$');ui.fill('credential-sha',d);ui.click('credential-inspect');ui.text(user,120,after='^معاينة التفويض الموقّع$')
        ui.fill('credential-password',password,password=True);ui.fill('credential-confirm-password',password,password=True);ui.click('credential-stage');ui.text('اعتماد محفوظ دون تفعيل الدخول',120)
        c['visible_result']='Actual local staff masked password and suspended credential outcome through native UI'
    with r.case('local:physical-request') as c:
        ui.click('physical-binding-request');ui.visible('save-binding-request',kind='Button',timeout=120);ui.picker('save-binding-request',physical,'Save');physical_sha=r.public_file(physical,'native-saved-physical-request');ui.text(physical_sha)
        status=r.owner(helper,'physical',identity,physical,s['rootFingerprint'],s['seedSha256'],physical_sha,expect_json=True)
        with status_file.open('xb') as f:f.write(json.dumps(status,separators=(',',':')).encode())
        c['visible_result']='Actual signed physical database request saved by real native dialog and verified exact SHA/signature'
    bd=r.owner(signfixture,'binding',rootkey,status_file,binding);r.public_file(binding,'synthetic-owner-binding',bd)
    with r.case('local:binding-stage') as c:
        ui.picker('binding-choose',binding,'StageOpen');ui.text(binding.name);ui.fill('binding-sha',bd);ui.check('binding-confirm');ui.click('binding-stage');ui.visible('binding-result',kind='Edit',timeout=120)
        shown=json.loads(ui.copy('binding-result'));ui.picker('save-binding-proof',bindingproof,'Save');bpd=r.public_file(bindingproof,'native-saved-dual-signed-binding-proof');assert shown['proofSha256']==bpd
        r.owner(verifyfixture,'binding',bindingproof,identity,status_file,bpd,s['rootPublicKey'])
        c['visible_result']='Actual quarantined binding stored, real native dual-signed proof saved and verified'
    g=r.owner(signfixture,'grant',rootkey,bindingproof,binding,s['seedSha256'],grant,expect_json=True);r.public_file(grant,'synthetic-owner-grant',g['sha256'])
    with r.case('local:grant-stage') as c:
        ui.picker('grant-choose',grant,'StageOpen');ui.text(grant.name);ui.fill('grant-sha',g['sha256']);ui.fill('grant-central-key',g['centralPublicKey']);ui.fill('grant-central-fingerprint',g['centralFingerprint']);ui.check('grant-confirm');ui.click('grant-stage');ui.visible('grant-result',kind='Edit',timeout=120)
        obj=json.loads(ui.copy('grant-result'));assert obj['state']=='GRANT_STAGED' and obj['write_authority'] is False and obj['replication_enabled'] is False
        c['visible_result']='Actual signed grant staged visibly without authority or replication'
    with r.case('local:acceptance') as c:
        ui.picker('acceptance-choose',credential,'StageOpen');ui.text(credential.name,after='^اختيار موافقة اعتماد الموظف الأصلية$');ui.fill('acceptance-sha',d);ui.check('acceptance-confirm');ui.click('acceptance-stage');ui.visible('save-acceptance',kind='Button',timeout=120)
        ui.picker('save-acceptance',receipt,'Save');rd=r.public_file(receipt,'native-saved-node-signed-acceptance');ui.text(rd)
        r.owner(verifyfixture,'receipt',receipt,identity,status_file,rd)
        c['visible_result']='Actual acceptance receipt saved and verified; no login/write/replication'
    l=r.owner(leasefixture,'initial',rootkey,binding,receipt,identity,g['centralPublicKey'],r.work,expect_json=True)
    r.public_file(topology,'synthetic-owner-topology',l['topologySha256']);r.public_file(lease,'synthetic-owner-lease',l['leaseSha256'])
    with r.case('local:lease-preview') as c:
        ui.fill('activation-center-key',g['centralPublicKey']);ui.fill('activation-center-fingerprint',g['centralFingerprint'])
        ui.picker('topology-choose',topology,'StageOpen');ui.text(topology.name);ui.fill('topology-sha',l['topologySha256'])
        ui.picker('lease-choose',lease,'StageOpen');ui.text(lease.name);ui.fill('lease-sha',l['leaseSha256']);ui.click('activation-preflight');ui.text(l['leaseSha256'],120,after='^التحقق من الملفين قبل تسجيل التفعيل$');ui.text(user,after='^التحقق من الملفين قبل تسجيل التفعيل$')
        c['visible_result']='Actual native topology and lease file pickers with exact reviewed fingerprint'
    with r.case('local:activate') as c:
        ui.check('activation-confirm');ui.click('activation-commit');ui.text('تفعيل محلي مسجل',120)
        c['visible_result']='Actual local activation explicitly recorded; service remains quarantined as visibly stated'
    with r.case('local:release') as c:
        ip=ui.select('release-ip',r'^(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)[0-9.]+$',first=True)
        ui.click('release-preflight');ui.text(ip,120,after='^التحقق من النشر الآمن$');ui.check('release-confirm');ui.click('release-commit');ui.text('https://'+ip+':43790/',240)
        c['visible_result']='Actual local release and worker service shown at selected private HTTPS endpoint; no actual center connection claim'
    renewal=load_renewal()
    with r.case('local:staff-login') as c:
        ui.click('release-open');time.sleep(2)
        renewal.record_staff_uia(r,password,'initial')
        c['visible_result']='Actual installed staff login via visible native UIA; Synthetic worker, branch-specific role and branch selector observed. CDP session IDs not available in this fallback.'
    renewal.record_renewal(r,p,None,rootkey,receipt,lease,l['leaseSha256'],user,password,wait_page,foreground_maximize)
    r.flush()
);ui.visible('title',name='^معرّفات الربط
        ui.fill(None,org,name='^معرّف المؤسسة');ui.fill(None,branch,name='^معرّف الفرع')
        ui.click(name='^متابعة$');ui.click(name='^متابعة$');ui.click(name='^إعداد الهوية$',timeout=120)
        ui.visible('branch-public-identity',kind='Edit',timeout=120);ui.copy_file('branch-public-identity',identity,'visible-public-identity')
        n=json.loads(identity.read_text(encoding='utf-8'));assert n['org']==org and n['branch']==branch and set(n)=={'org','branch','node','public_key','proof'}
        assert r.owner(helper,'identity',identity)=='PUBLIC_IDENTITY_VERIFIED'
        c['visible_result']='Actual native UIA wizard public signed identity copied; no private key export'
    s=r.owner(seedfixture,'make',identity,seed,badseed,rootkey,expect_json=True);r.public_file(seed,'synthetic-owner-sealed-seed',s['seedSha256'])
    with r.case('local:seed-preview') as c:
        ui.picker('seed-choose',seed,'SeedOpen');ui.text(seed.name)
        ui.fill('seed-root-key',s['rootPublicKey']);ui.fill('seed-root-fingerprint',s['rootFingerprint']);ui.fill('seed-sha256','0'*64)
        ui.click('seed-verify');ui.text('تعذر التحقق',120);ui.disabled('seed-import')
        ui.fill('seed-sha256',s['seedSha256']);ui.click('seed-verify');ui.text(s['seedSha256'],120);ui.text(s['rootFingerprint'])
        c['visible_result']='Native visible wrong digest denial; exact seed and signer fingerprints verified'
    with r.case('local:seed-import') as c:
        ui.check('seed-confirm');ui.click('seed-import');ui.text('تم استيراد بيانات الفرع الأولية',180);ui.text(s['seedSha256'])
        c['visible_result']='Actual native UI seed import and quarantine result visible'
    with r.case('local:credential-request') as c:
        ui.fill('staged-root-key',s['rootPublicKey']);ui.click('staged-refresh');ui.text('MySQL UUID',120)
        staff=ui.select('staged-staff',r'^Synthetic worker.*[a-f0-9]{32}$');user=re.search(r'[a-f0-9]{32}$',staff).group()
        ui.check(name='Synthetic branch role',kind='CheckBox');ui.fill('staged-username','localqa');ui.click('credential-prepare')
        ui.visible('credential-request',kind='Edit',timeout=120);ui.copy_file('credential-request',credrequest,'visible-node-signed-credential-request')
        assert r.owner(helper,'credential',identity,credrequest,s['seedSha256'],user)=='PUBLIC_CREDENTIAL_REQUEST_VERIFIED'
        c['visible_result']='Selected visible imported staff and grant; exact signed public credential request copied'
    d=r.owner(signfixture,'credential',rootkey,credrequest,identity,credential);r.public_file(credential,'synthetic-owner-credential-authorization',d)
    with r.case('local:credential-stage') as c:
        ui.picker('credential-choose',credential,'StageOpen');ui.text(credential.name,after='^اختيار موافقة إعداد اعتماد الموظف$');ui.fill('credential-sha',d);ui.click('credential-inspect');ui.text(user,120,after='^معاينة التفويض الموقّع$')
        ui.fill('credential-password',password,password=True);ui.fill('credential-confirm-password',password,password=True);ui.click('credential-stage');ui.text('اعتماد محفوظ دون تفعيل الدخول',120)
        c['visible_result']='Actual local staff masked password and suspended credential outcome through native UI'
    with r.case('local:physical-request') as c:
        ui.click('physical-binding-request');ui.visible('save-binding-request',kind='Button',timeout=120);ui.picker('save-binding-request',physical,'Save');physical_sha=r.public_file(physical,'native-saved-physical-request');ui.text(physical_sha)
        status=r.owner(helper,'physical',identity,physical,s['rootFingerprint'],s['seedSha256'],physical_sha,expect_json=True)
        with status_file.open('xb') as f:f.write(json.dumps(status,separators=(',',':')).encode())
        c['visible_result']='Actual signed physical database request saved by real native dialog and verified exact SHA/signature'
    bd=r.owner(signfixture,'binding',rootkey,status_file,binding);r.public_file(binding,'synthetic-owner-binding',bd)
    with r.case('local:binding-stage') as c:
        ui.picker('binding-choose',binding,'StageOpen');ui.text(binding.name);ui.fill('binding-sha',bd);ui.check('binding-confirm');ui.click('binding-stage');ui.visible('binding-result',kind='Edit',timeout=120)
        shown=json.loads(ui.copy('binding-result'));ui.picker('save-binding-proof',bindingproof,'Save');bpd=r.public_file(bindingproof,'native-saved-dual-signed-binding-proof');assert shown['proofSha256']==bpd
        r.owner(verifyfixture,'binding',bindingproof,identity,status_file,bpd,s['rootPublicKey'])
        c['visible_result']='Actual quarantined binding stored, real native dual-signed proof saved and verified'
    g=r.owner(signfixture,'grant',rootkey,bindingproof,binding,s['seedSha256'],grant,expect_json=True);r.public_file(grant,'synthetic-owner-grant',g['sha256'])
    with r.case('local:grant-stage') as c:
        ui.picker('grant-choose',grant,'StageOpen');ui.text(grant.name);ui.fill('grant-sha',g['sha256']);ui.fill('grant-central-key',g['centralPublicKey']);ui.fill('grant-central-fingerprint',g['centralFingerprint']);ui.check('grant-confirm');ui.click('grant-stage');ui.visible('grant-result',kind='Edit',timeout=120)
        obj=json.loads(ui.copy('grant-result'));assert obj['state']=='GRANT_STAGED' and obj['write_authority'] is False and obj['replication_enabled'] is False
        c['visible_result']='Actual signed grant staged visibly without authority or replication'
    with r.case('local:acceptance') as c:
        ui.picker('acceptance-choose',credential,'StageOpen');ui.text(credential.name,after='^اختيار موافقة اعتماد الموظف الأصلية$');ui.fill('acceptance-sha',d);ui.check('acceptance-confirm');ui.click('acceptance-stage');ui.visible('save-acceptance',kind='Button',timeout=120)
        ui.picker('save-acceptance',receipt,'Save');rd=r.public_file(receipt,'native-saved-node-signed-acceptance');ui.text(rd)
        r.owner(verifyfixture,'receipt',receipt,identity,status_file,rd)
        c['visible_result']='Actual acceptance receipt saved and verified; no login/write/replication'
    l=r.owner(leasefixture,'initial',rootkey,binding,receipt,identity,g['centralPublicKey'],r.work,expect_json=True)
    r.public_file(topology,'synthetic-owner-topology',l['topologySha256']);r.public_file(lease,'synthetic-owner-lease',l['leaseSha256'])
    with r.case('local:lease-preview') as c:
        ui.fill('activation-center-key',g['centralPublicKey']);ui.fill('activation-center-fingerprint',g['centralFingerprint'])
        ui.picker('topology-choose',topology,'StageOpen');ui.text(topology.name);ui.fill('topology-sha',l['topologySha256'])
        ui.picker('lease-choose',lease,'StageOpen');ui.text(lease.name);ui.fill('lease-sha',l['leaseSha256']);ui.click('activation-preflight');ui.text(l['leaseSha256'],120,after='^التحقق من الملفين قبل تسجيل التفعيل$');ui.text(user,after='^التحقق من الملفين قبل تسجيل التفعيل$')
        c['visible_result']='Actual native topology and lease file pickers with exact reviewed fingerprint'
    with r.case('local:activate') as c:
        ui.check('activation-confirm');ui.click('activation-commit');ui.text('تفعيل محلي مسجل',120)
        c['visible_result']='Actual local activation explicitly recorded; service remains quarantined as visibly stated'
    with r.case('local:release') as c:
        ip=ui.select('release-ip',r'^(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)[0-9.]+$',first=True)
        ui.click('release-preflight');ui.text(ip,120,after='^التحقق من النشر الآمن$');ui.check('release-confirm');ui.click('release-commit');ui.text('https://'+ip+':43790/',240)
        c['visible_result']='Actual local release and worker service shown at selected private HTTPS endpoint; no actual center connection claim'
    renewal=load_renewal()
    with r.case('local:staff-login') as c:
        ui.click('release-open');time.sleep(2)
        renewal.record_staff_uia(r,password,'initial')
        c['visible_result']='Actual installed staff login via visible native UIA; Synthetic worker, branch-specific role and branch selector observed. CDP session IDs not available in this fallback.'
    renewal.record_renewal(r,p,None,rootkey,receipt,lease,l['leaseSha256'],user,password,wait_page,foreground_maximize)
    r.flush()
,kind='Text')
        ui.fill(None,org,name='^معرّف المؤسسة');ui.fill(None,branch,name='^معرّف الفرع')
        ui.click(name='^متابعة$');ui.click(name='^متابعة$');ui.click(name='^إعداد الهوية$',timeout=120)
        ui.visible('branch-public-identity',kind='Edit',timeout=120);ui.copy_file('branch-public-identity',identity,'visible-public-identity')
        n=json.loads(identity.read_text(encoding='utf-8'));assert n['org']==org and n['branch']==branch and set(n)=={'org','branch','node','public_key','proof'}
        assert r.owner(helper,'identity',identity)=='PUBLIC_IDENTITY_VERIFIED'
        c['visible_result']='Actual native UIA wizard public signed identity copied; no private key export'
    s=r.owner(seedfixture,'make',identity,seed,badseed,rootkey,expect_json=True);r.public_file(seed,'synthetic-owner-sealed-seed',s['seedSha256'])
    with r.case('local:seed-preview') as c:
        ui.picker('seed-choose',seed,'SeedOpen');ui.text(seed.name)
        ui.fill('seed-root-key',s['rootPublicKey']);ui.fill('seed-root-fingerprint',s['rootFingerprint']);ui.fill('seed-sha256','0'*64)
        ui.click('seed-verify');ui.text('تعذر التحقق',120);ui.disabled('seed-import')
        ui.fill('seed-sha256',s['seedSha256']);ui.click('seed-verify');ui.text(s['seedSha256'],120);ui.text(s['rootFingerprint'])
        c['visible_result']='Native visible wrong digest denial; exact seed and signer fingerprints verified'
    with r.case('local:seed-import') as c:
        ui.check('seed-confirm');ui.click('seed-import');ui.text('تم استيراد بيانات الفرع الأولية',180);ui.text(s['seedSha256'])
        c['visible_result']='Actual native UI seed import and quarantine result visible'
    with r.case('local:credential-request') as c:
        ui.fill('staged-root-key',s['rootPublicKey']);ui.click('staged-refresh');ui.text('MySQL UUID',120)
        staff=ui.select('staged-staff',r'^Synthetic worker.*[a-f0-9]{32}$');user=re.search(r'[a-f0-9]{32}$',staff).group()
        ui.check(name='Synthetic branch role',kind='CheckBox');ui.fill('staged-username','localqa');ui.click('credential-prepare')
        ui.visible('credential-request',kind='Edit',timeout=120);ui.copy_file('credential-request',credrequest,'visible-node-signed-credential-request')
        assert r.owner(helper,'credential',identity,credrequest,s['seedSha256'],user)=='PUBLIC_CREDENTIAL_REQUEST_VERIFIED'
        c['visible_result']='Selected visible imported staff and grant; exact signed public credential request copied'
    d=r.owner(signfixture,'credential',rootkey,credrequest,identity,credential);r.public_file(credential,'synthetic-owner-credential-authorization',d)
    with r.case('local:credential-stage') as c:
        ui.picker('credential-choose',credential,'StageOpen');ui.text(credential.name,after='^اختيار موافقة إعداد اعتماد الموظف$');ui.fill('credential-sha',d);ui.click('credential-inspect');ui.text(user,120,after='^معاينة التفويض الموقّع$')
        ui.fill('credential-password',password,password=True);ui.fill('credential-confirm-password',password,password=True);ui.click('credential-stage');ui.text('اعتماد محفوظ دون تفعيل الدخول',120)
        c['visible_result']='Actual local staff masked password and suspended credential outcome through native UI'
    with r.case('local:physical-request') as c:
        ui.click('physical-binding-request');ui.visible('save-binding-request',kind='Button',timeout=120);ui.picker('save-binding-request',physical,'Save');physical_sha=r.public_file(physical,'native-saved-physical-request');ui.text(physical_sha)
        status=r.owner(helper,'physical',identity,physical,s['rootFingerprint'],s['seedSha256'],physical_sha,expect_json=True)
        with status_file.open('xb') as f:f.write(json.dumps(status,separators=(',',':')).encode())
        c['visible_result']='Actual signed physical database request saved by real native dialog and verified exact SHA/signature'
    bd=r.owner(signfixture,'binding',rootkey,status_file,binding);r.public_file(binding,'synthetic-owner-binding',bd)
    with r.case('local:binding-stage') as c:
        ui.picker('binding-choose',binding,'StageOpen');ui.text(binding.name);ui.fill('binding-sha',bd);ui.check('binding-confirm');ui.click('binding-stage');ui.visible('binding-result',kind='Edit',timeout=120)
        shown=json.loads(ui.copy('binding-result'));ui.picker('save-binding-proof',bindingproof,'Save');bpd=r.public_file(bindingproof,'native-saved-dual-signed-binding-proof');assert shown['proofSha256']==bpd
        r.owner(verifyfixture,'binding',bindingproof,identity,status_file,bpd,s['rootPublicKey'])
        c['visible_result']='Actual quarantined binding stored, real native dual-signed proof saved and verified'
    g=r.owner(signfixture,'grant',rootkey,bindingproof,binding,s['seedSha256'],grant,expect_json=True);r.public_file(grant,'synthetic-owner-grant',g['sha256'])
    with r.case('local:grant-stage') as c:
        ui.picker('grant-choose',grant,'StageOpen');ui.text(grant.name);ui.fill('grant-sha',g['sha256']);ui.fill('grant-central-key',g['centralPublicKey']);ui.fill('grant-central-fingerprint',g['centralFingerprint']);ui.check('grant-confirm');ui.click('grant-stage');ui.visible('grant-result',kind='Edit',timeout=120)
        obj=json.loads(ui.copy('grant-result'));assert obj['state']=='GRANT_STAGED' and obj['write_authority'] is False and obj['replication_enabled'] is False
        c['visible_result']='Actual signed grant staged visibly without authority or replication'
    with r.case('local:acceptance') as c:
        ui.picker('acceptance-choose',credential,'StageOpen');ui.text(credential.name,after='^اختيار موافقة اعتماد الموظف الأصلية$');ui.fill('acceptance-sha',d);ui.check('acceptance-confirm');ui.click('acceptance-stage');ui.visible('save-acceptance',kind='Button',timeout=120)
        ui.picker('save-acceptance',receipt,'Save');rd=r.public_file(receipt,'native-saved-node-signed-acceptance');ui.text(rd)
        r.owner(verifyfixture,'receipt',receipt,identity,status_file,rd)
        c['visible_result']='Actual acceptance receipt saved and verified; no login/write/replication'
    l=r.owner(leasefixture,'initial',rootkey,binding,receipt,identity,g['centralPublicKey'],r.work,expect_json=True)
    r.public_file(topology,'synthetic-owner-topology',l['topologySha256']);r.public_file(lease,'synthetic-owner-lease',l['leaseSha256'])
    with r.case('local:lease-preview') as c:
        ui.fill('activation-center-key',g['centralPublicKey']);ui.fill('activation-center-fingerprint',g['centralFingerprint'])
        ui.picker('topology-choose',topology,'StageOpen');ui.text(topology.name);ui.fill('topology-sha',l['topologySha256'])
        ui.picker('lease-choose',lease,'StageOpen');ui.text(lease.name);ui.fill('lease-sha',l['leaseSha256']);ui.click('activation-preflight');ui.text(l['leaseSha256'],120,after='^التحقق من الملفين قبل تسجيل التفعيل$');ui.text(user,after='^التحقق من الملفين قبل تسجيل التفعيل$')
        c['visible_result']='Actual native topology and lease file pickers with exact reviewed fingerprint'
    with r.case('local:activate') as c:
        ui.check('activation-confirm');ui.click('activation-commit');ui.text('تفعيل محلي مسجل',120)
        c['visible_result']='Actual local activation explicitly recorded; service remains quarantined as visibly stated'
    with r.case('local:release') as c:
        ip=ui.select('release-ip',r'^(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)[0-9.]+$',first=True)
        ui.click('release-preflight');ui.text(ip,120,after='^التحقق من النشر الآمن$');ui.check('release-confirm');ui.click('release-commit');ui.text('https://'+ip+':43790/',240)
        c['visible_result']='Actual local release and worker service shown at selected private HTTPS endpoint; no actual center connection claim'
    renewal=load_renewal()
    with r.case('local:staff-login') as c:
        ui.click('release-open');time.sleep(2)
        renewal.record_staff_uia(r,password,'initial')
        c['visible_result']='Actual installed staff login via visible native UIA; Synthetic worker, branch-specific role and branch selector observed. CDP session IDs not available in this fallback.'
    renewal.record_renewal(r,p,None,rootkey,receipt,lease,l['leaseSha256'],user,password,wait_page,foreground_maximize)
    r.flush()
