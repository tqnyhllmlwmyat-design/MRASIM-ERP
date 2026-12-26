import hashlib, http.client, json, ssl, sys
from pathlib import Path
cert, phase = sys.argv[1:]
ca = Path(cert).with_name('server-ca.crt')
ctx = ssl.create_default_context(cafile=str(ca) if ca.is_file() else cert)
# Python 3.13's strict CA chain flags may reject a directly trusted
# self-signed leaf but not an exact explicitly trusted leaf. Do not disable
# certificate verification or hostname checking.
expected = hashlib.sha256(ssl.PEM_cert_to_DER_cert(open(cert).read())).hexdigest()
routes = ['/branch-sync.php','/branch-policy.php','/branch-attachment/begin','/branch-attachment/chunk','/branch-attachment/publish']
spoof = {'MRASIM_BRANCH_TLS':'1','MRASIM_BRANCH_PATH':'/branch-sync.php','HTTPS':'on','X-Forwarded-Proto':'https'}
def req(path, tls=True, headers=None, method='POST'):
    con = http.client.HTTPSConnection('localhost',43790,context=ctx,timeout=10) if tls else http.client.HTTPConnection('127.0.0.1',43789,timeout=10)
    try:
        con.connect()
        if tls:
            assert hashlib.sha256(con.sock.getpeercert(binary_form=True)).hexdigest()==expected, 'wrong certificate'
        h={'Content-Type':'application/json'};h.update(headers or {})
        con.request(method,path,body=b'{}' if method=='POST' else None,headers=h)
        r=con.getresponse()
        return r.status,r.read(),dict(r.getheaders())
    finally: con.close()
def check(cond,msg):
    if not cond: raise AssertionError(msg)
    print('PASS '+msg,flush=True)
def gate(path,status,tls=True,headers=None):
    code,body,h=req(path,tls,headers)
    check(code==status and body==b'{"error":"receiver_unavailable"}' and 'no-store' in h.get('Cache-Control',''),
          f'actual product route {path} status {status} (observed {code})')
if phase=='product':
    for path in routes: gate(path,503)
    gate('/branch-sync.php',403,False,spoof)
    for path in routes: gate(path+'?unexpected=1',404)
    for tls in [False,True]:
        for path in ['/branch-attachment','/branch-attachment/unknown','/branch-attachment/publish/extra','/branch-sync.php/extra','/branch-policy','/branch-policy/extra','/branch-policy.php/extra']:
            code,_,_=req(path,tls,spoof)
            check(code==404,f'unknown reserved branch route blocked {path} TLS={tls} (observed {code})')
    for path in routes[1:]:
        code,_,_=req(path,False,spoof)
        check(code==404,f'HTTP reserved route blocked {path} despite spoof headers')
    for tls in [False,True]:
        code,body,_=req('/qa-caddy-static.txt',tls,method='GET')
        check(code==200 and body==b'static-route-unchanged',f'normal static route on TLS={tls}')
        code,_,headers=req('/index.php',tls,method='GET')
        check(code==200 and headers.get('X-Mrasim-Public-Shell')=='1',f'normal PHP shell on TLS={tls}')
elif phase=='probe':
    for path in routes:
        code,body,_=req(path,True,spoof)
        data=json.loads(body)
        check(code==200 and data['branch_tls']=='1' and data['https'].lower()=='on' and data['original']==path,
              f'exact FastCGI TLS and original path for {path}')
        code,body,_=req(path+'?probe=1',True)
        data=json.loads(body)
        check(code==200 and data['original']==path+'?probe=1',f'FastCGI original URI preserves query for {path}')
    code,body,_=req('/branch-sync.php',False,spoof)
    data=json.loads(body)
    check(code==200 and data['branch_tls'] is None and data['original'] is None and (data['https'] or '').lower()!='on',
          'HTTP client cannot spoof trusted FastCGI branch TLS or original path variables')
else: raise AssertionError('unknown fixture phase')
