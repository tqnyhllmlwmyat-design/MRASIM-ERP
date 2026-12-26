"""Installed MRASIM native renewal supplement (single-host synthetic owner).
All local transitions are actual visible native controls/dialogs. No local
private key, direct API/DB mutation, native bridge call or system clock edit.
"""
from pathlib import Path
import base64, hashlib, json, os, subprocess, time

ROOT = Path(__file__).resolve().parents[2]

def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def visible_proof(path, evidence):
    return {'path': path.relative_to(evidence).as_posix(), 'sha256': digest(path), 'bytes': path.stat().st_size}

def signed_public_body(path):
    frame = json.loads(path.read_text(encoding='utf-8'))
    assert set(frame) == {'body', 'sig'}
    return json.loads(base64.b64decode(frame['body'], validate=True))

def run_native(r, action, expected=None, package=None, shots=()):
    """Run UIAutomation-only helper; output files remain outside evidence."""
    helper = ROOT / 'qa/final-ui/independent-renewal-native.ps1'
    prefix = r.evidence / ('native-renewal-' + action)
    result_file = r.work / ('renewal-ui-' + action + '.json')
    diagnostic_file = r.work / ('renewal-ui-' + action + '.stderr')
    args = [str(r.ps), '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass',
            '-File', str(helper), '-Action', action, '-Install', str(r.install),
            '-EvidencePrefix', str(prefix)]
    if expected is not None:
        args.extend(['-ExpectedSha', expected])
    if package is not None:
        args.extend(['-LeasePath', str(package)])
    # No redirected pipe EOF dependency on a long-lived child. Output and
    # diagnostics are disposable fixture-only files outside uploaded evidence.
    with result_file.open('xb') as output, diagnostic_file.open('xb') as error:
        completed = subprocess.run(args, stdout=output, stderr=error, timeout=230,
                                   creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if completed.returncode != 0:
        raise RuntimeError('Visible installed renewal UI failed: ' + action)
    result = json.loads(result_file.read_text(encoding='utf-8-sig').strip())
    assert result['action'] == action
    r.action('uia_visible_controls', 'Actual installed native renewal controls: ' + action)
    for suffix in shots:
        image = Path(str(prefix) + '-' + suffix + '.png')
        if not image.is_file():
            raise RuntimeError('Required actual native dialog screenshot absent: ' + suffix)
        r.current.setdefault('native_dialogs', []).append(visible_proof(image, r.evidence))
    return result

def record_renewal(r, p, app, rootkey, receipt, lease, initial_sha, user, password,
                   wait_page, foreground_maximize):
    """Append four cases after actual local installed staff login."""
    assert os.name == 'nt'
    initial = signed_public_body(lease)
    assert digest(lease) == initial_sha and initial['purpose'] == 'MRASIM_BRANCH_OFFLINE_LEASE'
    assert initial['receipt_sha256'] == digest(receipt)
    assert initial['expires_at'] - initial['issued_at'] == 360 and initial['user'] == user
    # The supplied public lease is the disposable QA synthetic owner's own
    # signed initial input. Wait for genuine wall-clock expiry; never alter
    # host clock, runtime state, or any local database/file.
    deadline = initial['expires_at'] + 1
    if deadline - time.time() > 362:
        raise RuntimeError('Unexpected synthetic initial lease deadline')
    r.events.append({'kind': 'REAL_CLOCK_SYNTHETIC_LEASE_EXPIRY_WAIT',
                     'initial_lease_sha256': initial_sha, 'expires_at': initial['expires_at'],
                     'seconds': r.sec()})
    r.flush()
    print('Waiting on real synthetic lease expiry (capture continues)', flush=True)
    while time.time() < deadline:
        time.sleep(min(1.0, max(0.1, deadline - time.time())))
    with r.case('local:renewal-expired') as case:
        foreground_maximize(r, 'app')
        opened = run_native(r, 'open', shots=('staff-before-close', 'shortcut-selected', 'renewal-open'))
        assert opened['state'] == 'NATIVE_WINDOW_OPEN'
        status = run_native(r, 'status', initial_sha, shots=('maintenance-confirm',))
        assert status['state'] == 'LEASE_EXPIRED' and status['sequence'] == 1 and status['lease_sha256'] == initial_sha
        case['visible_result'] = 'Actual installed Start Menu maintenance shortcut; explicit maintenance confirmation; expired initial lease sequence 1 and exact predecessor SHA visibly read back'
    owner = ROOT / 'qa/final-ui/independent-renewal-owner-fixture.php'
    successor = r.owner(owner, 'renew', rootkey, receipt, lease, status['lease_sha256'], r.work, expect_json=True)
    renewed = r.work / 'renewed.mrasimlease'
    assert successor['sequence'] == 2 and successor['previous_sha256'] == initial_sha
    assert successor['issued_at'] >= initial['expires_at']
    r.public_file(renewed, 'synthetic-owner-signed-renewed-lease', successor['sha256'])
    body = signed_public_body(renewed)
    assert body['purpose'] == 'MRASIM_BRANCH_OFFLINE_LEASE_RENEWAL'
    assert body['previous_lease_sha256'] == initial_sha and body['sequence'] == 2
    assert body['receipt_sha256'] == initial['receipt_sha256'] and body['user'] == user
    with r.case('local:renewal-preview') as case:
        review = run_native(r, 'preview', successor['sha256'], renewed, shots=('picker-before', 'picker-typed'))
        assert review['state'] == 'RENEWAL_VERIFIED' and review['sequence'] == 2 and review['lease_sha256'] == successor['sha256']
        case['visible_result'] = 'Actual native OpenFileDialog selected exact root-signed successor; visible sequence 2, SHA and no modification before confirmation'
    with r.case('local:renewal-commit') as case:
        result = run_native(r, 'commit', successor['sha256'], shots=('renew-cancel', 'renew-confirm'))
        assert result['state'] == 'LEASE_RENEWED' and result['sequence'] == 2 and result['lease_sha256'] == successor['sha256']
        assert result['worker_visible'] is True and result['cancel_verified'] is True
        case['visible_result'] = 'No confirmation left preview unchanged; explicit Yes applied exact successor; visible real managed worker verified/restarted message'
    with r.case('local:renewal-staff-login') as case:
        result = run_native(r, 'app')
        assert result['state'] == 'OPEN_APP_CLICKED'
        _, reopened = wait_page(p, r.port, '127.0.0.1', '/', 180)
        foreground_maximize(r, 'app')
        form = 'form[data-p-form="login"]'
        r.visible(reopened, form, 80000)
        assert reopened.locator(form+' input[name=password]').get_attribute('type') == 'password'
        r.fill(reopened, form+' input[name=email]', 'localqa')
        r.fill(reopened, form+' input[name=password]', password)
        with reopened.expect_response(lambda x:'r=action' in x.url and x.request.method=='POST', timeout=20000) as login:
            r.click(reopened, form+' button[type=submit]')
        assert login.value.status == 200 and login.value.json().get('ok') is True
        r.visible(reopened, '.erp-shell', 60000)
        # Reload through the visible application, then observe only the real
        # browser's session response. Never construct/send an API call here.
        with reopened.expect_response(lambda x:'api.php?r=session' in x.url, timeout=20000) as session:
            reopened.reload(timeout=30000)
            r.action('browser_reload', 'Visible installed app reload after renewed staff login')
        data = session.value.json()['data']
        assert data['org']['id'] == initial['org'] and data['user']['id'] == user and data['staff'] is True
        assert initial['partition'] in data['units'] and initial['org'] not in data['units']
        r.visible(reopened, '.erp-shell', 60000)
        case['visible_result'] = 'Actual native Open MRASIM action; fresh visible staff login after renewal and exact independent branch scope (observed real app session), administration interface visible'
    r.flush()
