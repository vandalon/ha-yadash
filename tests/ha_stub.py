"""Import yadash modules without Home Assistant: every `homeassistant.*` import is a MagicMock (for tests of plain functions)."""
import importlib
import importlib.abc
import importlib.machinery
import sys
from unittest.mock import MagicMock


_MOCKED = {"homeassistant"}
for _m in ("aiohttp", "yarl", "multidict"):   # HA's own dependencies, missing on a plain test machine
    try: importlib.import_module(_m)
    except ImportError: _MOCKED.add(_m)


class _Finder(importlib.abc.MetaPathFinder, importlib.abc.Loader):
    def find_spec(self, name, path=None, target=None):
        if name.split(".")[0] in _MOCKED:
            return importlib.machinery.ModuleSpec(name, self, is_package=True)
    def create_module(self, spec):
        m = MagicMock(name=spec.name); m.__path__ = []; m.__name__ = spec.name; m.__spec__ = spec; return m
    def exec_module(self, module): pass


def _mocked(k):
    return k.split(".")[0] in _MOCKED


def load(name="custom_components.yadash", *, websocket_handlers=False):
    """The yadash package (or a submodule) with Home Assistant mocked. The mocks and the imported modules are removed from sys.modules
    again (and the stubs of other tests put back), so those are not disturbed; the returned module keeps working."""
    if importlib.machinery.PathFinder.find_spec("homeassistant") is not None:   # a real one installed: use it
        return importlib.import_module(name)
    saved = {k: sys.modules.pop(k) for k in list(sys.modules) if _mocked(k) or k.startswith("custom_components.yadash")}
    finder = _Finder(); sys.meta_path.insert(0, finder)
    try:
        importlib.import_module("homeassistant.core").callback = lambda f: f
        importlib.import_module("homeassistant.exceptions").HomeAssistantError = RuntimeError
        if websocket_handlers:
            importlib.import_module("homeassistant.components.http").HomeAssistantView = object
            websocket = importlib.import_module("homeassistant.components.websocket_api")
            websocket.websocket_command = lambda schema: lambda handler: handler
            websocket.async_response = lambda handler: handler
        return importlib.import_module(name)
    finally:
        sys.meta_path.remove(finder)
        for k in [k for k in sys.modules if _mocked(k) or k.startswith("custom_components.yadash")]: del sys.modules[k]
        sys.modules.update(saved)
