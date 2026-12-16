"""Every program Sentidos runs goes through here, so none of them opens a console window on Windows.

The worker may be started by a process without a console (the hub, ``pythonw``, a shortcut); a console program launched from
it without ``CREATE_NO_WINDOW`` would then get a visible terminal of its own."""

from __future__ import annotations

import subprocess
import sys

PIPE = subprocess.PIPE
DEVNULL = subprocess.DEVNULL
_HIDDEN = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0


def run(args, **kwargs):
    """``subprocess.run`` without a console window."""
    kwargs["creationflags"] = kwargs.get("creationflags", 0) | _HIDDEN
    return subprocess.run(args, **kwargs)
