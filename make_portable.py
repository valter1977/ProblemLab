#!/usr/bin/env python3
"""Bundle the static app and current catalog as a single offline HTML file."""
import base64
import hashlib
from pathlib import Path
import re


WEB = Path(__file__).resolve().parent / "web"


def data_url(path, media_type):
    data = base64.b64encode(path.read_bytes()).decode("ascii")
    return "data:" + media_type + ";base64," + data


def integrity(text):
    digest = hashlib.sha256(text.encode("utf-8")).digest()
    return "'sha256-" + base64.b64encode(digest).decode("ascii") + "'"


def bundle(web=WEB):
    html = (web / "index.html").read_text(encoding="utf-8")
    css = (web / "styles.css").read_text(encoding="utf-8")
    scripts = []
    for match in re.findall(r'  <script defer src="([^"]+)"></script>\n', html):
        script = (web / match).read_text(encoding="utf-8")
        if "</script" in script.lower():
            raise ValueError(f"Cannot inline {match} containing a script end tag.")
        scripts.append(script)
    html = re.sub(r'  <script defer src="[^"]+"></script>\n', "", html)
    for name in re.findall(r'url\("(fonts/[^"]+)"\)', css):
        css = css.replace(name, data_url(web / name, "font/" + Path(name).suffix[1:]))
    html = html.replace('src="prism.svg"', 'src="' + data_url(web / "prism.svg", "image/svg+xml") + '"')
    licenses = "\n\n".join(f.read_text(encoding="utf-8") for f in sorted((web / "fonts").glob("*.txt")))
    if "*/" in licenses:
        raise ValueError("unexpected license text")
    css += "\n/* Font licenses\n" + licenses + "\n*/"
    html = html.replace("script-src 'self'", "script-src " + " ".join(map(integrity, scripts)))
    html = html.replace("style-src 'self'", "style-src " + integrity(css))
    html = html.replace('<link rel="stylesheet" href="styles.css">', "<style>" + css + "</style>")
    tags = "\n".join("<script>" + code + "</script>" for code in scripts)
    return html.replace("</body>", tags + "\n</body>")


if __name__ == "__main__":
    dest = WEB.parent / "ProblemLab.html"
    dest.write_text(bundle(), encoding="utf-8")
    print(f"Saved {dest}")
