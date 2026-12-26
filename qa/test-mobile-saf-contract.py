"""Engineering source contract only; actual Android system interaction is not implied."""
from pathlib import Path
root=Path(__file__).resolve().parents[1]
def read(p):return (root/p).read_text(encoding='utf-8-sig')
main=read('src/deployment/android/src/org/mrasim/app/MainActivity.java')
manifest=read('src/deployment/android/AndroidManifest.xml.template')
assert 'onShowFileChooser' in main,'Android WebView has no actual system file chooser'
assert 'Intent.ACTION_OPEN_DOCUMENT' in main and 'Intent.ACTION_CREATE_DOCUMENT' in main,'Visible SAF open/save missing'
assert 'createWebMessageChannel' in main and 'postWebMessage' in main and 'https://app.mrasim.invalid' in main,'Origin-bound native file capability missing'
assert 'MrasimNative.file' not in main and '@JavascriptInterface public String save' not in main,'Broad file JavascriptInterface refused'
assert 'setAllowFileAccess(false)' in main and 'setAllowContentAccess(false)' in main,'WebView arbitrary file/content access must stay disabled'
assert 'MobileFileProvider' in manifest and 'android:exported="false"' in manifest,'Private bounded file provider missing'
assert 'READ_EXTERNAL_STORAGE' not in manifest and 'MANAGE_EXTERNAL_STORAGE' not in manifest,'No broad Android storage access permitted'
assert 'frame-src \'none\'' in main and 'frame-ancestors \'none\'' in main,'Bundled trusted top-level shell must prevent foreign frame access'
assert 'MobileFilePolicy.externalPostRoute' in main,'Existing native transport requires exact external access POST routes'
assert 'api.php?r=file&id=' in main,'Authorized attachment binary retrieval missing'
print('PASS exact Android SAF, origin, storage and route source contract (engineering only)')
