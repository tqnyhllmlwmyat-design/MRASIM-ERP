"""Synthetic TLS terminator using the existing genuine runtime receiver worker.
Only route+status are logged; no body, signature, identity or keys."""
import http.server, ssl, subprocess, sys, pathlib, json, base64
root=pathlib.Path(sys.argv[1]);worker=sys.argv[2]
class Server(http.server.ThreadingHTTPServer):
    allow_reuse_address=True
class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self,*_):pass
    def do_POST(self):
        status=409;kind='UNKNOWN'
        try:
            if self.path not in ('/branch-policy.php','/branch-sync.php','/branch-attachment/begin','/branch-attachment/chunk','/branch-attachment/publish'):raise ValueError()
            n=int(self.headers.get('Content-Length','0'))
            if n<1 or n>1048576:raise ValueError()
            payload=self.rfile.read(n)
            if len(payload)!=n:raise ValueError()
            if self.path=='/branch-policy.php':
                purpose=json.loads(base64.b64decode(json.loads(payload)['body'],validate=True))['purpose']
                kind={'MRASIM_BRANCH_GLOBAL_POLICY_REQUEST_V1':'POLICY','MRASIM_BRANCH_INTENT_PULL_V1':'INTENT'}.get(purpose,'UNKNOWN')
            elif self.path=='/branch-sync.php':kind='BATCH'
            p=subprocess.run(['php',worker,str(root/'fixture.json'),self.headers.get('Content-Type',''),self.path],input=payload,capture_output=True,timeout=15)
            if p.returncode:raise ValueError()
            r=json.loads(p.stdout);body=r['body'].encode()
            status=r['status']
            self.send_response(status);self.send_header('Content-Type',r['content_type']);self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
        except Exception:
            self.send_response(409);self.end_headers()
        finally:
            with (root/'requests.jsonl').open('a',encoding='utf-8') as f:f.write(json.dumps({'path':self.path,'status':status,'kind':kind})+'\n')
server=Server(('127.0.0.1',43790),Handler)
ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(root/'server.crt',root/'server.key')
server.socket=ctx.wrap_socket(server.socket,server_side=True)
(root/'tls-ready').write_text('ready')
server.serve_forever()
