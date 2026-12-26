#!/usr/bin/env bash
set -euo pipefail
work="$RUNNER_TEMP/mrasim-lan"
out=reports/lan-mobile
mkdir -p "$out"
MRASIM_STORAGE="$work/storage" MRASIM_TRUST_PROXY=1 MRASIM_BASE_URL=https://127.0.0.1:43790 php -S 127.0.0.1:43789 -t src/public > "$work/php.log" 2>&1 &
php_pid=$!
python qa/lan-mobile/tls.py "$work/tls/server.crt" "$work/tls/server.key" > "$work/tls.log" 2>&1 &
tls_pid=$!
blocked4=0; blocked6=0; uid="$(id -u)"
cleanup() {
  if [[ "$blocked6" == 1 ]]; then sudo ip6tables -D OUTPUT -m owner --uid-owner "$uid" '!' -o lo -j REJECT; fi
  if [[ "$blocked4" == 1 ]]; then sudo iptables -D OUTPUT -m owner --uid-owner "$uid" '!' -o lo -j REJECT; fi
  adb logcat -d -s chromium:E chromium:W AndroidRuntime:E > "$out/android-chromium-errors.txt" 2>&1 || true
  adb shell dumpsys webviewupdate > "$out/webview-provider.txt" 2>&1 || true
  cp "$work/tls.log" "$out/tls-requests.log" || true
  kill "$php_pid" "$tls_pid" 2>/dev/null || true
}
trap cleanup EXIT
for i in $(seq 1 25); do if curl --noproxy '*' -kfsS https://127.0.0.1:43790/ >/dev/null; then break; fi; sleep 1; done
adb install -r "$work/test.apk"
adb shell cmd connectivity airplane-mode disable || true
adb shell svc wifi enable || true
adb shell svc data enable || true
sleep 3
{ date -u; adb shell date -u; adb shell ip route; adb shell ip addr; } > "$out/device-network.txt"
adb shell 'toybox nc -w 2 10.0.2.2 43790 </dev/null' > "$out/alias-before-isolation.txt" 2>&1 || echo "TCP probe exited $?" >> "$out/alias-before-isolation.txt"
sudo iptables -I OUTPUT -m owner --uid-owner "$uid" '!' -o lo -j REJECT
blocked4=1
sudo ip6tables -I OUTPUT -m owner --uid-owner "$uid" '!' -o lo -j REJECT
blocked6=1
sudo iptables -C OUTPUT -m owner --uid-owner "$uid" '!' -o lo -j REJECT
sudo ip6tables -C OUTPUT -m owner --uid-owner "$uid" '!' -o lo -j REJECT
if curl --noproxy '*' --connect-timeout 2 --max-time 3 -kfsS https://1.1.1.1/ > /dev/null 2>&1; then echo 'WAN isolation failed'; exit 1; fi
curl --noproxy '*' -kfsS https://127.0.0.1:43790/ >/dev/null
printf 'IPv4 and IPv6 non-loopback runner UID egress rejected; WAN probe blocked; loopback TLS reachable.\n' > "$out/network-isolation.txt"
adb shell 'toybox nc -w 2 10.0.2.2 43790 </dev/null' > "$out/alias-after-isolation.txt" 2>&1 || echo "TCP probe exited $?" >> "$out/alias-after-isolation.txt"
python qa/lan-mobile/ui.py "$work/package"
