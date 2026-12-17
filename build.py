#!/usr/bin/env python3
"""Сборка демо: из исходников в src/ получается одна самодостаточная страница bin/ocean-webgpu.html.

Запуск:
    python3 build.py            собрать
    python3 build.py --check    собрать в память и сравнить с тем, что лежит в bin/ (файл не меняется)

Что делает сборка (порядок и состав задаёт src/manifest.json):
  1. Берёт шаблон страницы (template) с метками {{STYLE}} и {{SCRIPT}}.
  2. Вместо {{STYLE}} подставляет стили (styles).
  3. Вместо {{SCRIPT}} подставляет скрипты (scripts) один за другим, в порядке списка.
     Запись "@shaders" в этом списке — место, куда встают шейдеры.
  4. Каждый шейдер (shaders) превращает в константу JavaScript:
         const ИМЯ = ЧАСТЬ1 + ЧАСТЬ2 + `текст файла`;
     Части (prepend) — имена ранее объявленных шейдерных констант, общий код.

Страница открывается с диска (file://), поэтому модули ES не используются: все скрипты
склеиваются в один тег <script> и делят общую область видимости. Порядок файлов важен там,
где код выполняется при загрузке: константа должна быть объявлена выше места, где она нужна.

Нужен только Python 3, сторонних библиотек нет.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"


def read(rel):
    path = SRC / rel
    if not path.is_file():
        sys.exit(f"Нет файла из манифеста: {path}")
    return path.read_text(encoding="utf-8")


def shader_constant(entry):
    """Текст одной шейдерной константы JavaScript."""
    name, rel = entry["name"], entry["file"]
    text = read(rel)

    # Шейдер встаёт внутрь шаблонной строки JavaScript (`...`). Обратный апостроф её закрывает,
    # обратная косая черта читается как экранирование, а ${...} вычисляется как выражение.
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
    about = entry.get("about")
    comment = f"/* {about} */\n" if about else ""
    return f"{comment}/* {rel} */\nconst {name} = {prepend}`{lead}{text}`;\n"


def build():
    manifest = json.loads(read("manifest.json"))

    declared = set()
    shader_chunks = []
    for entry in manifest["shaders"]:
        for part in entry.get("prepend", []):
            if part not in declared:
                sys.exit(f'{entry["file"]}: часть "{part}" должна стоять в манифесте выше')
        shader_chunks.append(shader_constant(entry))
        declared.add(entry["name"])
    shaders = "/* ===== Шейдеры: собраны из src/shaders ===== */\n\n" + "\n".join(shader_chunks)

    scripts = []
    for rel in manifest["scripts"]:
        if rel == "@shaders":
            scripts.append(shaders)
        else:
            scripts.append(f"/* ===== {rel} ===== */\n{read(rel)}")
    if "@shaders" not in manifest["scripts"]:
        sys.exit('В списке scripts нет записи "@shaders"')

    styles = "".join(read(rel) for rel in manifest["styles"])

    page = read(manifest["template"])
    for mark, text in (("{{STYLE}}\n", styles), ("{{SCRIPT}}\n", "\n".join(scripts))):
        if page.count(mark) != 1:
            sys.exit(f'В шаблоне {manifest["template"]} метка {mark.strip()} должна стоять один раз, на своей строке')
        page = page.replace(mark, text)

    return (SRC / manifest["output"]).resolve(), page, manifest


def main():
    out, page, manifest = build()
    summary = (f'{len(manifest["scripts"]) - 1} скриптов, {len(manifest["shaders"])} шейдеров, '
               f'{len(page.encode("utf-8"))} байт')
    if "--check" in sys.argv[1:]:
        if out.is_file() and out.read_text(encoding="utf-8") == page:
            print(f"Совпадает: {out} ({summary})")
            return
        sys.exit(f"Не совпадает со сборкой: {out}")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(page, encoding="utf-8")
    print(f"Собрано: {out} ({summary})")


if __name__ == "__main__":
    main()
