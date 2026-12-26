# Synthetic test-only TLS peer, never deployed. No request body logging.
import http.server, ssl, subprocess, sys, pathlib
root = pathlib.Path(sys.argv[1])
worker = sys.argv[2]
class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass
    def do_POST(self):
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if n < 1 or n > 1048576: raise ValueError()
            payload = self.rfile.read(n)
            if self.path == "/redirect/begin":
                self.send_response(302); self.send_header("Location", "/attachment/begin"); self.end_headers(); return
            action = self.path.removeprefix("/attachment/")
            if action not in ("begin", "chunk", "publish") or len(payload) != n: raise ValueError()
            p = subprocess.run(["php", worker, str(root / "fixture.json"), action], input=payload, capture_output=True, timeout=15)
            if p.returncode or not p.stdout or len(p.stdout) > 1048576: raise ValueError()
            self.send_response(200); self.send_header("Content-Length", str(len(p.stdout))); self.end_headers(); self.wfile.write(p.stdout)
        except Exception:
            self.send_response(409); self.end_headers()
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain(root / "cert.pem", root / "key.pem")
server.socket = ctx.wrap_socket(server.socket, server_side=True)
(root / "port").write_text(str(server.server_address[1]))
server.serve_forever()
