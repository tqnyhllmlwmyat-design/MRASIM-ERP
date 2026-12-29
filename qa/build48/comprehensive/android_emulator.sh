#!/usr/bin/env bash
set -euo pipefail
mkdir -p reports
ADB="$ANDROID_HOME/platform-tools/adb"
function adb(){ timeout 90 "$ADB" "$@"; }
trap 'timeout 15 "$ADB" logcat -d -t 500 > reports/logcat.txt 2>&1 || true' EXIT
SDK="$ANDROID_HOME"
export PATH="$SDK/platform-tools:$PATH"
pkg=org.mrasim.i0123456789abcdef0123456789abcdef
adb install qa/MRASIM-QA.apk
adb shell pm path "$pkg" | grep '^package:'
adb shell dumpsys package "$pkg" > reports/before-update.txt
adb install -r qa/MRASIM-QA-v2.apk
adb shell dumpsys package "$pkg" > reports/after-update.txt
python - <<'PYUPDATE'
import re,pathlib
def info(name):
    text=pathlib.Path(name).read_text()
    return tuple(re.search(p,text).group(1).strip() for p in (r'(?:userId|appId)=(\d+)',r'firstInstallTime=(.*)',r'versionCode=(\d+)'))
before=info('reports/before-update.txt');after=info('reports/after-update.txt')
assert before[:2]==after[:2] and int(after[2])>int(before[2]),(before,after)
print('PASS installed update preserves original app identity')
PYUPDATE
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
test "$(adb shell settings get global airplane_mode_on | tr -d '\r')" = "1"
adb logcat -c
for n in 1 2; do
  adb shell am force-stop "$pkg"
  adb shell am start -W -n "$pkg/org.mrasim.app.MainActivity"
  success=0
  for i in $(seq 1 12); do
    sleep 5
    if adb shell uiautomator dump /sdcard/mrasim-ui.xml >/dev/null 2>&1; then
      adb pull /sdcard/mrasim-ui.xml "reports/offline-$n.xml" >/dev/null
      if python -c 'import sys,xml.etree.ElementTree as E; x=E.parse(sys.argv[1]); text=" ".join((n.get("text","")+" "+n.get("content-desc","")) for n in x.iter("node")); sys.exit(0 if "MRASIM Build48 QA" in text and "القاعات" in text else 1)' "reports/offline-$n.xml"; then success=1; break; fi
    fi
  done
  adb exec-out screencap -p > "reports/offline-$n.png"
  adb shell pidof "$pkg"
  test "$success" = "1"
done
adb logcat -d -b crash > reports/crash.log
if grep -F "$pkg" reports/crash.log; then exit 1; fi
printf '%s\n' 'PASS APK installed and launched' 'PASS airplane mode enabled' 'PASS branded visitor UI rendered offline' 'PASS cold restart retained local visitor shell' > reports/android-qa.txt
