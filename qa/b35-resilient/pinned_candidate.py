"""Verify the exact already tested installer ZIP and materialize only its EXE and metadata."""
import hashlib,pathlib,shutil,sys,zipfile
ZIP_BYTES=1195686449
ZIP_SHA='d7102e6cad38a58336079be03025bded93e5aa6f3ccf8668ae5973573ab9cdcc'
archive=pathlib.Path(sys.argv[1]);dest=pathlib.Path(sys.argv[2])
assert archive.stat().st_size==ZIP_BYTES,'Previously tested ZIP byte count differs'
with archive.open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==ZIP_SHA,'Previously tested ZIP digest differs'
dest.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(archive) as z:
    exes=[n for n in z.namelist() if pathlib.PurePosixPath(n).name=='MRASIM_Setup_Offline_QA.exe']
    assert len(exes)==1,'Expected exactly one installer'
    names=[exes[0],str(pathlib.PurePosixPath(exes[0]).parent/'offline-installer-build.json')]
    for name in names:
        with z.open(name) as source,(dest/pathlib.PurePosixPath(name).name).open('wb') as out:shutil.copyfileobj(source,out,4*1024*1024)
print('Exact previously tested candidate ZIP verified; no rebuild performed',flush=True)
