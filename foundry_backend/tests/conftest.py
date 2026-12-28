"""Keep imports and test credentials away from the user's real FOUNDRY state."""

import atexit
import os
from pathlib import Path
from tempfile import TemporaryDirectory

_state = TemporaryDirectory(prefix="foundry-pytest-")
_previous = {key: os.environ.get(key) for key in ("FOUNDRY_DB_PATH", "OH_SECRET_KEY_PATH", "OH_SECRET_KEY", "FOUNDRY_SECRET_KEY")}
os.environ["FOUNDRY_DB_PATH"] = str(Path(_state.name) / "test.db")
os.environ["OH_SECRET_KEY_PATH"] = str(Path(_state.name) / "secret-key.txt")
os.environ.pop("OH_SECRET_KEY", None)
os.environ.pop("FOUNDRY_SECRET_KEY", None)


def _cleanup() -> None:
    for key, value in _previous.items():
        if value is None:
            os.environ.pop(key, None)
        else:
            os.environ[key] = value
    _state.cleanup()


atexit.register(_cleanup)
