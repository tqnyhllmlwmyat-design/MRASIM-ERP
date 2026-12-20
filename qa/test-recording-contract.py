"""Unit checks for evidence gates only; these never stand in for Windows/UI tests."""
from pathlib import Path
import hashlib
import importlib.util
import json
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('video_index',Path(__file__).with_name('record-video-index.py'))
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
with tempfile.TemporaryDirectory() as root:
    folder=Path(root);video=folder/'single.mp4';video.write_bytes(b'not-real-video-contract-test-only')
    exports=folder/'exports';exports.mkdir()
    for filename in ['MRASIM_Demo_Bookings.csv','MRASIM_Demo_Bookings.pdf']:(exports/filename).write_bytes(b'fixture')
    info={'sourceRun':module.SOURCE_RUN,'sourceCommit':module.SOURCE_COMMIT,'enteredActualInstaller':True,'observedCompletionButton':True,'fullOperationJourney':True,'videoSha256':hashlib.sha256(video.read_bytes()).hexdigest()}
    audit={'acceptancePassed':True,'roleJourneys':{str(i):True for i in range(5)},'nativeManagement':{name:True for name in ['export','backup','schedule','disable']},'persistedEvidence':{str(i):{} for i in range(7)},'guestRoutes':{str(i):True for i in range(10)},'controlsByRoute':{str(i):{'rendered':True,'unregisteredActions':[]} for i in range(75)},'chapters':[{'title':'حفظ','status':'started','videoSeconds':30},{'title':'حفظ','status':'verified','videoSeconds':40}]}
    (folder/'video-info.json').write_text(json.dumps(info))
    def run():
        (folder/'functional-audit.json').write_text(json.dumps(audit))
        with patch.object(module.subprocess,'run',return_value=SimpleNamespace(stderr='Duration: 00:02:00.00')):module.build(folder)
    def reject():
        try:run()
        except AssertionError:return
        raise AssertionError('Incomplete evidence incorrectly passed the delivery gate')
    run();assert '00:00:30,000' in (folder/'MRASIM_Continuous_Full_Journey_AR.srt').read_text(encoding='utf-8-sig')
    audit['roleJourneys']['0']=False;reject();audit['roleJourneys']['0']=True
    audit['persistedEvidence']={};reject();audit['persistedEvidence']={str(i):{} for i in range(7)}
    audit['chapters'].pop();reject();audit['chapters'].append({'title':'حفظ','status':'verified','videoSeconds':140});reject()
print('PASS: evidence contract, subtitle timing, failed role, missing persistence, unfinished and out-of-video chapters. Synthetic unit fixtures only.')
