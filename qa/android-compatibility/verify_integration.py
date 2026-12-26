from pathlib import Path
import re
root=Path('src/deployment/android')
manifest=(root/'AndroidManifest.xml.template').read_text()
assert 'android:minSdkVersion="23"' in manifest and 'android:targetSdkVersion="35"' in manifest, "No Android SDK promise change"
src=(root/'src/org/mrasim/app/MainActivity.java').read_text()
guard='WebViewCompatibility.isKnownUnsupported('
assert guard in src and 'showWebViewCompatibilityNotice' in src
assert src.index(guard)<src.index('openOrCreateDatabase('), "Guard before local DB opening"
assert src.index(guard)<src.index('addJavascriptInterface('), "Guard before bridge exposure"
assert 'WebView.setWebContentsDebuggingEnabled(false)' in src
assert 's.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW)' in src
assert 'Untrusted organization server' in src
export=Path('src/deployment/windows/Export-Android.ps1').read_text(encoding='utf-8-sig')
assert 'WebViewCompatibility.java' in export and '$java,$compatibility' in export
print('PASS source integration: guard before data/bridge, SDK floor unchanged, security controls retained, export compiles both sources')
