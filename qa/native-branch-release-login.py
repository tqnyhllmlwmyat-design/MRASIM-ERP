"""Actual managed Windows Caddy/PHP/MySQL, synthetic browser login by visible form."""
import sys,ssl,urllib.request,json,os
from playwright.sync_api import sync_playwright
ip,ca,staff,org,branch=sys.argv[1:]
# Verify HTTPS on the actual selected private LAN interface with issuer trust;
# this is a technical transport check, not a substitute for the visible login.
ctx=ssl.create_default_context(cafile=ca)
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPSHandler(context=ctx))
with opener.open('https://'+ip+':43790/api.php?r=session',timeout=15) as response:
    public=json.load(response)
assert public['ok'] and public['data']['org']['id']==org and public['data']['user'] is None
print('PASS actual HTTPS private LAN endpoint, SAN and local CA verified')
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge')
    page=browser.new_page(viewport={'width':1440,'height':960})
    page.goto('http://127.0.0.1:43789/#/login?mode=staff')
    form=page.locator('form[data-p-form="login"]');form.wait_for(timeout=15000)
    form.locator('input[name=email]').fill('localqa')
    form.locator('input[name=password]').fill('Synthetic-Branch-Password-987!')
    with page.expect_response(lambda r:'r=action' in r.url and r.request.method=='POST',timeout=15000) as login:
        form.locator('button[type=submit]').click()
    outcome=login.value.json()
    assert outcome.get('ok') is True
    page.locator('.erp-shell').wait_for(state='visible',timeout=15000)
    # Observe the real browser's authenticated session response; never send a
    # login request from an API client or create session via database fixtures.
    with page.expect_response(lambda r:'api.php?r=session' in r.url,timeout=20000) as session:
        page.reload()
    value=session.value.json()['data']
    assert value['org']['id']==org and value['user']['id']==staff and value['staff'] is True
    assert branch in value['units'] and org not in value['units']
    print('PASS visible staff login exact verified organization and independent branch scope')
    browser.close()
