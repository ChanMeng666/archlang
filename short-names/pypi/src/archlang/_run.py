"""Find Node.js and npx, and hand the work to the ArchLang command line on npm."""

import os
import re
import signal
import subprocess
import sys
from typing import Dict, List, Optional

#: The npm package and the versions this release runs.
PACKAGE = "@chanmeng666/archlang@^1.90.0"
#: Set for everything this package starts. Finding it set here means npx came back to this command.
MARKER = "ARCHLANG_PYTHON_ENTRY"
MIN_NODE = 18
#: The command line's own exit code for a problem with the machine rather than the plan.
EXIT_ENVIRONMENT = 1

_NEED_NODE = (
    "ArchLang needs Node.js {} or later, with npm. Install it from https://nodejs.org and run this again."
).format(MIN_NODE)


class ArchLangError(Exception):
    """ArchLang could not run, or refused the plan. ``str()`` is its diagnostics or the reason.

    ``returncode`` is the command line's exit code: 2 for a mistake in the plan, 1 for a problem
    with the machine (no Node.js, no network, out of time).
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
    if os.environ.get(MARKER):
        raise ArchLangError(
            "npx started the Python command `archlang` again instead of the npm package {}, so this stopped here. "
            "Run `npx --yes \"{}\"` yourself, from another folder.".format(PACKAGE, PACKAGE),
            EXIT_ENVIRONMENT,
        )
    return (
        _npx(sys.platform == "win32")
        + [
            "--yes",
            # npx looks for the package in its "prefix" first: the project around the current folder, then the
            # global install. Either may hold the right name and version with no command in it, and then
            # `archlang` is looked up on the PATH, which finds this one. This folder holds no npm package, and
            # naming it turns both lookups off. The command still runs in the current folder.
            "--prefix=" + os.path.dirname(os.path.abspath(__file__)),
            "--update-notifier=false",
            "--package=" + PACKAGE,
            "--",
            "archlang",
        ]
        + args
    )


def _environment() -> Dict[str, str]:
    # npm hands its own options on to what it runs. These would change what npx does when this command runs
    # inside an npm script or another npx.
    drop = {"npm_config_" + name for name in ("call", "package", "workspace", "workspaces", "include_workspace_root")}
    env = {key: value for key, value in os.environ.items() if key.lower().replace("-", "_") not in drop}
    env[MARKER] = "1"
    if sys.platform == "win32":
        # Otherwise the command processor looks in the current folder before the PATH, and that may be the
        # Scripts folder that holds this command.
        env["NoDefaultCurrentDirectoryInExePath"] = "1"
    return env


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
            os.execve(command[0], command, _environment())
        # Windows cannot do that. Ctrl+C reaches the child too: let it end in its own way.
        signal.signal(signal.SIGINT, lambda *_: None)
        return subprocess.call(command, env=_environment())
    except OSError as error:
        print("archlang: npx did not start: {}".format(error), file=sys.stderr)
        return EXIT_ENVIRONMENT


def _stop(process: "subprocess.Popen[bytes]") -> None:
    """End npx and everything it started: what is left would keep running, and keep the pipes open."""
    if sys.platform == "win32":
        system = os.environ.get("SystemRoot", "C:\\Windows")
        taskkill = os.path.join(system, "System32", "taskkill.exe")
        subprocess.call(
            [taskkill, "/T", "/F", "/PID", str(process.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
        )
    else:
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    process.communicate()


def compile(source: str, *, level: Optional[int] = None, timeout: Optional[float] = None) -> str:
    """Compile ArchLang source to an SVG floor plan.

    `level` names the storey to draw, which a plan with ``level`` blocks needs: one SVG holds one storey.
    `timeout` is the most seconds to wait, the first run's download included; the default is to wait.

    Raises :class:`ArchLangError`, with the diagnostics as its text, when the plan has an error,
    ArchLang cannot run or `timeout` passes. An ``import`` in the source is read from the current folder.
    """
    if not isinstance(source, str):
        raise TypeError(
            "source must be a str, not {}{}".format(
                type(source).__name__,
                '; decode it first, for example source.decode("utf-8")' if isinstance(source, (bytes, bytearray)) else "",
            )
        )
    args = ["compile", "-", "-o", "-"]
    if level is not None:
        args.append("--level={}".format(int(level)))
    try:
        process = subprocess.Popen(
            _command(args),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env=_environment(),
            start_new_session=sys.platform != "win32",  # a group of its own, for `_stop`
        )
    except OSError as error:
        raise ArchLangError("npx did not start: {}".format(error), EXIT_ENVIRONMENT)
    try:
        out, err = process.communicate(source.encode("utf-8"), timeout)
    except subprocess.TimeoutExpired:
        _stop(process)
        raise ArchLangError("ArchLang did not finish within {} seconds".format(timeout), EXIT_ENVIRONMENT) from None
    except BaseException:
        _stop(process)
        raise
    if process.returncode != 0:
        text = err.decode("utf-8", "replace").strip()
        raise ArchLangError(text or "ArchLang ended with exit code {}".format(process.returncode), process.returncode)
    return out.decode("utf-8")
