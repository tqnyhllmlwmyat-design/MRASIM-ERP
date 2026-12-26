# Final installed center owner adapter — preflight only

This module is the **center-side** companion to the pinned final Windows
recording coordinator. It does not launch a source PHP runtime, create any
branch fixtures, call business HTTP endpoints itself, access SQL, execute
native bridge commands, modify configuration or install anything. It does not
assert that a remote branch has been activated.

## Prerequisites and invocation

1. The final recorder must obtain the official exact approved artifact and run
   the unchanged `final_ui_contract.py verify` with the official run/artifact/
   commit metadata. Use its newly extracted EXE and `source-identity.json`.
   Ensure the pin's recorder commit is the actual combined recorder checkout.
2. The recording coordinator starts genuine continuous Windows desktop
   capture **before the actual installer**; launch that verified EXE and use
   native UI Automation, first-run wizard and visible owner/password setup.
   Choose clean LOCAL institution setup, one first branch, no business rows,
   and a TLS connection profile matching the actual lab IP. Record
   `branch:center-fresh` in the coordinator itself. No source install fallback.
3. Attach Playwright over the installed actual local HTTPS WebView/Edge CDP
   target, with the owner visibly signed in; the adapter verifies pin/EXE again
   and requires a local HTTPS page. The native capture clock and same page
   remain live while branch actors exchange files.
4. Pass an isolated private exchange directory (not inside or containing the
   evidence root), separate for each fresh candidate/session. For an actual
   three-Windows lab, external branch actors must produce all files through
   their **actual native installed UI**, retain their own recordings and
   independently verified host/store IDs. The module does not prove that
   provenance just by inspecting a signed file. A disposable external proof
   fixture is permitted only when explicitly declaring `FIXTURE_SCOPE`;
   even if all installed-center actions work this remains partial engineering
   proof, not branch-activation or synchronization acceptance.

```python
from center_owner_visible import (
    CenterOwner, CenterPartialRecorder, Handoff, NATIVE_INPUT_SCOPE,
)
exchange = Handoff(private_exchange_path, center_evidence_root,
                   NATIVE_INPUT_SCOPE, timeout_s=1200)
center = CenterOwner(installed_center_page, exchange, owner_username,
                     owner_password, verified_pin_path, acceptance_plan_path,
                     source_identity_path, verified_exe_path,
                     actual_https_branch_sync_endpoint)
partial = CenterPartialRecorder(installed_center_page, center_evidence_root,
                                continuous_desktop_capture_elapsed_seconds,
                                center.identity, exchange.scope)
center.run(partial.record)
# A later coordinator may issue successors through center.renew(), after
# actual branch receipt/local expiry evidence. It must record the native
# renewal import and preserved real sync delivery before sync:renewal-ui PASS.
```

The adapter reuses the original first direct active branch from native setup,
creates only branch B in the visible center UI, creates two scoped staff
role/grant sets and completes the invitation journeys visibly. It exports
seed, topology, credential, physical binding, grant and lease files through
actual UI download controls; it verifies each exact file against the visible
SHA and never overwrites a previous file. The actual center fence is explicit,
requires both signed physical proofs and rejects an incomplete proof set.
Finally, the actual guarded catalog form must refuse a branch-owned write
with HTTP 403 **observed from the visible submit**, visible Arabic write
authority error and readable sticky footer. No direct request is sent.

## Private file exchange names

`0` = A, `1` = B. Files appear atomically; do not place unfinished copies in
this directory. Center writes public branch IDs/staff selection first:

- center → actor: `center-branches.json`, `descriptor-{i}.json`.
- actor → center: `node-{i}.registration.json` (exact signed five-field public
  registration from the native wizard; never the private node configuration).
- center → actor: `seed-{i}.mrasimseed`, `seed-{i}.public.json` (visible root
  public key, fingerprint and file SHA), then `topology-{i}.mrasimtopology`.
- actor → center: `credential-{i}.mrasimchallenge`; center returns
  `credential-{i}.mrasimcred`.
- actor → center: `binding-request-{i}.mrasimbindrequest`; center returns
  `binding-{i}.mrasimbinding`; actor returns
  `binding-proof-{i}.mrasimbindproof`.
- center → actor: `grant-{i}.mrasimgrant`, `grant-{i}.public.json`.
- actor → center: `accept-{i}.mrasimaccept`; center returns
  `lease-{i}.mrasimlease`, `lease-{i}.public.json`.
- later, separate successor issuance: `renew-{i}.mrasimlease`,
  `renew-{i}.public.json`. Do not claim import/renewal or delivery from issuance.

Only signed public/recipient-sealed files and safe selected ID/digest metadata
may cross hosts. No root private key, node secret, local passwords, app key,
database dumps or raw runtime configuration. Do not upload the exchange folder
as review evidence.

## Evidence, limitations and fail-closed behavior

`center-owner-partial.json` contains the verified official installer identity,
per-center-case screenshot hashes/bytes, actual continuous desktop clock
intervals, UI action method labels and visible result. Both the native-handoff
and fixture scopes are deliberately **not** `FINAL_INSTALLER_UI` gate session
scope. The final coordinator creates the three-host branch-activation session
only from genuine matching native host/store evidence, actual distinct
continuous video(s), exact pin and all required native case IDs. External
fixtures cannot be promoted to native/physical LAN proof. No automatic release.

The native/installed adaptation has structural preflight only until the final
pin and actual host lab become available; the existing
`qa/record-center-branch-journey.py` source-only proof is separate historical
engineering evidence and cannot count toward the final installer gate.
An installed WebView file chooser/download that cannot be observed is BLOCKED;
do not substitute a server/source response, fabricate a download, or trigger
a rebuild from this adapter.

## QA-only pinned single-center supplement workflow

The separate `.github/workflows/final-installed-center-supplement.yml` runs only on the **same** `qa/final-installed-standard-recovery` pin-only push; it reuses the standard official `pin_fetch.py`, native.ps1/wizard.ps1 and continuous capture.py. It never builds an installer. The standard wizard must support `MRASIM_REQUIRE_NON_LOOPBACK=1` and select a real assigned private LAN address, with both modules OFF. The exact installed center UI is opened headful over its supported local loopback listener after the visible native owner setup; actual non-loopback HTTPS certificate and endpoint are independently verified read-only. A missing TLS endpoint, control, or observed download blocks dependent work, never substitutes source.

`record_center_supplement.py` creates two disposable external **engineering** fixture MySQL stores on separate loopback ports 44306/44307 with the exact installed bundled executables and reads only their store UUIDs. Its PHP fixture loads actual installed application code but uses only explicit remote test-store credentials and files. It cannot connect to center port 43306, create center business rows, read center credentials, activate either external branch, or prove physical LAN/native branch UI. It issues and exchanges external signed fixtures as the installed center visibly processes them and records center-issued renewal only. Private fixture directories are outside the review output and excluded from artifact upload. A video discontinuity or failed proof remains partial/blocked. The exact pin is not populated in this QA preparation branch. Actual installed validation awaits the one official final candidate.


## Expanded final installer supplement

This independent QA-only recorder accepts only the exact expanded final product a8b7f9ce7d6bf8d478c89cb931857dde9f8eff0f / b923ab5e59766bf770e9b34e58a98e173190276c. It repeats the prior proven center-owner visible journey against the installed artifact. Two disposable external MySQL actors use the installed strict 21 business + 3 technical tables. They remain unactivated; evidence is partial center UI only and never native three-host/physical-LAN acceptance. Pin file is deliberately absent until an official immutable verified delivery receipt is provided.
