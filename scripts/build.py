#!/usr/bin/env python3
"""Build minified index.html from index.src.html.

Uses `esbuild` if available on PATH for full CSS/JS minification, and falls back
to a safe, zero-dependency Python CSS minifier (keeping JS intact) otherwise.
Always validates extracted JS with `node --check` when Node.js is available.
"""

from __future__ import annotations

import argparse
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STYLE_RE = re.compile(r"(<style\b[^>]*>)(.*?)(</style>)", re.DOTALL | re.IGNORECASE)
SCRIPT_RE = re.compile(r"(<script\b[^>]*>)(.*?)(</script>)", re.DOTALL | re.IGNORECASE)


def run_esbuild(code: str, loader: str) -> str | None:
    esbuild = shutil.which("esbuild")
    if not esbuild:
        return None
    proc = subprocess.run(
        [esbuild, f"--loader={loader}", "--minify"],
        input=code.encode("utf-8"),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode != 0:
        sys.stderr.write(proc.stderr.decode("utf-8", errors="replace"))
        raise RuntimeError(f"esbuild failed for loader={loader}")
    return proc.stdout.decode("utf-8").strip()


def minify_css_fallback(css: str) -> str:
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


def minify_html(src_html: str) -> tuple[str, str]:
    used_esbuild = shutil.which("esbuild") is not None

    def _minify_style(match: re.Match[str]) -> str:
        open_tag, body, close_tag = match.groups()
        minified = run_esbuild(body, "css")
        if minified is None:
            minified = minify_css_fallback(body)
        return f"{open_tag}{minified}{close_tag}"

    def _minify_script(match: re.Match[str]) -> str:
        open_tag, body, close_tag = match.groups()
        if not body.strip():
            return match.group(0)
        minified = run_esbuild(body, "js")
        if minified is None:
            minified = body.strip()
        return f"{open_tag}{minified}{close_tag}"

    out = STYLE_RE.sub(_minify_style, src_html)
    out = SCRIPT_RE.sub(_minify_script, out)
    # Trim blank lines outside <script> while preserving readable HTML structure
    out = re.sub(r"\n{2,}", "\n", out).strip() + "\n"
    mode = "esbuild" if used_esbuild else "python-fallback"
    return out, mode


def verify_js_syntax(html: str) -> None:
    node = shutil.which("node")
    if not node:
        return
    for idx, match in enumerate(SCRIPT_RE.finditer(html), 1):
        body = match.group(2).strip()
        if not body:
            continue
        with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=True) as tmp:
            tmp.write(body)
            tmp.flush()
            proc = subprocess.run([node, "--check", tmp.name], capture_output=True, text=True)
            if proc.returncode != 0:
                raise RuntimeError(f"JS syntax check failed in <script> #{idx}:\n{proc.stderr}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Build index.html from index.src.html")
    parser.add_argument("--src", type=Path, default=ROOT / "index.src.html", help="Source HTML path")
    parser.add_argument("--out", type=Path, default=ROOT / "index.html", help="Output HTML path")
    parser.add_argument("--no-check", action="store_true", help="Skip node --check JS validation")
    args = parser.parse_args()

    src_text = args.src.read_text(encoding="utf-8")
    out_text, mode = minify_html(src_text)

    if not args.no_check:
        verify_js_syntax(out_text)

    args.out.write_text(out_text, encoding="utf-8")
    src_size = len(src_text.encode("utf-8"))
    out_size = len(out_text.encode("utf-8"))
    print(f"Built {args.out.name} from {args.src.name} ({src_size} -> {out_size} bytes, mode={mode})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
