"""Loopback-only HTTPS reverse proxy for the synthetic PHP service."""
import http.client
import http.server
import ssl
import sys
class Proxy(http.server.BaseHTTPRequestHandler):
    protocol_version='HTTP/1.0'
    def forward(self):
        n=int(self.headers.get('Content-Length','0'))
        if n>12000000: self.send_error(413); return
        data=self.rfile.read(n) if n else None
        h={k:v for k,v in self.headers.items() if k.lower() not in ('connection','transfer-encoding','x-forwarded-proto')}
        h['X-Forwarded-Proto']='https'
        c=http.client.HTTPConnection('127.0.0.1',43789,timeout=15)
        try:
            c.request(self.command,self.path,body=data,headers=h)
            r=c.getresponse(); body=r.read()
            agent=self.headers.get('User-Agent','')
            print(self.command,self.path.split('?')[0],r.status,'native-android' if 'Dalvik' in agent else 'other',flush=True)
            self.send_response(r.status)
            for k,v in r.getheaders():
                if k.lower() not in ('content-length','connection','transfer-encoding','server','date'): self.send_header(k,v)
            self.send_header('Content-Length',str(len(body))); self.end_headers()
            if self.command!='HEAD': self.wfile.write(body)
        finally: c.close()
    do_GET=do_POST=do_HEAD=forward
    def log_message(self,*args): pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',43790),Proxy)
ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);ctx.load_cert_chain(sys.argv[1],sys.argv[2]);server.socket=ctx.wrap_socket(server.socket,server_side=True)
server.serve_forever()
