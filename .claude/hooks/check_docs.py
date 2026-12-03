"""PostToolUse hook: every function in an edited file needs a docstring or JSDoc.

Claude Code passes the tool call as JSON on stdin. For a .py file the check uses
the ast module (a def or async def without a docstring is reported). For a
.js/.jsx file it looks for named functions (function NAME(, or const NAME = (...) =>
and const NAME = function) and requires a JSDoc block (/** ... */) directly above.
Exit 2 with the list on stderr sends the list back to Claude so it adds the docs;
exit 0 when everything is documented or the file is not a checked type.
"""

import ast
import json
import os
import re
import sys

SKIP_DIRS = {"node_modules", ".venv", "dist", "__pycache__", ".git"}
JS_EXTENSIONS = (".js", ".jsx")

# function NAME(   |   const/let/var NAME = (...) =>   |   const NAME = function / async function
JS_FUNCTION = re.compile(
    r"^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*(\w+)\s*\("
)
JS_ARROW = re.compile(
    r"^\s*(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s+)?"
    r"(?:\([^;]*?\)\s*=>|\w+\s*=>|function\b)"
)


def python_missing(path, source):
    """Return (line, name) for every def in a Python file without a docstring."""
    tree = ast.parse(source, filename=path)
    missing = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            if ast.get_docstring(node) is None:
                missing.append((node.lineno, node.name))
    return missing


def js_missing(source):
    """Return (line, name) for every named JS function with no JSDoc block just above it."""
    lines = source.splitlines()
    missing = []
    for index, text in enumerate(lines):
        match = JS_FUNCTION.match(text) or JS_ARROW.match(text)
        if not match:
            continue
        above = index - 1
        while above >= 0 and not lines[above].strip():
            above -= 1
        documented = above >= 0 and lines[above].rstrip().endswith("*/")
        if not documented:
            missing.append((index + 1, match.group(1)))
    return missing


def main():
    """Read the hook payload, check the edited file, and report missing docs."""
    try:
        payload = json.loads(sys.stdin.buffer.read().decode("utf-8-sig"))
    except (json.JSONDecodeError, ValueError):
        return 0
    path = (payload.get("tool_input") or {}).get("file_path") or ""
    if not path or any(part in SKIP_DIRS for part in path.replace("\\", "/").split("/")):
        return 0
    if not os.path.isfile(path):
        return 0

    if path.endswith(".py"):
        checker = python_missing
    elif path.endswith(JS_EXTENSIONS):
        checker = lambda p, src: js_missing(src)  # noqa: E731
    else:
        return 0

    with open(path, encoding="utf-8-sig", errors="replace") as handle:
        source = handle.read()
    try:
        missing = checker(path, source)
    except SyntaxError:
        return 0  # a broken file is reported by the compiler/linter, not here

    if not missing:
        return 0

    shown = missing[:20]
    details = "\n".join(f"  line {line}: {name}()" for line, name in shown)
    more = f"\n  ...and {len(missing) - len(shown)} more" if len(missing) > len(shown) else ""
    sys.stderr.write(
        f"{path}: {len(missing)} function(s) have no docstring/JSDoc. "
        "Add one directly above each (Python: a docstring as the first line of the body; "
        "JS: a /** ... */ block right above the function).\n"
        f"{details}{more}\n"
    )
    return 2


if __name__ == "__main__":
    sys.exit(main())
