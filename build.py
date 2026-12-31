#!/usr/bin/env python3
"""Build the demo: self-contained pages in bin/ from the sources in src/ (pages in src/manifest.json).

Usage:
    python3 build.py            build
    python3 build.py --check    build in memory and compare with what is in bin/ (no file changes)

What the build does for each page (order and contents come from src/manifest.json, those of the ocean
from the manifest.json of its kind, src/webgl or src/webgpu):
  1. Takes the page template (template) with the marks {{STYLE}}, {{LIBS}} and {{SCRIPT}}.
  2. Puts the styles (styles) in place of {{STYLE}}.
  3. Puts the scripts (scripts) in place of {{SCRIPT}}, one after another, in list order.
     The "@core" entry is the ocean itself: the files of the list core as the body of one function
     createOcean(gl, host), which returns the API object of webgl/api.js. The "@shaders" entry of that
     list is where the shaders go, "@floors" — the kinds of the sea floor, "@scenes" — the descriptions of the scenes. The "@objects" entry of a page is where
     the modules of objects go; such a page names its host (host).
     Third-party libraries (libs) go before our scripts, each in its own <script data-lib>. Their ES
     modules are joined into one constant (bundle), for modules do not load from file://.
  4. Turns each shader (shaders) into a JavaScript constant:
         const NAME = PART1 + PART2 + `file text`;
     The parts (prepend) are the names of earlier declared shader constants, shared code.
  5. Joins the scenes, all the files src/scenes/*.json but the schema, into one constant by the names of the files:
         const SCENES = { name: description, … };
     without what is only for people and for the build ($schema, format, about, sources). A new file is a new scene.
     Next to it stand the values for the parts and the fields a scene says it has none of (null), from the keyword none of
     the schema:
         const SCENE_NONE = { "floor": { "on": false, "silt": 0 }, "waves.swell": 0, … };
     Before that every scene is checked, and the build stops at the first mistake with the file, the field and what is
     wrong: a file that is not JSON; anything that scene.schema.json does not allow, and a keyword in that schema that the
     build does not know; an unknown parent (from) or a circle of parents; a part or a field that the root, sea.json, does
     not name or has none of; a key of sources that is no part and no field; an unknown floor (floor.kind); two objects of one id in a
     scene; an object of an unknown module, a param its module does not have or does not allow.
  6. Joins the modules of objects, the folders src/objects/<name> with a manifest module.json, scripts, shaders and assets, into
     one constant by the names of the folders:
         const OBJECT_MODULES = { name: { title, tip, needs, params: { name: default }, shaders: { name: text },
           assets: { name: { type, file, mime, space, repeat, data } }, make(kit){ the scripts; return create; } }, … };
     Only those that some scene names and that are made for the host of the page (hosts). The scripts of a module stand in one
     function, so its names are seen by nobody else. A shader is a string with all that it prepends, shaders of the module or of
     the core; data of an asset is its file in base64, mime, space and repeat are there only for a texture. A new
     folder is a new module. Every module is checked, named or not: its manifest by module.schema.json, the descriptions of its
     params as the schema of the scenes, every default by its own description, that its files are there, that what a shader
     prepends is known and reads no constants of the core, that a texture is an image.
  7. Joins the kinds of the sea floor, the folders src/floors/<name> with a file floor.json and, if it names them, the shader of its tile
     and the map of its heights, into one constant by the names of the folders:
         const FLOORS = { name: { look, tile: text of its shader, map: { side: [x, z], at: [x, z], low, high,
           shader: text } }, … };
     A map that is a picture has in place of shader: points: [w, h], data — its numbers row by row from the top, 16 bits each, the
     lower byte first, in base64.
     Only those that some scene names; without $schema, format and about. A new folder is a new floor. Every floor is checked, named or
     not: its file by floor.schema.json, that the shaders are there, that what they prepend is known and reads no constants of the core,
     that a map lies between low and high, low below high, that its picture is a grey PNG of 16 or 8 bits, not interlaced, at most
     MAP_MAX points a side (grey_png), and that its shader has mapHeight.
  8. Strips comments from shaders, scripts and styles (// to the end of the line and /* ... */
     in JS and shaders, /* ... */ in CSS). It leaves strings and regular expression literals
     alone. Line numbers are kept: a block comment is replaced by the same number of newlines.
     The build writes no comment markers of its own into the page.

The scripts of a page, ours and the third-party ones, are compressed: gzip in base64. A short loader (LOADER)
at the end unpacks them with DecompressionStream and runs them one by one in the order of the page, in the
same global scope. The page opens from disk as well; its scripts start a moment later. unpack() gives the page
with plain scripts back: for reading, and for a test copy with code put into it.

The core is a generator, createOceanSteps(gl, host): it stops after every file of the list core and at each line that begins with
"yield;" in them, createOceanSteps.count times in all. createOcean(gl, host) goes through all the steps at once. A page may hand the
steps to the loader (window.loading.work, page/loading.js): it makes them one by one after the script that set them and lets the
browser draw the progress between them. The entry "@wait" of the list scripts ends such a script: the next ones start when the steps are done.

The ocean of a page is of the kind its backend names, "webgl" or "webgpu": the lists core and shaders of webgl/manifest.json or of webgpu/manifest.json. A kind takes files
from its own folder and from common/, never from that of the other. The ocean on WebGPU has its shaders in WGSL,
in which block comments may stand one in another, and an asynchronous generator createOceanSteps(device, host), for the graphics card answers
later; in its files await may stand at the top level. The loader of such a page waits for every step (LOADER_WAITS), and there is no createOcean
that goes through them at once. So the page with plain scripts, as unpack() gives it, does not start by itself: a test copy is packed again, pack(page, waits=True).

The page opens from disk (file://), so ES modules are not used: all scripts are concatenated
into one <script> tag; the files of the core share the scope of createOcean, the rest the global one. The order of the files matters where code runs
at load time: a constant must be declared above the place that needs it.

Python 3 only, no third-party libraries.
"""
import base64
import gzip
import json
import re
import struct
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
GL_MANIFEST, GPU_MANIFEST = "webgl/manifest.json", "webgpu/manifest.json"   # the ocean of each kind: its core and its shaders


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


def strip_wgsl(text):
    """Text without comments. WGSL has no strings either, but its /* ... */ may stand one in another."""
    out = []
    i, n = 0, len(text)
    while i < n:
        if text.startswith("//", i):
            j = text.find("\n", i)
            out.append(" ")
            i = n if j < 0 else j
        elif text.startswith("/*", i):
            j, depth = i + 2, 1
            while depth:
                a, b = text.find("/*", j), text.find("*/", j)
                if b < 0:
                    sys.exit(f"незакрытый комментарий /* на смещении {i}")
                depth += 1 if 0 <= a < b else -1
                j = (a if 0 <= a < b else b) + 2
            out.append("\n" * text.count("\n", i, j) or " ")
            i = j
        else:
            out.append(text[i])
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


def shader_text(rel):
    """Text of a shader file without comments, its last line ended."""
    text = (strip_wgsl if rel.endswith(".wgsl") else strip_glsl)(read(rel))
    return text if text.endswith("\n") else text + "\n"


def shader_body(entry):
    """Text of a shader of the manifest without what it prepends, as it stands in a JavaScript template literal."""
    rel = entry["file"]
    text = shader_text(rel)

    # The shader goes inside a JavaScript template literal (`...`). A backtick closes it,
    # a backslash is read as escaping, and ${...} is evaluated as an expression.
    if "`" in text:
        sys.exit(f"{rel}: обратный апостроф ` в шейдере недопустим")
    if "\\" in text:
        sys.exit(f"{rel}: обратная косая черта в шейдере недопустима")
    if "${" in text and not entry.get("template"):
        sys.exit(f'{rel}: найдено "${{", но в манифесте нет "template": true')

    if not entry.get("trailingNewline", True):
        text = text[:-1]
    return ("\n" if entry.get("leadingNewline", True) else "") + text


def shader_constant(entry, body):
    """Text of one JavaScript shader constant."""
    prepend = "".join(part + " + " for part in entry.get("prepend", []))
    return f"const {entry['name']} = {prepend}`{body}`;\n"


SCENE_SCHEMA = "scene.schema.json"
SCENE_ROOT = "sea"   # the scene without a parent; one that names none stands on it
SCENE_NOTES = ("$schema", "format", "about", "sources")   # for people and for the build, left out of the page
SCENE_HEAD = SCENE_NOTES + ("from", "title", "order")     # what is said about a scene; all the rest are the parts of its world

# Types of the schema: the word for a message, whether a value is of the type (true is a number for Python, not for JSON), the keywords that limit it
TYPES = {
    "object": ("объект {…}", lambda v: isinstance(v, dict), ("properties", "required", "additionalProperties")),
    "array": ("список […]", lambda v: isinstance(v, list), ("items", "minItems", "maxItems")),
    "string": ("строка", lambda v: isinstance(v, str), ("minLength",)),
    "boolean": ("true или false", lambda v: isinstance(v, bool), ()),
    "number": ("число", lambda v: isinstance(v, (int, float)) and not isinstance(v, bool), ("minimum", "maximum")),
    "integer": ("целое число", lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and v % 1 == 0, ("minimum", "maximum")),
}
ANY_TYPE = ("$schema", "title", "description", "type", "const", "enum", "none")   # keywords that go with every type


def type_of(schema):
    """The type of a value and whether null may stand in its place: "number" or ["number", "null"]."""
    kind = schema.get("type")
    return (kind[0], True) if isinstance(kind, list) and len(kind) == 2 and kind[1] == "null" else (kind, False)


def read_json(rel):
    """Content of a JSON file; NaN and Infinity, which Python lets through, are not JSON."""
    def constant(word):
        raise ValueError(f"в JSON нет числа {word}")
    try:
        return json.loads(read(rel), parse_constant=constant)
    except json.JSONDecodeError as e:
        sys.exit(f"src/{rel}: это не JSON, ошибка в строке {e.lineno}, столбец {e.colno}: {e.msg}")
    except ValueError as e:
        sys.exit(f"src/{rel}: это не JSON: {e}")


def check_schema(schema, at, stop, absent=()):
    """Stops at everything in the schema that check_value does not carry out: such a limit would be ignored in silence.
    absent — the parts that may be absent, as may the fields of them: only there null has a meaning."""
    if isinstance(schema, dict) and "anyOf" in schema:   # one of several descriptions, by the type of the value
        for word in schema:
            if word not in ("anyOf", "description"):
                stop(at, f'рядом с anyOf сборка не умеет проверять ключевое слово схемы "{word}"')
        for sub in schema["anyOf"]:
            check_schema(sub, at, stop)
        if len({type_of(sub)[0] for sub in schema["anyOf"]}) < len(schema["anyOf"]):
            stop(at, "в схеме у описаний в anyOf должны быть разные type: по нему сборка выбирает одно из них")
        return
    kind, null = type_of(schema) if isinstance(schema, dict) else (None, False)
    if kind not in list(TYPES):
        stop(at, f'в схеме здесь нужно описание с type, одним из: {", ".join(TYPES)}; или с парой [тип, "null"]')
    for word in schema:
        if word not in ANY_TYPE + TYPES[kind][2]:
            stop(at, f'для типа {kind} сборка не умеет проверять ключевое слово схемы "{word}"')
    for name, sub in schema.get("properties", {}).items():
        check_schema(sub, inside(at, name), stop, absent)
    if "items" in schema:
        check_schema(schema["items"], at + "[]", stop, absent)
    if not isinstance(schema.get("additionalProperties", True), bool):
        check_schema(schema["additionalProperties"], inside(at, "*"), stop, absent)
    if null != ("none" in schema):
        stop(at, 'в схеме "null" в type и ключевое слово none (значение, которое это выключает) стоят только вместе')
    if null:
        if at.partition(".")[0] not in absent or at.count(".") > 1:
            stop(at, "в схеме null может стоять только у части сцены и у её поля")
        check_value(schema["none"], {**schema, "type": kind}, f"{at}, none", stop)


def inside(at, name):
    """Path of a field: air.wind."""
    return f"{at}.{name}" if at else name


def check_value(value, schema, at, stop):
    """Stops at the first thing in the value that the schema does not allow."""
    show = lambda v: json.dumps(v, ensure_ascii=False)
    if "anyOf" in schema:
        fit = [sub for sub in schema["anyOf"] if TYPES[type_of(sub)[0]][1](value)]
        if not fit:
            stop(at, f'стоит {show(value)}, а нужно: {" или ".join(TYPES[type_of(sub)[0]][0] for sub in schema["anyOf"])}')
        return check_value(value, fit[0], at, stop)
    kind, null = type_of(schema)
    if null and value is None:
        return
    word, fits, _ = TYPES[kind]
    if not fits(value):
        stop(at, f'стоит {show(value)}, а нужно: {word}{" или null" if null else ""}')
    if "const" in schema and value != schema["const"]:
        stop(at, f'стоит {show(value)}, а может быть только {show(schema["const"])}')
    if "enum" in schema and value not in schema["enum"]:
        stop(at, f'стоит {show(value)}, а может быть только: {", ".join(show(v) for v in schema["enum"])}')
    if "minimum" in schema and value < schema["minimum"]:
        stop(at, f'стоит {show(value)}, а нужно не меньше {show(schema["minimum"])}')
    if "maximum" in schema and value > schema["maximum"]:
        stop(at, f'стоит {show(value)}, а нужно не больше {show(schema["maximum"])}')
    if "minLength" in schema and len(value) < schema["minLength"]:
        stop(at, f'строка короче, чем нужно; наименьшая длина — {schema["minLength"]}')
    if "minItems" in schema and len(value) < schema["minItems"]:
        stop(at, f'значений в списке {len(value)}, а нужно не меньше {schema["minItems"]}')
    if "maxItems" in schema and len(value) > schema["maxItems"]:
        stop(at, f'значений в списке {len(value)}, а нужно не больше {schema["maxItems"]}')
    if kind == "array" and "items" in schema:
        for i, v in enumerate(value):
            check_value(v, schema["items"], f"{at}[{i}]", stop)
    if kind == "object":
        fields = schema.get("properties", {})
        for name in schema.get("required", []):
            if name not in value:
                stop(inside(at, name), "нет обязательного поля")
        for name, v in value.items():
            sub = fields.get(name, schema.get("additionalProperties", True))
            if sub is False:
                stop(inside(at, name), f'такого поля нет, есть: {", ".join(fields)}')
            if sub is not True:
                check_value(v, sub, inside(at, name), stop)


def file_of(folder, rel, at, wrong):
    """Path of a file that stands next to the manifest of a folder, for read."""
    if not (SRC / folder / rel).is_file():
        wrong(at, f'в папке src/{folder} нет файла "{rel}"')
    return f"{folder}/{rel}"


def prepended(entry, known, at, wrong, where):
    """Text that goes before a shader of a module or of a floor (prepend). known — texts by name, None for one that reads constants of the core;
    where — for the message, in which places the names are looked for."""
    text = ""
    for i, part in enumerate(entry.get("prepend", [])):
        if part not in known:
            wrong(f"{at}.prepend[{i}]", f'нет куска "{part}": {where}')
        if known[part] is None:
            wrong(f"{at}.prepend[{i}]", f'кусок "{part}" здесь не подходит: он читает константы ядра ("template" в манифесте ядра)')
        text += known[part]
    return text


MODULE_SCHEMA = "module.schema.json"
IMAGES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}   # files a texture is made of


def page_json(value):
    """The value as text for a script of the page: "</script>" in a string would end the script."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")


def read_modules(chunks):
    """The modules of src/objects, checked: {name: its manifest with "code", its scripts joined, with the texts of its shaders and all the
    fields of its assets but the data}. chunks — texts of the shaders of the core by name, None for one that reads constants of the core."""
    def stop(name, at, what):
        sys.exit(f'src/objects/{name}: {at or "весь файл"} — {what}')

    schema = read_json(f"objects/{MODULE_SCHEMA}")
    check_schema(schema, "", lambda at, what: stop(MODULE_SCHEMA, at, what))
    modules = {}
    for folder in sorted(path for path in (SRC / "objects").iterdir() if path.is_dir()):
        name = folder.name
        wrong = lambda at, what: stop(f"{name}/module.json", at, what)
        if not (folder / "module.json").is_file():
            wrong("", "нет файла: у папки модуля должен быть манифест")
        module = read_json(f"objects/{name}/module.json")
        check_value(module, schema, "", wrong)
        module = {"needs": [], "params": {}, "shaders": {}, "assets": {}, **module}

        own = lambda at, rel: file_of(f"objects/{name}", rel, at, wrong)
        for param, sub in module["params"].items():
            check_schema({word: v for word, v in sub.items() if word != "default"}, f"params.{param}", wrong)
            check_value(sub["default"], sub, f"params.{param}.default", wrong)
        if not module["scripts"]:
            wrong("scripts", "нужен хотя бы один скрипт")
        module["code"] = "\n".join([strip_js(read(own(f"scripts[{i}]", rel))) for i, rel in enumerate(module["scripts"])])

        known = dict(chunks)   # what the next shader may prepend; a name of the module hides that of the core
        for shader, entry in module["shaders"].items():
            at = f"shaders.{shader}"
            if not re.fullmatch("[A-Z][A-Z0-9_]*", shader):
                wrong(at, "имя шейдера — прописные латинские буквы, цифры и _, как SIGN_FS")
            text = prepended(entry, known, at, wrong, "ни среди шейдеров ядра, ни среди шейдеров модуля выше этого")
            known[shader] = module["shaders"][shader] = text + "\n" + shader_text(own(f"{at}.file", entry["file"]))

        gl_part, gpu = module.get("webgl", {}), module.get("webgpu", {})
        module["webgl"] = {"material": shader_text(own("webgl.material", gl_part["material"])) if "material" in gl_part else ""}
        module["webgpu"] = {"code": "\n".join(strip_js(read(own(f"webgpu.scripts[{i}]", rel))) for i, rel in enumerate(gpu["scripts"])) if "scripts" in gpu else module["code"],
                            "material": shader_text(own("webgpu.material", gpu["material"])) if "material" in gpu else "",
                            "shaders": {shader: shader_text(own(f"webgpu.shaders.{shader}", rel)) for shader, rel in gpu.get("shaders", {}).items()}}
        for asset, entry in module["assets"].items():
            at, rel = f"assets.{asset}", entry["file"]
            own(f"{at}.file", rel)
            if entry["type"] == "texture":
                mime = IMAGES.get(Path(rel).suffix.lower())
                if not mime:
                    wrong(f"{at}.file", f'"{rel}" — не картинка: текстуре нужен файл {", ".join(IMAGES)}')
                module["assets"][asset] = {"type": "texture", "file": rel, "mime": mime, "space": entry.get("space", "srgb"), "repeat": entry.get("repeat", False)}
            for word in ("space", "repeat"):
                if entry["type"] != "texture" and word in entry:
                    wrong(f"{at}.{word}", "это поле бывает только у текстуры (type texture)")
        modules[name] = module
    return modules


def module_constant(modules, host):
    """The modules made for the host: text of the JavaScript constant OBJECT_MODULES, their number and the bytes of their assets."""
    out, size = [], 0
    for name, module in modules.items():
        if host not in module["hosts"]:
            continue
        assets = {}
        for asset, entry in module["assets"].items():
            data = (SRC / "objects" / name / entry["file"]).read_bytes()
            assets[asset] = {**entry, "data": base64.b64encode(data).decode("ascii")}
            size += len(data)
        head = {"title": [module["title"][lang] for lang in ("en", "ru")], "tip": [module["tip"][lang] for lang in ("en", "ru")],
                "needs": module["needs"], "params": {param: sub["default"] for param, sub in module["params"].items()},
                "material": module["webgl"]["material"], "shaders": module["shaders"], "assets": assets}
        code = module["code"]
        if host == "webgpu":   # its shaders are in WGSL
            code = module["webgpu"]["code"]
            head.update(material=module["webgpu"]["material"], shaders=module["webgpu"]["shaders"])
        fields = ", ".join(f"{key}: {page_json(v)}" for key, v in head.items())
        out.append(f'{page_json(name)}: {{ {fields}, make(kit){{\n{code}\nreturn create;\n}} }}')
    return "const OBJECT_MODULES = {\n" + ",\n".join(out) + "\n};\n", len(out), size


FLOOR_SCHEMA = "floor.schema.json"
MAP_MAX = 1024   # points of a map of heights a side
PNG_COLOURS = {2: "цветная", 3: "с палитрой", 4: "с прозрачностью", 6: "цветная с прозрачностью"}   # all but 0, the grey one


def grey_png(path, wrong):
    """A grey picture as [w, h] and its points row by row from the top, 16 bits each, the lower byte first; 8 bits are stretched to 16.
    wrong(what) — stops the build."""
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        wrong("это не PNG")
    head, packed, at = None, [], 8
    while True:
        size, kind = struct.unpack(">I4s", data[at:at + 8]) if at + 8 <= len(data) else (0, b"")
        body, check = data[at + 8:at + 8 + size], data[at + 8 + size:at + 12 + size]
        if len(check) < 4 or zlib.crc32(kind + body) != int.from_bytes(check, "big"):
            wrong("PNG оборван или испорчен")
        if head is None:
            if kind != b"IHDR" or size != 13:
                wrong("PNG испорчен: в начале нет заголовка IHDR")
            head = w, h, bits, colour, _, _, laced = struct.unpack(">IIBBBBB", body)
            if colour != 0:
                wrong(f"картинка {PNG_COLOURS.get(colour, 'неизвестного вида')}, а карте нужна серая, без прозрачности")
            if bits not in (8, 16):
                wrong(f"в картинке {bits} бит на точку, а нужно 16 (или 8)")
            if laced:
                wrong("картинка чересстрочная (interlaced), а нужна обычная")
            if not 1 <= min(w, h) <= max(w, h) <= MAP_MAX:
                wrong(f"в картинке {w} × {h} точек, а можно не больше {MAP_MAX} по каждой стороне")
        elif kind == b"tRNS":
            wrong("картинка с прозрачностью, а карте нужна серая, без прозрачности")
        elif kind == b"IDAT":
            packed.append(body)
        elif kind == b"IEND":
            break
        at += 12 + size
    try:
        raw = zlib.decompress(b"".join(packed))
    except zlib.error as e:
        wrong(f"PNG испорчен: точки не распаковать ({e})")
    n = bits // 8   # bytes of a point: a filter takes its left neighbour so many bytes before
    line = w * n
    if len(raw) != h * (line + 1):
        wrong(f"PNG испорчен: точек в нём не столько, сколько нужно для {w} × {h}")
    out, up = [], bytearray(line)
    for y in range(h):
        kind, row = raw[y * (line + 1)], bytearray(raw[y * (line + 1) + 1:(y + 1) * (line + 1)])
        if kind == 1:     # the left neighbour
            for i in range(n, line):
                row[i] = (row[i] + row[i - n]) & 255
        elif kind == 2:   # the upper one
            row = bytearray((a + b) & 255 for a, b in zip(row, up))
        elif kind == 3:   # the mean of both
            for i in range(line):
                row[i] = (row[i] + ((row[i - n] if i >= n else 0) + up[i] >> 1)) & 255
        elif kind == 4:   # of the left, the upper and the upper left one that nearest to left + upper − upper left (Paeth)
            for i in range(line):
                a, b, c = (row[i - n], up[i], up[i - n]) if i >= n else (0, up[i], 0)
                p, q, r = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                row[i] = (row[i] + (a if p <= q and p <= r else b if q <= r else c)) & 255
        elif kind != 0:
            wrong(f"PNG испорчен: в строке {y} неизвестный фильтр {kind}")
        out.append(row)
        up = row
    points = b"".join(out)
    twice = bytearray(2 * w * h)
    twice[0::2], twice[1::2] = (points[1::2], points[0::2]) if bits == 16 else (points, points)   # a PNG has the higher byte first; v · 257 — 255 stays white
    return [w, h], bytes(twice)


def shader_twin(folder, rel, at, wrong, gpu):
    """Path of a shader of a floor. gpu — for the WebGPU page: the file of the same name with .wgsl beside it."""
    path = file_of(folder, rel, at, wrong)
    return file_of(folder, str(Path(rel).with_suffix(".wgsl")), at, wrong) if gpu else path


def floor_map(name, entry, chunks, wrong, gpu):
    """The map of heights of the floor name, as it stands in the page (FLOORS). entry — map of its floor.json."""
    rel, side = entry["file"], entry["side"]
    path = file_of(f"floors/{name}", rel, "map.file", wrong) if Path(rel).suffix.lower() != ".frag" else shader_twin(f"floors/{name}", rel, "map.file", wrong, gpu)
    if entry["low"] >= entry["high"]:
        wrong("map.low", f'стоит {entry["low"]}, а нужно меньше, чем map.high, где стоит {entry["high"]}')
    sides, more = side if isinstance(side, list) else [side, side], entry.get("more", [])
    places = [entry.get("at", [0, 0])] + [q["at"] for q in more]
    for i, a in enumerate(places):
        for k in range(i):
            if all(abs(a[c] - places[k][c]) < sides[c] for c in (0, 1)):
                wrong(f"map.more[{i - 1}].at", "карта этого места налезает на другую")
    if more and Path(rel).suffix.lower() != ".frag":
        wrong("map.more", "это поле бывает только у карты, которую рисует шейдер (.frag)")
    out = {"title": entry.get("title"), "side": sides, "more": more, "at": entry.get("at", [0, 0]), "low": entry["low"], "high": entry["high"]}
    kind = Path(rel).suffix.lower()
    if kind == ".frag":
        text = shader_text(path)
        if not re.search(r"\bfn\s+mapHeight\s*\(" if gpu else r"\bfloat\s+mapHeight\s*\(", text):
            wrong("map.file", f'в "{Path(path).name}" нет функции mapHeight')
        return {**out, "shader": prepended(entry, chunks, "map", wrong, "среди шейдеров ядра его нет") + "\n" + text}
    if kind != ".png":
        wrong("map.file", f'"{rel}" — не карта: нужен файл .png или .frag')
    if "prepend" in entry:
        wrong("map.prepend", "это поле бывает только у карты, которую рисует шейдер (.frag)")
    points, data = grey_png(SRC / path, lambda what: wrong("map.file", f'"{rel}": {what}'))
    return {**out, "points": points, "data": base64.b64encode(data).decode("ascii")}


def read_floors(chunks, gpu=False):
    """The floors of src/floors, checked: {name: {"look": …, "tile": text of its own shader, "map": of floor_map, if it has them}}. chunks — as for read_modules; gpu — with the shaders in WGSL."""
    def stop(name, at, what):
        sys.exit(f'src/floors/{name}: {at or "весь файл"} — {what}')

    schema = read_json(f"floors/{FLOOR_SCHEMA}")
    check_schema(schema, "", lambda at, what: stop(FLOOR_SCHEMA, at, what))
    floors = {}
    for folder in sorted(path for path in (SRC / "floors").iterdir() if path.is_dir()):
        name = folder.name
        wrong = lambda at, what: stop(f"{name}/floor.json", at, what)
        if not (folder / "floor.json").is_file():
            wrong("", "нет файла: у папки дна должно быть описание")
        floor = read_json(f"floors/{name}/floor.json")
        check_value(floor, schema, "", wrong)
        floors[name] = {"look": floor["look"]}
        if "tile" in floor:
            entry = floor["tile"]
            floors[name]["tile"] = (prepended(entry, chunks, "tile", wrong, "среди шейдеров ядра его нет")
                                    + "\n" + shader_text(shader_twin(f"floors/{name}", entry["file"], "tile.file", wrong, gpu)))
        if "map" in floor:
            floors[name]["map"] = floor_map(name, floor["map"], chunks, wrong, gpu)
    return floors


def scene_constant(modules, floors):
    """The scenes of src/scenes, checked: text of the JavaScript constants SCENES and SCENE_NONE, the number of the scenes, the names of the modules and of the floors they use."""
    def stop(name, at, what):
        sys.exit(f'src/scenes/{name}: {at or "весь файл"} — {what}')

    schema = read_json(f"scenes/{SCENE_SCHEMA}")
    check_schema(schema, "", lambda at, what: stop(SCENE_SCHEMA, at, what), [part for part in schema["properties"] if part not in SCENE_HEAD + ("objects",)])
    parts = {part: sub.get("properties", {}) for part, sub in schema["properties"].items() if part not in SCENE_HEAD}
    fields = [f"{part}.{field}" for part in parts for field in parts[part]]
    none = {part: schema["properties"][part]["none"] for part in parts if "none" in schema["properties"][part]}
    none |= {f"{part}.{field}": sub["none"] for part in parts for field, sub in parts[part].items() if "none" in sub}

    scenes = {path.stem: read_json(f"scenes/{path.name}") for path in sorted((SRC / "scenes").glob("*.json")) if path.name != SCENE_SCHEMA}
    if SCENE_ROOT not in scenes:
        stop(f"{SCENE_ROOT}.json", "", "нет файла корневой сцены")
    for name, scene in scenes.items():
        wrong = lambda at, what: stop(f"{name}.json", at, what)
        check_value(scene, schema, "", wrong)
        for key in scene.get("sources", {}):
            if key not in parts and key not in fields:
                wrong(f'sources, ключ "{key}"', "в описании сцены нет такой части или такого поля")
        kind = (scene.get("floor") or {}).get("kind")
        if kind is not None and kind not in floors:
            wrong("floor.kind", f'нет дна "{kind}", есть: {", ".join(floors)}')
        ids = [entry["id"] for entry in scene.get("objects", [])]
        for i, id_ in enumerate(ids):
            if id_ in ids[:i]:
                wrong(f"objects[{i}].id", f'предмет "{id_}" в этой сцене уже есть')
        for i, entry in enumerate(scene.get("objects", [])):
            if entry["use"] not in modules:
                wrong(f"objects[{i}].use", f'нет модуля "{entry["use"]}", есть: {", ".join(modules)}')
            check_value(entry.get("params", {}), {"type": "object", "properties": modules[entry["use"]]["params"], "additionalProperties": False}, f"objects[{i}].params", wrong)

    for name in scenes:
        line = [name]   # the scene, its parent, the parent of that one, …
        while line[-1] != SCENE_ROOT or "from" in scenes[SCENE_ROOT]:
            up = scenes[line[-1]].get("from", SCENE_ROOT)
            if up not in scenes:
                stop(f"{line[-1]}.json", "from", f'нет сцены "{up}", есть: {", ".join(scenes)}')
            line.append(up)
            if up in line[:-1]:
                stop(f"{up}.json", "from", f'родители идут по кругу: {" → ".join(line[line.index(up):])}')
    for at in [*parts, *fields]:
        part, _, field = at.partition(".")
        if part not in scenes[SCENE_ROOT] or field and field not in scenes[SCENE_ROOT][part]:
            stop(f"{SCENE_ROOT}.json", at, "корневая сцена должна называть все части и поля схемы, а этого в ней нет")
        if scenes[SCENE_ROOT][part] is None or field and scenes[SCENE_ROOT][part][field] is None:
            stop(f"{SCENE_ROOT}.json", at, "стоит null, а в корневой сцене есть всё: из неё берут значения те, кто возвращает часть или поле")

    page = {name: {key: v for key, v in scene.items() if key not in SCENE_NOTES} for name, scene in scenes.items()}
    used = {entry["use"] for scene in scenes.values() for entry in scene.get("objects", [])}
    named = {(scene.get("floor") or {}).get("kind") for scene in scenes.values()}
    return f"const SCENES = {page_json(page)};\nconst SCENE_NONE = {page_json(none)};\n", len(page), used, named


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


def shader_constants(entries):
    """The shaders of a list of the manifest: (text of their JavaScript constants, { name: its text with all that it prepends, for the modules; None — it reads constants of the core })."""
    chunks, out = {}, []
    for entry in entries:
        for part in entry.get("prepend", []):
            if part not in chunks:
                sys.exit(f'{entry["file"]}: часть "{part}" должна стоять в манифесте выше')
        body = shader_body(entry)
        out.append(shader_constant(entry, body))
        parts = [chunks[part] for part in entry.get("prepend", [])]
        chunks[entry["name"]] = None if entry.get("template") or None in parts else "".join(parts) + body
    return "".join(out), chunks


def build():
    """Every page of the manifest: [(output path, text, summary, its steps are waited for), …]"""
    manifest, gl, gpu = (json.loads(read(rel)) for rel in ("manifest.json", GL_MANIFEST, GPU_MANIFEST))

    shaders, chunks = shader_constants(gl["shaders"])
    modules = read_modules(chunks)
    floors = read_floors(chunks)
    scenes, scene_count, used, named = scene_constant(modules, floors)
    modules = {name: module for name, module in modules.items() if name in used}   # one that no scene names is not in the pages
    floors = {name: floor for name, floor in floors.items() if name in named}      # the same

    def joined(where, names, texts, between="\n"):   # texts — what goes in place of the entries "@…"; between — what stands between two entries
        for mark in texts:
            if mark not in names:
                sys.exit(f'В списке {where} нет записи "{mark}"')
        return between.join(texts[rel] if rel in texts else strip_js(read(rel)) for rel in names)

    core = joined("core", gl["core"], {"@shaders": shaders, "@floors": f"const FLOORS = {page_json(floors)};\n", "@scenes": scenes}, "\nyield;\n")
    steps = len(re.findall(r"^yield;", core, re.M)) + 1
    core = ("function* createOceanSteps(gl, host){\n" + core + "\nreturn API;\n}\n" + f"createOceanSteps.count = {steps};\n"
            + "function createOcean(gl, host){ const s = createOceanSteps(gl, host); for (;;){ const r = s.next(); if (r.done) return r.value; } }\n")
    gpu_floors = read_floors({entry["name"]: None if entry.get("template") else shader_text(entry["file"]) for entry in gpu["shaders"]}, True)
    gpu_floors = {name: floor for name, floor in gpu_floors.items() if name in named}
    gpu_core = joined("core", gpu["core"], {"@shaders": shader_constants(gpu["shaders"])[0], "@floors": f"const FLOORS = {page_json(gpu_floors)};\n", "@scenes": scenes}, "\nyield;\n")
    steps = len(re.findall(r"^yield;", gpu_core, re.M)) + 1
    gpu_core = "async function* createOceanSteps(device, host){\n" + gpu_core + "\nreturn API;\n}\n" + f"createOceanSteps.count = {steps};\n"
    pages = []
    for entry in manifest["pages"]:
        page = read(entry["template"])
        libs = "".join(f"<script data-lib>\n{bundle(name, manifest['libs'][name])}</script>\n" for name in entry["libs"])
        styles = "".join(strip_css(read(rel)) for rel in entry["styles"])
        waits = entry["backend"] == "webgpu"
        part = gpu if waits else gl
        summary = f'{len(part["shaders"])} шейдеров' + ("" if waits else f", {scene_count} сцен, видов дна: {len(floors)}")
        texts = {"@core": gpu_core if waits else core, "@wait": "</script>\n<script>\n'use strict';\n"}
        if "host" in entry:
            texts["@objects"], module_count, size = module_constant(modules, entry["host"])
            summary += f", модулей предметов: {module_count}" + (f", ассетов: {size / 1024:.1f} КБ" if size else "")
        scripts = joined(f'scripts ({entry["output"]})', entry["scripts"], texts)
        for mark, text in (("{{STYLE}}\n", styles), ("{{LIBS}}\n", libs), ("{{SCRIPT}}\n", scripts)):
            if page.count(mark) != 1:
                sys.exit(f'В шаблоне {entry["template"]} метка {mark.strip()} должна стоять один раз, на своей строке')
            page = page.replace(mark, text)
        count = sum(not rel.startswith("@") for rel in set(part["core"] + entry["scripts"]))
        pages.append(((SRC / entry["output"]).resolve(), page, f"{count} скриптов, {summary}", waits))
    return pages


SCRIPT = re.compile(r"<script( data-lib)?>\n(.*?)</script>\n", re.S)
# Scripts that wait for the loader. The browser does not run the type text/plain; a script the page adds itself runs at once, as a classic
# one: its const and function names are seen by the next ones.
WAIT = '<script type="text/plain"'
LOADER = """<script>
(async () => {
  const bar = document.getElementById('loadBar'), box = document.getElementById('err'), text = document.getElementById('loadText');
  let ru = false;
  try { ru = localStorage.getItem('oceanLang') === 'ru'; } catch (_) {}
  text.dataset.i18n = 'loadOcean';
  text.textContent = ru ? '\\u0413\\u043e\\u0442\\u043e\\u0432\\u043b\\u044e \\u043e\\u043a\\u0435\\u0430\\u043d' : 'Preparing the ocean';
  const paint = () => new Promise(r => { const t = setTimeout(r, 60); requestAnimationFrame(() => { clearTimeout(t); setTimeout(r); }); });
  const all = [...document.querySelectorAll('script[type="text/plain"]')];
  let made = false;
  try {
    for (const [i, e] of all.entries()){
      if (!window.loading) bar.style.transform = `scaleX(${0.1 * i / all.length})`;
      await paint();
      const run = document.createElement('script');
      const bytes = Uint8Array.from(atob(e.textContent), c => c.charCodeAt(0));
      run.textContent = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      e.replaceWith(run);
      made = true;
      const work = window.loading && window.loading.work;
      for (let t = performance.now(); work && !work.done;){
        work.step();
        if (performance.now() - t > 40){ window.loading.show(0.1 + 0.8 * work.share); await paint(); t = performance.now(); }
      }
    }
  } catch (x){
    if (box.textContent) throw x;
    box.style.display = 'flex';
    box.textContent = made && window.loading && window.loading.work ? String(x) : 'The page could not be unpacked. \u0421\u0442\u0440\u0430\u043d\u0438\u0446\u0443 \u043d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u0440\u0430\u0441\u043f\u0430\u043a\u043e\u0432\u0430\u0442\u044c. ' + x;
  }
})();
</script>
"""
# The same for a page on WebGPU: its steps wait for the graphics card
LOADER_WAITS = LOADER.replace("        work.step();\n", "        await work.step();\n")


def pack(page, waits=False):
    """The page with its scripts compressed and the loader after the last one."""
    def one(m):
        data = base64.b64encode(gzip.compress(m.group(2).encode("utf-8"), 9, mtime=0)).decode("ascii")
        return f'{WAIT}{m.group(1) or ""} data-gzip>{data}</script>\n'
    page = SCRIPT.sub(one, page)
    end = page.rindex("</script>\n") + len("</script>\n")
    return page[:end] + (LOADER_WAITS if waits else LOADER) + page[end:]


def unpack(page):
    """The reverse of pack: pages are compared by content, the bytes of gzip depend on the version of zlib."""
    def one(m):
        text = gzip.decompress(base64.b64decode(m.group(2))).decode("utf-8")
        return f'<script{m.group(1) or ""}>\n{text}</script>\n'
    page = page.replace(LOADER, "").replace(LOADER_WAITS, "")
    return re.sub(re.escape(WAIT) + r"( data-lib)? data-gzip>([A-Za-z0-9+/=]*)</script>\n", one, page)


def main():
    check = "--check" in sys.argv[1:]
    failed = False
    for out, plain, summary, waits in build():
        page = pack(plain, waits)
        summary += f', {len(page.encode("utf-8"))} байт'
        if check:
            ok = out.is_file() and unpack(out.read_text(encoding="utf-8")) == plain and SCRIPT.findall(out.read_text(encoding="utf-8")) == SCRIPT.findall(page)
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
