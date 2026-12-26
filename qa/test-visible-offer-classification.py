"""Actual owner visible classification and catalog display; synthetic independent fixture only prepares organization, two branches and legacy records."""
import json,os
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
f=json.loads(Path(os.environ['QA_CATALOG_FIXTURE']).read_text());out=Path('reports/offer-classification');out.mkdir(parents=True,exist_ok=True)
base='http://127.0.0.1:43190'
def snap(p,n):p.screenshot(path=str(out/(os.environ['QA_DB_LABEL']+'-'+n+'.png')),full_page=True,mask=[p.locator('input[type=password]')])
def click(p,s):p.locator(s).first.wait_for(state='visible',timeout=25000);p.locator(s).first.click()
def services(p):
 if '#/services' in p.url:return
 if not p.locator('a[href="#/services"]:visible').count():click(p,'a[href="#/resources"]:visible')
 click(p,'a[href="#/services"]:visible')
def new_offer(p,name,code,unit,classification):
 services(p);click(p,'a[href*="#/resource-edit"][href*="kind=SERVICE"]:visible')
 p.get_by_role('button',name='إضافة البيانات',exact=True).click()
 d=p.locator('#dialog[open]');d.locator('[name=name]').fill(name);d.locator('[name=item_code]').fill(code);d.locator('[name=unit_id]').select_option(unit);d.locator('[name=base_price]').fill('100');d.locator('[name=is_public]').check()
 snap(p,code+'-visible-form');d.locator('[name=offering]').select_option(classification)
 d.locator('button[type=submit]').click();expect(d).to_have_count(0,timeout=25000)
 services(p)
 tr=p.locator('tr').filter(has_text=name);expect(tr).to_be_visible(timeout=20000)
 href=tr.locator('a[href^="#/resource-edit/"]').first.get_attribute('href');assert href
 return href.split('/')[-1]
def edit(p,id,classification=None):
 services(p);click(p,'a[href="#/resource-edit/'+id+'"]:visible');click(p,'[data-erp-do=catalog-save]:visible')
 d=p.locator('#dialog[open]');expect(d.locator('[name=offering]')).to_be_visible()
 if classification is not None:d.locator('[name=offering]').select_option(classification)
 return d
with sync_playwright() as pw:
 browser=pw.chromium.launch(headless=True);p=browser.new_page(viewport={'width':1440,'height':1000});p.goto(base)
 frm=p.locator('form[data-p-form=login]');frm.locator('[name=email]').fill('owner@catalog.invalid');frm.locator('[name=password]').fill('CatalogQaOwner-2026!');frm.locator('button[type=submit]').click();p.locator('.erp-shell').wait_for(state='visible',timeout=30000)
 offer=new_offer(p,'عرض مرئي جديد ألف','QA-VIS-OFFER',f['a'],'OFFER')
 package=new_offer(p,'باقة مرئية جديدة باء','QA-VIS-PACKAGE',f['b'],'PACKAGE')
 d=edit(p,offer);expect(d.locator('[name=offering]')).to_have_value('OFFER');d.locator('[name=description]').fill('وصف التعديل المرئي');d.locator('button[type=submit]').click();expect(d).to_have_count(0,timeout=25000)
 d=edit(p,package);expect(d.locator('[name=offering]')).to_have_value('PACKAGE');d.locator('button[type=submit]').click();expect(d).to_have_count(0,timeout=25000)
 # Legacy EXTRA remains a valid service and unknown classification is not silently normalized.
 d=edit(p,f['ids']['aservice']);expect(d.locator('[name=offering]')).to_have_value('__KEEP__');d.locator('[name=description]').fill('تعديل وصف خدمة قديمة');d.locator('button[type=submit]').click();expect(d).to_have_count(0,timeout=25000)
 d=edit(p,f['unsupported']['unknown-service']);expect(d.locator('[name=offering]')).to_have_value('__KEEP__');d.locator('[name=description]').fill('تعديل وصف التصنيف القديم');d.locator('button[type=submit]').click();expect(d).to_have_count(0,timeout=25000)
 guest=browser.new_page(viewport={'width':1440,'height':1000});guest.goto(base);guest.get_by_role('link',name='بوابة عملاء المنشأة').first.click();guest.get_by_role('link',name='دليل المنشأة',exact=True).first.click()
 area=guest.locator('[data-p-catalog]');expect(area).to_be_visible()
 for id,name,branch in [(offer,'عرض مرئي جديد ألف','فرع الكتالوج ألف'),(package,'باقة مرئية جديدة باء','فرع الكتالوج باء')]:
  card=area.locator('[data-p-catalog-item="'+id+'"]');expect(card).to_contain_text(name);expect(card).to_contain_text(branch)
 snap(guest,'actual-published-new-offer-package')
 form=guest.locator('form[data-p-form=catalog-search]');form.locator('[name=type]').select_option('OFFER');form.locator('button[type=submit]').click()
 expect(area.locator('[data-p-catalog-item="'+offer+'"]')).to_be_visible();expect(area.locator('[data-p-catalog-item="'+package+'"]')).to_have_count(0)
 guest.get_by_role('link',name='إعادة ضبط الفلاتر').click()
 form=guest.locator('form[data-p-form=catalog-search]');form.locator('[name=type]').select_option('PACKAGE');form.locator('button[type=submit]').click()
 expect(area.locator('[data-p-catalog-item="'+package+'"]')).to_be_visible();expect(area.locator('[data-p-catalog-item="'+offer+'"]')).to_have_count(0)
 print('PASS visible owner creates and edits exact offer/package classifications across two branches; public filter and labels',flush=True)
 browser.close()
