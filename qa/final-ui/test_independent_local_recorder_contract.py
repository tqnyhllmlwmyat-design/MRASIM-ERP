"""Static supplement safety contract; not actual installer UI acceptance."""
import ast
from pathlib import Path
import unittest
ROOT=Path(__file__).resolve().parents[2]
PY=ROOT/'qa/final-ui/record-independent-branch.py'
class IndependentRecorderContract(unittest.TestCase):
    def test_local_transitions_only_visible_control_methods(self):
        tree=ast.parse(PY.read_text(encoding='utf-8'))
        forbidden={'evaluate','evaluate_handle','add_init_script','route','set_input_files','fetch','post','execute_script'}
        methods={x.func.attr for x in ast.walk(tree) if isinstance(x,ast.Call) and isinstance(x.func,ast.Attribute)}
        self.assertFalse(methods & forbidden)
        cases=[x.args[0].value for x in ast.walk(tree) if isinstance(x,ast.Call) and isinstance(x.func,ast.Attribute) and x.func.attr=='case' and x.args and isinstance(x.args[0],ast.Constant)]
        self.assertEqual(len(cases),13);self.assertEqual(len(set(cases)),13)
        fallback=ast.parse((ROOT/'qa/final-ui/independent-setup-recorder.py').read_text(encoding='utf-8'))
        fallback_cases=[x.args[0].value for x in ast.walk(fallback) if isinstance(x,ast.Call) and isinstance(x.func,ast.Attribute) and x.func.attr=='case' and x.args and isinstance(x.args[0],ast.Constant)]
        self.assertEqual(set(fallback_cases),set(cases));self.assertEqual(len(fallback_cases),13)
        fallback_methods={x.func.attr for x in ast.walk(fallback) if isinstance(x,ast.Call) and isinstance(x.func,ast.Attribute)}
        self.assertFalse(fallback_methods & forbidden)
        renewal=ast.parse((ROOT/'qa/final-ui/independent-renewal-recorder.py').read_text(encoding='utf-8'))
        renewal_cases=[x.args[0].value for x in ast.walk(renewal) if isinstance(x,ast.Call) and isinstance(x.func,ast.Attribute) and x.func.attr=='case' and x.args and isinstance(x.args[0],ast.Constant)]
        self.assertEqual(len(renewal_cases),4);self.assertFalse(set(cases)&set(renewal_cases))
        source=PY.read_text(encoding='utf-8')
        self.assertIn('FULL',source.upper())
        self.assertIn('FINAL_INSTALLER_LOCAL_BRANCH_UI_SUPPLEMENT',source)
        self.assertIn("'full_branch_activation_lane':'BLOCKED'",source)
        self.assertIn("'full_branch_sync_lane':'BLOCKED'",source)
        self.assertNotIn('branch-node.json',source)
    def test_native_dialog_uses_actual_foreground_process_and_not_bridge(self):
        picker=(ROOT/'qa/final-ui/independent-native-picker.ps1').read_text(encoding='utf-8-sig')
        for x in ('GetForegroundWindow','FileNameControlHost','ExecutablePath','AutomationId','ACTUAL_NATIVE_PICKER_CONFIRMED','dialog-typed','Clipboard'):
            self.assertIn(x,picker)
        self.assertNotIn('Setup-Bridge.ps1',picker)
        recorder=(ROOT/'qa/final-ui/record-independent-branch.ps1').read_text(encoding='utf-8-sig')
        self.assertIn('capture-ready.json',recorder);self.assertIn('Get-FileHash $exe.FullName',recorder)
        self.assertIn('runner temp',recorder);self.assertIn('Synthetic external owner files must stay outside evidence',recorder)
    def test_visible_edit_focus_and_readback_without_direct_mutation(self):
        helper=(ROOT/'qa/final-ui/independent-setup-uia.ps1').read_text(encoding='utf-8-sig')
        for x in ('Focus-VisibleEdit','Is-FocusedEdit','Confirm-TypedVisibleEdit','HasKeyboardFocus','ValuePattern','pattern.Current.Value'):
            self.assertIn(x,helper)
        self.assertNotIn('.SetValue(',helper)
        self.assertIn("if(!$Password){Confirm-TypedVisibleEdit $value}",helper)
    def test_visible_combo_and_checkbox_have_selection_readback(self):
        helper=(ROOT/'qa/final-ui/independent-setup-uia.ps1').read_text(encoding='utf-8-sig')
        for x in ('Select-VisibleCombo','Selected-ComboCaption','{HOME}','{DOWN}','{ENTER}','Actual visible combo selected option readback mismatch','Confirm-VisibleCheckbox','ToggleState'):
            self.assertIn(x,helper)
        self.assertNotIn('ClickVisible $chosen',helper)
    def test_actual_click_pointer_hit_before_click_and_native_picker(self):
        helper=(ROOT/'qa/final-ui/independent-setup-uia.ps1').read_text(encoding='utf-8-sig')
        for x in ('Point-HitsTarget','FromPoint','Verified-ClickPoint','Prepare-VisibleClick','Exact target pointer hit changed before click','prepare-click','Verified-KeyboardTarget','Confirm-KeyboardTarget','Exact visible keyboard target focus changed before activation'):
            self.assertIn(x,helper)
        recorder=(ROOT/'qa/final-ui/independent-setup-recorder.py').read_text(encoding='utf-8')
        self.assertIn("self.call('prepare-click',id,kind='Button'",recorder)
        self.assertIn('ACTUAL_NATIVE_DIALOG_NOT_CONFIRMED',recorder)
    def test_staff_existing_exact_app_foreground_and_visible_readback(self):
        main=PY.read_text(encoding='utf-8')
        for x in ('verified_existing_window','verified_alt_tab_existing_window','has_flag','--app','--manage','GetForegroundWindow'):
            self.assertIn(x,main)
        fallback=(ROOT/'qa/final-ui/independent-setup-recorder.py').read_text(encoding='utf-8')
        self.assertIn("record_staff_uia(r,password,'initial',foreground_maximize)",fallback)
        renewal=(ROOT/'qa/final-ui/independent-renewal-recorder.py').read_text(encoding='utf-8')
        self.assertIn('wait_actual_app_foreground(r,foreground_maximize)',renewal)
        self.assertIn("record_staff_uia(r,password,'renewed',foreground_maximize)",renewal)
        staff=(ROOT/'qa/final-ui/independent-renewal-staff-uia.ps1').read_text(encoding='utf-8-sig')
        for x in ('Focus-StaffControl','Is-FocusedStaffControl','HasKeyboardFocus','IsPassword','ReadValue','{HOME}','{DOWN}','{ENTER}','SelectionPattern','QA_BRANCH','visible_scope_options','Unexpected visible branch scope option list','AllowVisibleLogout','Logout-VisibleAuthorizedStaff','visible_logout_performed','Type-StaffValue','Staff-LoginControls'):
            self.assertIn(x,staff)
        self.assertNotIn('.SetValue(',staff)
        self.assertNotIn('Start-Process',staff)
    def test_renewed_login_submit_is_exact_visible_pointer_single_click(self):
        staff=(ROOT/'qa/final-ui/independent-renewal-staff-uia.ps1').read_text(encoding='utf-8-sig')
        start=staff.index('function Click-StaffLogin(');end=staff.index('function Shot(',start)
        submit=staff[start:end]
        for marker in ('StaffLoginPointHits','TryGetClickablePoint','SetCursorPos','Staff-LoginControls','ReadValue','IsPassword','staff-login-pointer-verified','staff-login-submitted'):
            self.assertIn(marker,submit)
        self.assertEqual(submit.count('::mouse_event(2,'),1)
        self.assertEqual(submit.count('::mouse_event(4,'),1)
        self.assertNotIn('SendKeys',submit)
        self.assertIn('[System.Windows.Point]::new([double]0,[double]0)',submit)
        self.assertNotIn('[System.Windows.Point]::new()',submit)
        self.assertIn('STAFF_POINTER_MECHANICAL',submit)
        self.assertIn('WindowsBase',staff)
        self.assertIn('AutomationElement]::FromPoint',staff)
        self.assertIn('if($AllowVisibleLogout){Click-StaffLogin $fresh.window $fresh.login}',staff)
        self.assertIn("else{Click $fresh.window $fresh.login}",staff)
        self.assertIn('staff-login-visible-rejection',staff)
        self.assertIn('staff-login-final-visible-state',staff)
        renewal=(ROOT/'qa/final-ui/independent-renewal-recorder.py').read_text(encoding='utf-8')
        self.assertIn('verified_native_pointer',renewal)
        self.assertIn('staff-login-pointer-verified',renewal)
        self.assertIn('staff-login-submitted',renewal)
    def test_recording_is_first_exact_pin_push_only(self):
        wf=(ROOT/'.github/workflows/final-independent-branch-ui.yml').read_text(encoding='utf-8')
        for x in ("github.event_name == 'push'",'independent-local-candidate-pin.json','independent_pin_push_guard.py','persist-credentials: false'):
            self.assertIn(x,wf)
        self.assertIn("paths: ['qa/final-ui/independent-local-candidate-pin.json']",wf)
        pre=(ROOT/'.github/workflows/final-independent-branch-preflight.yml').read_text(encoding='utf-8')
        self.assertIn('!qa/final-ui/independent-local-candidate-pin.json',pre)
        self.assertNotIn('record-independent-branch.ps1 -VerifiedDirectory',pre)
        for x in ('Build-Installer.ps1','Inno Setup','workflow_run:','workflow_dispatch:'):
            self.assertNotIn(x,wf)
if __name__=='__main__':unittest.main()
