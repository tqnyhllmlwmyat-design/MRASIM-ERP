import ast,pathlib,unittest
HERE=pathlib.Path(__file__).parent
class TargetedScope(unittest.TestCase):
    def test_mixed_creates_active_staff_role_not_archived_fixture(self):
        s=(HERE/'targeted_mixed.py').read_text(encoding='utf-8')
        ast.parse(s)
        for wanted in ("'MIXEDREPORT'","choose(f,'state','ACTIVE')","'grant-save'","'grant-revoke'","'staffSessionPreserved'","'existingSupplierWorkspaceDenied'","'supplierAuthorityRestored'"):self.assertIn(wanted,s)
        self.assertNotIn("row('roles','role_code','DEMOREPORT')",s)
        self.assertNotIn('request.post(',s)
        self.assertNotIn('/api.php',s)
    def test_mixed_uses_actual_product_context_cards(self):
        s=(HERE/'targeted_mixed.py').read_text(encoding='utf-8')
        for selector in ('.erp-profile summary:visible','a[href="#/profile"]:visible','a[href="#/context"]:visible','.p-workspace-card[href="#/supplier"]:visible','.p-workspace-card[href="#/overview"]:visible'):
            self.assertIn(selector,s)
        self.assertIn("assert not mixed.locator('.p-workspace-card[href=\"#/supplier\"]:visible').count()",s)
        source=(HERE.parents[1]/'src/public/js/portal-common.js').read_text(encoding='utf-8')
        self.assertIn("state.session.staff ? 'overview' : state.session.supplier ? 'supplier'",source)
        identity=(HERE.parents[1]/'src/public/js/portal-identity.js').read_text(encoding='utf-8')
        self.assertIn("if (s.supplier) cards.push(['supplier'",identity)
    def test_targeted_does_not_claim_full_core(self):
        s=(HERE/'seal_evidence.py').read_text(encoding='utf-8')
        self.assertIn('supplement_only=True',s)
        self.assertIn("root/'targeted-session.json'",s)
        self.assertIn("c['id']=='session:staff-mixed-role-protection' or c['id'].startswith('android:')",s)
        self.assertIn("session['targeted_accepted']",s)
        self.assertIn("a['sha256']==b_['sha256']",s)
    def test_fixture_visible_setup_nonloopback(self):
        s=(HERE/'browser.py').read_text(encoding='utf-8')
        for wanted in ('MRASIM_TARGETED_FINAL_SUPPLEMENT','publish_targeted','input[name=public_listing]','input[name=is_public]','targetedFixturesPrepared'):
            self.assertIn(wanted,s)
        rec=(HERE/'record.py').read_text(encoding='utf-8')
        self.assertIn("MRASIM_REQUIRE_NON_LOOPBACK='1' if lane in ('core','supplement')",rec)
        self.assertIn("'actual_exported_apk_private_lan_ui'",rec)
