"""Only for source-stage engineering after real native stand-alone setup; NOT final UI evidence."""
import json,os,pathlib,subprocess,sys
from apk_identity import inspect
HERE=pathlib.Path(__file__).parent
def source_preflight(stage,out,env):
    """Caller already completed actual source native first-run and owner login.
    No Inno build or EXE installer launch. Visible forms create synthetic halls.
    Native source management UI exports exact signed APKs; inspect public metadata.
    """
    stage=pathlib.Path(stage);out=pathlib.Path(out);out.mkdir(parents=True,exist_ok=False)
    data=pathlib.Path(env['LOCALAPPDATA'])/'MRASIM'
    assert (stage/'deployment/windows/MRASIM.Desktop.exe').is_file()
    assert env.get('QA_OWNER_PASSWORD'),'Existing source wizard owner credential needed in memory'
    e=dict(env,MRASIM_SOURCE_APK_PREFLIGHT='1',MRASIM_QA_INSTALL=str(stage),MRASIM_QA_DATA=str(data),PYTHONUTF8='1',PYTHONIOENCODING='utf-8')
    subprocess.run([sys.executable,str(HERE/'browser.py'),str(out/'browser')],env=e,check=True,timeout=360)
    subprocess.run(['powershell.exe','-NoProfile','-STA','-ExecutionPolicy','RemoteSigned','-File',str(HERE/'management.ps1'),'-Evidence',str(out),'-EngineeringSourceExportOnly','-NativeHost',str(stage/'deployment/windows/MRASIM.Desktop.exe')],env=e,check=True,timeout=1200)
    refs=inspect(stage,out,data)
    (out/'source-apk-preflight.json').write_text(json.dumps({'scope':'ENGINEERING_SOURCE','installer_constructed':False,'installer_executed':False,'public_apk_identity_verified':True,'exports':refs},ensure_ascii=False,indent=2),encoding='utf-8')
    return refs
if __name__=='__main__':
    source_preflight(sys.argv[1],sys.argv[2],os.environ)
