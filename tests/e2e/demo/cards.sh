#!/usr/bin/env bash
# cards.sh  put every community card of the YADASH install list (REPOS in custom_components/yadash/cards_install.py) in config/www/community,
# as the setup wizard does with the Marketplace or HACS (the demo has neither). Idempotent: a card that is there is kept. seed.py adds the resources.
set -euo pipefail; source "$(dirname "$0")/env.sh"
python3 - "$REPO/custom_components/yadash/cards_install.py" <<'PY' | while read -r repo stem; do
import re, sys
src = open(sys.argv[1]).read()
block = src.split("REPOS", 1)[1].split("}", 1)[0]
for repo in re.findall(r'\(\s*"([\w.-]+/[\w.-]+)"', block):
    print(repo, re.sub(r"^lovelace-", "", repo.split("/")[1]))
PY
  f="$DEMO_DIR/config/www/community/$stem/$stem.js"; [ -s "$f" ] && continue
  mkdir -p "$(dirname "$f")"
  if [ -s "$YADASH_BASE/config/www/community/$stem/$stem.js" ]; then cp "$YADASH_BASE/config/www/community/$stem/$stem.js" "$f"
  elif curl -fsSL -o "$f" "https://github.com/$repo/releases/latest/download/$stem.js"; then echo "card: $stem"
  else rm -f "$f"; echo "warning: could not download $repo"; fi
done
