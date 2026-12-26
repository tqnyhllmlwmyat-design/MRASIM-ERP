"""One newly authorized integrated final installer. All historical guards and releases immutable."""
from __future__ import annotations
import json, os, re, subprocess, sys, time, urllib.parse, urllib.request
from release_build_guard import require, complete_list, assert_tracked_worktree_clean
import corrected_release_build_guard as build42_guard
import native_runtime_release_guard as build43_guard

REPOSITORY='tqnyhllmlwmyat-design/MRASIM-ERP'
BASE='ce4f8bda4f89194c6bc09a29a1af34e6c16daef5'
OLD_REF='refs/heads/release/mrasim-native-runtime-final'
REF='refs/heads/release/mrasim-expanded-final'
PREFLIGHT='qa/installer-expanded-final-preflight-v2'
WORKFLOW_ID=452408998
OLD_RUN=51943065805
EXACT_FILES={
    ".github/workflows/android-target-authority-qa.yml": "bcf0b628d92319a614680a6eda4e5f36b84ee166",
    ".github/workflows/android-webview-compatibility-qa.yml": "6781ba19708def01b73909aebfe1d816a5e7fa3f",
    ".github/workflows/api-security-qa.yml": "c83771db13a5e47bde4c23c27a2f544b3b23daeb",
    ".github/workflows/branch-activation-grant-qa.yml": "0270e91a5290292f5b4a0c9f3ad3c5e1921e819c",
    ".github/workflows/branch-attachment-replica-qa.yml": "836e0da47117e98c0e03a317b4b8654693bb7407",
    ".github/workflows/branch-attachment-spool-qa.yml": "a3a7e7d3a3e2b24d2b7950cc7fcfa5bd31e7fb80",
    ".github/workflows/branch-authority-development.yml": "5e34d9553177406060f987d2bf34be06d0d520b6",
    ".github/workflows/branch-authority-state-qa.yml": "aeba9305aca2c1dad26da246e5b8ff8262612a04",
    ".github/workflows/branch-caddy-receiver-qa.yml": "8cc5b302ca68e7983629929e69051f10b7fcccfe",
    ".github/workflows/branch-central-enrollment-qa.yml": "25b74ecc5d5e927fe778e4fecfc23812a7d42475",
    ".github/workflows/branch-central-fence-qa.yml": "46f32806f6d1608288969ccbb3dfce42a63890cb",
    ".github/workflows/branch-central-fence-ui-qa.yml": "4801065ad515ca9238ce5d318e8227d7d0e64936",
    ".github/workflows/branch-central-topology-qa.yml": "bcc2d2a3c20a8d77a87446525c5579c0d73a37d7",
    ".github/workflows/branch-central-topology-ui-qa.yml": "a29196c5ad40c9418c76df31fd457c19f719bee1",
    ".github/workflows/branch-credential-owner-ui-qa.yml": "603cc9bb4148b0c4bc5121f2d1b1aca1bc487aef",
    ".github/workflows/branch-external-access-combined-qa.yml": "ca6525f1f024ac86e92d25d42c73417b9ac70620",
    ".github/workflows/branch-external-access-issuer-qa.yml": "efb26662ed5ae846930aeb0c2396ea29e5e1fe32",
    ".github/workflows/branch-external-local-access-qa.yml": "e8fa5de99905744034f3da04310055d737a6ed9f",
    ".github/workflows/branch-fresh-seed-export-qa.yml": "bd05654d11f43ba2bce0c8073c0ec88350b283f3",
    ".github/workflows/branch-fresh-seed-qa.yml": "b2c3b719edb504e903e45125d90ead6b6b3a3b07",
    ".github/workflows/branch-global-policy-network-qa.yml": "4f4c188d80cbd1752979973a59d68e8c007789cf",
    ".github/workflows/branch-global-policy-qa.yml": "f229dc76ec506eb8d52d4c534eff37a3aa09ca15",
    ".github/workflows/branch-identity-wizard-qa.yml": "b8b747991ebedf2c4bbb93e47c17d83bb600fe08",
    ".github/workflows/branch-intent-codec-qa.yml": "1cd0bdfbad312ef371c5edffd1daa30ec4270c1c",
    ".github/workflows/branch-intent-network-qa.yml": "d4974c121b52d5b29aea83d33c090c80a4d3b3cf",
    ".github/workflows/branch-intent-store-qa.yml": "a4b92e79c87d60e5104077ef0c77d4a709ff173f",
    ".github/workflows/branch-lease-renewal-ui-qa.yml": "cfa276d9a8b730618ef7dd3f280e0780ea9542f6",
    ".github/workflows/branch-local-activation-proof-qa.yml": "4c0f649670014410eef05250e5d1cab814f8dee2",
    ".github/workflows/branch-local-credential-qa.yml": "2af7079f100077a85b180ecdb0eb57588ceb0d6d",
    ".github/workflows/branch-local-lease-renewal-qa.yml": "2c8e8ef82f17a0d8a872f0594470c0223dd756d7",
    ".github/workflows/branch-local-runtime-activation-qa.yml": "298008084aea9346c58111d97d9490f7ceb7ce81",
    ".github/workflows/branch-offline-lease-issuer-qa.yml": "0541535452843e823a8abca72762110a3d1a9c08",
    ".github/workflows/branch-offline-lease-ui-qa.yml": "42dff127746f88037dc6891ce603620521edbea1",
    ".github/workflows/branch-outbox-confidentiality-qa.yml": "ad86681f0381804e2b895410664b907210721a6c",
    ".github/workflows/branch-renewal-entry-ui-qa.yml": "4c9530b001bbe26ba8a72dedc71c947ca2e0da5c",
    ".github/workflows/branch-runtime-barrier-qa.yml": "3fdd035eecc353ee0866a776877d4e33a06cbf44",
    ".github/workflows/branch-runtime-bootstrap-qa.yml": "0d9e49c07959c528972293a4ea6b531501dea2d1",
    ".github/workflows/branch-runtime-receiver-qa.yml": "77e9596eb4fd87b26a140d03edc51fe0b5a1944f",
    ".github/workflows/branch-runtime-sender-qa.yml": "bf20854cb3364d2d769dd8654403a46247364534",
    ".github/workflows/branch-seed-export-ui-qa.yml": "f9a8d0bd989946edc7280d962e85919033b96d91",
    ".github/workflows/branch-seed-import-wizard-qa.yml": "183c9f81027fd9ced564a70af8460fafd115c9b9",
    ".github/workflows/branch-sync-status-ui-qa.yml": "0be2a4d1253d4eb4fb1dd7d6d01f6d58c21a1ce1",
    ".github/workflows/branch-sync-worker-qa.yml": "3036d1df39f21fff8a3f29e2d28c9ad43d26d658",
    ".github/workflows/branch-transport-ci.yml": "24476baebc3072b6b369fb6179ede381f2264778",
    ".github/workflows/branch-windows-runtime-qa.yml": "66b37662e3e88a317c1fc64e1769b94c873fea19",
    ".github/workflows/center-lease-receiver-qa.yml": "248f6e853494455fb66aee28b4ef7c78bdd04427",
    ".github/workflows/central-credential-signing-qa.yml": "e68406b9b2d58323e24fb79fbbd86d145551cb3c",
    ".github/workflows/cloud-setup-qa.yml": "9e79216c6e771f517f142f6312d40db445fc4654",
    ".github/workflows/dialog-feedback-ui-qa.yml": "cc3c6ae026cdb57774f0e332fdf5d2fc36eaa97f",
    ".github/workflows/distributed-security-ui-qa.yml": "dbc8db55b6b15882d83fccce1d0b69db0eab67e7",
    ".github/workflows/expanded-external-visible-source-qa.yml": "80e427f3c005917bdcd92607addc5b25d3a8db3d",
    ".github/workflows/expanded-integrated-targeted-qa.yml": "5a312661ca7059d1466b1b27be640c3a8907b0d3",
    ".github/workflows/expanded-intent-visible-source-qa.yml": "d314e61488b9c1118d460b990930824249bf06db",
    ".github/workflows/final-org-catalog-source-qa.yml": "03f90c6dffda4e3c816f2ac376083e23c1f9ea52",
    ".github/workflows/final-release-build-guard-qa.yml": "d9435ca5cf8c28b2f4622e46069512b66f797b1a",
    ".github/workflows/final-ui-contract-preflight.yml": "a291966d6266599f4295d20d5c57f685717627cf",
    ".github/workflows/fresh-lan-certificate-qa.yml": "78dc2f6869726deb04fcd2e4a319b21f7bfd77cd",
    ".github/workflows/global-policy-sync-ui-qa.yml": "00d3a6f052bf004f9637dbb7f77324ba41d776be",
    ".github/workflows/installer-current-attempt-source-qa.yml": "8e0b395ab1977fc954e42f7ed3335c0ca3215230",
    ".github/workflows/installer-inno-event-fixture-qa.yml": "585b68feac152f7eae6568d3c5f6dbcaf0603ebb",
    ".github/workflows/installer-log-isolation-source.yml": "3e915f8ad00bd687932d0008153407548adc356e",
    ".github/workflows/installer-pinned-runtime-source-qa.yml": "57a3b6696ef6b6d5c8d77a9a9699e3f7f9876e84",
    ".github/workflows/installer-source-inventory-qa.yml": "7d613194b765e7801c85258791e563dec71c4969",
    ".github/workflows/local-acceptance-wizard-qa.yml": "19f8ee0beb9bfc4b86734dacd4112a3a0b5d6e72",
    ".github/workflows/mobile-saf-qa.yml": "aa043074a9a7deaafa92fa9db39b8e556092cb1d",
    ".github/workflows/native-branch-release-qa.yml": "18c1d9ea835c91e43d3dc1a90c0e87dee4c6cd8b",
    ".github/workflows/native-external-anchor-repair-qa.yml": "a5342c18fffa7cc4c513511ca1ff2a45d06df8cd",
    ".github/workflows/native-fresh-marker-qa.yml": "e1f422b63ae18876249f2d877b5c542d11d1effd",
    ".github/workflows/native-intent-schema-qa.yml": "8d3eeb60c745c7fc056cd94ffd437f8b2f77d8e2",
    ".github/workflows/native-local-activation-qa.yml": "167b11ba7a2ffcae899a9a97bcd68de5b582e349",
    ".github/workflows/native-module-boundary-source-qa.yml": "9f75648f1cbc4172b25e23d88ec6dec5f6a3000d",
    ".github/workflows/native-module-wizard-overlay-qa.yml": "378cde319391e39001b4f155a429c1bad9c6fac4",
    ".github/workflows/native-public-writer-qa.yml": "07f86a13db5637bdf32751378f294c6acf044645",
    ".github/workflows/native-release-renewal-integration-qa.yml": "97c7a7f4da08ab5ac78899dab631cb1913e9d465",
    ".github/workflows/offline-web-v2-qa.yml": "12b428c28ffdbb17d5b623041d062dcd5d9ce5d4",
    ".github/workflows/organization-android-branding-qa.yml": "1b872e24e5552014ef8a0891aca05254f549b9ad",
    ".github/workflows/placement-empty-technical-schema-qa.yml": "e715c4e2fbbab11eea31eafd83b3536d511fa657",
    ".github/workflows/portal-session-revocation-qa.yml": "dce2908bd88cc5cea97e18f1d62313c4c6dd8c88",
    ".github/workflows/remote-availability-authority-qa.yml": "5ad2be9cb52c6c84b1562ab7702eab948db2b1b2",
    ".github/workflows/remote-intent-ui-contract-qa.yml": "c5e507c3882b334e68c0199f7c0366e862a402d4",
    ".github/workflows/staged-branch-credential-grant-qa.yml": "8b5ae7e34317fa2c380f0d46ec23deacefaf0ed5",
    ".github/workflows/visible-offer-classification-source-qa.yml": "4310804b3e515b5d625b713cd752acd5ea2a0076",
    ".github/workflows/windows-source-mobile-saf-qa.yml": "58d24927d1590843addfaca5f9c6006ada73eb01",
    ".github/workflows/windows-source-org-branding-qa.yml": "a28a26a801c70af780a4ac357e7037db12e1a676",
    "qa/external-anchor-prepare.php": "6d782471cba67f748713605fd5ac7ff67fb76991",
    "qa/global-policy-sync-tls-peer.py": "ee845551309d4651de86a57590a82fb29b40837d",
    "qa/MobileFilePolicyTest.java": "240f02759b9c9b469bfa506785047589c38e68bb",
    "qa/org-catalog-fixture.php": "4ba5ce2112e3adf721aaa6302ed5d6de41eee057",
    "qa/organization-mobile-branding-plan.md": "ed2baa5262a8ab3ddb36aa37508ffb8047483925",
    "qa/pump-branch-intent-browser.php": "1494e3defd9138639b68a5fca3eb110cf376f8ac",
    "qa/remote-intent-ui-harness.html": "bb9015563a808cbe4cb6e8ef79626531fb3c068c",
    "qa/remote-intent-ui-harness.js": "ac1bbc6e5c0027c10e449c8691eae5fc95a94160",
    "qa/test-branch-intent-codec.php": "d29f752e39506d179ce7b9bbd7a187e4d9e66bf8",
    "qa/test-branch-intent-network.php": "f7e7ea90c0b6c14d1517a063c3a452aaf1520d2b",
    "qa/test-branch-intent-store.php": "114f74e82c6148f2e87582b4c5be1892ff3bdafb",
    "qa/test-branch-intent-visible.py": "2152bd3515b55fad8b8e1fd95ed55bd204c0b2ae",
    "qa/test-external-access-visible.py": "906f02a542e4fa6808e11d01c9d2bc2f1634710b",
    "qa/test-external-ui-policy.mjs": "1ffd3d1caea742c4582965c6d7aeaa14cbe28ad9",
    "qa/test-global-policy-sync-ui.py": "afed59fd24d9a8ae0fc153f61f7b34c10659971f",
    "qa/test-intent-delivery-gate.py": "af70bd887ae044d4fa871cf13e4c88a6c68f270c",
    "qa/test-local-acceptance-bridge.ps1": "71e1abdba2ff0041f6af827cb26369c330fba5a2",
    "qa/test-mobile-saf-client.js": "a37804aeb77dda7776a13d14e1cad8b65d3362c0",
    "qa/test-mobile-saf-contract.py": "2ae910ecfca1a5a8080feab13566b20b63297694",
    "qa/test-native-branch-release-bridge.ps1": "49200c12195bdde44610162be0be8da69062b244",
    "qa/test-native-external-anchor-contract.ps1": "fc3fb8e7e66b06783d7d46d4850be52b7e9b98b5",
    "qa/test-native-external-anchor-ui.ps1": "894e52a769df110c6c8d4387d76f3082e9b348a5",
    "qa/test-native-intent-schema.ps1": "366ec384c0bc3d92a0c5e7116939ce45e693063b",
    "qa/test-native-module-wizard-overlay.ps1": "ad3b30035bd5766079a0232d7950f0373ba197d3",
    "qa/test-org-catalog-policy.php": "236dfcc3e6df911687b3f4f73434ef090424e944",
    "qa/test-org-catalog-ui.py": "ef670cc365811229d9ddc119bb2ebe6836bff90f",
    "qa/test-organization-android-branding.ps1": "1ae5205a4e71f31ea8b61d982c406fb6fd218399",
    "qa/test-placement-empty-technical-schema.php": "141e678c12b9f684a7c2ab37e8b086cdde560f43",
    "qa/test-remote-availability-authority.php": "d247f45e9044caa617dd2d33d34b7acf30e0c8bc",
    "qa/test-remote-intent-ui-contract.mjs": "da6608f77bbf98769c58105f8ff93069008e1896",
    "qa/test-remote-intent-ui-render.py": "176d304c038a383b92da9051423003f36d8e44b8",
    "qa/test-visible-offer-classification.py": "6cfc413055072a0601fc3af188cea8721800e99c",
    "qa/windows-source-mobile-saf/capture.py": "53ee8179fb33bc746051533d2496ecbb5a031f2c",
    "qa/windows-source-mobile-saf/inspect_org_apks.py": "a5b52d934ccf6926ab9094abd1c916708da55890",
    "qa/windows-source-mobile-saf/management.ps1": "f5fda611488279cf44411c56855c146e0f54c8b0",
    "qa/windows-source-mobile-saf/run_org.py": "a9e9612b6f49fbc24816d961a9dafb93a0748c6a",
    "qa/windows-source-mobile-saf/wizard.ps1": "624920384a269c2ee5e46558cf8892c7a53297a1",
    "qa/windows-source-mobile-saf/worker-count.ps1": "a1a2f85315c6c54f1c217b53410f3d2fd89da14f",
    "qa/windows-source-org/capture.py": "53ee8179fb33bc746051533d2496ecbb5a031f2c",
    "qa/windows-source-org/inspect_org_apks.py": "f6cc9b9ca09924004fd8a3547d1fb547cd9c34a6",
    "qa/windows-source-org/management.ps1": "f5fda611488279cf44411c56855c146e0f54c8b0",
    "qa/windows-source-org/run_org.py": "a9e9612b6f49fbc24816d961a9dafb93a0748c6a",
    "qa/windows-source-org/wizard.ps1": "624920384a269c2ee5e46558cf8892c7a53297a1",
    "qa/windows-source-org/worker-count.ps1": "a1a2f85315c6c54f1c217b53410f3d2fd89da14f",
    "src/app/Auth.php": "e449338842b6925640565c0c8c3891614a7abf23",
    "src/app/Booking.php": "b4483f4706367427dc8e362b6ce75f5785d73a27",
    "src/app/bootstrap.php": "a66b15c40378ce519660cd679b6fa2db7d69a065",
    "src/app/BranchIntentApplication.php": "590691079a2cee1140ba1d3eeacfd6447a5a8a95",
    "src/app/BranchSeedExport.php": "89530a3973aa7e6ccad3170c49fc893024e75c25",
    "src/app/CloudSetup.php": "651f3d74a832d7a9dae10fa053006fb5e2354c6d",
    "src/app/Core.php": "ffa327081082978ced2e38762b598bd81e625652",
    "src/app/InitialMigration.php": "16df60e9e4cd6306cc58451cc6ff6f574b3fdaf5",
    "src/app/Manage.php": "8c78910c3a7f391d13485b4149f9989681552f4e",
    "src/app/Read.php": "6ae4739784b85ecb28f8215c573e121a3dfc2e48",
    "src/bin/migrate-initial.php": "e31f0c4a403e102be192af80fc72ab0904c5eb0f",
    "src/bin/mysql-backup.php": "636fc0e590e406a25340e3221f45f78199bcf9a4",
    "src/bin/standby.php": "8c004d72ff51ad510f5f324b6a52a83ba6175406",
    "src/bin/validate-recovery.php": "1379b4e79b2e323ea09bf134e742cf7f5ca0c4ac",
    "src/bin/windows-branch-renewal.php": "8da86de4b29cae298870867943b246f971d6e309",
    "src/bin/windows-branch-seed.php": "8a1a5a5a91f612d4fe70cc3f17d80c650489c53d",
    "src/bin/windows-intent-schema.php": "daec35d4b89b3838a0929d1ea4a5b2cddf4486e0",
    "src/bin/windows-provision.php": "27bb60f9c51e23f7969a6cb519e3691ed8de81df",
    "src/bin/windows-staged-branch.php": "42c40816cb3f9c0ee6b91ef94f1747d0ea12bbe5",
    "src/deployment/android/AndroidManifest.xml.template": "4c0a7efdfd464845cda70f9575a714c3097c16a4",
    "src/deployment/android/src/org/mrasim/app/MainActivity.java": "140f88a1ad1bd4fe2aea72ef9638d38c6862e642",
    "src/deployment/android/src/org/mrasim/app/MobileFilePolicy.java": "cb703cca8569efc4429d1a0fc2731e2b9d99ced5",
    "src/deployment/android/src/org/mrasim/app/MobileFileProvider.java": "ad09e5638d484cbc5f330c862f23f2a5704cf7f1",
    "src/deployment/windows/Android-Branding.ps1": "1f095d46045e15c7d2a75a508679ff7044c0d075",
    "src/deployment/windows/Branch-Renewal-Actions.ps1": "6be351db5e5132099689f2854c5a3d813f1ee6a7",
    "src/deployment/windows/Complete-Setup.ps1": "39c48b66fd3e44e5203097bd8a488f45e294e195",
    "src/deployment/windows/Export-Android.ps1": "8761c59ba454343793df1058ae958ccf62387163",
    "src/deployment/windows/Installer-Source-Inventory.json": "ac143f513fa336d9f724c75c405086a6fd7f1678",
    "src/deployment/windows/Invoke-IntentSchemaMaintenance.ps1": "55f38a9222353a6a221df01657f9121ed7ea17a5",
    "src/deployment/windows/Renew-BranchLease.ps1": "ed95a915e2af4ffcac7ebb58d0b6141488407992",
    "src/deployment/windows/Restore-NewServer.ps1": "8dd5412ca0be029bcf9d7d238e7fac81370f8f03",
    "src/deployment/windows/Server.ps1": "35d120c7ca91280ff897cfd1400b8b86544d368a",
    "src/deployment/windows/Test-Windows.ps1": "fd4dfe328ccf22fba23d67424dbef87b680cb733",
    "src/docs/ANDROID_VENUE_EXPORT_AR.md": "d1da23c9d26efa9ca1488d128481d64b3ff3246a",
    "src/docs/BRANCH_EXTERNAL_ACCESS_AR.md": "7d151425fe79a65aeaaeb39c812260cdc43b3d8e",
    "src/public/api.php": "a779096ade8af515ae4fa4a3ede3cb614cb3c41a",
    "src/public/cloud-setup.php": "e438790870721fd8fc054928c58217969a8a8c2b",
    "src/public/css/portals.css": "10d6c65f257151e69015c41a91f8c806d46e0314",
    "src/public/js/admin-screens.js": "f085534579fc621b44be9457e64be989af80474b",
    "src/public/js/admin.js": "295b12d5ec775551aed1bde1f6a8d00bda1d378f",
    "src/public/js/branch-external-ui.js": "8f29d98458b0f27e04a2757c8166b20072a26175",
    "src/public/js/desktop-control.js": "857af64b95df878025f839353c8089ee46b95e63",
    "src/public/js/native-files.js": "74f50a4b683227790e1e067918245dcb2be5ddd1",
    "src/public/js/portal-common.js": "57630d5735880e12104229fbfcf4f70bd49bca6f",
    "src/public/js/portal-identity.js": "0c8c3b576021e76a647df2f87f2c4aff1edfc2e5",
    "src/public/js/portal-private.js": "b0409ea61ec153d42f0bc0cf7d738432aed5f533",
    "src/public/js/portal-public.js": "9adbe9b2e48f1485035fcb61120d3bfee2fdb127",
    "src/public/js/remote-booking-ui.js": "8329ef28b14605ccbe25b27fd032421372e43cfb",
    "src/public/setup/control.html": "87b690cab05618866356da2e1ef6bac858abb867",
    "src/public/sw.js": "b4658ee48cf5addfd933676ad08ad803292c699b",
    "src/sync/BranchCentralFence.php": "1bac84af909756c57196ff5c00e9d64093e02c8c",
    "src/sync/BranchCentralTopology.php": "a19836aa1ba9977736a995e47c628685ec232d96",
    "src/sync/BranchExternalAccess.php": "0e4b1eca77d06adc696f3022df3cfdd627ee9ae5",
    "src/sync/BranchExternalAccessIssuer.php": "60b4b1a710a9dac32f7137e57ce6fe020b4a4ee0",
    "src/sync/BranchFreshSeed.php": "5e7cebbcbe3cf7f1f87c0b8f6356daf00fd4d238",
    "src/sync/BranchIntentCodec.php": "bf98cbf110e8bbfd228c79b364c073be7d1830c6",
    "src/sync/BranchIntentExchange.php": "d15d1a3012a667b6e7059a7976bc422d16cc516f",
    "src/sync/BranchIntentSchema.php": "8f217855e1521f5b2f40b628353fb88a34997131",
    "src/sync/BranchIntentStore.php": "b99dc62333d5eda464f0f7fe11d24a4fe22dcfce",
    "src/sync/BranchLocalActivationProof.php": "f01d104eb60d0c946daaef18c4a775af9d47925c",
    "src/sync/BranchLocalRuntimeActivation.php": "966d7d83e944f9050d146099a9d51ef4794dba7a",
    "src/sync/BranchRuntimeBootstrap.php": "77b42a02b2d66fd9929dc8967db67cee6c3e9b29",
    "src/sync/BranchRuntimeReceiver.php": "446c63377f684b08bd9d9552265def1eb556fcd8",
    "src/sync/BranchRuntimeSender.php": "8534db2eca291747c3f3de822dfe0564837aade9",
    "src/sync/BranchWriteFence.php": "18b8974ecdcdd7481218a951c5d0575e714c167b",
    "src/sync/test-branch-central-topology.php": "ca1cd532a0ad9b7d3cb82d255a5ca8e3fe3bebb1",
    "src/sync/test-branch-external-access-combined.php": "1b0dcd3d6c931018d4d28b32502dd4af4d23128c",
    "src/sync/test-branch-external-access-issuer.php": "f51ce4342b3ec03c5d0ffb654799aa3f1270b3b8",
    "src/sync/test-branch-external-access-ui-fixture.php": "d97cdbf4a8c1c838660e87e9104144678716b0e8",
    "src/sync/test-branch-external-local-access.php": "bc69cb39c420bf0bee4bbaf663a1ca05f678f493",
    "src/sync/test-native-intent-roundtrip.php": "6e289f8d51e996cf0d1dbf970e19cb7d436fbf86",
    "src/sync/test-native-intent-schema.php": "5c5ec73e53a000d8b7f07c1dc570e3a86bb96770"
}
PREFLIGHT_PATHS=frozenset([
    ".github/workflows/android-target-authority-qa.yml",
    ".github/workflows/android-webview-compatibility-qa.yml",
    ".github/workflows/api-security-qa.yml",
    ".github/workflows/branch-activation-grant-qa.yml",
    ".github/workflows/branch-attachment-replica-qa.yml",
    ".github/workflows/branch-attachment-spool-qa.yml",
    ".github/workflows/branch-authority-development.yml",
    ".github/workflows/branch-authority-state-qa.yml",
    ".github/workflows/branch-caddy-receiver-qa.yml",
    ".github/workflows/branch-central-enrollment-qa.yml",
    ".github/workflows/branch-central-fence-qa.yml",
    ".github/workflows/branch-central-fence-ui-qa.yml",
    ".github/workflows/branch-central-topology-qa.yml",
    ".github/workflows/branch-central-topology-ui-qa.yml",
    ".github/workflows/branch-credential-owner-ui-qa.yml",
    ".github/workflows/branch-external-access-combined-qa.yml",
    ".github/workflows/branch-external-access-issuer-qa.yml",
    ".github/workflows/branch-external-local-access-qa.yml",
    ".github/workflows/branch-fresh-seed-export-qa.yml",
    ".github/workflows/branch-fresh-seed-qa.yml",
    ".github/workflows/branch-global-policy-network-qa.yml",
    ".github/workflows/branch-global-policy-qa.yml",
    ".github/workflows/branch-identity-wizard-qa.yml",
    ".github/workflows/branch-intent-codec-qa.yml",
    ".github/workflows/branch-intent-network-qa.yml",
    ".github/workflows/branch-intent-store-qa.yml",
    ".github/workflows/branch-lease-renewal-ui-qa.yml",
    ".github/workflows/branch-local-activation-proof-qa.yml",
    ".github/workflows/branch-local-credential-qa.yml",
    ".github/workflows/branch-local-lease-renewal-qa.yml",
    ".github/workflows/branch-local-runtime-activation-qa.yml",
    ".github/workflows/branch-offline-lease-issuer-qa.yml",
    ".github/workflows/branch-offline-lease-ui-qa.yml",
    ".github/workflows/branch-outbox-confidentiality-qa.yml",
    ".github/workflows/branch-renewal-entry-ui-qa.yml",
    ".github/workflows/branch-runtime-barrier-qa.yml",
    ".github/workflows/branch-runtime-bootstrap-qa.yml",
    ".github/workflows/branch-runtime-receiver-qa.yml",
    ".github/workflows/branch-runtime-sender-qa.yml",
    ".github/workflows/branch-seed-export-ui-qa.yml",
    ".github/workflows/branch-seed-import-wizard-qa.yml",
    ".github/workflows/branch-sync-status-ui-qa.yml",
    ".github/workflows/branch-sync-worker-qa.yml",
    ".github/workflows/branch-transport-ci.yml",
    ".github/workflows/branch-windows-runtime-qa.yml",
    ".github/workflows/center-lease-receiver-qa.yml",
    ".github/workflows/central-credential-signing-qa.yml",
    ".github/workflows/cloud-setup-qa.yml",
    ".github/workflows/dialog-feedback-ui-qa.yml",
    ".github/workflows/distributed-security-ui-qa.yml",
    ".github/workflows/expanded-external-visible-source-qa.yml",
    ".github/workflows/expanded-intent-visible-source-qa.yml",
    ".github/workflows/final-org-catalog-source-qa.yml",
    ".github/workflows/final-release-build-guard-qa.yml",
    ".github/workflows/final-ui-contract-preflight.yml",
    ".github/workflows/fresh-lan-certificate-qa.yml",
    ".github/workflows/global-policy-sync-ui-qa.yml",
    ".github/workflows/installer-current-attempt-source-qa.yml",
    ".github/workflows/installer-inno-event-fixture-qa.yml",
    ".github/workflows/installer-log-isolation-source.yml",
    ".github/workflows/installer-pinned-runtime-source-qa.yml",
    ".github/workflows/installer-source-inventory-qa.yml",
    ".github/workflows/local-acceptance-wizard-qa.yml",
    ".github/workflows/mobile-saf-qa.yml",
    ".github/workflows/native-branch-release-qa.yml",
    ".github/workflows/native-external-anchor-repair-qa.yml",
    ".github/workflows/native-fresh-marker-qa.yml",
    ".github/workflows/native-intent-schema-qa.yml",
    ".github/workflows/native-local-activation-qa.yml",
    ".github/workflows/native-module-boundary-source-qa.yml",
    ".github/workflows/native-module-wizard-overlay-qa.yml",
    ".github/workflows/native-public-writer-qa.yml",
    ".github/workflows/native-release-renewal-integration-qa.yml",
    ".github/workflows/organization-android-branding-qa.yml",
    ".github/workflows/placement-empty-technical-schema-qa.yml",
    ".github/workflows/portal-session-revocation-qa.yml",
    ".github/workflows/remote-availability-authority-qa.yml",
    ".github/workflows/remote-intent-ui-contract-qa.yml",
    ".github/workflows/staged-branch-credential-grant-qa.yml",
    ".github/workflows/visible-offer-classification-source-qa.yml",
    ".github/workflows/windows-source-mobile-saf-qa.yml",
    ".github/workflows/windows-source-org-branding-qa.yml"
])
PREVIOUS_ARTIFACTS={
    17910951545:('mrasim-offline-web-v2-private-qa',1195584570,'12de4d90e0de6665a44629c1d48c5b28b0f0bb59af0ddee48d17364d111483cc'),
    17911026829:('MRASIM-Verified-Delivery',732,'6cfccacdca40796307b5ff446d86f2db438a44a45b278690c9277b9e546d2df5')
}
def branch(ref): return ref.removeprefix('refs/heads/')
def validate_source(parent,paths,blobs):
    require(parent==BASE,'Integrated release must have exact Build43 parent')
    reviewed=set(EXACT_FILES)|{'qa/final-ui/expanded_final_release_guard.py','qa/final-ui/test_expanded_final_release_guard.py'}
    require(len(paths)==len(reviewed) and set(paths)==reviewed,'Integrated changed paths differ from reviewed source and QA scope')
    require(blobs==EXACT_FILES,'Corrected source/regression blob differs from reviewed candidate')
def source_from_git():
    assert_tracked_worktree_clean()
    ancestry=subprocess.check_output(['git','rev-list','--parents','-n','1','HEAD'],text=True).split()
    require(len(ancestry)==2 and ancestry[1]==BASE,'Integrated release must be a direct child of Build43')
    paths=subprocess.check_output(['git','diff','--no-renames','--name-only','-z',BASE,'HEAD','--']).decode('utf-8').split('\0')
    if paths and paths[-1]=='':paths.pop()
    blobs={}
    for p in EXACT_FILES:
        line=subprocess.check_output(['git','ls-tree','HEAD','--',p],text=True).strip()
        m=re.fullmatch(r'100644 blob ([a-f0-9]{40})\t'+re.escape(p),line)
        require(m is not None,'Incorrect corrected source blob mode/path')
        blobs[p]=m.group(1)
    return ancestry[1],paths,blobs
def validate_previous(old,old_ref,artifacts):
    require(old_ref.get('object',{}).get('sha')==BASE,'Original Build43 release ref changed')
    fields={'id':OLD_RUN,'run_number':43,'workflow_id':WORKFLOW_ID,'head_sha':BASE,'head_branch':branch(OLD_REF),'event':'push','run_attempt':1,'status':'completed','conclusion':'success'}
    require(all(old.get(k)==v for k,v in fields.items()),'Original Build43 delivery identity differs')
    require(set(artifacts)==set(PREVIOUS_ARTIFACTS),'Missing original delivery metadata')
    for id,(name,size,digest) in PREVIOUS_ARTIFACTS.items():
        a=artifacts[id];scope=a.get('workflow_run') or {}
        require(a.get('id')==id and a.get('name')==name and a.get('size_in_bytes')==size and a.get('digest')=='sha256:'+digest and a.get('expired') is False and scope.get('id')==OLD_RUN and scope.get('head_sha')==BASE and scope.get('head_branch')==branch(OLD_REF),'Original package/receipt evidence differs')
def validate_preflight(sha,history):
    rows=complete_list(history,'workflow_runs')
    require(len(rows)==len(PREFLIGHT_PATHS) and {r.get('path') for r in rows}==PREFLIGHT_PATHS,'Exact-head full engineering workflow inventory differs')
    seen=set()
    for r in rows:
        require(type(r.get('id')) is int and r['id'] not in seen,'Duplicate/missing preflight run id')
        seen.add(r['id'])
        fields={'head_sha':sha,'head_branch':PREFLIGHT,'event':'push','run_attempt':1,'status':'completed','conclusion':'success'}
        require(all(r.get(k)==v for k,v in fields.items()),'Engineering preflight missing exact first-attempt success')
def validate_refs(sha,release_ref,preflight_ref):
    require(release_ref.get('object',{}).get('sha')==sha and preflight_ref.get('object',{}).get('sha')==sha,'Current dedicated release/preflight ref differs from exact source')
def validate_release(env,sha,tree,event,history,preflight):
    require(env.get('GITHUB_REPOSITORY')==REPOSITORY and env.get('GITHUB_REF')==REF and env.get('GITHUB_EVENT_NAME')=='push' and env.get('GITHUB_RUN_ATTEMPT')=='1','Corrected packaging restricted to authorized dedicated push first attempt')
    require(re.fullmatch(r'[a-f0-9]{40}',sha) and re.fullmatch(r'[a-f0-9]{40}',tree) and sha==env.get('GITHUB_SHA') and sha!=BASE,'Corrected immutable source identity differs')
    fields={'ref':REF,'before':BASE,'after':sha,'created':False,'deleted':False,'forced':False}
    require(all(event.get(k)==v and type(event.get(k)) is type(v) for k,v in fields.items()),'Corrected packaging requires one exact nonforce fast-forward')
    validate_preflight(sha,preflight)
    rows=complete_list(history,'workflow_runs')
    if not rows: raise LookupError('Current release push not yet visible')
    require(len(rows)==1,'Corrected release already has workflow history; no retry')
    r=rows[0]
    expected={'id':int(env['GITHUB_RUN_ID']),'run_number':int(env['GITHUB_RUN_NUMBER']),'workflow_id':WORKFLOW_ID,'head_sha':sha,'head_branch':branch(REF),'event':'push','run_attempt':1}
    require(all(r.get(k)==v for k,v in expected.items()) and r.get('status') in ('queued','in_progress') and r.get('conclusion') is None and r['run_number']>43,'Corrected release history not the one live run')
def main(source_only=False):
    env=os.environ
    require(env.get('GITHUB_REPOSITORY')==REPOSITORY,'Wrong repository')
    validate_source(*source_from_git())
    headers={'Authorization':'Bearer '+env['MRASIM_RELEASE_ACTIONS_TOKEN'],'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'MRASIM-Corrected-Release'}
    base='https://api.github.com/repos/'+REPOSITORY
    def request(path,query=None):
        url=base+path+('?' + urllib.parse.urlencode(query) if query else '')
        with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=20) as res: return json.load(res)
    validate_previous(request('/actions/runs/'+str(OLD_RUN)),request('/git/ref/heads/'+branch(OLD_REF)),{i:request('/actions/artifacts/'+str(i)) for i in PREVIOUS_ARTIFACTS})
    build42_guard.validate_previous(request('/actions/runs/'+str(build42_guard.OLD_RUN)),request('/git/ref/heads/'+build42_guard.branch(build42_guard.OLD_REF)),{i:request('/actions/artifacts/'+str(i)) for i in build42_guard.PREVIOUS_ARTIFACTS})
    build43_guard.validate_previous(request('/actions/runs/'+str(build43_guard.OLD_RUN)),request('/git/ref/heads/'+build43_guard.branch(build43_guard.OLD_REF)),{i:request('/actions/artifacts/'+str(i)) for i in build43_guard.PREVIOUS_ARTIFACTS})
    print('PASS exact reviewed corrected product and regression blobs; all previous immutable Build41, Build42 and Build43 deliveries preserved')
    if source_only:
        require(env.get('GITHUB_REF')=='refs/heads/'+PREFLIGHT and env.get('GITHUB_EVENT_NAME')=='push','Source-only preflight scope differs')
        return
    sha=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
    tree=subprocess.check_output(['git','rev-parse','HEAD^{tree}'],text=True).strip()
    with open(env['GITHUB_EVENT_PATH'],encoding='utf-8') as f:event=json.load(f)
    query={'event':'push','branch':PREFLIGHT,'head_sha':sha,'per_page':100}
    checks=request('/actions/runs',query)
    validate_refs(sha,request('/git/ref/heads/'+branch(REF)),request('/git/ref/heads/'+PREFLIGHT))
    for n in range(6):
        history=request('/actions/workflows/offline-web-v2-qa.yml/runs',{'event':'push','branch':branch(REF),'per_page':100})
        try:
            validate_release(env,sha,tree,event,history,checks)
            print('Approved all '+str(len(PREFLIGHT_PATHS))+' exact-head completed engineering workflows and one newly authorized corrected release')
            return
        except LookupError:
            if n==5:raise
            time.sleep(5)

if __name__=='__main__':
    try:main('--source-only' in sys.argv)
    except Exception as exc:
        print('Corrected final release guard failed: '+type(exc).__name__+': '+str(exc),file=sys.stderr);sys.exit(1)
