"""Contract tests only. Tiny fake bytes are fixtures, never installer or UI evidence."""
import copy, hashlib, json, pathlib, tempfile, unittest, zipfile
from final_ui_contract import validate_pin, pin_id, verify_candidate, validate_plan, gate_evidence, ContractError
HERE=pathlib.Path(__file__).parent
def write_json(path,v): path.write_text(json.dumps(v,ensure_ascii=False),encoding='utf-8')
def sha(data): return hashlib.sha256(data).hexdigest()
class Contract(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory(prefix='final-ui-contract-');self.root=pathlib.Path(self.tmp.name)
  self.plan_path=HERE/'acceptance-plan.json';self.plan=json.loads(self.plan_path.read_text(encoding='utf-8'))
  self.pin=json.loads((HERE/'candidate-pin.template.json').read_text(encoding='utf-8'))
  self.pin.update(status='PINNED',recorder_commit='a'*40,plan_sha256=sha(self.plan_path.read_bytes()))
  self.exe=b'MZ synthetic non-executable fixture';self.meta={'runId':123456,'commit':'b'*40,'bytes':len(self.exe),'sha256':sha(self.exe),'tree':'c'*40,'ref':'refs/heads/release/mrasim-attachment-final','runAttempt':'1','distributionApproved':False,'published':False}
  self.zip=self.root/'fixture.zip'
  with zipfile.ZipFile(self.zip,'w') as z:
   z.writestr('package/MRASIM_Setup_Offline_QA.exe',self.exe)
   z.writestr('package/offline-installer-build.json',json.dumps(self.meta))
  self.pin['candidate'].update(build_run_id=123456,build_commit='b'*40,build_tree='c'*40,artifact_id=456789,artifact_name='synthetic-fixture',zip_sha256=sha(self.zip.read_bytes()),zip_bytes=self.zip.stat().st_size,exe_sha256=sha(self.exe),exe_bytes=len(self.exe),metadata_member='package/offline-installer-build.json',exe_member='package/MRASIM_Setup_Offline_QA.exe')
  self.run={'id':123456,'head_sha':'b'*40,'status':'completed','conclusion':'success','repository':{'full_name':self.pin['repository']},'head_branch':'release/mrasim-attachment-final','event':'push','run_attempt':1}
  self.art={'id':456789,'name':'synthetic-fixture','digest':'sha256:'+self.pin['candidate']['zip_sha256'],'size_in_bytes':self.pin['candidate']['zip_bytes'],'expired':False,'workflow_run':{'id':123456,'head_sha':'b'*40,'head_branch':'release/mrasim-attachment-final'}}
  self.commit={'sha':'b'*40,'tree':{'sha':'c'*40}}
 def tearDown(self):self.tmp.cleanup()
 def verify(self,**override):
  args=dict(pin=self.pin,plan_path=self.plan_path,archive=self.zip,run_meta=self.run,artifact_meta=self.art,commit_meta=self.commit,recorder_commit='a'*40,dest=self.root/'verified')
  args.update(override);return verify_candidate(**args)
 def test_draft_never_authorizes_recording(self):
  with self.assertRaises(ContractError):validate_pin(json.loads((HERE/'candidate-pin.template.json').read_text()),self.plan_path)
 def test_exact_zip_exe_and_provider_metadata(self):
  r=self.verify();self.assertEqual(r['pin_id'],pin_id(self.pin));self.assertEqual((self.root/'verified'/'MRASIM_Setup_Offline_QA.exe').read_bytes(),self.exe)
 def test_wrong_source_commit_or_recorder_rejected(self):
  for kwargs in ({'run_meta':{**self.run,'head_sha':'d'*40}},{'commit_meta':{**self.commit,'tree':{'sha':'e'*40}}},{'recorder_commit':'f'*40}):
   with self.subTest(kwargs=kwargs):
    with self.assertRaises(ContractError):self.verify(**kwargs)
 def test_failed_or_expired_artifact_rejected(self):
  for kwargs in ({'run_meta':{**self.run,'conclusion':'failure'}},{'artifact_meta':{**self.art,'expired':True}},{'artifact_meta':{**self.art,'id':999}}):
   with self.subTest(kwargs=kwargs):
    with self.assertRaises(ContractError):self.verify(**kwargs)
 def test_archive_hash_tamper_refused(self):
  self.zip.write_bytes(self.zip.read_bytes()+b'x')
  with self.assertRaises(ContractError):self.verify()
 def repin_zip(self):
  self.pin['candidate']['zip_sha256']=sha(self.zip.read_bytes());self.pin['candidate']['zip_bytes']=self.zip.stat().st_size
  self.art.update(digest='sha256:'+self.pin['candidate']['zip_sha256'],size_in_bytes=self.pin['candidate']['zip_bytes'])
 def test_zip_traversal_and_duplicate_installer_refused_even_with_matching_hash(self):
  for extra in ('../escape','other/MRASIM_Setup_Offline_QA.exe'):
   with zipfile.ZipFile(self.zip,'w') as z:
    z.writestr(self.pin['candidate']['exe_member'],self.exe);z.writestr(self.pin['candidate']['metadata_member'],json.dumps(self.meta));z.writestr(extra,b'bad')
   self.repin_zip()
   with self.assertRaises(ContractError):self.verify()
 def test_final_release_scope_and_embedded_flags(self):
  for bad in ({'head_branch':'main'},{'head_branch':'release/mrasim-expanded-final-recovery'},{'event':'workflow_dispatch'},{'run_attempt':2}):
   with self.assertRaises(ContractError):self.verify(run_meta={**self.run,**bad})
  for branch in ('main','release/mrasim-expanded-final-recovery'):
   with self.assertRaises(ContractError):self.verify(artifact_meta={**self.art,'workflow_run':{**self.art['workflow_run'],'head_branch':branch}})
  for bad in ({'tree':'f'*40},{'ref':'refs/heads/main'},{'ref':'refs/heads/release/mrasim-expanded-final-recovery'},{'runAttempt':'2'},{'distributionApproved':True},{'published':True},{'sha256':self.meta['sha256'].upper()}):
   with zipfile.ZipFile(self.zip,'w') as z:
    z.writestr(self.pin['candidate']['exe_member'],self.exe);z.writestr(self.pin['candidate']['metadata_member'],json.dumps({**self.meta,**bad}))
   self.repin_zip()
   with self.assertRaises(ContractError):self.verify()
  self.assertFalse((self.root/'verified').exists())
 def test_wrong_embedded_metadata_and_fresh_destination(self):
  with zipfile.ZipFile(self.zip,'w') as z:
   z.writestr(self.pin['candidate']['exe_member'],self.exe);z.writestr(self.pin['candidate']['metadata_member'],json.dumps({**self.meta,'runId':999}))
  self.repin_zip()
  with self.assertRaises(ContractError):self.verify()
  self.assertFalse((self.root/'verified').exists())
 def test_plan_preserves_exact_historical_66_and_mode_specific_disclosure(self):
  validate_plan(self.plan)
  self.assertEqual(len(self.plan['legacy_admin_actions']),66)
  bad=copy.deepcopy(self.plan);bad['legacy_admin_actions'].pop()
  with self.assertRaises(ContractError):validate_plan(bad)
 def test_no_evidence_is_not_pass(self):
  r=gate_evidence(self.pin,self.plan_path,self.root,[]);self.assertFalse(r['structural_complete']);self.assertGreater(r['missing_required'],0)
 def fixture_evidence(self):
  # A structural complete fixture is not actual recording proof.
  evidence=self.root/'evidence';evidence.mkdir()
  lanes=[]
  for i,l in enumerate(self.plan['lanes']):
   d=evidence/l['id'];d.mkdir();video=d/'video.mp4';video.write_bytes(b'synthetic video '+str(i).encode())
   cases=[]
   for j,c in enumerate(l['cases']):
    if not c['required']:
     cases.append({'case_id':c['id'],'status':c['exclusion_status'],'reason':c['exclusion_reason']});continue
    before=d/f'b{j}.png';after=d/f'a{j}.png';before.write_bytes(b'synthetic before '+str(j).encode());after.write_bytes(b'synthetic after '+str(j).encode())
    ref=lambda p:{'path':p.relative_to(evidence).as_posix(),'sha256':sha(p.read_bytes()),'bytes':p.stat().st_size}
    cases.append({'case_id':c['id'],'status':'PASS','mutation_origin':'visible_ui','actions':[{'method':'uia_click','visible_control':'synthetic visible control'}],
                  'visible_result':'synthetic visible result','before':ref(before),'after':ref(after),'video_start_seconds':j+0.1,'video_end_seconds':j+0.9})
   src=d/'source-identity.json';write_json(src,{'v':1,'pin_id':pin_id(self.pin),'candidate':self.pin['candidate'],'recorder_commit':self.pin['recorder_commit'],'verified':True,'scope':'FINAL_INSTALLER_UI'})
   src_ref={'path':src.relative_to(evidence).as_posix(),'sha256':sha(src.read_bytes()),'bytes':src.stat().st_size}
   lanes.append({'source_identity':src_ref,'v':1,'pin_id':pin_id(self.pin),'candidate':self.pin['candidate'],'recorder_commit':self.pin['recorder_commit'],'source_scope':'FINAL_INSTALLER_UI','lane_id':l['id'],'session_id':'session-'+str(i),'run_id':100+i,'environment':l['environment'][0],
                 'started_utc':'2026-12-26T00:00:00Z','ended_utc':'2026-12-26T00:20:00Z','video':{'path':video.relative_to(evidence).as_posix(),'sha256':sha(video.read_bytes()),'bytes':video.stat().st_size,'duration_seconds':1000,'continuous':True},
                 'cases':cases})
   if l['id']=='windows-core':
    receipt=d/'official-receipt.json';write_json(receipt,{'commit':self.pin['candidate']['build_commit'],'tree':self.pin['candidate']['build_tree'],'runId':self.pin['candidate']['build_run_id'],'runAttempt':'1','ref':'refs/heads/release/mrasim-attachment-final','package':{'artifactId':self.pin['candidate']['artifact_id'],'sha256':self.pin['candidate']['zip_sha256'],'bytes':self.pin['candidate']['zip_bytes']},'installer':{'sha256':self.pin['candidate']['exe_sha256'],'bytes':self.pin['candidate']['exe_bytes']}})
    integrity=next(x for x in cases if x['case_id']=='installer-download-verified')
    integrity.update(mutation_origin='none',actions=[{'method':'artifact_verification','visible_control':'exact verified archive and EXE'}],official_receipt={'path':receipt.relative_to(evidence).as_posix(),'sha256':sha(receipt.read_bytes()),'bytes':receipt.stat().st_size})
    for key in ('before','after','video_start_seconds','video_end_seconds'):integrity.pop(key)
    lanes[-1]['registered_actions']=self.plan['legacy_admin_actions']+self.plan['known_new_admin_actions'];lanes[-1]['registry_source']='installed-js-read-only'
    pdf=d/'fixture.pdf';pdf.write_bytes(b'%PDF-1.4 synthetic contract fixture');lanes[-1]['pdf_output']={'path':pdf.relative_to(evidence).as_posix(),'sha256':sha(pdf.read_bytes()),'bytes':pdf.stat().st_size}
    exports=[]
    for k,package,version,signer in [('venue-a-first','qa.venue.a',1,'1'*64),('venue-a-update','qa.venue.a',2,'1'*64),('venue-b-first','qa.venue.b',1,'2'*64)]:
     apk=d/(k+'.apk')
     with zipfile.ZipFile(apk,'w') as z:z.writestr('AndroidManifest.xml',k);z.writestr('classes.dex','synthetic')
     exports.append({'id':k,'path':apk.relative_to(evidence).as_posix(),'sha256':sha(apk.read_bytes()),'bytes':apk.stat().st_size,'package_id':package,'version_code':version,'signer_sha256':signer,'endpoint_leaf_sha256':'3'*64,'provenance':'native_ui_export'})
    lanes[-1]['apk_exports']=exports
   if l['id'] in ('branch-activation','branch-sync'):
    lanes[-1]['hosts']=[{'role':role,'host_id':role,'server_uuid_sha256':str(index+1)*64,'installer_sha256':self.pin['candidate']['exe_sha256']} for index,role in enumerate(('center','branch-a','branch-b'))]
   if l['id']=='android-lan':
    lanes[-1]['network_scope']='emulator-actual-private-endpoint';lanes[-1]['endpoint_scheme']='https';lanes[-1]['pinned_leaf_sha256']='3'*64
    lanes[-1]['apk_inputs']=[{k:x[k] for k in ('id','sha256','package_id','version_code','signer_sha256','endpoint_leaf_sha256')} for x in exports]
  return evidence,lanes
 def test_stale_mixed_or_source_only_evidence_cannot_count(self):
  root,lanes=self.fixture_evidence();lanes[0]['pin_id']='0'*64
  with self.assertRaises(ContractError):gate_evidence(self.pin,self.plan_path,root,lanes)
  lanes[0]['pin_id']=pin_id(self.pin);lanes[0]['source_scope']='ENGINEERING_SOURCE'
  with self.assertRaises(ContractError):gate_evidence(self.pin,self.plan_path,root,lanes)
 def test_hidden_api_action_and_tampered_screenshot_rejected(self):
  root,lanes=self.fixture_evidence();c=next(c for c in lanes[0]['cases'] if c['status']=='PASS' and 'before' in c)
  original=c['actions'];c['actions']=[{'method':'backend_api','visible_control':'not visible'}]
  with self.assertRaises(ContractError):gate_evidence(self.pin,self.plan_path,root,lanes)
  c['actions']=original;(root/c['after']['path']).write_bytes(b'tampered')
  with self.assertRaises(ContractError):gate_evidence(self.pin,self.plan_path,root,lanes)
 def test_missing_command_and_explicit_mode_exclusions_reported(self):
  root,lanes=self.fixture_evidence();r=gate_evidence(self.pin,self.plan_path,root,lanes)
  self.assertEqual(r['legacy_admin']['historical_total'],66);self.assertEqual(r['legacy_admin']['applicable'],65);self.assertEqual(r['legacy_admin']['verified'],65)
  self.assertEqual(r['live_restore'],'NOT_APPROVED');self.assertNotEqual(r['status'],'FINAL_ACCEPTED')
  lanes[0]['cases']=[c for c in lanes[0]['cases'] if c['case_id']!='command:attach']
  r=gate_evidence(self.pin,self.plan_path,root,lanes);self.assertFalse(r['structural_complete']);self.assertIn('command:attach',r['missing_cases'])
 def test_same_host_portal_uses_one_original_video(self):
  root,lanes=self.fixture_evidence();core=next(x for x in lanes if x['lane_id']=='windows-core');portal=next(x for x in lanes if x['lane_id']=='portal-session')
  core['additional_lanes']=[{'lane_id':'portal-session','environment':'windows-installed'}]
  core['cases']+=portal['cases'];lanes.remove(portal)
  report=gate_evidence(self.pin,self.plan_path,root,lanes)
  self.assertTrue(report['structural_complete'])
  self.assertIn('portal-session',report['timeline'][0]['covered_lanes'])
 def test_prelaunch_integrity_requires_exact_receipt_not_fake_screenshot(self):
  root,lanes=self.fixture_evidence();integrity=next(x for x in lanes[0]['cases'] if x['case_id']=='installer-download-verified')
  receipt=root/integrity['official_receipt']['path'];value=json.loads(receipt.read_text());value['installer']['bytes']+=1;write_json(receipt,value)
  integrity['official_receipt'].update(sha256=sha(receipt.read_bytes()),bytes=receipt.stat().st_size)
  with self.assertRaises(ContractError):gate_evidence(self.pin,self.plan_path,root,lanes)
 def test_prior_successful_receipt_branch_refused(self):
  root,lanes=self.fixture_evidence();integrity=next(x for x in lanes[0]['cases'] if x['case_id']=='installer-download-verified')
  receipt=root/integrity['official_receipt']['path'];value=json.loads(receipt.read_text());value['ref']='refs/heads/release/mrasim-expanded-final-recovery';write_json(receipt,value)
  integrity['official_receipt'].update(sha256=sha(receipt.read_bytes()),bytes=receipt.stat().st_size)
  with self.assertRaises(ContractError):gate_evidence(self.pin,self.plan_path,root,lanes)
 def test_same_host_combination_cannot_claim_branch_identity(self):
  root,lanes=self.fixture_evidence();core=next(x for x in lanes if x['lane_id']=='windows-core');core['additional_lanes']=[{'lane_id':'branch-activation','environment':'three-independent-windows-hosts'}]
  with self.assertRaises(ContractError):gate_evidence(self.pin,self.plan_path,root,lanes)
if __name__=='__main__':unittest.main()
