"""Synthetic browser regression only; never launches or mutates MRASIM."""
from playwright.sync_api import sync_playwright,expect,Error
from hybrid_visible import unique_visible_button
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True)
 page=browser.new_page()
 page.set_content("""
 <button type="button" data-erp-do="branch-save" onclick="document.getElementById('result').textContent='WRONG CONTROL'">إضافة فرع</button>
 <button type="button" data-erp-do="branch-save" onclick="document.getElementById('count').textContent=String(Number(document.getElementById('count').textContent)+1);document.getElementById('result').textContent='VISIBLE DIALOG'">إدخال بيانات الفرع</button>
 <output id="count">0</output><output id="result"></output>
 """)
 ambiguous=page.locator('[data-erp-do="branch-save"]')
 expect(ambiguous).to_have_count(2)
 try:
  ambiguous.click(timeout=1000)
  raise AssertionError('Ambiguous recorder selector unexpectedly clicked')
 except Error:pass
 expect(page.locator('#count')).to_have_text('0')
 unique_visible_button(page,'إدخال بيانات الفرع','branch-save').click()
 expect(page.locator('#count')).to_have_text('1')
 expect(page.locator('#result')).to_have_text('VISIBLE DIALOG')
 browser.close()
print('PASS real synthetic duplicate selector rejects ambiguous click; exact visible named button opens dialog once')
