# Contributing

Open an issue before a large change. Keep a change small and match the style of the code around it.

Run the tests before you open a pull request:

```bash
pip install pytest aiohttp pillow voluptuous jinja2 pyyaml
python3 -m pytest -ra tests
```

Text in the dashboard follows [docs/text-style-guide.md](docs/text-style-guide.md). The browser tests and the demo Home Assistant are in [docs/e2e/README.md](docs/e2e/README.md).

When changing `BUBBLE_VERSION`, add the SHA-256 for the release's `bubble-card.js` to `tests/e2e/demo/cards.sh`. The demo verifies the file on startup and updates.

## Releases

Before tagging any release, including a beta or release candidate, set `version` in `custom_components/yadash/manifest.json`. Use `0.4.9` for `v0.4.9`, `0.4.9b1` for `v0.4.9-beta01` and `0.4.9rc1` for `v0.4.9-rc01`. Keep two digits in prerelease tags so the Marketplace sorts them correctly.

Update CHANGELOG.md and check README.md and [docs/REFERENCE.md](docs/REFERENCE.md). Complete the [release test checklist](tests/e2e/CHECKLIST.md) on the candidate commit before publishing. After pushing the tag, require successful **Validate** and **Release zip** push runs for that tag. Stop if a required check fails, is cancelled, or has no result.

The Marketplace installs from `yadash.zip`. Build it from the tested tree, using the candidate commit for the install checks and its tag for publication. The release tag must point to the tested commit. Use a fresh output path and check that `manifest.json` is at the archive root and has the expected version.

```bash
git archive --format=zip -o yadash.zip v<version>:custom_components/yadash
```

```bash
gh release create v<version> --title v<version> --notes-file notes.md yadash.zip
```

Add `--prerelease` for betas and release candidates. For a stable release that should become the latest, use `--latest`. After publication, check the **Release zip** publication run. It attaches a missing zip and compares all files to the tag. If it fails, stop announcing or promoting the release and verify the corrected attachment before directing users to it. Once the attachment is verified, confirm the version is offered in the intended Marketplace channel.
