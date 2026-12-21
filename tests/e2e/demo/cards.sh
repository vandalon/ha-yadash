#!/usr/bin/env bash
# Install the same Bubble Card as the wizard. seed.py uses the existing <repo>/<repo>.js resource path.
set -euo pipefail; source "$(dirname "$0")/env.sh"
python3 - "${1:-$DEMO_DIR/config/custom_components/yadash/cards_install.py}" <<'PY'
import ast, hashlib, os, subprocess, sys
from pathlib import Path
from tempfile import NamedTemporaryFile

def pin(src):
    if not src.is_file(): return None
    for node in ast.parse(src.read_text()).body:
        if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", None) == "BUBBLE_VERSION":
            return ast.literal_eval(node.value)

# Older demo tags predate the pin. Use the checkout's supported version for those.
version = pin(Path(sys.argv[1])) or pin(Path(os.environ["REPO"]) / "custom_components/yadash/cards_install.py")
# https://github.com/Clooos/Bubble-Card/releases/expanded_assets/v3.4.3 (bubble-card.js)
digest = {"v3.4.3": "51b54894e51624d8a4596a576ad82b084df69cc7c9473aeaa167f255e01fb396"}.get(version)
if not digest: sys.exit(f"Add the published bubble-card.js checksum for {version} to cards.sh")
rel = "config/www/community/Bubble-Card/Bubble-Card.js"
dest = Path(os.environ["DEMO_DIR"]) / rel
for path in dict.fromkeys((dest, Path(os.environ["YADASH_BASE"]) / rel)):
    if not path.is_file(): continue
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() == digest:
        if path == dest: sys.exit(0)
        break
else:
    data = subprocess.check_output(["curl", "-fsSL", f"https://github.com/Clooos/Bubble-Card/releases/download/{version}/bubble-card.js"])
    if hashlib.sha256(data).hexdigest() != digest: sys.exit(f"Bubble Card {version} checksum mismatch")
dest.parent.mkdir(parents=True, exist_ok=True)
with NamedTemporaryFile(dir=dest.parent, delete=False) as tmp:
    tmp.write(data)
    os.fchmod(tmp.fileno(), 0o644)
os.replace(tmp.name, dest)
print(f"card: Bubble Card {version}")
PY
