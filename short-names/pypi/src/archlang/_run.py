"""Find Node.js and npx, and hand the work to the ArchLang command line on npm."""

import os
import re
import signal
import subprocess
import sys
from typing import List, Optional

#: The npm package and the versions this release runs. An `archlang` or `arch` already on the PATH is
#: never used: it may be this very command, or a version nobody checked.
PACKAGE = "@chanmeng666/archlang@^1.90.0"
MIN_NODE = 18
#: The command line's own exit code for a problem with the machine rather than the plan.
EXIT_ENVIRONMENT = 1

_NEED_NODE = (
    "ArchLang needs Node.js {} or later, with npm. Install it from https://nodejs.org and run this again."
).format(MIN_NODE)


class ArchLangError(Exception):
    """ArchLang could not run, or refused the plan. ``str()`` is its diagnostics or the reason.

    ``returncode`` is the command line's exit code: 2 for a mistake in the plan, 1 for a problem
    with the machine (no Node.js, no network).
    """

    def __init__(self, message: str, returncode: int) -> None:
        super().__init__(message)
        self.returncode = returncode


def _find(names: List[str]) -> Optional[str]:
    """The first of `names` on the PATH. Not `shutil.which`, which on Windows also looks in the
    current folder, where a downloaded project could have put a program of that name."""
    for folder in os.environ.get("PATH", "").split(os.pathsep):
        if not os.path.isabs(folder):
            continue
        for name in names:
            path = os.path.join(folder, name)
            if os.path.isfile(path) and os.access(path, os.X_OK):
                return path
    return None


def _npx(windows: bool) -> List[str]:
    """The start of an argument list that runs npx, once Node.js is known to be new enough."""
    node = _find(["node.exe", "node.cmd"] if windows else ["node"])
    if node is None:
        raise ArchLangError("Node.js was not found. " + _NEED_NODE, EXIT_ENVIRONMENT)
    try:
        # No space, quote or other character that the command processor reads: `node` may be a .cmd file.
        asked = subprocess.run(
            [node, "-p", "[process.versions.node,process.execPath].join()"],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )
    except OSError as error:
        raise ArchLangError("Node.js at {} did not start: {}. {}".format(node, error, _NEED_NODE), EXIT_ENVIRONMENT)
    version, _, real_node = asked.stdout.decode("utf-8", "replace").strip().partition(",")
    major = re.match(r"\d+", version)
    if asked.returncode != 0 or major is None:
        raise ArchLangError("Node.js at {} did not give its version. {}".format(node, _NEED_NODE), EXIT_ENVIRONMENT)
    if int(major.group()) < MIN_NODE:
        raise ArchLangError("Node.js {} at {} is too old. {}".format(version, node, _NEED_NODE), EXIT_ENVIRONMENT)

    npx = _find(["npx.exe", "npx.cmd"] if windows else ["npx"])
    if npx is not None and not npx.endswith(".cmd"):
        return [npx]
    if windows:
        # npx.cmd only starts `node npx-cli.js`. Start that directly: a .cmd file always goes through the
        # command processor, which would read `^`, `&` and `%` in the arguments as its own.
        for beside in (npx, real_node):
            script = os.path.join(os.path.dirname(beside or ""), "node_modules", "npm", "bin", "npx-cli.js")
            if os.path.isabs(script) and os.path.isfile(script):
                return [real_node, script]
    raise ArchLangError("npx, which comes with npm, was not found. " + _NEED_NODE, EXIT_ENVIRONMENT)


def _command(args: List[str]) -> List[str]:
    return _npx(sys.platform == "win32") + ["--yes", PACKAGE] + args


def main(argv: Optional[List[str]] = None) -> int:
    """Run the ArchLang command line on `argv` (this process's own by default); return its exit code."""
    try:
        command = _command(sys.argv[1:] if argv is None else argv)
    except ArchLangError as error:
        print("archlang: {}".format(error), file=sys.stderr)
        return error.returncode
    try:
        if sys.platform != "win32":
            # Become npx, so signals and the exit code are its own. Python ignores SIGPIPE; npx must not.
            signal.signal(signal.SIGPIPE, signal.SIG_DFL)
            os.execv(command[0], command)
        # Windows cannot do that. Ctrl+C reaches the child too: let it end in its own way.
        signal.signal(signal.SIGINT, lambda *_: None)
        return subprocess.call(command)
    except OSError as error:
        print("archlang: npx did not start: {}".format(error), file=sys.stderr)
        return EXIT_ENVIRONMENT


def compile(source: str) -> str:
    """Compile ArchLang source to an SVG floor plan.

    Raises :class:`ArchLangError`, with the diagnostics as its text, when the plan has an error or
    ArchLang cannot run. An ``import`` in the source is read from the current folder.
    """
    command = _command(["compile", "-", "-o", "-"])
    try:
        done = subprocess.run(command, input=source.encode("utf-8"), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    except OSError as error:
        raise ArchLangError("npx did not start: {}".format(error), EXIT_ENVIRONMENT)
    if done.returncode != 0:
        text = done.stderr.decode("utf-8", "replace").strip()
        raise ArchLangError(text or "ArchLang ended with exit code {}".format(done.returncode), done.returncode)
    return done.stdout.decode("utf-8")
