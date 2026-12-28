# Build 47 integration — first QA checkpoint
The original delivery is preserved verbatim in the preceding commit. This checkpoint is not a production release.
- Live scoped SQL projection, authenticated CSRF-protected domain commands, hall/section save and archive, 35 module loading, mobile route dispatch.
- Reject unsupported client snapshot mutations; no browser JSON database or mock installation success.
- New schema inventory includes complaints and sync conflicts. The remaining work includes command mappings for screens, new entities' live replication/ownership, migrations of deployed DBs, and native setup wizard v3 API integration.
- v3 setup currently hands off to the original functional setup instead of simulating success.
- Do not publish Windows/Android artifacts until all real functional tests and missing operations have been completed; a screen registration count is not CRUD coverage.
- All executable QA is on GitHub Actions. The first checkpoint tests SQLite/MySQL HTTP actions, original security/cloud/transport suites and browser screen navigation.
