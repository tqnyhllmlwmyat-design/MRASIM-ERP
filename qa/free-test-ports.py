"""Select distinct available loopback ports for disposable HTTP test servers."""
import socket
import sys

count=int(sys.argv[1])
if not 1<=count<=8:raise SystemExit('Expected 1..8 ports')
listeners=[]
try:
    for _ in range(count):
        listener=socket.socket();listeners.append(listener)
        listener.bind(('127.0.0.1',0))
    print(' '.join(str(listener.getsockname()[1]) for listener in listeners))
finally:
    for listener in listeners:listener.close()
