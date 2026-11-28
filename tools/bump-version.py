"""Stamp a new version on every file the site loads, so browsers fetch fresh copies
after an update instead of an old cached one. Run it before pushing a change:

    python3 tools/bump-version.py
"""
import pathlib, re, time

root = pathlib.Path(__file__).resolve().parent.parent / "docs"
v = time.strftime("%Y%m%d%H%M")

def stamp(text):
    # css/js links in index.html, and relative imports in the scripts
    text = re.sub(r'((?:href|src)="(?:css|js)/[^"?]+\.(?:css|js))(?:\?v=\w+)?"', r'\1?v=' + v + '"', text)
    text = re.sub(r'(from\s+"\.{1,2}/[^"?]+\.js)(?:\?v=\w+)?"', r'\1?v=' + v + '"', text)
    text = re.sub(r'(import\(\s*"\.{1,2}/[^"?]+\.js)(?:\?v=\w+)?"', r'\1?v=' + v + '"', text)
    return text

for f in [root / "index.html", *root.rglob("*.js")]:
    old = f.read_text(encoding="utf-8")
    new = stamp(old)
    if new != old:
        f.write_text(new, encoding="utf-8")
print("version", v)
