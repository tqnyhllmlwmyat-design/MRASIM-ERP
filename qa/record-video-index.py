"""Gate and index a single continuous, fully decoded native desktop recording."""
from pathlib import Path
import hashlib
import json
import re
import subprocess
import sys
import imageio_ffmpeg

SOURCE_RUN='50647123070'
SOURCE_COMMIT='b712a556b7a9c684da6006c9b94988767e5b1d05'
def stamp(seconds, srt=False):
    milliseconds=max(0,round(seconds*1000));hours,milliseconds=divmod(milliseconds,3600000)
    minutes,milliseconds=divmod(milliseconds,60000);seconds,milliseconds=divmod(milliseconds,1000)
    return f'{hours:02}:{minutes:02}:{seconds:02}'+(f',{milliseconds:03}' if srt else '')
def build(folder):
    info=json.loads((folder/'video-info.json').read_text(encoding='utf-8-sig'))
    audit=json.loads((folder/'functional-audit.json').read_text(encoding='utf-8-sig'))
    videos=list(folder.glob('*.mp4'))
    assert len(videos)==1,'Expected one continuous video'
    video=videos[0]
    assert info['sourceRun']==SOURCE_RUN and info['sourceCommit']==SOURCE_COMMIT
    assert info['enteredActualInstaller'] and info['observedCompletionButton'] and info['fullOperationJourney']
    assert audit['acceptancePassed'] and audit['roleJourneys'] and audit['nativeManagement']
    assert len(audit['roleJourneys'])>=5 and all(audit['roleJourneys'].values())
    assert set(audit['nativeManagement'])=={'export','backup','schedule','disable'} and all(audit['nativeManagement'].values())
    assert len(audit.get('persistedEvidence',{}))>=7,'Saved state was not verified after reload'
    assert len(audit.get('guestRoutes',{}))==10 and all(audit['guestRoutes'].values())
    assert len(audit['controlsByRoute'])>=75
    expected_exports=['MRASIM_Demo_Bookings.csv','MRASIM_Demo_Bookings.pdf']
    for filename in expected_exports:
        assert (folder/'exports'/filename).is_file(),('Missing real export',filename)
    coverage={
        'actualInstallerAndOwnerLogin':True,
        'adminOperations':{'status':'verified','evidence':'functional-audit.json chapters'},
        'savedRecordsAfterReload':{'status':'verified','collections':list(audit['persistedEvidence'])},
        'customerSupplierJourneys':{'status':'verified','chapters':list(audit['roleJourneys'])},
        'maintenance':{'status':'verified','commands':list(audit['nativeManagement'])},
        'adminRouteInventory':{'count':len(audit['controlsByRoute']),'allButtonsClicked':False},
        'guestRoutes':{'count':10,'status':'rendered'},
        'deletion':{'archival':'service/supplier/role','permanentDelete':'local customer draft only'},
        'outsideThisRecording':['all button/state/permission permutations','restore/reinstall and conflict/security suites previously run in source build','physical devices','independent-server network scenarios']}
    (folder/'coverage-report.json').write_text(json.dumps(coverage,ensure_ascii=False,indent=2),encoding='utf-8')
    assert all(r['rendered'] and not r['unregisteredActions'] for r in audit['controlsByRoute'].values())
    assert not any(c['status'] in ('not_verified','blocked') for c in audit['chapters'])
    metadata=subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-hide_banner','-i',str(video)],capture_output=True,text=True)
    match=re.search(r'Duration: (\d+):(\d+):(\d+\.\d+)',metadata.stderr)
    assert match,'Cannot read actual video duration'
    duration=int(match[1])*3600+int(match[2])*60+float(match[3])
    pending={};chapters=[]
    for event in audit['chapters']:
        title=event['title'];at=float(event['videoSeconds'])
        assert 0<=at<=duration,(title,'chapter outside recorded video')
        if event['status']=='started':
            assert title not in pending
            pending[title]=at
        elif event['status']=='verified':
            start=pending.pop(title,max(0,at-2))
            chapters.append({'title':title,'start':start,'end':max(at,start+0.5)})
    assert not pending,'An operation started but never completed'
    first=min(c['start'] for c in chapters)
    chapters.insert(0,{'title':'المثبت الحقيقي: التثبيت ومعالج المؤسسة وتسجيل دخول المالك','start':0,'end':first})
    digest=hashlib.sha256()
    with video.open('rb') as stream:
        for chunk in iter(lambda:stream.read(1024*1024),b''):digest.update(chunk)
    assert digest.hexdigest().lower()==info['videoSha256'].lower()
    captions=[];lines=['# مراسيم — تسجيل متصل للواجهة الفعلية','',
        f'بناء المصدر: {SOURCE_RUN} — Commit: `{SOURCE_COMMIT}`',
        '', 'الفيديو ملتقط من سطح مكتب Windows نفسه من تشغيل المثبت إلى العمليات الإدارية ومساري العميل والمورد ومركز التشغيل. البيانات المنشأة اختبارية.',
        '', '| الوقت | العملية التي اكتملت |','|---|---|']
    for index,chapter in enumerate(chapters,1):
        end=min(chapter['end'],chapter['start']+9,duration)
        captions.append(f"{index}\n{stamp(chapter['start'],True)} --> {stamp(end,True)}\n{chapter['title']}\n")
        lines.append(f"| {stamp(chapter['start'])} | {chapter['title']} |")
    lines+=['','فحص المسارات يجرد عناصر التحكم ويتحقق من معالجاتها؛ لا يعني النقر على كل زر في كل حالة وصلاحية.',
        '', 'خارج نطاق هذا التسجيل: تشغيل APK على هاتف فعلي، انقطاع الشبكة بين خوادم مستقلة، وجميع تركيبات الصلاحيات والحالات.']
    (folder/'MRASIM_Continuous_Full_Journey_AR.srt').write_text('\n'.join(captions),encoding='utf-8-sig')
    (folder/'MRASIM_Continuous_Full_Journey_AR.md').write_text('\n'.join(lines)+'\n',encoding='utf-8')
    (folder/'continuous-video-manifest.json').write_text(json.dumps({'video':video.name,'bytes':video.stat().st_size,'sha256':digest.hexdigest(),
        'sourceRun':SOURCE_RUN,'sourceCommit':SOURCE_COMMIT,'durationSeconds':duration,'continuous':True,
        'chapters':chapters,'verifiedOperations':len(chapters)-1,'routeInventoryCount':len(audit['controlsByRoute'])},ensure_ascii=False,indent=2),encoding='utf-8')
    print('Single native video verified; chapter index and Arabic subtitles generated.')
if __name__=='__main__':build(Path(sys.argv[1]).resolve())
