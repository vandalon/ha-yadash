# Contributing

Open an issue before a large change. Keep a change small and match the style of the code around it.

Run the tests before you open a pull request:

```bash
pip install pytest aiohttp pillow
python3 -m pytest tests
```

Text in the dashboard follows [docs/text-style-guide.md](docs/text-style-guide.md). The browser tests and the demo Home Assistant are in [docs/e2e/README.md](docs/e2e/README.md).

Release: change `version` in `custom_components/yadash/manifest.json`, add an entry to CHANGELOG.md, make sure that README.md and [docs/REFERENCE.md](docs/REFERENCE.md) agree with the changes (the README stays brief, the details go in the reference), then tag `v<version>` and publish a GitHub release. Attach the file `yadash.zip` to the release: the Marketplace installs from that file, and GitHub counts its downloads. Make it from the tag, with the integration files at the top level:

```bash
git archive --format=zip -o yadash.zip v<version>:custom_components/yadash
```

```bash
gh release create v<version> --title v<version> --notes-file notes.md yadash.zip
```

If a release has no `yadash.zip`, the workflow `Release zip` adds it about one minute after you publish. Until then, that version cannot be installed.
