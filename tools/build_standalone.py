"""Packs the game into one file, fruit-shoot-standalone.html, that opens without a server.

    python tools/build_standalone.py

Each module becomes a data: URL listed in an import map, so the code runs exactly as in src/.
The stylesheet and every sound in assets/sfx are inlined too.
"""
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "fruit-shoot-standalone.html"


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def main():
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "style.css").read_text(encoding="utf-8")

    modules = {}
    for path in sorted((ROOT / "src").glob("*.js")):
        code = re.sub(r"(from\s+)'\./([\w-]+)\.js'", r"\1'fruit/\2'", path.read_text(encoding="utf-8"))
        modules[f"fruit/{path.stem}"] = "data:text/javascript;base64," + b64(code.encode("utf-8"))
    sounds = {path.stem: b64(path.read_bytes()) for path in sorted((ROOT / "assets" / "sfx").glob("*.ogg"))}

    head = f'<style>\n{css}</style>\n    <script type="importmap">{json.dumps({"imports": modules})}</script>'
    boot = f"<script>window.FRUIT_SFX = {json.dumps(sounds)};</script>\n    <script type=\"module\">import 'fruit/main';</script>"
    html, styles = re.subn(r'<link rel="stylesheet" href="style\.css[^"]*">', lambda _: head, html)
    html, scripts = re.subn(r'<script type="module" src="\./src/main\.js[^"]*"></script>', lambda _: boot, html)
    if styles != 1 or scripts != 1:
        raise SystemExit("index.html changed: could not find its stylesheet or script tag")

    OUT.write_text(html, encoding="utf-8", newline="\n")
    print(f"{OUT.name}: {len(modules)} modules, {len(sounds)} sounds, {OUT.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
