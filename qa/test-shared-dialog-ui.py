"""Exercise the real shared form dialog during delayed save, error and retry."""
import mimetypes
import os
import json
import hashlib
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]/'src/public'
def serve(route):
    path=urlparse(route.request.url).path
    if path=='/':
        route.fulfill(content_type='text/html',body='<html><body><dialog id="dialog"></dialog><div id="toast" hidden></div></body></html>')
        return
    file=root/path.lstrip('/')
    if file.is_file():route.fulfill(path=str(file),content_type=mimetypes.guess_type(str(file))[0] or 'application/octet-stream')
    else:route.fulfill(status=404)

with sync_playwright() as pw:
    browser=pw.chromium.launch(**({'channel':'msedge'} if os.name=='nt' else {}))
    page=browser.new_page();page.route('**/*',serve);page.goto('http://127.0.0.1:43184/')
    page.evaluate("""async()=>{
      const {formDialog}=await import('/js/shared.js');window.__runs=0;
      formDialog({title:'Save',body:'<input name="name" value="Example">',onSubmit:()=>{
        window.__runs++;return new Promise(resolve=>{window.__settle=resolve;});
      }});
    }""")
    page.locator('#dialog [type=submit]').click()
    assert page.locator('#dialog form').get_attribute('class').find('submitting')>=0
    assert page.locator('.dialog-content').evaluate('(el)=>el.inert')
    page.evaluate("document.querySelector('#dialog form').requestSubmit()")
    page.keyboard.press('Escape');page.keyboard.press('Escape')
    page.evaluate("document.querySelector('#dialog .cancel-dialog').click();document.querySelector('#dialog .dialog-close').click()")
    assert page.locator('#dialog').get_attribute('open') is not None
    assert page.evaluate('__runs')==1
    page.evaluate('__settle({})');page.locator('#dialog').wait_for(state='hidden')
    page.evaluate("""async()=>{const {formDialog}=await import('/js/shared.js');window.__tries=0;
      formDialog({title:'Retry',body:'<input name="name" value="Example">',onSubmit:async()=>{
        if(++window.__tries===1)throw new Error('Expected failure');return {};
      }});
    }""")
    page.locator('#dialog [type=submit]').click();page.locator('.form-error').wait_for(state='visible')
    assert page.locator('.form-error').inner_text()=='Expected failure'
    assert page.locator('#dialog [type=submit]').is_enabled()
    assert page.locator('#dialog .cancel-dialog').is_enabled()
    assert page.locator('#dialog input').input_value()=='Example'
    assert not page.locator('.dialog-content').evaluate('(el)=>el.inert')
    page.locator('#dialog [type=submit]').click();page.locator('#dialog').wait_for(state='hidden')
    assert page.evaluate('__tries')==2
    requests=[]
    failures=[True,False,True,False]
    def api(route):
        endpoint=urlparse(route.request.url).query
        if 'r=action' in endpoint:
            payload=route.request.post_data_json
            if payload.get('action')=='retry.key':
                # Match the current server contract: issue an opaque, stable key
                # for the canonical command without treating this read as a write.
                key=hashlib.sha256(json.dumps(payload['data'],sort_keys=True,separators=(',',':')).encode()).hexdigest()
                data={'key':key}
            else:
                requests.append(payload)
                if failures.pop(0):route.abort('failed');return
                data={'id':'saved','message':'Saved'}
        elif 'r=session' in endpoint:
            data={'user':{'id':'qa'},'csrf':'qa','org':{'id':'org'},'units':[]}
        elif 'r=public' in endpoint:data={'org':{},'branches':[],'items':[]}
        else:data={}
        route.fulfill(content_type='application/json',body=json.dumps({'ok':True,'data':data}))
    page.route('**/api.php?*',api)
    for changed in [False,True]:
        page.evaluate("""async()=>{
          const {state}=await import('/js/shared.js');state.session={user:{id:'qa'},csrf:'qa'};
          const {transaction}=await import('/js/admin-screens.js');
          transaction('catalog.save',null,'Save','<input name="name" value="Initial">');
        }""")
        page.locator('#dialog [type=submit]').click();page.locator('.form-error').wait_for(state='visible')
        if changed:page.locator('#dialog input').fill('Corrected')
        page.locator('#dialog [type=submit]').click();page.locator('#dialog').wait_for(state='hidden')
    assert not failures and len(requests)==4
    assert requests[0]['requestId']==requests[1]['requestId']
    assert requests[0]['data']==requests[1]['data']
    assert requests[2]['requestId']!=requests[3]['requestId']
    assert requests[3]['data']['name']=='Corrected'
    browser.close()
print('PASS delayed save, duplicate-submit prevention, repeated Escape, retry identity and corrected input')
