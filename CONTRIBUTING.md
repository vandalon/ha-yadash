# Contributing

Open an issue before a large change. Keep a change small and match the style of the code around it.

Run the tests before you open a pull request:

```bash
pip install pytest aiohttp pillow voluptuous jinja2 pyyaml
python3 -m pytest -ra tests
```

Text in the dashboard follows [docs/text-style-guide.md](docs/text-style-guide.md). The browser tests and the demo Home Assistant are in [docs/e2e/README.md](docs/e2e/README.md).

When changing `BUBBLE_VERSION`, add the SHA-256 for the release's `bubble-card.js` to `tests/e2e/demo/cards.sh`. The demo verifies the file on startup and updates.

Before tagging, set `version` in `custom_components/yadash/manifest.json`. Use `0.4.9` for `v0.4.9`, `0.4.9b1` for `v0.4.9-beta01` and `0.4.9rc1` for `v0.4.9-rc01`. Keep two digits in prerelease tags so the Marketplace sorts them correctly.

Update CHANGELOG.md and check README.md and [docs/REFERENCE.md](docs/REFERENCE.md). Push the tag and wait for Validate and Release zip before publishing. The Marketplace installs from `yadash.zip`. Build it from the tag with the integration files at the top level.

```bash
git archive --format=zip -o yadash.zip v<version>:custom_components/yadash
```

```bash
gh release create v<version> --title v<version> --notes-file notes.md yadash.zip
```

Add `--prerelease` for betas and release candidates. After publication the workflow attaches a missing zip and checks all files against the tag. A mismatched attachment fails the workflow and needs manual replacement.
