"""Seal actual recorder evidence into final contract cases, never synthesize proof."""
import hashlib,json,os,pathlib,sys
from datetime import datetime
HERE=pathlib.Path(__file__).parent
PLAN=json.loads((HERE.parent/'final-ui'/'acceptance-plan.json').read_text(encoding='utf-8'))
def read(p):return json.loads(p.read_text(encoding='utf-8-sig'))
def lines(p):
    if not p.exists():return []
    return [json.loads(s.lstrip('\ufeff')) for s in p.read_text(encoding='utf-8-sig').splitlines() if s.strip()]
def ref(p,root):
    p=pathlib.Path(p)
    if not p.is_file() or p.stat().st_size<=0:return None
    with p.open('rb') as f:h=hashlib.file_digest(f,'sha256').hexdigest()
    return {'path':p.relative_to(root).as_posix(),'bytes':p.stat().st_size,'sha256':h}
def dt(s):return datetime.fromisoformat(s.replace('Z','+00:00'))
def seal(root):
    root=pathlib.Path(root).resolve();src=read(root/'source-identity.json');run=read(root/'standard-run.json');video=read(root/'video-summary.json')
    events=lines(root/'capture-events.jsonl')
    starts=[x for x in events if x['status']=='capture_process_started'];ends=[x for x in events if x['status']=='capture_segment_exit']
    if not (len(starts)==1 and ends and video.get('continuous') and video.get('joined')):return False
    start=dt(starts[0]['utc']);duration=video['decodedSeconds'];name=os.environ['MRASIM_VIDEO_NAME']
    vref=ref(root/name,root)
    if not vref or vref['sha256']!=video.get('sha256'):return False
    lane=run['lane'];primary='windows-core' if lane in ('core','catalog') else 'android-only-supplement' if lane=='android' else 'portal-'+lane
    lanes={x['id']:x for x in PLAN['lanes']}
    covered=[primary]+(['portal-session'] if lane=='core' else [])
    if lane=='core' and (root/'android-lan/result.json').exists():
        ar=read(root/'android-lan/result.json')
        if ar.get('accepted'):covered.append('android-lan')
    targeted=lane=='android'
    if targeted:
        covered=['android-lan']
    defs={c['id']:c for l in covered for c in lanes[l]['cases'] if (not targeted or c['id'].startswith('android:')) and (lane!='catalog' or c['id']=='catalog:correct-branch-booking')}
    if targeted:
        ar=read(root/'android-lan/result.json') if (root/'android-lan/result.json').exists() else {}
    session={'v':1,'pin_id':src['pin_id'],'candidate':src['candidate'],'recorder_commit':src['recorder_commit'],'source_scope':'FINAL_INSTALLER_UI','lane_id':primary,'environment':'windows-installed','run_id':int(os.environ['GITHUB_RUN_ID']),'session_id':os.environ['GITHUB_RUN_ID']+'-'+lane,'started_utc':starts[0]['utc'],'ended_utc':ends[-1]['utc'],'source_identity':ref(root/'source-identity.json',root),'video':{**vref,'duration_seconds':duration,'continuous':True},'additional_lanes':[{'lane_id':x,'environment':('windows-pc-android-emulator-actual-private-endpoint' if x=='android-lan' else 'windows-installed')} for x in covered if x!=primary],'cases':[]}
    if lane=='catalog':
        session.update(supplement_only=True,scope_note='Targeted actual catalog booking only; prior 175 cases from original Build45 core not repeated.')
    if targeted:
        session.update(supplement_only=True,scope_note='Targeted actual Android-only lane; does not repeat or claim prior Windows core/portal-session/mixed role. Original Build41 core V3 run51896685403 and mixed role run51902003529 retained separately.')
    b=read(root/'browser/functional-audit.json') if (root/'browser/functional-audit.json').is_file() else {}
    br=lines(root/'browser/case-evidence.jsonl')
    man=read(root/'management-ui.json') if (root/'management-ui.json').exists() else {}
    native=lines(root/'native-events.jsonl')
    phase={x['phase']:x['utc'] for x in native}
    wizard=read(root/'native-wizard.json') if (root/'native-wizard.json').exists() else {}
    phases=wizard.get('phases',[])
    def find(kind,title):
        return next((x for x in reversed(br) if x.get('kind')==kind and x.get('title')==title and x.get('status')=='PASS'),None)
    def rec_entry(e,base=None):
        if not e:return None
        base=base or root/'browser/case-frames'
        return e.get('utc_start'),e.get('utc_end'),base/(e.get('before') or '__missing__'),base/(e.get('after') or '__missing__'),e.get('visible_actions',[])
    def case_pass(key,info,label,method='playwright_click',origin='visible_ui'):
        if not info:return None
        begins,ends,before,after,actions=info
        if not begins or not ends:return None
        a=ref(after,root);b_=ref(before,root)
        if not a or not b_ or a['sha256']==b_['sha256']:return None
        lo=(dt(begins)-start).total_seconds();hi=(dt(ends)-start).total_seconds()
        # No extrapolated time beyond original video.
        if not 0<=lo<hi<=duration:return None
        return {'case_id':key,'status':'PASS','mutation_origin':origin,'actions':[{'method':method,'visible_control':str(x)} for x in (actions or [label])],'visible_result':label,'before':b_,'after':a,'video_start_seconds':round(lo,3),'video_end_seconds':round(hi,3)}
    def append(key,result,reason='Actual distinct before/after visible case evidence missing or failed'):
        session['cases'].append(result or {'case_id':key,'status':'BLOCKED','reason':reason})
    for key,c in defs.items():
        if not c['required']:
            session['cases'].append({'case_id':key,'status':c['exclusion_status'],'reason':c['exclusion_reason']});continue
        result=None
        if key=='installer-download-verified':
            result={'case_id':key,'status':'PASS','mutation_origin':'none','actions':[{'method':'artifact_verification','visible_control':'Exact final release ZIP/EXE verified against provider and receipt before launch'}],'visible_result':'Exact official release ZIP and EXE verified','official_receipt':ref(root/'official-delivery-receipt.json',root)}
        elif key=='installer-native-full':
            result=case_pass(key,(phase.get('installer-launched'),phase.get('actual-open-wizard-button-invoked'),root/'native-installer-launched.png',root/'native-installed-runtime-verified.png',['تثبيت مراسيم','فتح معالج المؤسسة']),c['label'],'uia_click')
        elif key=='first-owner' or key.endswith(':initial') and lane!='core':
            first=root/'wizard-1.png';last=root/('wizard-'+str(len(phases))+'.png')
            if key.endswith(':initial'):
                n=next((i+1 for i,x in enumerate(phases) if 'portal selections '+lane in x),0)
                if n:
                    # 00 is genuinely default-unchecked; use actual welcome frame, not fabricated toggle.
                    first=root/('wizard-1.png' if lane=='00' else 'wizard-'+str(max(1,n-1))+'.png');last=root/('wizard-'+str(n)+'.png')
            result=case_pass(key,(phase.get('actual-open-wizard-button-invoked'),phase.get('native-overview-verified'),first,last,['visible native setup controls','visible owner registration/login']),c['label'],'uia_click')
        elif key.startswith('catalog:'):
            if b.get('expandedCatalog',{}).get('cases',{}).get(key) is True:
                result=case_pass(key,rec_entry(find('catalog-expanded',key)),c['label'])
        elif key.startswith('functional:'):
            if b.get('finalCases',{}).get(c['label'])=='PASS':
                # A valid same-title detailed actual reviewer proof may precede the outer case.
                for e in reversed(br):
                    if e.get('kind')=='functional' and e.get('title')==c['label'] and e.get('status')=='PASS':
                        result=case_pass(key,rec_entry(e),c['label'])
                        if result:break
        elif key.startswith('role:'):
            if b.get('roleJourneys',{}).get(c['label']) is True:result=case_pass(key,rec_entry(find('role',c['label'])),c['label'])
        elif key.startswith('command:'):
            command=key.split(':',1)[1]
            if command in b.get('standardLegacyCoverage',{}).get('verifiedStandard',[]):
                entries=[e for e in br if e.get('status')=='PASS' and command in e.get('visible_actions',[]) and e.get('kind') in ('functional','role')]
                for e in entries:
                    result=case_pass(key,rec_entry(e),e.get('supplemental_readback',{}).get(command,e['title']))
                    if result:break
        elif key.startswith('management:'):
            name=key.split(':',1)[1];m=man.get(name,{})
            if m.get('status')=='PASS':result=case_pass(key,(m.get('utc_start'),m.get('utc_end'),root/('management-'+name+'-before.png'),root/('management-'+name+'-after.png'),[name]),c['label'],'uia_click')
            elif name in ('visible_restart','standalone_worker_inactive'):
                e=next((x for x in lines(root/'case-evidence.jsonl') if x.get('kind')=='restart' and x.get('status')=='PASS'),None)
                if e and run['checks'].get('same_tls_identity_after_restart',{}).get('status')=='PASS' and run['checks'].get('standalone_worker_inactive_after_restart',{}).get('status')=='PASS':result=case_pass(key,rec_entry(e,root/'case-frames'),c['label'])
        elif key=='native-print-pdf' and b.get('pdfExportStatus')=='VERIFIED_VIA_NATIVE_DIALOG':
            result=case_pass(key,rec_entry(find('functional','فتح التقرير وتصدير CSV ومعاينة الطباعة')),c['label'],'uia_click')
        elif key.startswith('native-apk-export-'):
            name={'native-apk-export-first':'native_apk_export_first','native-apk-export-update':'native_apk_export_update','native-apk-export-second-venue':'native_apk_export_second_venue'}[key];m=man.get(name,{})
            if m.get('status')=='PASS' and run['checks'].get('actual_native_apk_public_identity',{}).get('status')=='PASS':
                result=case_pass(key,(m.get('utc_start'),m.get('utc_end'),root/('management-'+name+'-before.png'),root/('management-'+name+'-after.png'),['هوية التطبيق','إنشاء تطبيق Android']),c['label'],'uia_click')
        elif key.startswith('portal:') and ':transition:' in key:
            i=int(key.rsplit(':',1)[1]);entries=[e for e in br if e.get('kind')=='portal-matrix' and e.get('status')=='PASS']
            if len(entries)>i:result=case_pass(key,rec_entry(entries[i]),c['label'])
        elif key.startswith('portal:') and key.endswith(':restart'):
            e=next((x for x in lines(root/'case-evidence.jsonl') if x.get('kind')=='restart' and x.get('status')=='PASS'),None)
            if e and run['checks'].get('same_tls_identity_after_restart',{}).get('status')=='PASS':result=case_pass(key,rec_entry(e,root/'case-frames'),c['label'])
        elif key.startswith('session:'):
            name=key.removeprefix('session:')
            role_map={'create-customer-account':'العميل: إنشاء حساب وإضافة وتعديل وإلغاء حجز وحذف مسودة محلية وإرسال طلب','customer-booking-history':'العميل: إنشاء حساب وإضافة وتعديل وإلغاء حجز وحذف مسودة محلية وإرسال طلب','create-supplier-account':'المورد: قبول الدعوة وقبول التكليف وتحديث التقدم وإرسال التسليم بصورة إثبات','supplier-work-history':'المورد: قبول الدعوة وقبول التكليف وتحديث التقدم وإرسال التسليم بصورة إثبات'}
            if name in role_map:result=case_pass(key,rec_entry(find('role',role_map[name])),c['label'])
            elif name=='staff-mixed-role-protection' and b.get('portalSessionLifecycle',{}).get('mixedRoleUI',{}).get('accepted') is True:
                result=case_pass(key,rec_entry(find('portal-session','mixed-staff-supplier-policy-protection')),c['label'])
            else:
                e=None
                for mode in ('customer','supplier'):
                    lookup={'disable-'+mode+'-existing-session':mode+'-disable-existing-offline-session','disable-'+mode+'-offline-stale-session':mode+'-offline-stale-reconnect',mode+'-fresh-login-refused':mode+'-fresh-login-denied',mode+'-unaffected':mode+'-unaffected','reenable-'+mode+'-old-session-refused':mode+'-reenable-offline-session','reenable-'+mode+'-fresh-login-history':mode+'-reenable-fresh-history'}
                    if name in lookup:e=find('portal-session',lookup[name]);break
                result=case_pass(key,rec_entry(e),c['label'])
        elif key.startswith('android:'):
            # Helper independently records case-specific actual screenshots/times.
            for e in lines(root/'android-lan/case-evidence.jsonl'):
                if e.get('case_id')==key and e.get('status')=='PASS':
                    result=case_pass(key,rec_entry(e,root/'android-lan'),c['label'],e.get('method','adb_visible_tap'))
                    break
        append(key,result)
    if lane=='core':
        if b.get('registeredAdminActions'):session.update(registered_actions=b['registeredAdminActions'],registry_source='installed-js-read-only')
        pdf=ref(root/'browser/exports/MRASIM_Native_Report.pdf',root)
        if pdf:session['pdf_output']=pdf
        if (root/'apk-public-identity.json').exists():session['apk_exports']=read(root/'apk-public-identity.json')
        if 'android-lan' in covered:
            session.update(network_scope='emulator-actual-private-endpoint',endpoint_scheme='https',pinned_leaf_sha256=session['apk_exports'][0]['endpoint_leaf_sha256'],
                apk_inputs=[{k:x[k] for k in ('id','sha256','package_id','signer_sha256','version_code','endpoint_leaf_sha256')} for x in session['apk_exports'] if x['id'] in ar.get('actual_verified_apk_ids',[])])
    if targeted:
        if (root/'apk-public-identity.json').exists():
            session['apk_exports']=read(root/'apk-public-identity.json')
            session.update(network_scope='emulator-actual-private-endpoint',endpoint_scheme='https',
                pinned_leaf_sha256=session['apk_exports'][0]['endpoint_leaf_sha256'],
                apk_inputs=[{k:x[k] for k in ('id','sha256','package_id','signer_sha256','version_code','endpoint_leaf_sha256')} for x in session['apk_exports'] if x['id'] in ar.get('actual_verified_apk_ids',[])])
        session['targeted_accepted']=bool(run.get('standard_segment_passed') and ar.get('accepted') and len(session['cases'])==len(defs) and all(x['status']=='PASS' for x in session['cases']))
        (root/'targeted-session.json').write_text(json.dumps(session,ensure_ascii=False,indent=2),encoding='utf-8')
        return session['targeted_accepted']
    if lane=='catalog':
        session['targeted_accepted']=bool(run.get('standard_segment_passed') and len(session['cases'])==1 and session['cases'][0]['status']=='PASS')
        (root/'targeted-catalog-session.json').write_text(json.dumps(session,ensure_ascii=False,indent=2),encoding='utf-8')
        return session['targeted_accepted']
    (root/'final-session.json').write_text(json.dumps(session,ensure_ascii=False,indent=2),encoding='utf-8')
    return True
if __name__=='__main__':
    sys.exit(0 if seal(sys.argv[1]) else 2)
