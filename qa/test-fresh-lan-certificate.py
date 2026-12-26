import hashlib, http.client, http.server, ipaddress, os, pathlib, socket, ssl, subprocess, sys, tempfile, threading
php, ps = sys.argv[1:3]
repo = pathlib.Path(__file__).resolve().parents[1]
cert_script = repo/'src/bin/local-certificate.php'
def run(root,*ips,success=True):
    result=subprocess.run([php,str(cert_script),str(root),*ips],capture_output=True,text=True)
    if (result.returncode==0)!=success:
        raise AssertionError(f'certificate unexpected exit={result.returncode}: {result.stdout!r} {result.stderr!r}')
    return result.stdout.strip()
def check(cond,message):
    if not cond: raise AssertionError(message)
    print('PASS',message,flush=True)
def verify_hello(root,host,expected=True):
    ctx=ssl.create_default_context(cafile=str(root/'server-ca.crt'))
    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self): self.send_response(200);self.end_headers();self.wfile.write(b'ok')
        def log_message(self,*args): pass
    server=http.server.HTTPServer(('127.0.0.1',0),Handler)
    sctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    sctx.load_cert_chain(str(root/'server.crt'),str(root/'server.key'))
    server.socket=sctx.wrap_socket(server.socket,server_side=True)
    t=threading.Thread(target=server.serve_forever,daemon=True);t.start()
    try:
        with socket.create_connection(('127.0.0.1',server.server_port),timeout=8) as raw:
            try:
                with ctx.wrap_socket(raw,server_hostname=host) as client:
                    client.sendall(b'GET / HTTP/1.0\r\nHost: localhost\r\n\r\n')
                    r=http.client.HTTPResponse(client);r.begin();assert r.status==200 and r.read()==b'ok'
                assert expected,'unexpected hostname accepted'
            except ssl.SSLCertVerificationError:
                if expected: raise
    finally:
        server.shutdown();server.server_close();t.join(timeout=3)
with tempfile.TemporaryDirectory() as tmp:
    temp=pathlib.Path(tmp)
    fresh=temp/'fresh';fresh.mkdir()
    fp=run(fresh,'192.168.10.21','172.16.4.9','10.45.1.2','192.168.10.21')
    import base64
    check(set(x.name for x in fresh.iterdir())=={'server-ca.crt','server.crt','server.key'},'only leaf key, leaf cert and public CA persisted')
    actual_fp=base64.b64encode(hashlib.sha256(ssl.PEM_cert_to_DER_cert((fresh/'server.crt').read_text())).digest()).decode('ascii')
    check(fp==actual_fp,'returned APK leaf pin unchanged format and exact SHA256')
    for host in ('localhost','127.0.0.1','192.168.10.21','172.16.4.9','10.45.1.2'): verify_hello(fresh,host)
    check(True,'real TLS+HTTP verifies all exact SANs via issued CA')
    for host in ('192.168.10.22','example.invalid','169.254.3.4','8.8.8.8'): verify_hello(fresh,host,False)
    check(True,'actual TLS rejects wrong DNS/IP hostnames')
    der=ssl._ssl._test_decode_cert(str(fresh/'server.crt'))
    check(set(der['subjectAltName'])=={('DNS','localhost'),('IP Address','127.0.0.1'),('IP Address','192.168.10.21'),('IP Address','172.16.4.9'),('IP Address','10.45.1.2')},'SAN contains exact unique loopback plus whitelisted addresses')
    original={p.name:p.read_bytes() for p in fresh.iterdir()}
    run(fresh,'10.255.1.2')
    check(original=={p.name:p.read_bytes() for p in fresh.iterdir()},'existing cert pair and CA immutable even when addresses change')
    for ip in ('0.0.0.0','127.0.0.1','169.254.0.1','8.8.8.8','172.32.0.1','192.168.001.1','10.1.1.1\nDNS:wrong','example.com','::1','255.255.255.255'):
        bad=temp/('bad'+str(len(list(temp.iterdir()))));bad.mkdir()
        run(bad,ip,success=False)
        check(not list(bad.iterdir()),'non-allowed SAN rejected with no artifacts: '+repr(ip))
    partial=temp/'partial';partial.mkdir();(partial/'server.key').write_bytes(b'preserve')
    run(partial,success=False);check((partial/'server.key').read_bytes()==b'preserve' and len(list(partial.iterdir()))==1,'partial existing pair fails closed and untouched')
    interrupted=temp/'interrupted';interrupted.mkdir();(interrupted/'server-cert.pending').write_bytes(b'interrupted')
    run(interrupted,success=False);check((interrupted/'server-cert.pending').read_bytes()==b'interrupted','interrupted publication marker blocks use')
    missingca=temp/'missingca';missingca.mkdir()
    for name in ('server.key','server.crt'): (missingca/name).write_bytes(original[name])
    run(missingca,success=False);check(not (missingca/'server-ca.crt').exists(),'signed leaf without CA rejected, no regeneration')
    legacy=temp/'legacy';legacy.mkdir()
    # The pre-upgrade self-signed leaf is a separate fixture, not accepted as CA for new peers.
    gen=temp/'legacy.php';gen.write_text("""<?php
$d=$argv[1];$conf=dirname($d).'/legacy.cnf';file_put_contents($conf,"[req]\\ndistinguished_name=dn\\n[dn]\\nCN=MRASIM legacy\\n");$opts=['config'=>$conf,'private_key_bits'=>2048,'private_key_type'=>OPENSSL_KEYTYPE_RSA];$k=openssl_pkey_new($opts);$csr=openssl_csr_new(['commonName'=>'MRASIM legacy'],$k,$opts);$c=openssl_csr_sign($csr,null,$k,30,$opts);if(!$k||!$c||!openssl_pkey_export_to_file($k,$d.'/server.key',null,$opts)||!openssl_x509_export_to_file($c,$d.'/server.crt'))exit(1);""")
    subprocess.run([php,str(gen),str(legacy)],check=True)
    old={p.name:p.read_bytes() for p in legacy.iterdir()}
    run(legacy,'192.168.1.2');check(old=={p.name:p.read_bytes() for p in legacy.iterdir()},'legacy self-signed pair retained exactly')
    insecure=temp/'insecure';insecure.mkdir()
    r=subprocess.run([ps,'-NoProfile','-File',str(repo/'src/deployment/windows/Ensure-LocalCertificate.ps1'),'-Php',php,'-DataRoot',str(insecure),'-CertificateScript',str(cert_script)],capture_output=True,text=True)
    check(r.returncode!=0 and not list(insecure.iterdir()),'fresh key generation refuses unprotected inherited DataRoot ACL')
    discovered=temp/'discovered';discovered.mkdir()
    sid=subprocess.run([ps,'-NoProfile','-Command','[Security.Principal.WindowsIdentity]::GetCurrent().User.Value'],capture_output=True,text=True,check=True).stdout.strip()
    subprocess.run(['icacls',str(discovered),'/inheritance:r','/grant:r',f'*{sid}:(OI)(CI)F','*S-1-5-18:(OI)(CI)F','*S-1-5-32-544:(OI)(CI)F'],check=True,capture_output=True,text=True)
    missing=temp/'missing-installed';missing.mkdir()
    subprocess.run(['icacls',str(missing),'/inheritance:r','/grant:r',f'*{sid}:(OI)(CI)F','*S-1-5-18:(OI)(CI)F','*S-1-5-32-544:(OI)(CI)F'],check=True,capture_output=True,text=True)
    (missing/'installation.json').write_text('{}')
    r=subprocess.run([ps,'-NoProfile','-File',str(repo/'src/deployment/windows/Ensure-LocalCertificate.ps1'),'-Php',php,'-DataRoot',str(missing),'-CertificateScript',str(cert_script)],capture_output=True,text=True)
    check(r.returncode!=0 and set(x.name for x in missing.iterdir())=={'installation.json'},'installed system missing all certificate files refuses automatic identity regeneration')
    run(missing,success=False);check(set(x.name for x in missing.iterdir())=={'installation.json'},'issuer itself will not regenerate lost installed identity')
    result=subprocess.run([ps,'-NoProfile','-File',str(repo/'src/deployment/windows/Ensure-LocalCertificate.ps1'),'-Php',php,'-DataRoot',str(discovered),'-CertificateScript',str(cert_script)],capture_output=True,text=True)
    if result.returncode: raise RuntimeError(result.stdout+' '+result.stderr)
    sans=dict(ssl._ssl._test_decode_cert(str(discovered/'server.crt')))['subjectAltName']
    lan={v for k,v in sans if k=='IP Address' and v!='127.0.0.1'}
    check(all(any(ipaddress.ip_address(v) in ipaddress.ip_network(n) for n in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16')) for v in lan),'Windows discovery only uses RFC1918 address SANs')
    verify_hello(discovered,'127.0.0.1')
    expected=subprocess.run([ps,'-NoProfile','-Command',"$a=@(Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred -Type Unicast | Where-Object { !$_.SkipAsSource } | Select-Object -ExpandProperty IPAddress); $a | ConvertTo-Json -Compress"],capture_output=True,text=True,check=True).stdout.strip()
    import json
    ips=json.loads(expected) if expected else []
    if isinstance(ips,str): ips=[ips]
    expected_ips={v for v in ips if any(ipaddress.ip_address(v) in ipaddress.ip_network(n) for n in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16'))}
    check(lan==expected_ips,'exact locally assigned usable private IPv4 set discovered by Windows helper')
    for host in lan: verify_hello(discovered,host)
    check(True,'fresh certificate helper produces trusted HTTPS on actual Windows runtime')
    env=os.environ.copy();env['MRASIM_KEY_ACL_TEST']=str(discovered/'server.key')
    key_rules=subprocess.run([ps,'-NoProfile','-Command',"(Get-Acl -LiteralPath $env:MRASIM_KEY_ACL_TEST).GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]) | Where-Object AccessControlType -eq Allow | ForEach-Object {$_.IdentityReference.Value}"],env=env,capture_output=True,text=True,check=True).stdout.splitlines()
    check(set(key_rules)<={sid,'S-1-5-18','S-1-5-32-544'} and sid in key_rules,'actual inherited leaf private key grants restricted to user/System/Administrators')
    mismatch=temp/'mismatch';mismatch.mkdir()
    for name in ('server.crt','server.key'): (mismatch/name).write_bytes(original[name])
    (mismatch/'server-ca.crt').write_bytes((discovered/'server-ca.crt').read_bytes())
    run(mismatch,success=False)
    check((mismatch/'server.crt').read_bytes()==original['server.crt'],'wrong CA rejected without identity replacement')
    over=temp/'overcap';over.mkdir()
    run(over,*[f'10.0.0.{i}' for i in range(1,18)],success=False)
    check(not list(over.iterdir()),'bounded address count enforced before publication')
    restored=temp/'restored';restored.mkdir()
    for name,blob in original.items(): (restored/name).write_bytes(blob)
    check(run(restored)==actual_fp,'restored leaf and public CA preserved with exact prior pin')
    verify_hello(restored,'192.168.10.21')
    check(True,'restored CA enables original trusted TLS identity, not automatic re-pin')
print('Fresh TLS Windows engineering tests passed.')
