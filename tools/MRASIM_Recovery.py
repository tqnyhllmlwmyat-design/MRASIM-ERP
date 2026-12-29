#!/usr/bin/env python3
"""Offline owner recovery: X25519 sealed boxes + Ed25519. No in-repo secrets."""
import argparse
import base64
import hashlib
import json
import os
import time
import tempfile
import shutil
import secrets
from pathlib import Path
from nacl.public import PrivateKey, PublicKey, SealedBox
from nacl.signing import SigningKey, VerifyKey

def enc(value):
    return base64.urlsafe_b64encode(value).rstrip(b'=').decode('ascii')

def dec(value):
    result = base64.b64decode(value + '=' * (-len(value) % 4), altchars=b'-_', validate=True)
    if enc(result) != value:
        raise ValueError('Invalid canonical base64')
    return result

def key(directory, name):
    return dec((directory / name).read_text().strip())

def generate(directory):
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    box, sign = PrivateKey.generate(), SigningKey.generate()
    for name, raw in [('encryption_private', bytes(box)), ('encryption_public', bytes(box.public_key)),
                      ('signing_private', bytes(sign)), ('signing_public', bytes(sign.verify_key))]:
        path = directory / ('developer_' + name + '.key')
        with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as handle:
            handle.write(enc(raw) + '\n')

def init_keys(directory, replace=False):
    directory = directory.resolve()
    directory.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if directory.exists() and not replace:
        raise FileExistsError('Key directory already exists; use --init-keys --replace explicitly to rotate')
    if directory.exists() and not directory.is_dir():
        raise ValueError('Key path is not a directory')
    stage = Path(tempfile.mkdtemp(prefix='.mrasim-keys-', dir=directory.parent))
    backup = None
    try:
        generate(stage)
        if directory.exists():
            backup = directory.with_name(directory.name + '.previous-' + str(int(time.time())) + '-' + secrets.token_hex(4))
            os.replace(directory, backup)
        try:
            os.replace(stage, directory)
        except BaseException:
            if backup is not None:
                os.replace(backup, directory)
            raise
    finally:
        if stage.exists():
            shutil.rmtree(stage)
    if backup is not None:
        print('Previous keys retained outside the repository:', backup)
        print('Deploy both new public keys together before using the new private keys.')

def approve(directory, wire, trusted_org):
    prefix, content = wire.split('.', 1)
    if prefix != 'MRASIM-R48Q' or len(wire) > 24000:
        raise ValueError('Invalid request')
    box = PrivateKey(key(directory, 'developer_encryption_private.key'))
    signed = json.loads(SealedBox(box).decrypt(dec(content)))
    payload = VerifyKey(dec(trusted_org['org_sign'])).verify(dec(signed['payload']), dec(signed['signature']))
    req = json.loads(payload)
    if (req['v'] != 48 or req['kind'] != 'REQUEST' or req['owner'] is not True
            or req['expires'] <= int(time.time()) or req['org'] != trusted_org['org']
            or req['org_sign'] != trusted_org['org_sign'] or req['org_box'] != trusted_org['org_box']):
        raise ValueError('Request does not match the independently provisioned organization')
    print('Organization:', req['org'], 'Account:', req['account'], 'Request:', req['request'])
    print('Name:', req.get('account_name'), 'Username:', req.get('username'), 'Phone:', req.get('phone'))
    if input('Confirm owner identity independently, then type APPROVE: ') != 'APPROVE':
        raise ValueError('Approval cancelled')
    req.update(kind='APPROVAL', approver='DEVELOPER', request_digest=hashlib.sha256(wire.encode()).hexdigest(),
               expires=min(req['expires'], int(time.time()) + 900))
    raw = json.dumps(req, separators=(',', ':'), ensure_ascii=False).encode()
    sign = SigningKey(key(directory, 'developer_signing_private.key'))
    env = json.dumps({'payload': enc(raw), 'signature': enc(sign.sign(raw).signature)}).encode()
    return 'MRASIM-R48A.' + enc(SealedBox(PublicKey(dec(req['org_box']))).encrypt(env))

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--keys', required=True, type=Path, help='External private key directory, never inside the repository')
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument('--init-keys', '--gen-keys', dest='init_keys', action='store_true')
    parser.add_argument('--replace', action='store_true', help='Rotate explicitly; retain previous external keys as a backup')
    modes.add_argument('--approve', action='store_true')
    parser.add_argument('--trusted-org', type=Path, help='Organization public keys exported before recovery')
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[1]
    if repo == args.keys.resolve() or repo in args.keys.resolve().parents:
        parser.error('Private key directory must be outside the repository')
    if args.replace and not args.init_keys:
        parser.error('--replace requires --init-keys')
    if args.init_keys:
        init_keys(args.keys, args.replace)
    else:
        if not args.trusted_org:
            parser.error('--trusted-org is required')
        print(approve(args.keys, input('Request token: ').strip(), json.loads(args.trusted_org.read_text())))
if __name__ == '__main__':
    main()
