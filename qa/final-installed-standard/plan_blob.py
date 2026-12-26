"""Materialize exact tracked Git blob, never normalize a mismatched pinned plan."""
import argparse,hashlib,pathlib,subprocess
REL='qa/final-ui/acceptance-plan.json'
def materialize(root,expected):
    root=pathlib.Path(root).resolve()
    raw=subprocess.check_output(['git','show','HEAD:'+REL],cwd=root)
    actual=hashlib.sha256(raw).hexdigest()
    if actual!=expected:raise ValueError('Exact committed plan blob SHA mismatch')
    p=root/REL
    # Windows autocrlf may materialize a different byte representation. Only
    # the exact independently pinned Git blob is authorized, not normalization.
    p.write_bytes(raw)
    if hashlib.sha256(p.read_bytes()).hexdigest()!=expected:raise ValueError('Materialized plan SHA mismatch')
    return p
def main():
    p=argparse.ArgumentParser();p.add_argument('expected');a=p.parse_args()
    out=materialize(pathlib.Path(__file__).resolve().parents[2],a.expected)
    print('Exact plan Git blob verified:',out.stat().st_size,'bytes',a.expected)
if __name__=='__main__':main()
