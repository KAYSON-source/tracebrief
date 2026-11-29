"""Remove machine-specific call stacks from the generated public example."""
import io
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

path = Path(__file__).resolve().parents[1] / "examples/checkout.zip"
out = io.BytesIO()
with ZipFile(path) as source, ZipFile(out, "w", ZIP_DEFLATED) as dest:
    for name in source.namelist():
        if name.endswith(".stacks"):
            continue
        data = source.read(name)
        if name.endswith(".trace"):
            rows = [json.loads(line) for line in data.splitlines()]
            for row in rows:
                row.pop("stack", None)
                if isinstance(row.get("error"), dict):
                    row["error"].pop("stack", None)
            data = ("\n".join(json.dumps(row, separators=(",", ":")) for row in rows) + "\n").encode()
        dest.writestr(name, data)
path.write_bytes(out.getvalue())
