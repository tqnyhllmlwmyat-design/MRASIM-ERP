"""Record the existing maintenance page; never launch an alternate UI."""
import os
from pathlib import Path
import secrets
import subprocess
import time

def activate(control):
    subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',
        str(Path(__file__).with_name('activate-recording-window.ps1')),'-ControlName',control],
        check=True,timeout=25,creationflags=subprocess.CREATE_NO_WINDOW)

def run_management(browser,out,mark):
    pages=[page for context in browser.contexts for page in context.pages
           if page.url.startswith('https://setup.mrasim.local/setup/control.html')]
    if len(pages)!=1:raise AssertionError('Expected the actual native management window')
    page=pages[0];page.bring_to_front();activate('إنشاء نسخة احتياطية مشفرة')
    folder=out/'exports/native-management';folder.mkdir(parents=True,exist_ok=True)
    phrase='SyntheticRecovery-'+secrets.token_hex(16)
    results={}
    for command,title in [('export','إنشاء APK فعلي من مركز التشغيل'),('backup','إنشاء نسخة احتياطية مشفرة من الواجهة'),
                          ('schedule','تفعيل جدولة النسخ الاحتياطي'),('disable','تعطيل الجدولة مع الاحتفاظ بالنسخ')]:
        mark(title,'started')
        page.locator('[name=destination]').fill(str(folder))
        if command in ['backup','schedule']:
            page.locator('[name=passphrase]').fill(phrase);page.locator('[name=confirm]').fill(phrase)
        page.wait_for_timeout(1500)
        page.locator(f'[data-command={command}]').click()
        end=time.monotonic()+360
        while time.monotonic()<end:
            button=page.locator(f'[data-command={command}]')
            if button.is_enabled():break
            page.wait_for_timeout(500)
        status=page.locator('#control-status').inner_text()
        if 'اكتملت العملية بنجاح' not in status:
            mark(title,'not_verified','توقفت العملية في مركز التشغيل');raise AssertionError(status)
        if command=='export':assert any(file.stat().st_size>1024 for file in folder.glob('*.apk'))
        if command=='backup':assert any(file.stat().st_size>1024 for file in folder.glob('*.mrasim.enc'))
        results[command]=True;mark(title,'verified');page.wait_for_timeout(2500)
    phrase=None
    activate('نظرة عامة')
    return results
