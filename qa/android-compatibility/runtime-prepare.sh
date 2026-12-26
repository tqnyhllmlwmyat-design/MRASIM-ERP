#!/usr/bin/env bash
set -euo pipefail
work="$RUNNER_TEMP/mrasim-lan"
mkdir -p "$work/storage" "$work/tls" "$work/assets/site" "$work/res/values" "$work/res/drawable" "$work/res/mipmap" "$work/classes" "$work/dex" reports/lan-mobile
MRASIM_STORAGE="$work/storage" MRASIM_TRUST_PROXY=1 MRASIM_BASE_URL=https://127.0.0.1:43790 php src/bin/install.php --demo
# Synthetic certificate backdated 24h to rule out emulator clock drift at boot.
python - "$work/tls" <<'PY'
import sys, pathlib, ipaddress
from datetime import datetime, timedelta, timezone
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
p=pathlib.Path(sys.argv[1]); k=rsa.generate_private_key(public_exponent=65537,key_size=2048)
name=x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'MRASIM LAN QA')])
now=datetime.now(timezone.utc)
cert=(x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(k.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now-timedelta(days=1)).not_valid_after(now+timedelta(days=2)).add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address('127.0.0.1')),x509.IPAddress(ipaddress.ip_address('10.0.2.2'))]),critical=False).sign(k,hashes.SHA256()))
(p/'server.key').write_bytes(k.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
(p/'server.crt').write_bytes(cert.public_bytes(serialization.Encoding.PEM))
(p/'server.der').write_bytes(cert.public_bytes(serialization.Encoding.DER))
PY
cp -r src/public/{css,js,assets,icons} "$work/assets/site/"
cp src/public/icons/icon-192.png "$work/res/drawable/logo.png"
cp src/public/icons/icon-192.png "$work/assets/site/icons/organization.png"
cp src/public/icons/icon-192.png "$work/res/mipmap/ic_launcher.png"
echo '<resources><string name="app_name">MRASIM LAN QA</string></resources>' > "$work/res/values/strings.xml"
python - "$work" <<'PY'
import sys,sqlite3,pathlib,hashlib,base64,json
p=pathlib.Path(sys.argv[1]); db=sqlite3.connect('file:'+str(p/'storage/mrasim.sqlite')+'?mode=ro',uri=True)
org=db.execute("SELECT lower(hex(id)) FROM org_units WHERE unit_kind='ORG'").fetchone()[0]
pkg='org.mrasim.i'+org
site=p/'assets/site'; source=pathlib.Path('src/public/index.php').read_text()
(site/'index.html').write_text(source[source.index('<!doctype html>'):])
(site/'installation.json').write_text(json.dumps({'name':'MRASIM LAN QA','orgId':org,'targetId':org,'targetKind':'ORG','package':pkg,'endpoint':'https://10.0.2.2:43790/','pin':base64.b64encode(hashlib.sha256((p/'tls/server.der').read_bytes()).digest()).decode()}))
(p/'AndroidManifest.xml').write_text(pathlib.Path('src/deployment/android/AndroidManifest.xml.template').read_text().replace('__PACKAGE__',pkg).replace('__VERSION__','1'))
(p/'package').write_text(pkg)
PY
bt="$ANDROID_HOME/build-tools/35.0.0"
jar="$ANDROID_HOME/platforms/android-35/android.jar"
"$bt/aapt2" compile --dir "$work/res" -o "$work/compiled.zip"
"$bt/aapt2" link -I "$jar" --manifest "$work/AndroidManifest.xml" -A "$work/assets" -o "$work/base.apk" "$work/compiled.zip"
javac -encoding UTF-8 -source 8 -target 8 -classpath "$jar" -d "$work/classes" src/deployment/android/src/org/mrasim/app/MainActivity.java src/deployment/android/src/org/mrasim/app/WebViewCompatibility.java
find "$work/classes" -name '*.class' -print0 | xargs -0 "$bt/d8" --min-api 23 --lib "$jar" --output "$work/dex"
(cd "$work/dex" && zip -q "$work/base.apk" classes*.dex)
"$bt/zipalign" -f 4 "$work/base.apk" "$work/aligned.apk"
keytool -genkeypair -alias qatest -keyalg RSA -keysize 2048 -validity 3 -storetype PKCS12 -keystore "$work/test.p12" -storepass qa-test-only-password -keypass qa-test-only-password -dname 'CN=MRASIM synthetic QA only' >/dev/null 2>&1
"$bt/apksigner" sign --ks "$work/test.p12" --ks-key-alias qatest --ks-pass pass:qa-test-only-password --out "$work/test.apk" "$work/aligned.apk"
"$bt/apksigner" verify --verbose "$work/test.apk" > reports/lan-mobile/apk-verification.txt
printf 'Test-only APK compiled compatibility-guard native Java source and public assets; NOT Windows-exported APK.\n' > reports/lan-mobile/build-scope.txt
sha256sum "$work/test.apk" src/deployment/android/src/org/mrasim/app/MainActivity.java >> reports/lan-mobile/build-scope.txt
git rev-parse HEAD >> reports/lan-mobile/build-scope.txt
