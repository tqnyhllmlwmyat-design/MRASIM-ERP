"""Offline regression for known QA driver defects; Windows run still required."""
import ast, pathlib, unittest
ROOT=pathlib.Path(__file__).parent
def segment(file,name):
    tree=ast.parse((ROOT/file).read_text(encoding='utf-8'))
    return next(n for n in ast.walk(tree) if isinstance(n,ast.FunctionDef) and n.name==name)
class Contract(unittest.TestCase):
    def test_invite_requires_visible_navigation_before_action(self):
        src=(ROOT/'role_journeys.py').read_text(encoding='utf-8')
        self.assertTrue('open_invite_form' in src)
        self.assertNotIn("route('accounts-users');click('invite')",src)
    def test_invite_helper_clicks_visible_link_then_transaction(self):
        from followup_contract import open_invite_form
        events=[]
        class Locator:
            @property
            def first(self): return self
            def wait_for(self,**kw): events.append('link-visible')
            def click(self,**kw): events.append('link-clicked')
        class Page:
            def locator(self,desc):
                self_desc=desc
                assert self_desc=='a[href="#/account-user"]:visible'
                return Locator()
            def wait_for_url(self,pattern,**kw):
                assert pattern=='**/#/account-user'
                events.append('account-user')
        result=open_invite_form(Page(),lambda name:events.append(name),lambda name:events.append(name),lambda:'form')
        self.assertEqual(events,['accounts-users','link-visible','link-clicked','account-user','invite'])
        self.assertEqual(result,'form')
    def test_noop_business_snapshot_ignores_server_clock_only_and_auth_telemetry(self):
        from followup_contract import business_fingerprint
        a={'server_utc':'12:00','session':{'csrf':'x'},'authRecords':[{'last_seen_at':'a'}],'audit':[{'id':'a'}],'bookings':[{'id':'b','state':'DRAFT'}]}
        b={**a,'server_utc':'12:01','session':{'csrf':'y'},'authRecords':[{'last_seen_at':'b'}]}
        self.assertEqual(business_fingerprint(a),business_fingerprint(b))
        self.assertNotEqual(business_fingerprint(a),business_fingerprint({**b,'bookings':[{'id':'b','state':'CONFIRMED'}]}))
        self.assertNotEqual(business_fingerprint(a),business_fingerprint({**b,'audit':[{'id':'c'}]}))
    def test_role_outcomes_are_required_by_gate(self):
        src=(ROOT/'browser.py').read_text(encoding='utf-8')
        self.assertTrue('all_roles_passed' in src)
        from followup_contract import all_roles_passed
        self.assertTrue(all_roles_passed({str(i):True for i in range(6)}))
        self.assertFalse(all_roles_passed({'only':True}))
        self.assertFalse(all_roles_passed({**{str(i):True for i in range(5)},'bad':False}))
        self.assertFalse(all_roles_passed({'status':'FAIL'}))
if __name__=='__main__':unittest.main()
