# Independent remote intent UI implementation plan
> For agentic workers: execute test-first. Backend agents own APIs and signed transport; no installer.
**Goal:** honest UI for independent branch remote mode and signed intent lifecycle.
**Architecture:** isolate rendering and policy helpers in remote-booking-ui.js, then adapters in existing portal/admin modules. Backend response is authoritative; no duplicate policy inference.
**Spec:** docs/superpowers/specs/2026-12-26-independent-remote-intent-ui-design.md
- [ ] RED new actual Node module contract: malformed policy fail closed, standalone null, stale PENDING, STOP conditional, offline disabled, state labels no confirmation, exact payload preserves data, scoped decisions and escaped status list.
- [ ] GREEN implement helpers, no backend writes except normal act explicitly invoked.
- [ ] Adapt public catalog branch/hall/offer visible last sync/remote mode, request form actions and status route; preserve local booking form and local drafts. Role-scoped status route and refresh safe.
- [ ] Adapt owner branch mode control and branch staff review route; action confirmation and actual result readback.
- [ ] Add exact signed onboarding adapters only after operational API contract approved.
- [ ] Actual source UI through integrated real center and branch transport, standalone regression, inspect viewport/role scoping; report exact source/tree and blocked physical handoff.
