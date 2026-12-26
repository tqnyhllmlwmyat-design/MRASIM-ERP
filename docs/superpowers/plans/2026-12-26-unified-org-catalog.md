# Unified organization catalog implementation plan
> For agentic workers: execute test-first, no installer or release.
**Goal:** Add one public organization catalog and correct branch-bound booking selection.
**Architecture:** Existing public projection is source of truth; use shared card styles and new route/home catalog; server remains authoritative. 
**Spec:** docs/superpowers/specs/2026-12-26-unified-org-catalog-design.md
## Tasks
- [ ] Seed disposable MySQL and SQLite engineering fixtures, two public branches, foreign/hidden/unpublished records, duplicate names, >6 halls and mixed offerings.
- [ ] RED: real Chromium source test requires full visible home catalog, filters, offer CTA booking route and correct hall; engineering PHP projection/negative booking class and branch tests separately.
- [ ] GREEN: update existing portal-public/common/private/identity JS; keep stable routes, use actual org identity and compatibility filters. No shared CSS edits.
- [ ] GREEN: Booking.php server class checks, legacy preservation, remote fenced availability explicitly unknown/no new writes; retain current authority guard.
- [ ] Run actual source browser proof, backend policy checks MySQL/SQLite, existing module and portal regression. Report exact source SHA and no packaged/native/physical proof.
