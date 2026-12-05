import re
import shutil
import struct
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / 'static'


def test_frontend_shell_contract():
    html, js, css, sw = [(STATIC / file).read_text() for file in ('index.html', 'app.js', 'app.css', 'sw.js')]
    declarations = set(re.findall(r'id="([\w-]+)"', html + js))
    required = set(re.findall(r"(?:\$|document\.getElementById)\('([\w-]+)'\)", js))
    assert not required - declarations
    static_ids = re.findall(r'id="([\w-]+)"', html)
    assert len(static_ids) == len(set(static_ids))
    assert css.count('{') == css.count('}')
    version = '1.0.0-oss'
    assert all(f'/static/app.{ext}?v={version}' in html for ext in ('js', 'css'))
    assert f'tailai-shell-{version}' in sw
    assert not re.search(r'<select\b', html + js, re.I)
    assert not re.search(r'(src|href)="[^"]*/vendor/', html)
    assert '/static/vendor/' not in sw
    assert f'rel="apple-touch-icon" href="/static/apple-touch-icon.png?v={version}"' in html
    image = (STATIC / 'apple-touch-icon.png').read_bytes()
    assert image.startswith(b'\x89PNG\r\n\x1a\n') and struct.unpack('>II', image[16:24]) == (180, 180)


def test_frontend_message_contract():
    subprocess.run([shutil.which('node') or '/usr/local/bin/node', str(ROOT / 'tests/wave2_frontend.cjs')], check=True)


def test_frontend_build_contract():
    subprocess.run(['node', 'scripts/build_app_js.mjs', '--check'], cwd=ROOT, check=True, timeout=30)
