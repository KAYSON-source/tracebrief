"""Build the offline editor using Python's standard library."""
import base64
from html import escape
from pathlib import Path

root = Path(__file__).resolve().parents[1]
source = root / "src"
app = (source / "app.js").read_text().replace("/*DEMO_BASE64*/", base64.b64encode((root / "examples/checkout.zip").read_bytes()).decode())
page = (source / "shell.html").read_text()
for marker, content in {
    "NOTICES": escape((root / "LICENSE").read_text() + "\n" + (root / "vendor/NOTICES.txt").read_text()),
    "APP_CSS": (source / "style.css").read_text(),
    "JSZIP": (root / "vendor/jszip.min.js").read_text(),
    "TRACE": (source / "trace.js").read_text(),
    "REPORT": (source / "report.js").read_text(),
    "APP": app,
}.items():
    page = page.replace("/*" + marker + "*/", content)
(root / "index.html").write_text(page)
