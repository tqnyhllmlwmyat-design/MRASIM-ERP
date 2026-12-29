"""Actual PHP API + SQL recovery on both engines; ephemeral fixture keys never packaged."""
import base64
import hashlib
import http.cookiejar
import json
import os
from pathlib import Path
import time
import urllib.request
import urllib.error
from nacl.public import PrivateKey, PublicKey, SealedBox
from nacl.signing import SigningKey, VerifyKey

def enc(v): return base64.urlsafe_b64encode(v).rstrip(b'=').decode()
def dec(v): return base64.urlsafe_b64decode(v+'='*(-len(v)%4))
box, signer = PrivateKey.generate(), SigningKey.generate()
key_dir=Path('src/config/recovery')
key_dir.mkdir(parents=True,exist_ok=True)
for kind,key in [('encryption',bytes(box.public_key)),('signing',bytes(signer.verify_key))]:
    (key_dir/f'developer_{kind}_public.key').write_text(enc(key))
base=f"http://127.0.0.1:{os.environ['QA_HTTP']}/api.php?r="
password=os.environ['QA_OWNER_PASSWORD']
def client(): return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def call(c,route,body=None,csrf=None):
    heads={'Accept':'application/json'}
    if body is not None: heads.update({'Content-Type':'application/json','X-CSRF-Token':csrf or ''})
    req=urllib.request.Request(base+route,data=None if body is None else json.dumps(body).encode(),headers=heads)
    try:
        with c.open(req,timeout=30) as res: return res.status,json.load(res)
    except urllib.error.HTTPError as err: return err.code,json.load(err)
def session(c):
    r=call(c,'session');assert r[0]==200,r
    return r[1]['data']
def invoke(c,action,data,expected=200,csrf=None):
    r=call(c,'action',{'action':action,'data':data},session(c)['csrf'] if csrf is None else csrf)
    assert r[0]==expected,(action,r)
    return r[1].get('data',{})
def assert_login(c,email,pw):
    invoke(c,'auth.login',{'email':email,'password':pw})
    assert session(c)['user']['id']
admin=client();assert_login(admin,'qaowner',password)
org=invoke(admin,'auth.recoveryKeys',{})
customer=client()
invoke(customer,'auth.signup',{'email':'qarecovery','password':password,'display_name':'Recovery Test','phone':'+967777000093'})
original=session(customer)['user']['id']
invoke(customer,'auth.logout',{})
invoke(customer,'auth.recoveryRequest',{'identity':'qarecovery'},419,csrf='invalid')
request=invoke(customer,'auth.recoveryRequest',{'identity':'qarecovery'})['request']
assert request.startswith('MRASIM-R48Q.')
invoke(admin,'auth.recoveryInspect',{'request':request})
invoke(admin,'auth.recoveryApprove',{'request':request},422)
approval=invoke(admin,'auth.recoveryApprove',{'request':request,'confirm_identity':True})['approval']
invoke(client(),'auth.recoveryComplete',{'approval':approval,'password':'Changed-Other-2026!'},403)
invoke(customer,'auth.recoveryVerify',{'approval':approval})
invoke(customer,'auth.recoveryComplete',{'approval':approval,'username':'qarecovered','password':'Changed-Other-2026!'})
invoke(customer,'auth.recoveryComplete',{'approval':approval,'password':'Changed-Other-2026!'},409)
assert_login(customer,'qarecovered','Changed-Other-2026!')
assert session(customer)['user']['id']==original
print('PASS customer recovery: authorization, CSRF, device binding, atomic replay, same SQL account')
guest=client()
wire=invoke(guest,'auth.recoveryRequest',{'identity':'qaowner'})['request']
invoke(admin,'auth.recoveryInspect',{'request':wire},403)
invoke(admin,'auth.recoveryApprove',{'request':wire,'confirm_identity':True},403)
env=json.loads(SealedBox(box).decrypt(dec(wire.split('.')[1])))
payload=json.loads(VerifyKey(dec(org['org_sign'])).verify(dec(env['payload']),dec(env['signature'])))
assert payload['owner'] is True and payload['org_box']==org['org_box']
payload.update(kind='APPROVAL',approver='DEVELOPER',request_digest=hashlib.sha256(wire.encode()).hexdigest(),expires=min(payload['expires'],int(time.time())+300))
def sign_approval(key):
    raw=json.dumps(payload,separators=(',',':')).encode()
    env=json.dumps({'payload':enc(raw),'signature':enc(key.sign(raw).signature)}).encode()
    return 'MRASIM-R48A.'+enc(SealedBox(PublicKey(dec(org['org_box']))).encrypt(env))
invoke(guest,'auth.recoveryVerify',{'approval':sign_approval(SigningKey.generate())},403)
approval=sign_approval(signer)
invoke(guest,'auth.recoveryVerify',{'approval':approval})
invoke(guest,'auth.recoveryComplete',{'approval':approval,'password':'Owner-Changed-2026!'})
invoke(guest,'auth.recoveryComplete',{'approval':approval,'password':'Owner-Changed-2026!'},409)
assert_login(guest,'qaowner','Owner-Changed-2026!')
print('PASS owner recovery: X25519/Ed25519 interoperability, unauthorized signer denied, admin forbidden, replay denied')
