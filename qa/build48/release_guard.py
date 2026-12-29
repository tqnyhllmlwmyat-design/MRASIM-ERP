"""Fail closed unless production recovery keys are supplied and inventoried."""
import base64
import json
from pathlib import Path
import re
import subprocess

root = Path(__file__).resolve().parents[2]
source = root / 'src'
inventory = json.loads((source / 'deployment/windows/Installer-Source-Inventory.json').read_text())
tracked = subprocess.check_output(['git', 'ls-files'], cwd=root, text=True).splitlines()
for item in tracked:
    name = Path(item).name
    assert not re.search(r'developer_(?:encryption|signing)_private\.key|mrasim\.db\.json|server-unified\.js', name), item
for kind in ('encryption', 'signing'):
    relative = f'config/recovery/developer_{kind}_public.key'
    path = source / relative
    assert path.is_file(), f'MISSING approved developer public key: {relative}'
    key = path.read_text().strip()
    assert re.fullmatch(r'[A-Za-z0-9_-]{43}', key) and len(base64.urlsafe_b64decode(key + '=')) == 32, relative
    assert relative in inventory['common'], f'Key missing from installer inventory: {relative}'
    assert 'src/' + relative in tracked, f'Key must be versioned: {relative}'
print('Approved public key files and installer inventory are present.')
