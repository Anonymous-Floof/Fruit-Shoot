"""Makes dist/Fruit-Shoot.zip, the version to send to players: no src folder, server or tools.

    python tools/build_release.py
"""
import zipfile

import build_standalone

ROOT = build_standalone.ROOT
DIST = ROOT / "dist"
FOLDER = "Fruit Shoot"

HOW_TO = """FRUIT SHOOT!

To play: unzip this folder, then double-click "Fruit Shoot.html".
It opens in your web browser. Nothing needs installing.
Use an up-to-date Chrome, Edge, Firefox or Safari, on a computer with a keyboard and mouse.

W A S D   move
Click     shoot
Space     dash
E         puree (special attack)
Esc       pause

Your progress is saved in the browser you play in. Keep the file in the same
place and use the same browser, or you may start from a new save.
"""


def main():
    build_standalone.main()
    files = {
        "Fruit Shoot.html": build_standalone.OUT.read_bytes(),
        "How to play.txt": HOW_TO.replace("\n", "\r\n").encode("utf-8"),
        "LICENSE.txt": (ROOT / "LICENSE").read_bytes(),
    }
    DIST.mkdir(exist_ok=True)
    out = DIST / "Fruit-Shoot.zip"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, data in files.items():
            z.writestr(f"{FOLDER}/{name}", data)
    print(f"{out.relative_to(ROOT)}: {len(files)} files, {out.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
