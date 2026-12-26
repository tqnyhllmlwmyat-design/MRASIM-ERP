"""Static final visible route/transform boundary; no installed operation simulated."""
from pathlib import Path
import re, sys, ast
from wizard_patch import transform
H=Path(__file__).resolve().parent;root=H.parents[1]
visual=(H/'native-visual.ps1').read_text(encoding='utf-8-sig')
entries=re.findall(r"(?m)^Visit '([^']+)' '([^']*)' '([^']+)'(?: '([^']*)' '([^']+)')?$",visual)
assert len(entries)==17 and len({x[0] for x in entries})==17,entries
nav_expected={'overview','desk','bookings','calendar','documents','operations','approvals','suppliers','finance','reports','organization','resources','roles','audit','notifications','sync'}
assert {x[0] for x in entries if x[1]}==nav_expected
assert {x[0] for x in entries if x[4]}=={'booking-form','sync'}
assert '^تقويم القاعات$' in visual and '^تشغيل المناسبات$' in visual
assert 'IsZoomed' in visual and 'ScrollIntoView' in visual and 'SetValue(' not in visual
for p in H.glob('*.py'):ast.parse(p.read_text(encoding='utf-8-sig'))
source=(root/'qa/final-installed-standard/wizard.ps1').read_text(encoding='utf-8-sig')
generated=transform(source)
assert 'SetValue(' not in generated
assert "Focus-ExactNative 'app' 160" in generated and 'MinimizeConsoles()' in generated and 'IsZoomed' in generated
assert 'Native --app window lost foreground/maximized state' in visual
if len(sys.argv)==2:Path(sys.argv[1]).write_text(generated,encoding='utf-8-sig')
print('Final native visual contract: 16 exact sidebar routes, 1 actual form, 2 explicit lower controls, exact app max/foreground and visible keyboard wizard.')
