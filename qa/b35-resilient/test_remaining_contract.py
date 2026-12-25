"""Coverage planning regression: do not count an unimplemented action as verified."""
import ast
from pathlib import Path
import unittest
from remaining_ui import REMAINING, SEPARATE_LANES
ROOT=Path(__file__).parent
class Contract(unittest.TestCase):
    def test_exact_thirty_unverified_actions_are_accounted_for(self):
        self.assertEqual(len(REMAINING),30)
        self.assertEqual(set(SEPARATE_LANES),{'gov-backup','gov-branch-node'})
        tree=ast.parse((ROOT/'remaining_ui.py').read_text(encoding='utf-8'))
        actual={node.args[0].value for node in ast.walk(tree) if isinstance(node,ast.Call) and isinstance(node.func,ast.Name) and node.func.id=='proof' and isinstance(node.args[0],ast.Constant)}
        self.assertEqual(actual,REMAINING)
    def test_fixture_provisioning_is_not_a_hidden_acceptance_action(self):
        s=(ROOT/'remaining_ui.py').read_text()
        self.assertIn("click('gov-backup')",s)
        self.assertIn("click('gov-branch-node')",s)
        self.assertIn("BRANCH_NODE_STAGED",s)
        self.assertIn("write_authority",s)
        self.assertIn("separateFixtureEvidence",s)
    def test_no_direct_mutation_in_expanded_ui_journeys(self):
        s=(ROOT/'remaining_ui.py').read_text(encoding='utf-8')
        for forbidden in ('location.hash=','location.hash =','await act(','await api(','indexedDB.open','localStorage.setItem','sqlite3.connect','mysql.connector'):
            self.assertNotIn(forbidden,s)
        # Verified actions must use the normal step and proof path rather than prefill coverage.
        self.assertNotIn('verifiedJourneyActions',s)
        self.assertIn('step(title,fn)',s)
        self.assertIn('run_remaining(globals())',(ROOT/'browser.py').read_text(encoding='utf-8'))
    def test_finance_separation_and_conditional_inventory(self):
        s=(ROOT/'remaining_ui.py').read_text()
        self.assertIn("as_user('reviewer',review)",s)
        self.assertIn("as_user('executor',pay)",s)
        self.assertIn('requested_by_user_id',s)
        b=(ROOT/'browser.py').read_text()
        self.assertIn('conditionalInventoryExclusions',b)
        self.assertIn('No change control offered by design for terminal booking',b)
    def test_resolved_predicate_waits_past_false(self):
        # Playwright wait_for_function tests a Promise's truthiness before
        # awaiting it. A separate evaluation resolves it on every poll.
        from remaining_ui import wait_rendered
        class Page:
            def __init__(self): self.values=iter([False,False,True]);self.calls=0
            def evaluate(self,expression,arg):
                self.calls+=1
                return next(self.values)
            def wait_for_timeout(self,ms): pass
        page=Page()
        wait_rendered(page,'async()=>session.user?.id',timeout=1)
        self.assertEqual(page.calls,3)
    def test_awaited_predicate_never_succeeds_when_false(self):
        from remaining_ui import wait_rendered
        class Page:
            def evaluate(self,expression,arg): return False
            def wait_for_timeout(self,ms): pass
        with self.assertRaises(AssertionError):
            wait_rendered(Page(),'async()=>false',timeout=0)
    def test_role_waits_for_rendered_navigation(self):
        from role_journeys import wait_role_link
        class Locator:
            @property
            def first(self):return self
            def wait_for(self,**kw): self.waited=kw
        class Page:
            def locator(self,selector):
                self.selector=selector
                self.loc=Locator()
                return self.loc
        page=Page()
        wait_role_link(page,'#/supplier-orders')
        self.assertEqual(page.loc.waited,{'state':'visible','timeout':20000})
        self.assertIn('#/supplier-orders',page.selector)

def browser_regression():
    # A real browser reproduces the original false-positive async wait on a
    # standalone synthetic page, without touching MRASIM data.
    import os
    from playwright.sync_api import sync_playwright
    from remaining_ui import wait_rendered
    with sync_playwright() as pw:
        binary=os.environ.get('QA_CHROMIUM_EXECUTABLE')
        browser=pw.chromium.launch(**({'executable_path':binary} if binary else {'channel':'msedge'}),headless=True)
        page=browser.new_page()
        page.set_content('<script>window.ready=false</script>')
        result=page.wait_for_function('async()=>window.ready',timeout=3000)
        assert result.json_value() is False, 'Original asynchronous predicate no longer reproduces early return'
        page.evaluate('()=>setTimeout(()=>window.ready=true,350)')
        wait_rendered(page,'async()=>window.ready',timeout=3)
        assert page.evaluate('window.ready') is True
        from role_journeys import wait_role_link
        page.set_content("""<main>Loading</main><script>setTimeout(()=>{document.querySelector("main").innerHTML='<a href="#/supplier-orders">Orders</a>'},350)</script>""")
        wait_role_link(page,'#/supplier-orders')
        assert page.locator('a[href="#/supplier-orders"]').is_visible()
        browser.close()
    print('Real browser: resolved predicate waits for actual readiness')
if __name__=='__main__':
    import sys
    real='--browser-regression' in sys.argv
    if real:sys.argv.remove('--browser-regression')
    result=unittest.main(exit=False).result
    if not result.wasSuccessful():sys.exit(1)
    if real:browser_regression()
