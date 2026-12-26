import ast,json,pathlib,unittest
HERE=pathlib.Path(__file__).parent
ROOT=HERE.parents[1]
class FinalRecorderStatic(unittest.TestCase):
    def test_only_explicit_final_pin_launches_recording(self):
        w=(ROOT/'.github/workflows/final-installed-standard-qa.yml').read_text(encoding='utf-8')
        self.assertIn("branches: [qa/final-installed-attachment-standard-portal01-recovery]",w)
        self.assertIn("paths: ['qa/final-ui/candidate-pin.json']",w)
        self.assertIn("lane: ['01']",w)
        self.assertNotIn('workflow_dispatch',w)
        self.assertNotIn('Build-Installer',w)
        self.assertNotIn('51852676924',w)
        self.assertNotIn('17874464439',w)
    def test_pin_is_separate_commit_and_receipt_required(self):
        f=(HERE/'pin_fetch.py').read_text(encoding='utf-8')
        self.assertIn("git('rev-parse','HEAD^')",f)
        self.assertIn("git('diff','--name-only','HEAD^','HEAD')",f)
        self.assertIn('MRASIM-Verified-Delivery',f)
        self.assertIn('verify_candidate(',f)
    def test_corrected_product_pin_forbids_old_build(self):
        f=(HERE/'pin_fetch.py').read_text(encoding='utf-8')
        self.assertIn("EXPECTED_PRODUCT_COMMIT='5509c4d65bddb174127dcc218ff0dd174cb6332c'",f)
        self.assertIn("EXPECTED_PRODUCT_TREE='82b90273e843d6ed0eb4555abd1d39ea1b9edc78'",f)
        self.assertIn("c['build_commit']==EXPECTED_PRODUCT_COMMIT and c['build_tree']==EXPECTED_PRODUCT_TREE",f)
        self.assertIn("release/mrasim-attachment-final",f)
        self.assertNotIn("release/mrasim-independent-final",f)
        self.assertNotIn("release/mrasim-corrected-final",f)
    def test_masked_visible_keyboard_and_single_confirmed_password_update(self):
        w=(HERE/'wizard.ps1').read_text(encoding='utf-8-sig')
        masked=w.split("if($el.Current.IsPassword){",1)[1].split("$pattern=$null",1)[0]
        self.assertIn("$el.Current.HasKeyboardFocus",masked)
        self.assertIn("SendLiteralKeys $value",masked)
        self.assertNotIn("Clipboard",masked.split("if(!$el.Current.HasKeyboardFocus)",1)[-1])
        self.assertEqual(w.count("Button 'تحديث كلمة المرور'"),1)
        self.assertIn("if(!$passwordUpdateConfirmed){throw",w)
        self.assertLess(w.index("if(!$passwordUpdateConfirmed){throw"),w.index("ActivateVisibleLink '^مساحة العمل
        w=(HERE/'wizard.ps1').read_text(encoding='utf-8-sig')
        self.assertIn("[string]::IsNullOrWhiteSpace($name)",w)
        self.assertNotIn("$c.Name.Trim()",w)
        b=w.split("function Button(",1)[1].split("function ActivateVisibleLink",1)[0]
        self.assertIn("$null -ne $invoker",b)
        self.assertEqual(b.count("$invoker.Invoke()"),1)
        c=(HERE/'expanded_catalog.py').read_text(encoding='utf-8')
        self.assertIn("name='حسابي',exact=True",c)
        self.assertIn("href')=='#/login?mode=customer'",c)
        self.assertNotIn("name='دخول العملاء',exact=True",c)
        self.assertIn("persisted-correct-branch-draft",c)
        self.assertIn("run_expanded_catalog(globals())",(HERE/'browser.py').read_text(encoding='utf-8'))
        guard=(HERE/'pin_fetch.py').read_text(encoding='utf-8')
        self.assertNotIn("release/mrasim-expanded-final-recovery",guard)
    def test_expanded_catalog_visible_only_and_scope(self):
        s=(HERE/'expanded_catalog.py').read_text(encoding='utf-8')
        self.assertIn("data-p-catalog",s)
        self.assertIn("أضف إلى طلب حجز",s)
        self.assertIn("button[data-mode=draft]",s)
        self.assertIn("actual['unit_id']==x['b']['id']",s)
        self.assertNotIn("page.request",s)
        self.assertNotIn("subprocess",s)
        plan=json.loads((HERE.parent/'final-ui'/'acceptance-plan.json').read_text(encoding='utf-8'))
        byid={c['id']:c for lane in plan['lanes'] for c in lane['cases']}
        for case in ("catalog:owner-two-branch-publish","catalog:public-all-search-filter","catalog:responsive-no-overflow","catalog:correct-branch-booking"):
            self.assertTrue(byid[case]['required'])
        for action in ("branch-remote-mode","remote-intent-decision","external-access-enroll","external-recovery-download"):
            self.assertTrue(byid[plan['new_action_cases'][action]]['required'])
    def test_legacy_cli_fixtures_removed(self):
        b=(HERE/'remaining_ui.py').read_text(encoding='utf-8')
        self.assertNotIn('def fixture_php',b)
        self.assertNotIn('def sqlite_backup',b)
        self.assertNotIn('def branch_identity',b)
        self.assertNotIn("root/'bin/install.php'",b)
        self.assertNotIn('branch-node.php',b)
        self.assertNotIn('subprocess.run(',b)
        plan=json.loads((HERE.parent/'final-ui/acceptance-plan.json').read_text(encoding='utf-8'))
        lanes={x['id']:x for x in plan['lanes']}
        def has(lane,name):return any(c['id']==name for c in lanes[lane]['cases'])
        self.assertTrue(has('branch-activation','command:gov-branch-node'))
        self.assertTrue(has('branch-activation','functional:68'))
        self.assertFalse(has('windows-core','command:gov-branch-node'))
        self.assertTrue(has('windows-core','command:gov-backup'))
    def test_actual_native_installer_visible_export_and_no_bridge_call(self):
        n=(HERE/'native.ps1').read_text(encoding='utf-8-sig')
        m=(HERE/'management.ps1').read_text(encoding='utf-8-sig')
        for control in ['تثبيت مراسيم','فتح معالج المؤسسة']:self.assertIn(control,n)
        for control in ['إنشاء تطبيق Android','إنشاء نسخة احتياطية مشفرة','إيقاف الخادم بأمان']:self.assertIn(control,m)
        self.assertNotIn('Management-Bridge.ps1',m)
        self.assertNotIn('Export-Android.ps1',m)
        self.assertIn('EngineeringSourceExportOnly',m)
        self.assertEqual(m.count('function ExportVisible'),1)
        self.assertEqual(m.count("Check 'confirmed_visible_stop'"),1)
        self.assertIn("status='NOT_APPROVED'",m)
    def test_structural_sealer_uses_real_distinct_case_frames(self):
        s=(HERE/'seal_evidence.py').read_text(encoding='utf-8')
        self.assertIn("a['sha256']==b_['sha256']",s)
        self.assertIn("'status':'BLOCKED'",s)
        self.assertIn('video.get(\'continuous\')',s)
        self.assertIn('official-receipt',s.replace('official-delivery-receipt','official-receipt'))
    def test_quote_issue_wait_is_single_submit_and_visible(self):
        b=(HERE/'browser.py').read_text(encoding='utf-8')
        r=(HERE/'role_journeys.py').read_text(encoding='utf-8')
        s=b.split('def submit(',1)[1].split('def rs(',1)[0]
        self.assertEqual(s.count("button[type=submit]').first.click"),1)
        self.assertIn('deadline=time.monotonic()+timeout',s)
        self.assertIn("click('doc-issue');submit(timeout=45)",r)
        self.assertIn("['state']=='ISSUED'",r)
        self.assertIn("note('customer-quote-accept')",r)
        m=(HERE/'management.ps1').read_text(encoding='utf-8-sig')
        self.assertIn("'venue-b-first'='native_apk_export_second_venue'",m)
        self.assertIn("CaptureScreen ('management-'+$case+'-before.png')",m)
    def test_programs_parse(self):
        for f in HERE.glob('*.py'):
            ast.parse(f.read_text(encoding='utf-8-sig'),filename=f.name)
"))
    def test_prior_actual_recording_regressions_not_reintroduced(self):
        w=(HERE/'wizard.ps1').read_text(encoding='utf-8-sig')
        self.assertIn("[string]::IsNullOrWhiteSpace($name)",w)
        self.assertNotIn("$c.Name.Trim()",w)
        b=w.split("function Button(",1)[1].split("function ActivateVisibleLink",1)[0]
        self.assertIn("$null -ne $invoker",b)
        self.assertEqual(b.count("$invoker.Invoke()"),1)
        c=(HERE/'expanded_catalog.py').read_text(encoding='utf-8')
        self.assertIn("name='حسابي',exact=True",c)
        self.assertIn("href')=='#/login?mode=customer'",c)
        self.assertNotIn("name='دخول العملاء',exact=True",c)
        self.assertIn("persisted-correct-branch-draft",c)
        self.assertIn("run_expanded_catalog(globals())",(HERE/'browser.py').read_text(encoding='utf-8'))
        guard=(HERE/'pin_fetch.py').read_text(encoding='utf-8')
        self.assertNotIn("release/mrasim-expanded-final-recovery",guard)
    def test_expanded_catalog_visible_only_and_scope(self):
        s=(HERE/'expanded_catalog.py').read_text(encoding='utf-8')
        self.assertIn("data-p-catalog",s)
        self.assertIn("أضف إلى طلب حجز",s)
        self.assertIn("button[data-mode=draft]",s)
        self.assertIn("actual['unit_id']==x['b']['id']",s)
        self.assertNotIn("page.request",s)
        self.assertNotIn("subprocess",s)
        plan=json.loads((HERE.parent/'final-ui'/'acceptance-plan.json').read_text(encoding='utf-8'))
        byid={c['id']:c for lane in plan['lanes'] for c in lane['cases']}
        for case in ("catalog:owner-two-branch-publish","catalog:public-all-search-filter","catalog:responsive-no-overflow","catalog:correct-branch-booking"):
            self.assertTrue(byid[case]['required'])
        for action in ("branch-remote-mode","remote-intent-decision","external-access-enroll","external-recovery-download"):
            self.assertTrue(byid[plan['new_action_cases'][action]]['required'])
    def test_legacy_cli_fixtures_removed(self):
        b=(HERE/'remaining_ui.py').read_text(encoding='utf-8')
        self.assertNotIn('def fixture_php',b)
        self.assertNotIn('def sqlite_backup',b)
        self.assertNotIn('def branch_identity',b)
        self.assertNotIn("root/'bin/install.php'",b)
        self.assertNotIn('branch-node.php',b)
        self.assertNotIn('subprocess.run(',b)
        plan=json.loads((HERE.parent/'final-ui/acceptance-plan.json').read_text(encoding='utf-8'))
        lanes={x['id']:x for x in plan['lanes']}
        def has(lane,name):return any(c['id']==name for c in lanes[lane]['cases'])
        self.assertTrue(has('branch-activation','command:gov-branch-node'))
        self.assertTrue(has('branch-activation','functional:68'))
        self.assertFalse(has('windows-core','command:gov-branch-node'))
        self.assertTrue(has('windows-core','command:gov-backup'))
    def test_actual_native_installer_visible_export_and_no_bridge_call(self):
        n=(HERE/'native.ps1').read_text(encoding='utf-8-sig')
        m=(HERE/'management.ps1').read_text(encoding='utf-8-sig')
        for control in ['تثبيت مراسيم','فتح معالج المؤسسة']:self.assertIn(control,n)
        for control in ['إنشاء تطبيق Android','إنشاء نسخة احتياطية مشفرة','إيقاف الخادم بأمان']:self.assertIn(control,m)
        self.assertNotIn('Management-Bridge.ps1',m)
        self.assertNotIn('Export-Android.ps1',m)
        self.assertIn('EngineeringSourceExportOnly',m)
        self.assertEqual(m.count('function ExportVisible'),1)
        self.assertEqual(m.count("Check 'confirmed_visible_stop'"),1)
        self.assertIn("status='NOT_APPROVED'",m)
    def test_structural_sealer_uses_real_distinct_case_frames(self):
        s=(HERE/'seal_evidence.py').read_text(encoding='utf-8')
        self.assertIn("a['sha256']==b_['sha256']",s)
        self.assertIn("'status':'BLOCKED'",s)
        self.assertIn('video.get(\'continuous\')',s)
        self.assertIn('official-receipt',s.replace('official-delivery-receipt','official-receipt'))
    def test_quote_issue_wait_is_single_submit_and_visible(self):
        b=(HERE/'browser.py').read_text(encoding='utf-8')
        r=(HERE/'role_journeys.py').read_text(encoding='utf-8')
        s=b.split('def submit(',1)[1].split('def rs(',1)[0]
        self.assertEqual(s.count("button[type=submit]').first.click"),1)
        self.assertIn('deadline=time.monotonic()+timeout',s)
        self.assertIn("click('doc-issue');submit(timeout=45)",r)
        self.assertIn("['state']=='ISSUED'",r)
        self.assertIn("note('customer-quote-accept')",r)
        m=(HERE/'management.ps1').read_text(encoding='utf-8-sig')
        self.assertIn("'venue-b-first'='native_apk_export_second_venue'",m)
        self.assertIn("CaptureScreen ('management-'+$case+'-before.png')",m)
    def test_programs_parse(self):
        for f in HERE.glob('*.py'):
            ast.parse(f.read_text(encoding='utf-8-sig'),filename=f.name)
