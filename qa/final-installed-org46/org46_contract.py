"""Exact Build46-only organization branding recorder provenance and evidence gate.
No installer build, no Android runtime, no business bypass.
"""
import hashlib,json,pathlib,re
from datetime import datetime
EXACT_CANDIDATE={
 'build_run_id':51978226031,'build_commit':'5509c4d65bddb174127dcc218ff0dd174cb6332c',
 'build_tree':'82b90273e843d6ed0eb4555abd1d39ea1b9edc78','artifact_id':17923748722,
 'artifact_name':'mrasim-offline-web-v2-private-qa','zip_bytes':1196421349,
 'zip_sha256':'04cb8755fb3e3bb2c9f9b49cb0e425d46c136feb20ebd4639f1643d2466242a5',
 'exe_bytes':1149532672,'exe_sha256':'13ee211cd23c6d565bdb169d1088b132bd57b84621e5804a60c71d4e1dffe829',
 'metadata_member':'offline-review/offline-installer-build.json','exe_member':'offline-review/MRASIM_Setup_Offline_QA.exe'}
EXACT_RECEIPT={'id':17924981511,'name':'MRASIM-Verified-Delivery','size_in_bytes':730,
 'digest':'sha256:728908fac7b6bae309fc8356311a1b9f11016bc0aee2a2c84851c7592fa3ef72'}
RELEASE='release/mrasim-attachment-final'
def require(v,msg):
    if not v:raise ValueError(msg)
def exact_candidate(c):
    require(c==EXACT_CANDIDATE,'Only exact immutable official Build46 archive/EXE allowed; no previous build')
    return c
def exact_receipt_meta(r):
    require(all(r.get(k)==v for k,v in EXACT_RECEIPT.items()),'Exact Build46 official delivery receipt identity differs')
    w=r.get('workflow_run',{})
    require(r.get('expired') is False and w.get('id')==EXACT_CANDIDATE['build_run_id'] and
            w.get('head_sha')==EXACT_CANDIDATE['build_commit'] and w.get('head_branch')==RELEASE,'Build46 receipt provenance differs')
    return r
def read(p):
    return json.loads(pathlib.Path(p).read_text(encoding='utf-8-sig'))
def digest(p):
    with pathlib.Path(p).open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def utc(v):return datetime.fromisoformat(v.replace('Z','+00:00'))
def seal(out):
    out=pathlib.Path(out)
    r=read(out/'org46-run.json');v=read(out/'video-summary.json');source=read(out/'source-identity.json')
    exact_candidate(source['candidate'])
    require(r['scope']=='FINAL_INSTALLER_UI' and r['lane'] in ('A','B') and r['pin_id']==source['pin_id'] and r.get('fixtureBypassUi') is False,'Wrong actual organization lane/provenance')
    require(r.get('org_segment_passed') is True and r['checks'] and all(x['status']=='PASS' for x in r['checks'].values()),'Actual organization installed segment incomplete')
    require(v.get('continuous') is True and v.get('joined') is True and v.get('captureConfirmed') is True and not v.get('invalidSegments'),'Original continuous video not verified')
    video=out/('MRASIM_Build46_Installed_Org_'+r['lane']+'.mp4')
    require(video.is_file() and digest(video)==v.get('sha256'),'Continuous video hash differs')
    events=[json.loads(x) for x in (out/'capture-events.jsonl').read_text(encoding='utf-8-sig').splitlines()]
    starts=[x for x in events if x['status']=='capture_process_started']
    exits=[x for x in events if x['status']=='capture_segment_exit']
    require(len(starts)==1 and exits and exits[-1]['expected'] is True,'Original continuous video capture interval missing')
    low,high=utc(starts[0]['utc']),utc(exits[-1]['utc'])
    for name,step in r['checks'].items():
        require(low<=utc(step['utc_start'])<=utc(step['utc_end'])<=high,'Step outside original recording interval: '+name)
    native=read(out/'native-install-readiness.json')
    require(native.get('ready') is True,'Exact real installed native readiness missing')
    phases=read(out/'native-wizard.json')['phases']
    require('real institution provisioning completed' in phases and 'real administration overview visible' in phases,'Actual visible first-run completion missing')
    labels=['org-a-first','org-a-update'] if r['lane']=='A' else ['org-b-first']
    ids=read(out/'organization-apk-identities.json')
    require([x['id'] for x in ids]==labels,'Unexpected actual native APK labels')
    for label in labels:
        d=out/label;m=read(d/'management-ui.json')
        expected={'open_actual_control_center','organization_default_visible','native_organization_apk_export'}
        if label!='org-a-update':expected.add('upload_distinct_org_logo_via_visible_file_chooser')
        require(set(m)==expected and all(x.get('status')=='PASS' for x in m.values()),'Native management UI proof incomplete '+label)
        for key,x in m.items():
            require(low<=utc(x['utc_start'])<=utc(x['utc_end'])<=high,'Management action outside original video')
            require((d/('management-'+key+'-before.png')).is_file() and (d/('management-'+key+'-after.png')).is_file(),'Actual visible action screenshots missing')
        if label!='org-a-update':
            require((d/('logo-preview-'+label+'.png')).is_file() and (d/('logo-file-chooser-path-'+label+'.png')).is_file(),'Actual native selected logo proof missing')
        x=next(y for y in ids if y['id']==label)
        require(digest(d/'apk-exports'/(label+'.apk'))==x['apk_sha256'],'Actual signed exported bytes differ')
    result={'scope':'FINAL_INSTALLER_UI','lane':r['lane'],'pin_id':r['pin_id'],'build':EXACT_CANDIDATE,
      'actual_installed_organization_export_passed':True,'continuous_video':v,'actual_native_apk_identities':ids,
      'physical_android_runtime': 'NOT_PERFORMED','whole_release_accepted':False}
    (out/'org46-evidence.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
    return result
def compare(a,b):
    require(a['actual_installed_organization_export_passed'] is True and b['actual_installed_organization_export_passed'] is True and a['pin_id']==b['pin_id'],'Both actual lanes must have same exact pin')
    exact_candidate(a['build']);exact_candidate(b['build'])
    first,update=a['actual_native_apk_identities'];second,=b['actual_native_apk_identities']
    require(first['package_id']==update['package_id'] and first['signer_sha256']==update['signer_sha256'] and update['version_code']>first['version_code'],'Same org identity/update failed')
    for k in ('org_id','name','package_id','signer_sha256','logo_sha256','brand_css_sha256','palette'):
        require(first[k]!=second[k],'Different org shared '+k)
    require(first['density_icon_sha256'].keys()==second['density_icon_sha256'].keys() and all(first['density_icon_sha256'][k]!=second['density_icon_sha256'][k] for k in first['density_icon_sha256']),'Different org density identity failed')
    return {'actual_installed_build46_organization_export_matrix':'PASS','pin_id':a['pin_id'],'physical_android_runtime':'NOT_PERFORMED','whole_release_accepted':False}
