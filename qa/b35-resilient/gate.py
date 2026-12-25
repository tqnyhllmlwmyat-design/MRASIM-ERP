"""Strict summary; reports gaps instead of treating a rendered route/video as a successful action."""
import json,pathlib,sys,os
root=pathlib.Path(sys.argv[1]);mode=sys.argv[2] if len(sys.argv)>2 else 'summary'
def read(p):
    try:return json.loads((root/p).read_text(encoding='utf-8-sig'))
    except (OSError,ValueError):return {}
if mode=='enforce':
    report=read('acceptance.json');print(json.dumps(report,ensure_ascii=False,indent=2));sys.exit(0 if report.get('windowsAccepted') else 2)
events=[]
try:events=[json.loads(l) for l in (root/'journey.jsonl').read_text(encoding='utf-8').splitlines() if l]
except (OSError,ValueError):pass
actual={e['stage']:e['status'] for e in events}
source=read('source-identity.json');video=read('video-summary.json');browser=read('browser/functional-audit.json')
bridge=read('bridge-recovery.json')
coverage=browser.get('coverage',{});checks={'exactOriginal':source.get('verified') is True,'nativeInstallAndWizard':actual.get('native-install-and-wizard')=='PASS','installedOwner':actual.get('installed-owner')=='PASS','functionalBrowserAcceptance':browser.get('acceptancePassed') is True,'allRegisteredActionsVerified':bool(coverage) and coverage.get('registered')==len(browser.get('registeredAdminActions',[])) and coverage.get('registered',0)>0 and set(coverage.get('verifiedJourneyKeys',[]))==set(browser.get('registeredAdminActions',[])) and coverage.get('notYetVerifiedInJourney')==[],'apiScenarios':actual.get('independent-api-scenarios')=='PASS','targetEnumerationVerified':bridge.get('correctedPassed') is True,'nativeManagementBridge':actual.get('native-management-bridge')=='PASS','independentTargetExport':actual.get('per-target-android-export')=='PASS','isolatedBackupRestore':actual.get('isolated-database-backup-restore')=='PASS','recordingDecodedAndContinuous':video.get('joined') is True and video.get('continuous') is True,'journeyCompleted':actual.get('windows-journey')=='COMPLETED'}
report={'sourceBuild':35,'windowsAccepted':all(checks.values()),'status':'PASS' if all(checks.values()) else 'INCOMPLETE_OR_FAILED','checks':checks,'stageStatus':actual,'coverage':coverage,'notCoveredByWindowsJob':['Android emulator installation/update is separate','Cross-machine Android-to-Windows live connectivity','Any route/control not functionally verified in recorded evidence'],'originalBuildAccepted':all(checks.values()) and bridge.get('originalPassed') is True,'isolatedApplicationPatchApplied':bridge.get('recoveryApplied') is True,'previousEvidenceRun':51796936991,'previousEvidenceArtifact':17853137450,'originalFirstEvidenceRun':51793600507,'originalFirstEvidenceArtifact':17851849567,'noProductionModification':True}
(root/'acceptance.json').write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding='utf-8')
lines=['# MRASIM Build 35 — resilient QA','',f"Windows acceptance: **{report['status']}**",'','| Check | Result |','|---|---|']
lines.extend(f"| {k} | {'PASS' if v else 'FAIL / INCOMPLETE'} |" for k,v in checks.items())
lines.extend(['',f"Registered commands: {coverage.get('registered','unknown')}",f"Unverified commands: {len(coverage.get('notYetVerifiedInJourney',[])) if coverage else 'unknown'}",'','See the archived evidence for per-case status, screenshots, exact source hashes and recording segments. A recovered UI or a video alone is not functional proof.'])
p=root/'SUMMARY.md';p.write_text('\n'.join(lines),encoding='utf-8')
if os.environ.get('GITHUB_STEP_SUMMARY'):
    with open(os.environ['GITHUB_STEP_SUMMARY'],'a',encoding='utf-8') as f:f.write('\n'.join(lines)+'\n')
print(report['status'])
