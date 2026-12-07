"""Assemble dist/index.html from the page shell, styles and scripts.

The dataset is reused from an existing built page (classic/index.html by default), so this
works without the RFSD research package. To regenerate the dataset itself, use build.py with
the RFSD project, then run this script again.

    python tools/bundle.py [path/to/page-with-dataset.html]
"""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent.parent


def assemble(dataset: str) -> str:
    read = lambda name: (ROOT / name).read_text()
    page = read("shell.html")
    parts = {
        "/* EMBED_STYLE */": read("style.css") + "\n" + read("bridge.css"),
        "/* EMBED_DATA */": dataset,
        "/* EMBED_LIVE */": "\n".join(read(n) for n in ("live.js", "live-structure.js", "market-ui.js")),
        "/* EMBED_APP */": read("app.js"),
        "/* EMBED_BRIDGE */": "\n".join(read(n) for n in ("matrix-core.js", "matrix.js", "holder-core.js", "holder.js", "bridge.js")),
    }
    for marker, text in parts.items():
        if marker not in page:
            raise SystemExit(f"shell.html is missing {marker}")
        page = page.replace(marker, text)
    return page


def main():
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "classic" / "index.html"
    match = re.search(r'id="dataset" type="application/json">(.*?)</script>', source.read_text(), re.S)
    if not match:
        raise SystemExit(f"no embedded dataset found in {source}")
    page = assemble(match.group(1))
    out = ROOT / "dist"
    out.mkdir(exist_ok=True)
    (out / "index.html").write_text(page)
    for extra in sorted((ROOT / "public").glob("*")):  # app icons, manifest, service worker
        (out / extra.name).write_bytes(extra.read_bytes())
    print(f"Wrote dist/index.html ({len(page):,} characters)")


if __name__ == "__main__":
    main()
