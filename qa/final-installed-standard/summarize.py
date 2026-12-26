"""Truthful standard installed segment summary; never implies full release acceptance."""
import json,pathlib,sys,hashlib
from datetime import datetime
p=pathlib.Path(sys.argv[1])
def read(name):return json.loads((p/name).read_text(encoding='utf-8-sig'))
def digest(path):
    with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
r=read('standard-run.json');v=read('video-summary.json');b=read('browser/functional-audit.json')
report={'scope':'FINAL_INSTALLER_UI','pin_id':r['pin_id'],'lane':r['lane'],'standard_checks':r['checks'],'video':v,'full_release_accepted':False,'live_database_restore':'NOT_APPROVED'}
ok=bool(r.get('standard_segment_passed')) and v.get('continuous') is True and v.get('joined') is True
if r['lane']=='core':
    c=b.get('standardLegacyCoverage',{})
    roles=b.get('roleJourneys',{});cases=b.get('finalCases',{})
    report['legacy_commands']=c
    report['functional']={'standard_required':67,'standard_passed':sum(x=='PASS' for x in cases.values()),'historical_total':69,'actual_branch_deferred':1,'sqlite_not_applicable':1}
    report['role_passed']=sum(x is True for x in roles.values());report['portal_sessions']=b.get('portalSessionLifecycle',{})
    report['expanded_catalog']=b.get('expandedCatalog',{})
    report['native_pdf']=b.get('pdfExportStatus')
    report['registered_actions']=b.get('registeredAdminActions',[])
    report['actual_native_apks']=read('apk-public-identity.json') if (p/'apk-public-identity.json').is_file() else []
    ok=ok and report['expanded_catalog'].get('accepted') is True and b.get('acceptancePassed') is True and len(c.get('verifiedStandard',[]))==64 and not c.get('missingStandard') and len(cases)==67 and all(x=='PASS' for x in cases.values()) and len(roles)==6 and all(x is True for x in roles.values()) and report['portal_sessions'].get('accepted') is True and report['native_pdf']=='VERIFIED_VIA_NATIVE_DIALOG' and len(report['actual_native_apks'])==3
    report['remaining_combined_scope']=['Actual distinct independent branch activation and sync, including legacy gov-branch-node','Sibling four clean initial portal-state matrix recordings','Physical Android signed APK/private-LAN business acceptance remains external; no older APK substitution','Visual review of original recordings and exact case evidence']
elif r['lane']=='catalog':
    report['targeted_catalog_booking']=b.get('expandedCatalog',{})
    report['supplement_only']=True
    ok=ok and b.get('targetedCatalogOnly') is True and b.get('acceptancePassed') is True and report['targeted_catalog_booking'].get('cases',{}).get('catalog:correct-branch-booking') is True
else:
    matrix=b.get('portalBranchMatrix',{})
    cycle=['00','01','11','10'];start=cycle.index(r['lane']);expected=[cycle[(start+i)%4] for i in range(5)]
    got=[s.get('pair') for s in matrix.get('states',[])]
    report['portal_matrix']=matrix;report['expected_pairs']=expected
    ok=ok and matrix.get('accepted') is True and got==expected and all(s.get('policyPersisted') is True and s.get('visibleGuestLinksAndForms') is True for s in matrix['states'])
report['standard_segment_verified']=bool(ok)
report['conclusion']='STANDARD_SEGMENT_PASS_REQUIRES_VISUAL_REVIEW' if ok else 'INCOMPLETE_OR_BLOCKED'
(p/'standard-summary.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(report['conclusion'])
sys.exit(0 if ok else 2)
