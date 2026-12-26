"""Structural preflight only; never claims installed or remote acceptance."""
import json
import tempfile
import unittest
from pathlib import Path
from center_owner_visible import (CENTER_CASES,FIXTURE_SCOPE,NATIVE_INPUT_SCOPE,Handoff,verified_identity,digest)
from final_ui_contract import ContractError,SCOPE
ROOT=Path(__file__).parent

class CenterOwnerContractTests(unittest.TestCase):
    def test_case_ids_only_center(self):
        plan=json.loads((ROOT/'acceptance-plan.json').read_text())
        lane=next(x for x in plan['lanes'] if x['id']=='branch-activation')
        self.assertEqual(len(CENTER_CASES),len(set(CENTER_CASES)))
        self.assertTrue(set(CENTER_CASES).issubset({x['id'] for x in lane['cases']}))
        self.assertNotIn('branch:center-fresh',CENTER_CASES)
        self.assertNotIn('branch:activate-a',CENTER_CASES)
        self.assertNotIn('branch:activate-b',CENTER_CASES)
    def test_unpinned_template_rejected(self):
        with tempfile.TemporaryDirectory() as t:
            p=Path(t);(p/'source.json').write_text('{}');(p/'dummy.exe').write_bytes(b'not official')
            with self.assertRaises((ContractError,ValueError)):
                verified_identity(ROOT/'candidate-pin.template.json',ROOT/'acceptance-plan.json',p/'source.json',p/'dummy.exe')
    def test_private_exchange_never_gate_scope(self):
        self.assertNotEqual(FIXTURE_SCOPE,SCOPE);self.assertNotEqual(NATIVE_INPUT_SCOPE,SCOPE)
        with tempfile.TemporaryDirectory() as t:
            p=Path(t);evidence=p/'evidence';evidence.mkdir()
            for bad in [evidence,evidence/'private',p]:
                with self.assertRaises(ValueError):Handoff(bad,evidence,FIXTURE_SCOPE)
            with self.assertRaises(ValueError):Handoff(p/'files',evidence,SCOPE)
            x=Handoff(p/'files',evidence,FIXTURE_SCOPE,.01)
            with self.assertRaises(ValueError):x.path('../outside')
            x.write_public('descriptor.json',{'safe':True})
            self.assertEqual(len(digest(x.wait('descriptor.json'))),64)
            with self.assertRaises(ValueError):x.write_public('descriptor.json',{'safe':False})
            with self.assertRaises(TimeoutError):x.wait('missing.json')
    def test_redirected_input_refused(self):
        with tempfile.TemporaryDirectory() as t:
            p=Path(t);(p/'evidence').mkdir();x=Handoff(p/'files',p/'evidence',FIXTURE_SCOPE,.01)
            outside=p/'outside';outside.write_text('never read')
            try:(x.root/'bad.json').symlink_to(outside)
            except OSError:self.skipTest('Symlink unavailable')
            with self.assertRaises(ValueError):x.wait('bad.json')

if __name__=='__main__':unittest.main()
