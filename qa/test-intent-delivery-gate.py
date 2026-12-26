"""Verify the delivery receipt cannot approve count-only or missing journal evidence."""
import pathlib

root = pathlib.Path(__file__).resolve().parents[1]
workflow = (root / ".github/workflows/offline-web-v2-qa.yml").read_text(encoding="utf-8")
line, = [x.strip() for x in workflow.splitlines() if x.strip().startswith("assert smoke['tableCount']==21")]
gate = compile(line, "<actual delivery receipt assertion>", "exec")
good = dict(tableCount=21, physicalTableCount=24, technicalSchemaVerified=True,
    restoredPhysicalTableCount=24, restoredTechnicalSchemaVerified=True,
    replacementPhysicalTableCount=24, replacementTechnicalSchemaVerified=True,
    restoreIsolatedSchema=True, replacementServerRecovery=True, installedUiOperations=True, managementBridge=True)
exec(gate, {"smoke": good})
for key, value in good.items():
    missing = dict(good); del missing[key]
    invalid = dict(good); invalid[key] = False if isinstance(value, bool) else value - 1
    for evidence in (missing, invalid):
        try:
            exec(gate, {"smoke": evidence})
        except (AssertionError, KeyError):
            pass
        else:
            raise AssertionError(f"Delivery accepted missing/incorrect {key}")
assert "assert all(value for value in smoke.values() if isinstance(value,bool)),smoke" in workflow
print("PASS real delivery gate accepts only exact business/physical verification and rejects 22 missing/invalid fields")
