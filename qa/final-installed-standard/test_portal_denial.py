import unittest
from pathlib import Path
from portal_session_lifecycle import wait_stale_denial

class Locator:
    def __init__(self,page,kind):self.page,self.kind=page,kind
    @property
    def first(self):return self
    def filter(self,**kw):return self
    def get_by_role(self,*a,**kw):return Locator(self.page,'cta')
    def is_visible(self):
        return (self.page.state=='lock' and self.kind in ('lock','cta')) or (self.page.state=='login' and self.kind=='form')
    def count(self):return int(self.kind=='nav' and self.page.state=='workspace')
    def click(self,**kw):
        assert self.kind=='cta' and self.is_visible()
        self.page.clicks+=1;self.page.state='login'
    def wait_for(self,**kw):assert self.is_visible()
class Page:
    def __init__(self,state):self.state=state;self.clicks=0;self.screens=[]
    def locator(self,s):
        return Locator(self,'form' if s.startswith('form') else 'lock' if s=='.p-empty' else 'nav')
    def get_by_text(self,*a,**kw):return Locator(self,'text')
    def screenshot(self,path):self.screens.append(path)
    def wait_for_timeout(self,*a):raise AssertionError('Unexpected wait')

class VisibleDenialTests(unittest.TestCase):
    def check(self,page,user=None):
        return wait_stale_denial(page,lambda _: {'user':user},'client-bookings',Path('.'),'customer')
    def test_real_lock_card_visible_cta(self):
        p=Page('lock');self.assertTrue(self.check(p));self.assertEqual(1,p.clicks);self.assertEqual('login',p.state);self.assertTrue(p.screens)
    def test_rendered_login_no_synthetic_click(self):
        p=Page('login');self.assertTrue(self.check(p));self.assertEqual(0,p.clicks)
    def test_authenticated_lock_fails_closed(self):
        p=Page('lock')
        with self.assertRaisesRegex(AssertionError,'still authenticated'):self.check(p,'account')
        self.assertEqual(0,p.clicks)
    def test_resurrected_workspace_fails_closed(self):
        p=Page('workspace')
        with self.assertRaisesRegex(AssertionError,'regained protected workspace'):self.check(p,'account')
        self.assertEqual(0,p.clicks)
