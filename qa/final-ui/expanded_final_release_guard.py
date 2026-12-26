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
PREFLIGHT='qa/installer-expanded-final-preflight'
WORKFLOW_ID=452408998
OLD_RUN=51943065805
EXACT_FILES={
    ".github/workflows/android-target-authority-qa.yml": "1c82832a2c3c08447fa9f59a9c6665020f52052f",
    ".github/workflows/android-webview-compatibility-qa.yml": "aead9b135cc69582e12e9f50b5d1331308b6ff11",
    ".github/workflows/api-security-qa.yml": "9dac2fa34bfbbe7af994ea537db88f2d9cc1b5d8",
    ".github/workflows/branch-activation-grant-qa.yml": "755d1e5f6f0e58ade658540ce7c881613d067f93",
    ".github/workflows/branch-attachment-replica-qa.yml": "f19f73e771d54fb5eab3de169961f5962c77f177",
    ".github/workflows/branch-attachment-spool-qa.yml": "3ade73c7c998dabf52166b4cbf126b75923870ef",
    ".github/workflows/branch-authority-development.yml": "21dd41c02cbb81d38c647cdd024e19603a373f82",
    ".github/workflows/branch-authority-state-qa.yml": "ff75fa756701a3e59ae02143e633e14250e30cd2",
    ".github/workflows/branch-caddy-receiver-qa.yml": "9419775552056dd6df8520e5ecf6d6eb045101ab",
    ".github/workflows/branch-central-enrollment-qa.yml": "3e3443cc91cf042969fd720229520d4e3e808a79",
    ".github/workflows/branch-central-fence-qa.yml": "cfe4a472febba528b303bdf70fb3edb5c5b21dcf",
    ".github/workflows/branch-central-fence-ui-qa.yml": "74250658b3bbbbc2e6cd6ae902858c1a80eff581",
    ".github/workflows/branch-central-topology-qa.yml": "a2219de94b6e0c030cc897468bdb98eab961b9dc",
    ".github/workflows/branch-central-topology-ui-qa.yml": "7c341d4be28e82660d1624046261e98edd3fc713",
    ".github/workflows/branch-credential-owner-ui-qa.yml": "3abd5fe71fb5994c21ac32eeb32468bc8088ed2c",
    ".github/workflows/branch-external-access-combined-qa.yml": "c22fcdd483d809ad1e5879b4f37f350f54f4c053",
    ".github/workflows/branch-external-access-issuer-qa.yml": "33265ff21f91cde78a46abf652a1a21c2b54f0a0",
    ".github/workflows/branch-external-local-access-qa.yml": "06fd099124e2e5a852d8d7a4361a49a099535238",
    ".github/workflows/branch-fresh-seed-export-qa.yml": "e05c4c1679013dc88dc3a3c2745653233a857609",
    ".github/workflows/branch-fresh-seed-qa.yml": "caa78a478729f539d4bf95b79c36d0a81a33df44",
    ".github/workflows/branch-global-policy-network-qa.yml": "cb4a5f40b1ea102967157d6f98ff4696571b63fd",
    ".github/workflows/branch-global-policy-qa.yml": "e0595c0da6223e04ec5fd40a4591244ec61dace4",
    ".github/workflows/branch-identity-wizard-qa.yml": "cdd32b1752131e7ca48d9771befb23bc106069e3",
    ".github/workflows/branch-intent-codec-qa.yml": "3283cb2ba3cb8f8391c76d9010c323aebb2839d9",
    ".github/workflows/branch-intent-network-qa.yml": "3e77f05a6478a86e89bdc3d038201376f45a0f0d",
    ".github/workflows/branch-intent-store-qa.yml": "32b5f4fd46a48be7bb0247d960d7443257aa8350",
    ".github/workflows/branch-lease-renewal-ui-qa.yml": "fff9729528f1191794415c203c4ff3ace01f11d9",
    ".github/workflows/branch-local-activation-proof-qa.yml": "aa2368f6af8929a0e1b897933cff6897d2b3e55b",
    ".github/workflows/branch-local-credential-qa.yml": "dfb438cb9534281387df988baaffa58950e2c896",
    ".github/workflows/branch-local-lease-renewal-qa.yml": "58ad8c4225ef02a33b7d2c46b2a2c99dd5d43da5",
    ".github/workflows/branch-local-runtime-activation-qa.yml": "9b6ac2e0c594f17b4f53b9a477d334ac78c21f35",
    ".github/workflows/branch-offline-lease-issuer-qa.yml": "0409e6314e5b720251d2f08099c435bafd14de76",
    ".github/workflows/branch-offline-lease-ui-qa.yml": "fd20f775c22badfc85d67e073b55230ebae84917",
    ".github/workflows/branch-outbox-confidentiality-qa.yml": "b6812d56f7091eca6363efd8bbb527d890aaee39",
    ".github/workflows/branch-renewal-entry-ui-qa.yml": "9c62a9dfba3874728089d91f82dd7239747ef87b",
    ".github/workflows/branch-runtime-barrier-qa.yml": "748fa9b6a9258cac0339c8d4a6c40f8ac04698ce",
    ".github/workflows/branch-runtime-bootstrap-qa.yml": "db63ccee89c81fd20868ae03b306d7e3a4f8d3ad",
    ".github/workflows/branch-runtime-receiver-qa.yml": "715a710146496e9254019cdfa140bc063d1c4e6a",
    ".github/workflows/branch-runtime-sender-qa.yml": "436b7450c72bdb4a62885d92c381cd3d5f18cdae",
    ".github/workflows/branch-seed-export-ui-qa.yml": "1804d45988cd9e6931e5bdbb7f9fc4ccb97af6cc",
    ".github/workflows/branch-seed-import-wizard-qa.yml": "1a637cec1364b64d245a1fcd353ddc3175ca2ed6",
    ".github/workflows/branch-sync-status-ui-qa.yml": "725bbd1aa3a1d5645b0c2e247c159292f72e06e2",
    ".github/workflows/branch-sync-worker-qa.yml": "231c64df89ad021065b21879151829c1c7722324",
    ".github/workflows/branch-transport-ci.yml": "5ff329312df1e38204b0104d610d1e2eb5381e11",
    ".github/workflows/branch-windows-runtime-qa.yml": "68bcac303bcfec00de1cda002430fe3c997bcd52",
    ".github/workflows/center-lease-receiver-qa.yml": "6cc2ebe23da9abce01762015b66832c6ab3ad8a4",
    ".github/workflows/central-credential-signing-qa.yml": "c1c014a971be51e1bb71bda527c8e0123e71dff3",
    ".github/workflows/cloud-setup-qa.yml": "48c32944392ff0427d0fd02186d7e1209bdde368",
    ".github/workflows/dialog-feedback-ui-qa.yml": "a503f3a3127a684899231bcf0e615b756ca626dd",
    ".github/workflows/distributed-security-ui-qa.yml": "4076723c61a6177c29e41436084c6a6f5aa5d864",
    ".github/workflows/expanded-external-visible-source-qa.yml": "69a867aee1ad769afcd7ae9cb3994a2f7d81a627",
    ".github/workflows/expanded-integrated-targeted-qa.yml": "5a312661ca7059d1466b1b27be640c3a8907b0d3",
    ".github/workflows/expanded-intent-visible-source-qa.yml": "28f7ac0fb0331fff8724be546e440b5943e8bd17",
    ".github/workflows/final-org-catalog-source-qa.yml": "90124e0efca5b0baa3ca855b2a033c6f545d96fc",
    ".github/workflows/final-release-build-guard-qa.yml": "2f860e6a1cfac8f7c580fb2322401e21608d0774",
    ".github/workflows/final-ui-contract-preflight.yml": "bd27247288e7bc0f3f61dc6c74364137c09ef082",
    ".github/workflows/fresh-lan-certificate-qa.yml": "f92902b40195001710e24e6a8956970126e41e7d",
    ".github/workflows/global-policy-sync-ui-qa.yml": "98e60d61d28cedacb4263b53472fcef3aefe7873",
    ".github/workflows/installer-current-attempt-source-qa.yml": "45c45eb1be337e95f8ff086a355c88754cea8334",
    ".github/workflows/installer-inno-event-fixture-qa.yml": "38cec6b081eca5988c3db753ec692dda00b7d46c",
    ".github/workflows/installer-log-isolation-source.yml": "af71e3bd349a4cdbd60209deb0efac27deb7d151",
    ".github/workflows/installer-pinned-runtime-source-qa.yml": "6a120a6c5a041ef64d88176c494f0e25c9d1a0f6",
    ".github/workflows/installer-source-inventory-qa.yml": "3d22b8592dac4f40877fb0e9cb933c39b451896e",
    ".github/workflows/local-acceptance-wizard-qa.yml": "c62d42a889c738d55ea670f2dbaf17793d3e0830",
    ".github/workflows/mobile-saf-qa.yml": "992a96a6effc1e3e6ec5d8fbaf574179c703e8d6",
    ".github/workflows/native-branch-release-qa.yml": "80024a3e9a25e690d8cd29751a15cd33bd42978f",
    ".github/workflows/native-external-anchor-repair-qa.yml": "024ff1df7a02b7974a136167fb1e257aedd428c4",
    ".github/workflows/native-fresh-marker-qa.yml": "7d76720265ebe19835336572463874cff66c775d",
    ".github/workflows/native-intent-schema-qa.yml": "03f3a07aabab8d3ec8121ec02a2e8364a225571a",
    ".github/workflows/native-local-activation-qa.yml": "71b588bc38a31568d3c34df232cf1851d0335ac7",
    ".github/workflows/native-module-boundary-source-qa.yml": "31e3f63f80b6e6460c149944b16f52f3c7b76d1a",
    ".github/workflows/native-module-wizard-overlay-qa.yml": "e5a68d85f01d1d8e669a11f91cf61032c5c25bb8",
    ".github/workflows/native-public-writer-qa.yml": "825134a43e4e56a85743ac9c65f3457ca2a6f9e8",
    ".github/workflows/native-release-renewal-integration-qa.yml": "e0d16ac39d4871ae7bff6821c0a0f0c4d0279f3a",
    ".github/workflows/offline-web-v2-qa.yml": "12b428c28ffdbb17d5b623041d062dcd5d9ce5d4",
    ".github/workflows/organization-android-branding-qa.yml": "c019a2fb9d32304a0669cc9b683787a90e6e3c04",
    ".github/workflows/portal-session-revocation-qa.yml": "789bdc040b80ef67fb60c869014c1c9b07b0d7df",
    ".github/workflows/remote-availability-authority-qa.yml": "7369d7dcce5e29cf28536af41b0c15c36a4627ee",
    ".github/workflows/remote-intent-ui-contract-qa.yml": "b785dc9b23c928ae3dace450c4c744641f4efc13",
    ".github/workflows/staged-branch-credential-grant-qa.yml": "4c582b5240f6e3c62cc7e63133d1c60b3574bfde",
    ".github/workflows/windows-source-mobile-saf-qa.yml": "ad1adfb15c8aae1de1f99aadd41479e35224c103",
    ".github/workflows/windows-source-org-branding-qa.yml": "e4b0a81ea87dbeef08baf1437492b014ed5193fd",
    "qa/MobileFilePolicyTest.java": "240f02759b9c9b469bfa506785047589c38e68bb",
    "qa/external-anchor-prepare.php": "6d782471cba67f748713605fd5ac7ff67fb76991",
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
    "qa/test-intent-delivery-gate.py": "af70bd887ae044d4fa871cf13e4c88a6c68f270c",
    "qa/test-mobile-saf-client.js": "a37804aeb77dda7776a13d14e1cad8b65d3362c0",
    "qa/test-mobile-saf-contract.py": "2ae910ecfca1a5a8080feab13566b20b63297694",
    "qa/test-native-branch-release-bridge.ps1": "49200c12195bdde44610162be0be8da69062b244",
    "qa/test-native-external-anchor-contract.ps1": "fc3fb8e7e66b06783d7d46d4850be52b7e9b98b5",
    "qa/test-native-external-anchor-ui.ps1": "894e52a769df110c6c8d4387d76f3082e9b348a5",
    "qa/test-native-intent-schema.ps1": "51c42e4d6b207faeb04ccff28a1be0da7c125d16",
    "qa/test-org-catalog-policy.php": "236dfcc3e6df911687b3f4f73434ef090424e944",
    "qa/test-org-catalog-ui.py": "ef670cc365811229d9ddc119bb2ebe6836bff90f",
    "qa/test-organization-android-branding.ps1": "1ae5205a4e71f31ea8b61d982c406fb6fd218399",
    "qa/test-remote-availability-authority.php": "d247f45e9044caa617dd2d33d34b7acf30e0c8bc",
    "qa/test-remote-intent-ui-contract.mjs": "da6608f77bbf98769c58105f8ff93069008e1896",
    "qa/test-remote-intent-ui-render.py": "176d304c038a383b92da9051423003f36d8e44b8",
    "qa/windows-source-mobile-saf/capture.py": "53ee8179fb33bc746051533d2496ecbb5a031f2c",
    "qa/windows-source-mobile-saf/inspect_org_apks.py": "a5b52d934ccf6926ab9094abd1c916708da55890",
    "qa/windows-source-mobile-saf/management.ps1": "f5fda611488279cf44411c56855c146e0f54c8b0",
    "qa/windows-source-mobile-saf/run_org.py": "c36dc124e49a6c928410de8bdaee690b816fda1a",
    "qa/windows-source-mobile-saf/wizard.ps1": "624920384a269c2ee5e46558cf8892c7a53297a1",
    "qa/windows-source-mobile-saf/worker-count.ps1": "a1a2f85315c6c54f1c217b53410f3d2fd89da14f",
    "qa/windows-source-org/capture.py": "53ee8179fb33bc746051533d2496ecbb5a031f2c",
    "qa/windows-source-org/inspect_org_apks.py": "f6cc9b9ca09924004fd8a3547d1fb547cd9c34a6",
    "qa/windows-source-org/management.ps1": "f5fda611488279cf44411c56855c146e0f54c8b0",
    "qa/windows-source-org/run_org.py": "4db8205f722b035dc98cc202d1e0663309c32272",
    "qa/windows-source-org/wizard.ps1": "624920384a269c2ee5e46558cf8892c7a53297a1",
    "qa/windows-source-org/worker-count.ps1": "a1a2f85315c6c54f1c217b53410f3d2fd89da14f",
    "src/app/Auth.php": "e449338842b6925640565c0c8c3891614a7abf23",
    "src/app/Booking.php": "b4483f4706367427dc8e362b6ce75f5785d73a27",
    "src/app/BranchIntentApplication.php": "590691079a2cee1140ba1d3eeacfd6447a5a8a95",
    "src/app/BranchSeedExport.php": "89530a3973aa7e6ccad3170c49fc893024e75c25",
    "src/app/Core.php": "ffa327081082978ced2e38762b598bd81e625652",
    "src/app/Read.php": "6ae4739784b85ecb28f8215c573e121a3dfc2e48",
    "src/app/bootstrap.php": "a66b15c40378ce519660cd679b6fa2db7d69a065",
    "src/bin/mysql-backup.php": "636fc0e590e406a25340e3221f45f78199bcf9a4",
    "src/bin/validate-recovery.php": "1379b4e79b2e323ea09bf134e742cf7f5ca0c4ac",
    "src/bin/windows-branch-renewal.php": "8da86de4b29cae298870867943b246f971d6e309",
    "src/bin/windows-branch-seed.php": "8a1a5a5a91f612d4fe70cc3f17d80c650489c53d",
    "src/bin/windows-intent-schema.php": "d495d0c3a080b0643dae96b8254788c1b9d32a58",
    "src/bin/windows-provision.php": "27bb60f9c51e23f7969a6cb519e3691ed8de81df",
    "src/deployment/android/AndroidManifest.xml.template": "4c0a7efdfd464845cda70f9575a714c3097c16a4",
    "src/deployment/android/src/org/mrasim/app/MainActivity.java": "140f88a1ad1bd4fe2aea72ef9638d38c6862e642",
    "src/deployment/android/src/org/mrasim/app/MobileFilePolicy.java": "cb703cca8569efc4429d1a0fc2731e2b9d99ced5",
    "src/deployment/android/src/org/mrasim/app/MobileFileProvider.java": "ad09e5638d484cbc5f330c862f23f2a5704cf7f1",
    "src/deployment/windows/Android-Branding.ps1": "1f095d46045e15c7d2a75a508679ff7044c0d075",
    "src/deployment/windows/Branch-Renewal-Actions.ps1": "6be351db5e5132099689f2854c5a3d813f1ee6a7",
    "src/deployment/windows/Export-Android.ps1": "8761c59ba454343793df1058ae958ccf62387163",
    "src/deployment/windows/Installer-Source-Inventory.json": "ac143f513fa336d9f724c75c405086a6fd7f1678",
    "src/deployment/windows/Invoke-IntentSchemaMaintenance.ps1": "7223df689de0e0681a0e4a5512f98d1a5d94b3a3",
    "src/deployment/windows/Renew-BranchLease.ps1": "ed95a915e2af4ffcac7ebb58d0b6141488407992",
    "src/deployment/windows/Restore-NewServer.ps1": "8dd5412ca0be029bcf9d7d238e7fac81370f8f03",
    "src/deployment/windows/Server.ps1": "fc681f5c47e31d362360480f1a284af7ef55bc9c",
    "src/deployment/windows/Test-Windows.ps1": "fd4dfe328ccf22fba23d67424dbef87b680cb733",
    "src/docs/ANDROID_VENUE_EXPORT_AR.md": "d1da23c9d26efa9ca1488d128481d64b3ff3246a",
    "src/docs/BRANCH_EXTERNAL_ACCESS_AR.md": "7d151425fe79a65aeaaeb39c812260cdc43b3d8e",
    "src/public/api.php": "a779096ade8af515ae4fa4a3ede3cb614cb3c41a",
    "src/public/css/portals.css": "10d6c65f257151e69015c41a91f8c806d46e0314",
    "src/public/js/admin-screens.js": "eb40451fadc6b6645fe2fd6236a82c856bcacdc6",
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
    ".github/workflows/portal-session-revocation-qa.yml",
    ".github/workflows/remote-availability-authority-qa.yml",
    ".github/workflows/remote-intent-ui-contract-qa.yml",
    ".github/workflows/staged-branch-credential-grant-qa.yml",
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
