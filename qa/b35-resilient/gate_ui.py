"""Strict candidate summary. A GUI failure is never repaired by a backend operation."""
import json,sys,pathlib,os
root=pathlib.Path(sys.argv[1]);mode=sys.argv[2] if len(sys.argv)>2 else 'summary'
def read(name):
 try:return json.loads((root/name).read_text(encoding='utf-8-sig'))
 except (OSError,ValueError):return {}
if mode=='enforce':
 r=read('ui-acceptance.json');print(json.dumps(r,ensure_ascii=False,indent=2));sys.exit(0 if r.get('accepted') else 2)
events=[]
try:events=[json.loads(x) for x in (root/'journey.jsonl').read_text(encoding='utf-8').splitlines() if x]
except (OSError,ValueError):pass
stages={x['stage']:x['status'] for x in events}
identity=read('source-identity.json');browser=read('browser/functional-audit.json');management=read('management-ui.json');video=read('video-summary.json')
if os.environ.get('MRASIM_PRINT_ONLY')=='1':
 checks={'candidateVerified':identity.get('verified') is True,'nativeInstallerAndWizard':stages.get('native-install-and-wizard')=='PASS','ownerFromNativeUI':stages.get('installed-owner')=='PASS','nativePrintDialog':browser.get('nativePrintAcceptance') is True and browser.get('pdfExportStatus')=='VERIFIED_VIA_NATIVE_DIALOG','continuousRecording':video.get('continuous') is True and video.get('joined') is True,'journeyCompleted':stages.get('windows-journey')=='COMPLETED'}
 report={'scope':'native-print-only','accepted':all(checks.values()),'checks':checks,'source':identity,'stages':stages,'nativePrintEvidence':browser.get('nativePrintEvidence',{}),'functionalCases':browser.get('finalCases',{}),'limitations':['Supplemental test only. Prior full authorization coverage is unchanged; this run does not claim 66/66 or live database restoration.']}
 (root/'ui-acceptance.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
 (root/'SUMMARY.md').write_text('# MRASIM Native Print Only\n\n'+json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
 print('Native print acceptance: '+('PASS' if report['accepted'] else 'NOT ACCEPTED'))
 sys.exit(0)
coverage=browser.get('coverage',{});registered=browser.get('registeredAdminActions',[])
missing=coverage.get('notYetVerifiedInJourney',registered)
checks={'candidateVerified':identity.get('newCandidate') is True and identity.get('verified') is True,'nativeInstallerAndWizard':stages.get('native-install-and-wizard')=='PASS','ownerFromNativeUI':stages.get('installed-owner')=='PASS','browserUIOnly':browser.get('uiOnly') is True,'browserFunctionalAcceptance':browser.get('acceptancePassed') is True,'allAdminActionsVerified':bool(registered) and set(coverage.get('verifiedJourneyKeys',[]))==set(registered) and missing==[],'managementVisibleUI':bool(management) and all(isinstance(v,dict) and v.get('status')=='PASS' for v in management.values()),'nativePrintDialog':browser.get('pdfExportStatus')=='VERIFIED_VIA_NATIVE_DIALOG','continuousRecording':video.get('continuous') is True and video.get('joined') is True,'journeyCompleted':stages.get('windows-journey')=='COMPLETED'}
report={'accepted':all(checks.values()),'checks':checks,'source':identity,'stages':stages,'coverage':coverage,'functionalCases':browser.get('finalCases',{}),'roleCases':browser.get('roleJourneys',{}),'management':management,'networkErrors':browser.get('networkErrors',[]),'plannedNetworkFaults':browser.get('plannedNetworkFaults',[]),'transportEndurance':browser.get('transportEndurance',{}),'nativePrintEvidence':browser.get('nativePrintEvidence',{}),'separateFixtureEvidence':browser.get('separateFixtureEvidence',{}),'limitations':['No direct API operations, bridge invocations or hidden route mutation were used for this recorded journey.','Separate SQLite demo provisioning and independent-key preparation use documented product setup tools only; the backup/download and staged registration operations are verified through the actual UI. No independent branch installation, active write authority or replication is claimed.','Safe encrypted extraction is not the activation of a recovered live database.','Android runtime is outside this core acceptance lane.'],'previousEvidenceRun':51800813557,'previousEvidenceArtifact':17856386596}
(root/'ui-acceptance.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
lines=['# MRASIM — UI-only rebuilt candidate','',f"Acceptance: {'PASS' if report['accepted'] else 'INCOMPLETE_OR_FAILED'}",'', '| Check | Result |','|---|---|']+[f"| {k} | {'PASS' if v else 'NOT ACCEPTED'} |" for k,v in checks.items()]+['',f"Directly verified admin commands: {len(coverage.get('verifiedJourneyKeys',[]))} / {coverage.get('registered','unknown')}",'Unverified: '+str(len(missing)), 'Report records each failure without invoking hidden backend alternatives.']
(root/'SUMMARY.md').write_text('\n'.join(lines),encoding='utf-8')
if os.environ.get('GITHUB_STEP_SUMMARY'):
 with open(os.environ['GITHUB_STEP_SUMMARY'],'a',encoding='utf-8') as f:f.write('\n'.join(lines)+'\n')
print(lines[2])
