# Build 47 — Modular SQL integration candidate (acceptance pending)

Baseline: Build 46 commit 5509c4d65bddb174127dcc218ff0dd174cb6332c.
Target: release/mrasim-build47-modular-sql. Protected Build 46 unchanged.
The handoff archive manifest is retained; the local checkpoint manifest records the actual changed source.

## Implementation
- Retained 35 modular modules / 49 registered screens and existing customer/supplier portal source.
- SQL projection, authenticated CSRF-protected typed commands, branch permissions, version and idempotency checks. Organization, branches, role grants, catalog, prices, media, CRM and complaints.
- Bookings, availability, quote/contract/invoice creation, revision, issue, acceptance and digest; editable quote/contract drafts; partial source-line invoice selection against authoritative remaining quantities and amounts.
- Suppliers, beneficiary review, work orders, proof, checklists, inspections, damage evidence and task progress.
- Financial receive/verify/refund/application, deposits, transfers, accounts, cash closing, supplier payout and advances, operating expenses, credit and reversals. Added staff advances and settlements, controlled manual adjustments and opening balance vouchers with independent maker/reviewer/executor. Staff/owner beneficiary approvals hold masked references and hashes; no direct bank transfer integration.
- SQLite backup create/download/verify and diagnostics. Signed branch retry and central conflict journal of verified rejected batches, deduplicated; acknowledging a conflict records review without mutating business rows or acknowledging signed delivery.
- Preserved native management boundary: the existing independent Windows operations center handles application export, restore, lease and topology. Modular links point to the original operational controls; there is no arbitrary web-to-native command bridge.
- Setup v3 bridge, installer inventory and source migration CLI for SQLite and MySQL. Existing 23 application tables retained; added financial enum variants and compatible migration paths.
- CI independent group/driver matrix with fail-fast false; targeted workflow_dispatch. Expanded financial acceptance scenario with independent real actors, double-entry ledger, custody settlement and controlled adjustments.

## Acceptance limitations and outstanding functional coverage
- No local behavior/syntax tests were rerun for this candidate, at user's instruction. CI must establish actual execution.
- Distributed identity/CRM writes and staff bank beneficiary propagation still depend on centrally signed authority and existing policy synchronization. The node must not create conflicting global identity or bypass signed ownership.
- Conflict review does not auto-merge signed transactions; an unavailable predecessor is retried rather than classified as a conflict. Financial correction requires authoritative domain workflows.
- Native restore/export, MySQL backups, offline topology/lease and phone/Windows installation still need end-to-end acceptance. Existing native controls are retained, not proof of successful modular/browser execution. Some native-only operations are intentionally unavailable in browser to protect local management.
- Comprehensive acceptance cannot be inferred from mounting 49 screens; individual UI actions, mobile/desktop integration and synchronization need explicit passing evidence. Do not publish installer until release acceptance.


## Final pre-EXE acceptance candidate (additional changes)
- Compact filter CSS and non-destructive DOM enhancer from the supplied patch, installed without replacing SQL data operations.
- Native Windows maintenance launch from the local modular sidebar; only the fixed open-management command crosses the application WebView boundary.
- Signed receiver conflict metadata, repeated rejection counter, acknowledged versus genuinely resolved state, exact receipt-based resolution; no unsafe arbitrary financial merges.
- Native wizard actual stage names, status-bridge readiness and resume fields; browser QA of three stages and retry.
- Independent GitHub checks for pinned Build 46 SQLite/MySQL migration, native Windows staged product/runtime and Android signature/update, original API/cloud/branch acceptance, and modular browser save/search/reload operations.
- This is a candidate: no new acceptance result or EXE is asserted before GitHub finishes; native bridge provisioning tests and browser interaction tests are complementary, not a recording of all 49 screen operations. CRM/beneficiary cross-node changes remain subject to the original central authority and signed protocol; unrestricted multi-master merging is not implemented.

## Independent pre-EXE QA recovery
- Branch `qa/build47-pre-exe-independent-fix` starts from exact upstream candidate `c78c5538e9c775faa67dfefcdf846755b49fdee4`. It is not the official release.
- Verify the visible login completes its normal return route before UI inspection; use visible switch controls and the exact success heading.
- Retain both upgrade SQL scripts in the strict installer inventory; keep shared browser code importable in Node 20.
- Place mobile bottom navigation below transactional dialogs so real save controls receive clicks.
- Local SQLite desktop/mobile QA exercised hall/customer saves, search/filter and reload, and three wizard sizes. Windows native, MySQL and Android signing still require CI verification. No installer created.

## Independent offline package preparation (not yet constructed)
- Keep the old Build 46 package workflow closed on this independent branch.
- Update installed technical schema acceptance to precisely 23 business + 3 technical MySQL tables, including isolated restore and replacement recovery; continue checking the exact signed journal shape.
- Native preflight consumes structured progress until a terminal message with bounded waits and UTF-8 input, rather than waiting indefinitely for inherited stdout EOF.
- `Build 47 Modular SQL QA & Verification` offers manual `package-offline` with the completed `verified_windows_run` parameter. It refuses unauthorized branch, stale or missing exact evidence, and unrelated product changes. It uses a successful current full QA or the verified legacy/unaffected, repaired UI, and current Windows evidence chain.
- Only after the guard passes, package the pinned source, run real offline installation, verify databases/restore/recovery, legacy portals and selected actual modular UI operations, native installer screens and independent Android signing, then deliver an explicitly private QA artifact and independently check EXE SHA-256 and bytes.
- No EXE is constructed on normal pushes. This workflow is prepared but must pass native preflight before use. Full per-control recording and physical device/branch tests remain a separate acceptance phase, not proven by this preparation.

## Explicitly authorized independent QA package attempt
- Authorized package trigger uses `[build:offline-qa-47] [qa:windows-only]` on the independent branch only, as a direct child of verified native source `2a060975c6a82b2bd9396c55d80b8d2385b37c4c` and accepted Windows run `52387800297`.
- Package guard rejects any product or executable QA changes between the accepted source and trigger; it checks the exact `src` tree and verifies all 28 required groups across the three evidence runs (20+7+1).
- Build and post-install acceptance must succeed before the private QA installer artifact is uploaded. No final release publication or claim of complete physical-device/recorded acceptance.
