"""Import supplied SVG layouts as inert React vector data; never execute archive code."""
import base64
import hashlib
import json
from pathlib import Path
import sys
import xml.etree.ElementTree as ET
import zipfile

archive = Path(sys.argv[1])
root = Path(__file__).resolve().parents[1]
prefix = 'NukhbaPay_Kiosk_Design/Money_Transfer/'
allowed = {'svg', 'g', 'rect', 'line', 'text', 'tspan', 'image', 'path', 'circle', 'ellipse', 'polyline', 'polygon', 'defs', 'clipPath'}
camel = {'font-family': 'fontFamily', 'font-size': 'fontSize', 'font-weight': 'fontWeight',
         'text-anchor': 'textAnchor', 'stroke-width': 'strokeWidth', 'stroke-linecap': 'strokeLinecap',
         'stroke-linejoin': 'strokeLinejoin', 'fill-rule': 'fillRule', 'clip-path': 'clipPath',
         'tabindex': 'tabIndex', 'letter-spacing': 'letterSpacing', 'stroke-dasharray': 'strokeDasharray'}
assets = root / 'public' / 'kiosk-assets'
assets.mkdir(parents=True, exist_ok=True)
images = set()

def vector(element):
    tag = element.tag.split('}')[-1]
    if tag not in allowed:
        raise ValueError('Unsupported SVG element: ' + tag)
    attributes = {}
    for name, value in element.attrib.items():
        name = name.split('}')[-1]
        if name.startswith('on'):
            raise ValueError('Executable SVG attribute')
        if name == 'style':
            continue
        if name == 'href':
            if not value.startswith(('data:image/png;base64,', 'data:image/svg+xml;base64,')):
                raise ValueError('Unexpected external image')
            header, encoded = value.split(',', 1)
            data = base64.b64decode(encoded, validate=True)
            suffix = '.png' if 'image/png' in header else '.svg'
            filename = 'mt-image-' + hashlib.sha256(data).hexdigest()[:16] + suffix
            (assets / filename).write_bytes(data)
            images.add(filename)
            value = '/kiosk-assets/' + filename
        if name == 'font-family':
            value = 'Kiosk Open Sans,Arial,sans-serif'
        attributes[camel.get(name, name)] = int(value) if name == 'tabindex' else value
    children = [vector(child) for child in element]
    return [tag, attributes, children if children else element.text or None]

with zipfile.ZipFile(archive) as source:
    manifest = json.loads(source.read(prefix + 'screen_manifest.json'))
    inventory = json.loads(source.read(prefix + 'Source/transfer_screens.json'))['screens']
    screens = {}
    for screen in manifest:
        filename = screen['file']
        if '/' in filename or '\\' in filename or not filename.endswith('.svg'):
            raise ValueError('Unsafe manifest filename')
        screens[screen['key']] = vector(ET.fromstring(source.read(prefix + 'SVG_Screens/' + filename)))
    for filename in ['Assets/Lucide_LICENSE.txt', 'Assets/Flags/LICENSE.txt', 'Fonts/LICENSES.txt']:
        (assets / ('mt-' + filename.replace('/', '-'))).write_bytes(source.read(prefix + filename))
    provenance = {'archive': archive.name, 'sha256': hashlib.sha256(archive.read_bytes()).hexdigest(),
                  'screens': len(screens), 'images': sorted(images), 'importedAs': 'INERT_REACT_VECTOR_DATA'}
    (root / 'src/kiosk/transferDesign.json').write_text(json.dumps({'screens': screens, 'inventory': inventory},
        ensure_ascii=False, separators=(',', ':')), encoding='utf8')
    (root / 'src/kiosk/transfer-design-provenance.json').write_text(json.dumps(provenance, indent=2), encoding='utf8')
print(f'Imported {len(screens)} layouts and {len(images)} deduplicated images. No archive code executed.')
