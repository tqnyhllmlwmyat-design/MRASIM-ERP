# Synthetic test-only trusted TLS terminator; no raw request logging.
import http.server, ssl, subprocess, sys, pathlib, json
root = pathlib.Path(sys.argv[1]); worker = sys.argv[2]
class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *_): pass
    def do_POST(self):
        try:
            n = int(self.headers.get("Content-Length","0"))
            if n < 1 or n > 1048576: raise ValueError()
            payload = self.rfile.read(n)
            if len(payload) != n: raise ValueError()
            p = subprocess.run(["php",worker,str(root/"fixture.json"),self.headers.get("Content-Type",""),self.path], input=payload,capture_output=True,timeout=15)
            if p.returncode:
                with (root/'worker.err').open('ab') as f: f.write(p.stderr[:1024])
                raise ValueError()
            r=json.loads(p.stdout); body=r["body"].encode()
            self.send_response(r["status"]); self.send_header("Content-Type",r["content_type"]); self.send_header("Content-Length",str(len(body))); self.end_headers(); self.wfile.write(body)
        except Exception:
            self.send_response(409); self.end_headers()
server=http.server.ThreadingHTTPServer(("127.0.0.1",int(sys.argv[3])),Handler)
ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(root/"cert.pem",root/"key.pem")
server.socket=ctx.wrap_socket(server.socket,server_side=True)
(root/"port").write_text(str(server.server_address[1]));server.serve_forever()
