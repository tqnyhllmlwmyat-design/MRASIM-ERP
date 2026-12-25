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
        self.assertEqual(actual,REMAINING-set(SEPARATE_LANES))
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
if __name__=='__main__':unittest.main()
