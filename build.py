#!/usr/bin/env python3
"""Build the demo: self-contained pages in bin/ from the sources in src/ (pages in src/manifest.json).

Usage:
    python3 build.py            build
    python3 build.py --check    build in memory and compare with what is in bin/ (no file changes)
    python3 build.py --gzip-own    compress our scripts (code and shaders)
    python3 build.py --gzip-lib    compress third-party libraries: the blocks <script data-lib> of the page
                                   The two go together or apart, also with --check; the page is bin/<name>.gz.html.
                                   A page without libraries is skipped by --gzip-lib alone

What the build does for each page (order and contents come from src/manifest.json):
  1. Takes the page template (template) with the marks {{STYLE}}, {{LIBS}} and {{SCRIPT}}.
  2. Puts the styles (styles) in place of {{STYLE}}.
  3. Puts the scripts (scripts) in place of {{SCRIPT}}, one after another, in list order.
     The "@core" entry is the ocean itself: the files of the list core as the body of one function
     createOcean(gl, host), which returns the API object of js/api.js. The "@shaders" entry of that
     list is where the shaders go.
     Third-party libraries (libs) go before our scripts, each in its own <script data-lib>. Their ES
     modules are joined into one constant (bundle), for modules do not load from file://.
  4. Turns each shader (shaders) into a JavaScript constant:
         const NAME = PART1 + PART2 + `file text`;
     The parts (prepend) are the names of earlier declared shader constants, shared code.
  5. Strips comments from shaders, scripts and styles (// to the end of the line and /* ... */
     in JS and shaders, /* ... */ in CSS). It leaves strings and regular expression literals
     alone. Line numbers are kept: a block comment is replaced by the same number of newlines.
     The build writes no comment markers of its own into the page.

A compressed <script> is stored as gzip in base64; a short loader (LOADER) at the end unpacks it with
DecompressionStream. Order of dependencies: the loader runs the scripts one by one in the order of the
page, in the same global scope, and a script that was left uncompressed after a compressed one waits for
its turn too. The page opens from disk as well; its scripts start a moment later.

The page opens from disk (file://), so ES modules are not used: all scripts are concatenated
into one <script> tag; the files of the core share the scope of createOcean, the rest the global one. The order of the files matters where code runs
at load time: a constant must be declared above the place that needs it.

Python 3 only, no third-party libraries.
"""
import base64
import gzip
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"


def read(rel):
    path = SRC / rel
    if not path.is_file():
        sys.exit(f"Нет файла из манифеста: {path}")
    return path.read_text(encoding="utf-8")


def strip_glsl(text):
    """Text without comments. GLSL has no strings, so // and /* ... */ are always comments."""
    out = []
    i, n = 0, len(text)
    while i < n:
        c = text[i]
        if c == "/" and text.startswith("//", i):
            j = text.find("\n", i)
            if j < 0:
                j = n
            out.append(" ")
            i = j
            continue
        if c == "/" and text.startswith("/*", i):
            j = text.find("*/", i + 2)
            if j < 0:
                sys.exit(f"незакрытый комментарий /* на смещении {i}")
            out.append("\n" * text.count("\n", i, j) or " ")
            i = j + 2
            continue
        out.append(c)
        i += 1
    return "".join(out)


def strip_css(text):
    """Text without /* ... */ comments; quoted strings are kept."""
    out = []
    i, n = 0, len(text)
    while i < n:
        c = text[i]
        if c in "\"'":
            j = i + 1
            while j < n and text[j] != c:
                j += 2 if text[j] == "\\" else 1
            out.append(text[i:j + 1])
            i = j + 1
            continue
        if c == "/" and text.startswith("/*", i):
            j = text.find("*/", i + 2)
            if j < 0:
                sys.exit(f"незакрытый комментарий /* на смещении {i}")
            out.append("\n" * text.count("\n", i, j) or " ")
            i = j + 2
            continue
        out.append(c)
        i += 1
    return "".join(out)


# After these code characters, / starts a regular expression literal, not division.
REGEX_AFTER = set("(,=:[!&|?{};+-*%<>~^")
REGEX_KEYWORDS = {"return", "typeof", "instanceof", "in", "of", "new", "delete", "void",
                  "throw", "case", "do", "else", "yield", "await"}
# After these characters, / is division: a finished expression stands before it.
VALUE_ENDS = set(")]}\"'`0123456789")


def regex_end(text, i):
    """End of the regular expression literal starting at / at position i, if it closes on the same line, else None."""
    j, in_class = i + 1, False
    while j < len(text):
        c = text[j]
        if c == "\n":
            return None
        if c == "\\":
            j += 2
            continue
        if c == "[":
            in_class = True
        elif c == "]":
            in_class = False
        elif c == "/" and not in_class:
            j += 1
            while j < len(text) and (text[j].isalnum() or text[j] == "_"):
                j += 1
            return j
        j += 1
    return None


def regex_starts(text, i, last):
    """Whether / at position i starts a regular expression literal, judged by the previous significant character."""
    if not last:
        return True
    if last in VALUE_ENDS:
        return False
    if last.isalpha() or last in "_$":
        j = i - 1
        while j >= 0 and (text[j].isalnum() or text[j] in "_$"):
            j -= 1
        return text[j + 1:i] in REGEX_KEYWORDS
    return last in REGEX_AFTER


def strip_js(text):
    """Text without comments. Strings, template literals (with ${...}) and regular expressions are kept."""
    out = []
    i, n = 0, len(text)
    last = ""           # last significant code character
    stack = ["code"]    # code, sq, dq, tpl; code inside ${...} of a template literal
    depth = [0]         # brace depth in each code frame
    while i < n:
        mode, c = stack[-1], text[i]
        if mode == "code":
            if c == "/" and text.startswith("//", i):
                j = text.find("\n", i)
                if j < 0:
                    j = n
                out.append(" ")
                i = j
                continue
            if c == "/" and text.startswith("/*", i):
                j = text.find("*/", i + 2)
                if j < 0:
                    sys.exit(f"незакрытый комментарий /* на смещении {i}")
                out.append("\n" * text.count("\n", i, j) or " ")
                i = j + 2
                continue
            if c == "/" and regex_starts(text, i, last):
                j = regex_end(text, i)
                if j:
                    out.append(text[i:j])
                    i, last = j, "/"
                    continue
            if c == "'":
                stack.append("sq")
            elif c == '"':
                stack.append("dq")
            elif c == "`":
                stack.append("tpl")
            elif c == "{":
                depth[-1] += 1
            elif c == "}":
                if depth[-1] == 0 and len(stack) > 1 and stack[-2] == "tpl":
                    stack.pop()
                    depth.pop()
                    out.append(c)
                    i, last = i + 1, "}"
                    continue
                depth[-1] -= 1
            if not c.isspace():
                last = c
            out.append(c)
            i += 1
            continue
        out.append(c)
        i += 1
        if mode in ("sq", "dq"):
            if c == "\\" and i < n:
                out.append(text[i])
                i += 1
            elif (c == "'" and mode == "sq") or (c == '"' and mode == "dq"):
                stack.pop()
            continue
        # template literal: \ escapes, ${...} opens a code frame
        if c == "\\" and i < n:
            out.append(text[i])
            i += 1
        elif c == "`":
            stack.pop()
        elif c == "$" and i < n and text[i] == "{":
            out.append("{")
            i += 1
            stack.append("code")
            depth.append(0)
            last = "{"
    if len(stack) != 1:
        sys.exit("незакрытая строка или комментарий в скрипте")
    return "".join(out)


def shader_constant(entry):
    """Text of one JavaScript shader constant."""
    name, rel = entry["name"], entry["file"]
    text = strip_glsl(read(rel))

    # The shader goes inside a JavaScript template literal (`...`). A backtick closes it,
    # a backslash is read as escaping, and ${...} is evaluated as an expression.
    if "`" in text:
        sys.exit(f"{rel}: обратный апостроф ` в шейдере недопустим")
    if "\\" in text:
        sys.exit(f"{rel}: обратная косая черта в шейдере недопустима")
    if "${" in text and not entry.get("template"):
        sys.exit(f'{rel}: найдено "${{", но в манифесте нет "template": true')

    if not text.endswith("\n"):
        text += "\n"
    if not entry.get("trailingNewline", True):
        text = text[:-1]
    lead = "\n" if entry.get("leadingNewline", True) else ""
    prepend = "".join(part + " + " for part in entry.get("prepend", []))
    return f"const {name} = {prepend}`{lead}{text}`;\n"


def bundle(name, lib):
    """ES modules (lib["modules"], a module after the ones it takes from) as one classic script: const <name> = { exports of the last }."""
    pairs = lambda text: [(p + p)[:2] if len(p) == 1 else p for p in ([x.strip() for x in item.split(" as ")] for item in text.split(",") if item.strip())]
    take = re.compile(r"^import \{([^}]*)\} from '\./([^']*)';$", re.M)
    pass_on = re.compile(r"^export \{([^}]*)\} from '\./([^']*)';$", re.M)
    give = re.compile(r"^export \{([^}]*)\};$", re.M)
    known, out = {}, [f'/* {lib["about"]}\n{read(lib["license"]).strip()} */\n']
    for k, rel in enumerate(lib["modules"]):
        text, var = strip_js(read(rel)), name if k == len(lib["modules"]) - 1 else f"{name}_{k}"
        head = "".join("const { " + ", ".join(f"{a}: {b}" for a, b in pairs(m.group(1))) + f" }} = {known[m.group(2)]};\n" for m in take.finditer(text))
        items = [f"{b}: {known[m.group(2)]}.{a}" for m in pass_on.finditer(text) for a, b in pairs(m.group(1))]
        items += [f"{b}: {a}" for m in give.finditer(text) for a, b in pairs(m.group(1))]
        for pattern in (take, pass_on, give):
            text = pattern.sub("", text)
        if re.search(r"^(import|export)\b", text, re.M):
            sys.exit(f"{rel}: форма import или export, которую сборка не умеет")
        out.append(f"const {var} = (function(){{\n'use strict';\n{head}{text}\nreturn {{ {', '.join(items)} }};\n}})();\n")
        known[Path(rel).name] = var
    return re.sub(r"\n{2,}", "\n", "".join(out))


def build():
    """Every page of the manifest: [(output path, text, summary), …]"""
    manifest = json.loads(read("manifest.json"))

    declared = set()
    shader_chunks = []
    for entry in manifest["shaders"]:
        for part in entry.get("prepend", []):
            if part not in declared:
                sys.exit(f'{entry["file"]}: часть "{part}" должна стоять в манифесте выше')
        shader_chunks.append(shader_constant(entry))
        declared.add(entry["name"])
    shaders = "".join(shader_chunks)

    def joined(where, names, mark, text):
        if mark not in names:
            sys.exit(f'В списке {where} нет записи "{mark}"')
        return "\n".join(text if rel == mark else strip_js(read(rel)) for rel in names)

    core = "function createOcean(gl, host){\n" + joined("core", manifest["core"], "@shaders", shaders) + "\nreturn API;\n}\n"
    pages = []
    for entry in manifest["pages"]:
        page = read(entry["template"])
        libs = "".join(f"<script data-lib>\n{bundle(name, manifest['libs'][name])}</script>\n" for name in entry["libs"])
        styles = "".join(strip_css(read(rel)) for rel in entry["styles"])
        scripts = joined(f'scripts ({entry["output"]})', entry["scripts"], "@core", core)
        for mark, text in (("{{STYLE}}\n", styles), ("{{LIBS}}\n", libs), ("{{SCRIPT}}\n", scripts)):
            if page.count(mark) != 1:
                sys.exit(f'В шаблоне {entry["template"]} метка {mark.strip()} должна стоять один раз, на своей строке')
            page = page.replace(mark, text)
        count = len(set(manifest["core"] + entry["scripts"])) - 2
        pages.append(((SRC / entry["output"]).resolve(), page, f'{count} скриптов, {len(manifest["shaders"])} шейдеров'))
    return pages


SCRIPT = re.compile(r"<script( data-lib)?>\n(.*?)</script>\n", re.S)
# Scripts that wait for the loader. The browser does not run the type text/plain; a script the page adds itself runs at once, as a classic
# one: its const and function names are seen by the next ones.
WAIT = '<script type="text/plain"'
LOADER = """<script>
(async () => {
  try {
    for (const e of document.querySelectorAll('script[type="text/plain"]')){
      const run = document.createElement('script');
      if ('gzip' in e.dataset){
        const bytes = Uint8Array.from(atob(e.textContent), c => c.charCodeAt(0));
        run.textContent = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      } else run.textContent = e.textContent;
      e.replaceWith(run);
    }
  } catch (x){
    const box = document.getElementById('err');
    box.style.display = 'flex';
    box.textContent = 'The page could not be unpacked. \u0421\u0442\u0440\u0430\u043d\u0438\u0446\u0443 \u043d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u0440\u0430\u0441\u043f\u0430\u043a\u043e\u0432\u0430\u0442\u044c. ' + x;
  }
})();
</script>
"""


def pack(page, own, lib):
    """The page with its scripts compressed (own — ours, lib — third-party ones) and the loader after the last script."""
    packed = 0

    def one(m):
        nonlocal packed
        kind = m.group(1) or ""
        if lib if kind else own:
            packed += 1
            data = base64.b64encode(gzip.compress(m.group(2).encode("utf-8"), 9, mtime=0)).decode("ascii")
            return f"{WAIT}{kind} data-gzip>{data}</script>\n"
        return f"{WAIT}{kind}>\n{m.group(2)}</script>\n" if packed else m.group(0)

    page = SCRIPT.sub(one, page)
    end = page.rindex("</script>\n") + len("</script>\n")
    return page[:end] + LOADER + page[end:]


def unpack(page):
    """The reverse of pack: pages are compared by content, the bytes of gzip depend on the version of zlib."""
    def one(m):
        text = gzip.decompress(base64.b64decode(m.group(2))).decode("utf-8")
        return f'<script{m.group(1) or ""}>\n{text}</script>\n'
    page = page.replace(LOADER, "")
    page = re.sub(re.escape(WAIT) + r"( data-lib)? data-gzip>([A-Za-z0-9+/=]*)</script>\n", one, page)
    return page.replace(WAIT, "<script")


def main():
    own, lib = "--gzip-own" in sys.argv[1:], "--gzip-lib" in sys.argv[1:]
    check = "--check" in sys.argv[1:]
    failed = False
    for out, page, summary in build():
        same = lambda text: text == page
        has_lib = any(m.group(1) for m in SCRIPT.finditer(page))
        if own or lib:
            if not own and not has_lib:
                print(f"Пропущено: {out.name}, сторонних библиотек нет")
                continue
            plain, page = page, pack(page, own, lib)
            out = out.with_suffix(".gz.html")
            shape = lambda text: re.findall(r"<script[^>]*>", text)   # which scripts are compressed
            same = lambda text: unpack(text) == plain and shape(text) == shape(page)
        summary += f', {len(page.encode("utf-8"))} байт'
        if check:
            ok = out.is_file() and same(out.read_text(encoding="utf-8"))
            failed |= not ok
            print(f'{"Совпадает" if ok else "Не совпадает со сборкой"}: {out} ({summary})')
            continue
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(page, encoding="utf-8")
        print(f"Собрано: {out} ({summary})")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
