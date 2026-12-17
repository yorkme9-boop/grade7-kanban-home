#!/usr/bin/env python3
"""Unified build entrypoint for index.html from index.src.html.

Delegates to `node scripts/build.js` when Node.js is available so Python and Node
builds produce byte-identical `index.html` artifacts, with a safe Python fallback.
"""

from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STYLE_RE = re.compile(r"(<style\b[^>]*>)(.*?)(</style>)", re.DOTALL | re.IGNORECASE)
SCRIPT_RE = re.compile(r"(<script\b[^>]*>)(.*?)(</script>)", re.DOTALL | re.IGNORECASE)


def minify_css_safe(css: str) -> str:
    strings: list[str] = []

    def _stash(m: re.Match[str]) -> str:
        strings.append(m.group(0))
        return f"__CSS_STR_{len(strings) - 1}__"

    css = re.sub(r"/\*.*?\*/", "", css, flags=re.DOTALL)
    css = re.sub(r"""("([^"\\]|\\.)*"|'([^'\\]|\\.)*')""", _stash, css)
    css = re.sub(r"\s+", " ", css)
    css = re.sub(r"\s*([{};,>~])\s*", r"\1", css)
    css = re.sub(r":\s+", ":", css)
    css = css.replace(";}", "}")
    for idx, val in enumerate(strings):
        css = css.replace(f"__CSS_STR_{idx}__", val)
    return css.strip()


def main() -> int:
    parser = argparse.ArgumentParser(description="Build index.html from index.src.html")
    parser.add_argument("--src", type=Path, default=ROOT / "index.src.html", help="Source HTML path")
    parser.add_argument("--out", type=Path, default=ROOT / "index.html", help="Output HTML path")
    parser.add_argument("--check", action="store_true", help="Verify index.html is up-to-date without writing")
    args = parser.parse_args()

    node = shutil.which("node")
    build_js = ROOT / "scripts" / "build.js"
    if node and build_js.exists() and args.src.resolve() == (ROOT / "index.src.html").resolve() and args.out.resolve() == (ROOT / "index.html").resolve():
        cmd = [node, str(build_js)] + (["--check"] if args.check else [])
        return subprocess.run(cmd, cwd=str(ROOT)).returncode

    src_text = args.src.read_text(encoding="utf-8")
    if "/api/sync" not in src_text or not (ROOT / "functions" / "api" / "sync.js").exists():
        sys.stderr.write("Anti-downgrade guard failed: cloud-sync module (/api/sync) is missing!\n")
        return 1

    out_text = STYLE_RE.sub(lambda m: f"{m.group(1)}{minify_css_safe(m.group(2))}{m.group(3)}", src_text)
    out_text = SCRIPT_RE.sub(
        lambda m: f"{m.group(1)}\n" + "\n".join(l.strip() for l in m.group(2).splitlines() if l.strip()) + f"\n{m.group(3)}",
        out_text,
    )
    if args.check:
        cur = args.out.read_text(encoding="utf-8") if args.out.exists() else ""
        if cur != out_text:
            sys.stderr.write("index.html is out of sync with index.src.html!\n")
            return 1
        print("Build check passed.")
        return 0

    args.out.write_text(out_text, encoding="utf-8")
    print(f"Built {args.out.name} ({len(src_text.encode('utf-8'))}B -> {len(out_text.encode('utf-8'))}B)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
