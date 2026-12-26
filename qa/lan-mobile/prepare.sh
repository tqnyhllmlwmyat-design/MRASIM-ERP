#!/usr/bin/env bash
set -euo pipefail
work="$RUNNER_TEMP/mrasim-lan"
mkdir -p "$work/storage" "$work/tls" "$work/assets/site" "$work/res/values" "$work/res/drawable" "$work/res/mipmap" "$work/classes" "$work/dex" reports/lan-mobile
MRASIM_STORAGE="$work/storage" MRASIM_TRUST_PROXY=1 MRASIM_BASE_URL=https://127.0.0.1:43790 php src/bin/install.php --demo
openssl req -x509 -nodes -newkey rsa:2048 -keyout "$work/tls/server.key" -out "$work/tls/server.crt" -days 2 -subj '/CN=MRASIM LAN QA' -addext 'subjectAltName=IP:127.0.0.1,IP:10.0.2.2' > /dev/null 2>&1
openssl x509 -in "$work/tls/server.crt" -outform DER > "$work/tls/server.der"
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
javac -encoding UTF-8 -source 8 -target 8 -classpath "$jar" -d "$work/classes" src/deployment/android/src/org/mrasim/app/MainActivity.java
find "$work/classes" -name '*.class' -print0 | xargs -0 "$bt/d8" --min-api 23 --lib "$jar" --output "$work/dex"
(cd "$work/dex" && zip -q "$work/base.apk" classes*.dex)
"$bt/zipalign" -f 4 "$work/base.apk" "$work/aligned.apk"
keytool -genkeypair -alias qatest -keyalg RSA -keysize 2048 -validity 3 -storetype PKCS12 -keystore "$work/test.p12" -storepass qa-test-only-password -keypass qa-test-only-password -dname 'CN=MRASIM synthetic QA only' >/dev/null 2>&1
"$bt/apksigner" sign --ks "$work/test.p12" --ks-key-alias qatest --ks-pass pass:qa-test-only-password --out "$work/test.apk" "$work/aligned.apk"
"$bt/apksigner" verify --verbose "$work/test.apk" > reports/lan-mobile/apk-verification.txt
printf 'Test-only APK compiled unchanged native MainActivity.java and public assets; NOT Windows-exported APK.\n' > reports/lan-mobile/build-scope.txt
sha256sum "$work/test.apk" src/deployment/android/src/org/mrasim/app/MainActivity.java >> reports/lan-mobile/build-scope.txt
git rev-parse HEAD >> reports/lan-mobile/build-scope.txt
