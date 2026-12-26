<?php
declare(strict_types=1);
// All receiver gates now require actual root-signed lease authorization.
// Keep original CI entry point; the stronger integrated fixture supersedes
// the pre-lease synthetic allow-all setup and retains receiver regressions.
require __DIR__.'/test-branch-center-lease-gate.php';
