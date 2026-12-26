"""Only ephemeral generated localhost certificate on disposable GitHub Windows runner."""
import hashlib,os,pathlib,re,ssl,subprocess,sys
def _run(args,timeout=20):
 return subprocess.run(list(map(str,args)),capture_output=True,text=True,timeout=timeout,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
class FixtureTrust:
 def __init__(self,certificate):
  if os.name!='nt' or os.environ.get('GITHUB_ACTIONS')!='true' or os.environ.get('RUNNER_ENVIRONMENT')!='github-hosted':
   raise RuntimeError('Disposable GitHub-hosted Windows runner required')
  self.cert=pathlib.Path(certificate).resolve()
  private=pathlib.Path(os.environ['RUNNER_TEMP']).resolve()
  if not self.cert.is_file() or self.cert.is_symlink() or private not in self.cert.parents:
   raise RuntimeError('Private fixture certificate required')
  pem=self.cert.read_text(encoding='ascii')
  der=ssl.PEM_cert_to_DER_cert(pem)
  self.thumb=hashlib.sha1(der).hexdigest().upper()
  self.sha=hashlib.sha256(der).hexdigest().upper()
  assert re.fullmatch('[A-F0-9]{40}',self.thumb)
  self.owned=False
 def stored(self):
  script="$ErrorActionPreference='Stop';$p='Cert:\\LocalMachine\\Root\\%s';if(Test-Path -LiteralPath $p){$c=Get-Item -LiteralPath $p;[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($c.RawData))}else{'ABSENT'}"%self.thumb
  r=_run(['pwsh.exe','-NoProfile','-NonInteractive','-Command',script])
  if r.returncode:raise RuntimeError('Cannot verify exact fixture certificate store')
  value=r.stdout.strip()
  if value not in ('ABSENT',self.sha):raise RuntimeError('Unexpected certificate store digest')
  return value
 def install(self):
  if self.stored()!='ABSENT':raise RuntimeError('Generated fixture certificate already exists')
  self.owned=True
  r=_run(['certutil.exe','-f','-addstore','Root',self.cert])
  if r.returncode or self.stored()!=self.sha:raise RuntimeError('Exact local machine fixture root trust not installed')
 def remove(self):
  if not self.owned:return
  state=self.stored()
  if state==self.sha:
   r=_run(['certutil.exe','-f','-delstore','Root',self.thumb])
   if r.returncode:raise RuntimeError('Exact fixture certificate removal failed')
  if self.stored()!='ABSENT':raise RuntimeError('Fixture certificate removal not verified')
  self.owned=False
