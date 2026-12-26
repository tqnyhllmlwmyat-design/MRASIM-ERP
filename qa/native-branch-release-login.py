"""Actual managed Windows Caddy/PHP/MySQL, synthetic browser login by visible form."""
import sys,ssl,urllib.request,json,os
from playwright.sync_api import sync_playwright
ip,ca,staff,org,branch=sys.argv[1:]
# Verify HTTPS on the actual selected private LAN interface with issuer trust;
# this is a technical transport check, not a substitute for the visible login.
ctx=ssl.create_default_context(cafile=ca)
with urllib.request.urlopen('https://'+ip+':43790/api.php?r=session',context=ctx,timeout=15) as response:
    public=json.load(response)
assert public['ok'] and public['data']['org']['id']==org and public['data']['user'] is None
print('PASS actual HTTPS private LAN endpoint, SAN and local CA verified')
with sync_playwright() as p:
    browser=p.chromium.launch(channel='msedge')
    page=browser.new_page(viewport={'width':1440,'height':960})
    page.goto('http://127.0.0.1:43789/#/login?mode=staff')
    page.locator('input[name=email]').fill('localqa')
    page.locator('input[name=password]').fill('Synthetic-Branch-Password-987!')
    with page.expect_response(lambda r:'api.php' in r.url and 'auth.login' in r.request.post_data if r.request.post_data else False,timeout=15000) as login:
        page.locator('form').get_by_role('button',name='تسجيل الدخول',exact=True).click()
    outcome=login.value.json()
    assert outcome.get('ok') is True
    # Observe the real browser's authenticated session response; never send a
    # login request from an API client or create session via database fixtures.
    with page.expect_response(lambda r:'api.php?r=session' in r.url,timeout=20000) as session:
        page.reload()
    value=session.value.json()['data']
    assert value['org']['id']==org and value['user']['id']==staff and value['staff'] is True
    assert branch in value['units'] and org not in value['units']
    print('PASS visible staff login exact verified organization and independent branch scope')
    browser.close()
