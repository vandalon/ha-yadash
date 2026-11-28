# Contributing

Open an issue before a large change. Keep a change small and match the style of the code around it.

Run the tests before you open a pull request:

```bash
pip install pytest aiohttp pillow
python3 -m pytest tests
```

Text in the dashboard follows [docs/text-style-guide.md](docs/text-style-guide.md). The browser tests and the demo Home Assistant are in [docs/e2e/README.md](docs/e2e/README.md).

Release: change `version` in `custom_components/yadash/manifest.json`, add an entry to CHANGELOG.md, then tag `v<version>` and publish a GitHub release.
