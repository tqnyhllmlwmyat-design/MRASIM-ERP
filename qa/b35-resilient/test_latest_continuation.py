"""Regression tests for the exact UI paths and the latest evidence gaps."""
import pathlib, unittest, ast
from followup_contract import open_supplier_order_form
ROOT=pathlib.Path(__file__).parent
class Regression(unittest.TestCase):
    def test_supplier_creation_uses_real_entry_point(self):
        history=[]
        form=open_supplier_order_form(lambda *a:history.append(a),lambda a:history.append(a),lambda:'FORM')
        self.assertEqual(history,[('work-orders',),('work','?kind=SUPPLIER_ORDER'),'work-new'])
        self.assertEqual(form,'FORM')
    def test_management_checks_scroll_and_lock_window(self):
        s=(ROOT/'management-ui.ps1').read_text(encoding='utf-8-sig')
        self.assertIn('$script:managementPid',s)
        self.assertIn('ScrollStatusIntoView',s)
        self.assertIn("Find '*' $pattern -AllowOffscreen",s)
        self.assertIn('GetForegroundWindow()',s)
        self.assertIn('FocusCenter',s)
        self.assertIn('refusing to send keyboard input to a different window',s)
    def test_management_selects_host_not_webview_child_pid(self):
        s=(ROOT/'management-ui.ps1').read_text(encoding='utf-8-sig')
        self.assertNotIn('$script:managementPid=$center.Current.ProcessId',s)
        self.assertIn('$script:matchedHostHwnd=$p.MainWindowHandle',s)
        self.assertIn('$script:managementHwnd=$script:matchedHostHwnd',s)
    def test_owner_scope_guard_precedes_fixture_lookup(self):
        tree=ast.parse((ROOT/'browser.py').read_text(encoding='utf-8'))
        step=next(node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name=='step')
        first_guard=step.body[1]
        self.assertIsInstance(first_guard,ast.If)
        self.assertEqual(first_guard.test.operand.func.id,'owner_surface')
        self.assertIn('BLOCKED',ast.unparse(first_guard))
    def test_new_business_cases_are_scheduled(self):
        s=(ROOT/'browser.py').read_text(encoding='utf-8')
        tree=ast.parse(s)
        called={n.id for n in ast.walk(tree) if isinstance(n,ast.Name) and isinstance(n.ctx,ast.Load)}
        self.assertTrue({'continuation_work_reassign','continuation_complaint','continuation_requirements','continuation_cash_close_request'}<=called)

# Real DOM regression for the asynchronous phone drawer. Executed separately by CI.
def mobile_drawer_regression(executable=None):
    from playwright.sync_api import sync_playwright
    from visible_navigation import navigate
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,**({'executable_path':executable} if executable else {'channel':'msedge'}))
        page=browser.new_page(viewport={'width':430,'height':932})
        html='''<style>#erp-side{visibility:hidden;position:absolute;top:0;right:0;background:white;z-index:4} .erp-scrim{position:fixed;inset:0;z-index:3}</style><div id="app" data-erp-shell><button data-menu aria-expanded="false">Menu</button><aside id="erp-side"><a href="#/overview">Overview</a></aside><button class="erp-scrim" hidden>Close</button><main>Initial</main></div><script>const b=document.querySelector('[data-menu]'),a=document.querySelector('#erp-side'),s=document.querySelector('.erp-scrim');b.onclick=()=>{b.setAttribute('aria-expanded','true');s.hidden=false;setTimeout(()=>a.style.visibility='visible',220)};s.onclick=()=>{a.style.visibility='hidden';s.hidden=true;b.setAttribute('aria-expanded','false')};a.querySelector('a').onclick=()=>{a.style.visibility='hidden';s.hidden=true;b.setAttribute('aria-expanded','false');document.querySelector('main').textContent='Overview'};</script>'''
        page.route('https://mrasim-regression.invalid/**',lambda route:route.fulfill(status=200,content_type='text/html',body=html))
        page.goto('https://mrasim-regression.invalid/#/notifications')
        navigate(page,'overview')
        assert page.locator('main').inner_text()=='Overview'
        page.set_content("""<style>[hidden]{display:none!important}#erp-side{position:fixed;right:0;top:0;width:280px;height:100%;background:white;z-index:4}.erp-scrim{position:fixed;inset:0;z-index:3}</style><div id="app" data-erp-shell><button data-menu aria-expanded="true">Menu</button><aside id="erp-side"><a href="#/overview">Overview</a></aside><button class="erp-scrim">Close</button><main><a href="#/details">Details</a></main></div><script>(()=>{const b=document.querySelector('[data-menu]'),a=document.querySelector('#erp-side'),s=document.querySelector('.erp-scrim');b.onclick=()=>{b.setAttribute('aria-expanded','true');s.hidden=false;a.style.visibility='visible'};s.onclick=()=>{a.style.visibility='hidden';s.hidden=true;b.setAttribute('aria-expanded','false')};})();</script>""")
        navigate(page,'details')
        assert page.locator('[data-menu]').get_attribute('aria-expanded')=='false'
        assert page.locator('.erp-scrim').is_hidden()
        browser.close()

if __name__=='__main__':
    import sys
    if '--mobile-browser' in sys.argv:
        mobile_drawer_regression()
        sys.argv.remove('--mobile-browser')
    unittest.main()
