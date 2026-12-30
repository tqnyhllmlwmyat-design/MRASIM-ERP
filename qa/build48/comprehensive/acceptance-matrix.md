# Consolidated Build 48 acceptance contract (T01–T64)
Base: 9bb4eeee4b0ac6fd3950dc38b98ddb0229dcbcc7. This is a planned QA contract, not a test result.
All scenarios begin with synthetic fixtures, not live customer records. A pass requires observed persisted state and observed UI where applicable, not merely HTTP 200. Run only after the complete repair is authorized. Existing tests are candidate evidence; partial coverage or manual execution is explicitly marked. No results are asserted here.

| ID | Execution route | Required observation |
|---|---|---|
| T01 | bridge_qa.py + ui_qa.py (extended) | 0→15→40→0 matches committed root policy, current editor, navigation, reload, second session. Also repeat after actual service restart. |
| T02 | bridge_qa.py and ui_qa.py (extended) | FIXED 1200 SAR survives changing unrelated name, reload, separate device; no legacy percentage overrides. |
| T03 | bridge_qa.py and ui_qa.py (extended) | Contract on/off persists and confirmation rules reflect it. |
| T04 | bridge_qa.py (extended), booking flow | Change hold to 95 minutes and horizon to 180 days; existing holds retain recorded expiration; new holds follow new policy. |
| T05 | bridge_qa.py (extended), portal follow-up | Phone/email/address read by second session, then visible in admin and public portal. |
| T06 | Manual restart + signed policy suite | Name/currency/timezone preserved; branch overrides remain local. |
| T07 | Portal UI and attachment replica suite + real-device follow-up | Uploaded cover, not default artwork, appears after reload; receiving node serves matching bytes. |
| T08 | bridge_qa.py (extended), interval UI follow-up | Setup/cleanup 0,1,2,4,59,60,1440 round trip and affect actual busy interval. |
| T09 | domain_groups_qa.py booking (extended) | Server preview: 100000 × 40% = 40000 in price currency; saved booking matches. |
| T10 | domain_groups_qa.py booking (extended) | Active zero-price season yields zero, not base price fallback. |
| T11 | domain_groups_qa.py booking (extended) | 50000/hour × 2 hours × 40% = 40000. |
| T12 | domain_groups_qa.py booking (extended), UI follow-up | 23:00→01:00 next day is 2 hours and collision checks use complete interval. |
| T13 | Existing booking suite + actual UI follow-up | Offer alternative, accept and reject independently; rejected path does not change saved schedule. |
| T14 | Existing booking suite + policy test | Renewal follows effective branch duration and limits; expired holds cease blocking availability. |
| T15 | Existing booking suite + branch-wide UI follow-up | Confirmed reservation blocks overlap; all affected resources displayed, rejected operation leaves calendar unchanged. |
| T16 | finance_mixed.py (extended), UI follow-up | Verified unapplied advance is visible; security deposit is separate; pending/rejected receipt does not increase balance. |
| T17 | Existing finance suite + actual supplier payout UI follow-up | Successful supplier payout awaited and rendered after opening saved operation. |
| T18 | Existing finance suite + actual supplier advance UI follow-up | Success and rejection show true outcomes and preserve exact balance. |
| T19 | domain_groups_qa.py finance (extended) | Chosen advance transaction date before review and after posting; actual posted_at distinct. Repeat expense and supplier advance. |
| T20 | finance_mixed.py + three_node_finance.php (extended), print/export/restart follow-up | Date, capture note and reference preserved before and after verification; verified receipt independent of typed evidence. |
| T21 | domain_groups_qa.py finance (extended) | Closed cash account and explicit organization-wide close reject dated expense, manual journal, approval and reversal atomically. No ledger writes. |
| T22 | migration47.php parser assertions, API/UI follow-up | Quantity 0 fails validation; no implicit quantity 1 and no persisted line. |
| T23 | migration47.php parser assertions + existing finance suite | Negative or out-of-range nonnegative amounts rejected; no partial writes. |
| T24 | migration47.php arithmetic assertions + existing four-currency and mixed-finance suite | Exact decimal sums, product, rounding, balanced ledger and no currency mixing. |
| T25 | Existing finance suite | Refund exact available security balance succeeds once, resulting zero; no double reservation. |
| T26 | Existing finance suite | Over-credit, payout and refund rejected; prior balance unchanged. |
| T27 | Existing finance suite + reversal follow-up | Apply unapplied advance, reverse it, verify paid/unapplied balances and double entry. |
| T28 | consistency-regression.cjs (extended) + live retry follow-up | Lost response then reload and retry same intent produces one operation/one set of ledger entries; a new intent has new key. |
| T29 | Existing operations suite + actual supplier editor | Create/edit supplier; durable supplier code and identity unchanged. |
| T30 | Existing API/portal suite + role UI follow-up | Authorized supplier portal activation/revocation reflects actual access, not merely UI state. |
| T31 | Existing finance suite + beneficiary UI | Mask and actual server fingerprint; raw account not present in UI audit export or logs. |
| T32 | domain_groups_qa.py finance + other approval screens | Self approval refused, no ledger or operation mutation, button matches server decision. |
| T33 | domain_groups_qa.py finance + other approval screens | Independent reviewer permitted by policy, even with same role, according to actual identity. |
| T34 | domain_groups_qa.py crm (extended), UI follow-up | Structured cause/summary/proposed compensation survives save, unrelated edit and reopen; no automatic payout. |
| T35 | ui_qa.py (extended) + real LAN follow-up | Desktop saves and connected phone re-reads and renders revision; no browser cache clearing. |
| T36 | Real LAN follow-up | Phone edits permitted record; desktop displays exact new value, old version rejected. |
| T37 | consistency-regression.cjs (extended) | Out-of-order read cannot roll back newer acknowledged organization revision. |
| T38 | consistency-regression.cjs | Start poll, open editing dialog before response; editor not overwritten. |
| T39 | consistency-regression.cjs | Close editor; deferred refresh renders latest value. |
| T40 | consistency-regression.cjs | Committed mutation, failed read: explicit saved/refresh-pending notice, no repeat write. |
| T41 | bridge_qa.py | Concurrent revision fails 409; winning value unchanged. |
| T42 | consistency-regression.cjs + deployed service-worker follow-up | New JS/CSS version served; old cache does not bypass network/version key. |
| T43 | test-branch-global-policy.php + three-node network suite | Both branches independently verify and apply signed root policy revision. |
| T44 | Three-node network suite | Branch offline before change, then reconnect; newest verified revision applied, pending business queue preserved. |
| T45 | test-branch-global-policy.php (extended) | Allowed name/contact/currency/timezone and policy scope replicated; branch-local values retained. |
| T46 | Existing signed policy suite | Untrusted or malformed update rejected atomically; prior known-good policy remains. |
| T47 | Existing signed policy V1/V2 compatibility + mixed version rollout | V1/V2 negotiation and upgrade preserves queued operations and prevents duplicates. |
| T48 | test-branch-batch-outbox.php (extended) | 501+ synthetic batches; total, pages, filters and acknowledgements reconcile. |
| T49 | test-branch-batch-outbox.php (extended), actual service restart follow-up | Endpoint unavailable, retries recorded without secrets; restart and successful ACK retain earlier attempt history. |
| T50 | Existing attachment replica and three-node suite | Interrupt/corrupt transfer, reject invalid bytes; verified retry commits actual content and receipt. |
| T51 | bridge_qa.py (extended) + historical audit fixture | Recompute new audit hashes, validate chain, classify legacy/missing predecessor separately; full count not page count. |
| T52 | test-branch-batch-outbox.php (extended) | Modify synthetic event content, verify mismatch; never mutate production audit. |
| T53 | bridge_qa.py (extended) | Phone modification without current password refused; valid password succeeds. |
| T54 | migration47.php (extended), local/cloud session restart follow-up | 12-hour normal and 30-day remember sessions agree with cleanup and revocation. |
| T55 | test-branch-batch-outbox.php (extended), actual proxy deployment follow-up | Distinct verified clients have distinct rate buckets; untrusted forwarding headers ignored. |
| T56 | Existing recovery_extended.py + lost-response follow-up | Single-use recovery success, lost response UX, expiry/replay refused, no duplicate code. |
| T57 | Windows installer job + clean Windows VM | Offline installation with bundled prerequisites; usable first-run wizard. |
| T58 | Existing migration job | Build 46 installed database preserved, integrity and account login verified. |
| T59 | Existing migration47 job | Build 47 populated database preserved, row digests, login and schema integrity checked. |
| T60 | migration47.php matrix (Build 48 baseline) + installed Windows follow-up | Existing DB, sessions, queue and caches preserved under new schema migration. |
| T61 | Windows native job + reboot follow-up | Services start, shortcut target and arguments correct, visible UI ready after reboot. |
| T62 | offline-drafts.mjs (extended) + Android emulator + real signed APK upgrade follow-up | Matching package identity, signature, saved server and drafts retained. |
| T63 | Android emulator + device/LAN follow-up | Internet off but LAN works; LAN off clearly indicates unsent drafts; reconnect submits each intent once. |
| T64 | package-delivery-verification | EXE/ZIP hashes, size, source commit and manifest agree, no stale installer. |

The pre-package workflow must wait for all mandatory automated pre-package jobs, including the Android emulator. A scenario containing a manual follow-up remains open until its independent evidence exists; the automated build must not be represented as final field acceptance.

## Explicit branch authority and upgrade contract (T16/T17/T45/T47/T50/T60)

- Root public organization identity, currency/time-zone defaults and global booking policy are distributed by the signed global-policy V2 projection. Branch-specific policy overrides retain local authority. A verified policy version is evidence of the last applied revision, not proof of current connection.
- Branch-specific hall/catalog/pricing records, business records, and referenced attachments travel through the existing signed branch change/attachment protocol under the authority manifest. A root policy update does not authorize overwriting a branch-owned hall, branch address, local currency override, or local runtime secret. Do not introduce a second writer or silently copy unrelated records.
- For independent stores, update center/receivers first, then senders. Old pending wire without optional receipt metadata is accepted by the new receiver. New signed packets containing receipt metadata must be applied by updated receivers; old receivers fail closed and the branch must retain the pending packet for retry. No packet rewriting or queue deletion is allowed.
- Receipt metadata contains internal staff annotations, not proof of payment. It is retained in the financial operation itself, included in signed financial replication and backup, and excluded from generic/public projections. Printing/export of internal notes must be permission-scoped. Historic captures without replicated source metadata may be recovered from the local original capture audit when available.
- A successful package does not establish field acceptance for a signed APK upgrade, Windows reboot, or physically separate LAN devices. Record the originating/receiving device, actual row revision, observed UI state, and independent evidence for those scenarios.

- The organization-wide closing date is explicit, optional and monotone; only an org/finance-authorized operator with a current revision may advance it through a completed day. Actual posting timestamps never backdate; reopening is intentionally not silently available. The signed global policy distributes the date to updated independent branches; a branch not yet updated must not be represented as having applied it.

## Administrative screen acceptance inventory

All 49 registered screens are covered by existing desktop/mobile navigation smoke. For each writable screen, verify actual persisted value, corresponding projection, rerender, reopen and second authorized session; for read-only screens verify dependent changes and scope. This inventory is an acceptance checklist, not a claim that all mutations have automated evidence.

| # | Screen | Required acceptance |
|---|---|---|
| 01 | `dashboard` | read aggregate after mutation |
| 02 | `approvals` | approve/reject through independent authorized reviewer |
| 03 | `notifications` | read/mark notification |
| 04 | `calendar` | read changed availability |
| 05 | `bookings-list` | save and reopen booking |
| 06 | `holds-alternatives` | apply alternative/renew hold/reconcile receipt |
| 07 | `customers` | save and reopen customer |
| 08 | `complaints` | save structured complaint |
| 09 | `calendar-blocks` | save or reject conflict |
| 10 | `quotes` | save/reopen quote |
| 11 | `contracts` | save/reopen contract |
| 12 | `events-schedule` | read event schedule after booking |
| 13 | `internal-tasks` | save/reopen task |
| 14 | `work-orders` | save/reopen work order |
| 15 | `readiness-handover` | save inspection/hand over |
| 16 | `event-closure` | close event after checks |
| 17 | `suppliers` | edit supplier and preserve code |
| 18 | `beneficiaries` | register and display verified bank mask |
| 19 | `invoices` | issue invoice/credit note |
| 20 | `receipts` | capture/match and reopen receipt |
| 21 | `deposits-refunds` | refund and reconcile security deposit |
| 22 | `expenses-advances` | expense/advance and settlement |
| 23 | `supplier-payouts` | submit payout/advance and reopen |
| 24 | `cash-accounts` | transfer and reconcile balances |
| 25 | `cash-close` | close cash period |
| 26 | `general-ledger` | post/reverse journal |
| 27 | `reports` | report/print/export consistent totals |
| 28 | `catalog-overview` | read catalog changes |
| 29 | `catalog-types` | edit classification |
| 30 | `halls` | edit hall and verify portal |
| 31 | `hall-sections` | edit hall section |
| 32 | `exclusive-assets` | edit resource |
| 33 | `services` | edit service |
| 34 | `packages` | edit package |
| 35 | `pricing-rules` | edit seasonal pricing |
| 36 | `media-library` | upload/set cover and reload |
| 37 | `digital-portal` | verify published catalog and contact |
| 38 | `org-settings` | edit and reload deposit policy |
| 39 | `branches` | edit branch and verify scope |
| 40 | `system-modules` | save permitted settings |
| 41 | `roles` | edit permitted role |
| 42 | `users` | edit and reopen user |
| 43 | `role-grants` | grant/revoke branch scope |
| 44 | `runtime-mode` | save runtime mode with scope constraints |
| 45 | `app-builder-export` | export configuration and validate manifest |
| 46 | `sync-queue` | page/retry and compare delivery journal |
| 47 | `backup-restore` | backup/verify/restore isolated DB |
| 48 | `audit-log` | verify and page audit history |
| 49 | `system-health` | read health and diagnostic result |
