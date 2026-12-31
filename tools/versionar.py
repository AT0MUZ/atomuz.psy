"""
Versiona os arquivos do site para o navegador nunca usar cópias antigas.

Por que existe: o Safari (e o GitHub Pages, que guarda arquivos por ~10 min)
pode continuar usando versões antigas dos módulos JavaScript mesmo depois de
recarregar a página. Este script coloca no endereço de cada arquivo um
"carimbo" calculado a partir do conteúdo (ex.: atom-system.js?v=3f9a1c2b).
Arquivo alterado = carimbo novo = o navegador é obrigado a baixar de novo.

O que ele atualiza no index.html:
  - <link rel="stylesheet" href="css/style.css?v=...">
  - <script type="module" src="js/script.js?v=...">
  - <link rel="modulepreload" href="js/...?v=...">
  - o importmap: cada módulo local ganha uma entrada com o carimbo, assim os
    imports entre módulos (ex.: './modules/atom-system.js') também são
    redirecionados para a versão carimbada.

O que ele atualiza no vercel.json:
  - os códigos 'sha256-...' da Content-Security-Policy (CSP). O navegador só
    executa um script escrito dentro do index.html se o código dele estiver
    nessa lista. O importmap muda a cada carimbo novo, então os códigos
    precisam ser recalculados junto. O resto da política não é alterado.

Uso (rodar sempre antes de salvar/publicar uma alteração):
  python3 tools/versionar.py
"""
import base64
import hashlib
from html.parser import HTMLParser
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"
VERCEL = ROOT / "vercel.json"

# Bibliotecas externas (mantidas como estão no importmap)
LIBS = {
    "three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js",
    "gsap": "https://cdn.jsdelivr.net/npm/gsap@3.12.5/+esm",
}


def stamp(path: pathlib.Path) -> str:
    return hashlib.sha1(path.read_bytes()).hexdigest()[:8]


class InlineScripts(HTMLParser):
    """Separa os scripts embutidos que a CSP controla (ignora src= e JSON-LD)."""

    # tipos que o navegador executa; "" = <script> sem type
    EXECUTABLE = {"", "module", "text/javascript", "application/javascript"}

    def __init__(self) -> None:
        super().__init__()
        self.found: list[tuple[str, str]] = []  # (tipo, conteúdo)
        self._type: str | None = None  # None = fora de um script que interessa
        self._text = ""

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        kind = (attrs.get("type") or "").strip().lower()
        if tag == "script" and "src" not in attrs and (kind == "importmap" or kind in self.EXECUTABLE):
            self._type, self._text = kind, ""

    def handle_data(self, data):
        if self._type is not None:
            self._text += data

    def handle_endtag(self, tag):
        if tag == "script" and self._type is not None:
            self.found.append((self._type, self._text))
            self._type = None


def inline_hashes(page: bytes) -> list[str]:
    """Códigos 'sha256-...' dos scripts embutidos, na ordem da página."""
    # o navegador troca CRLF por LF antes de calcular o código; aqui também
    parser = InlineScripts()
    parser.feed(page.decode("utf-8").replace("\r\n", "\n"))
    parser.close()
    kinds = [kind for kind, _ in parser.found]
    if "importmap" not in kinds:
        sys.exit("ERRO: não encontrei o <script type=\"importmap\"> no index.html. Nada foi alterado.")
    if all(kind == "importmap" for kind in kinds):
        sys.exit("ERRO: não encontrei os scripts embutidos (tema e navbar) no index.html. Nada foi alterado.")
    digests = [hashlib.sha256(text.encode("utf-8")).digest() for _, text in parser.found]
    return [f"'sha256-{base64.b64encode(d).decode()}'" for d in digests]


def updated_vercel(hashes: list[str]) -> str:
    """Texto do vercel.json com os códigos novos no script-src da CSP."""
    if not VERCEL.is_file():
        sys.exit("ERRO: não encontrei o vercel.json na raiz do projeto. Nada foi alterado.")
    text = VERCEL.read_text(encoding="utf-8")
    try:
        policies = [
            header["value"]
            for route in json.loads(text)["headers"]
            for header in route["headers"]
            if header["key"].lower() == "content-security-policy"
        ]
    except (ValueError, KeyError, TypeError) as error:
        sys.exit(f"ERRO: o vercel.json está inválido ({error!r}). Nada foi alterado.")
    if not policies:
        sys.exit("ERRO: o vercel.json não tem o cabeçalho Content-Security-Policy. Nada foi alterado.")

    for old in policies:
        clean = re.sub(r" 'sha256-[^']*'", "", old)
        new, n = re.subn(r"(?<![\w-])script-src(?![\w-])[^;]*", lambda m: " ".join([m.group(0), *hashes]), clean, count=1)
        if not n:
            sys.exit("ERRO: a CSP do vercel.json não tem script-src. Nada foi alterado.")
        # troca só o valor da política, para manter a formatação do arquivo
        if json.dumps(old) not in text:
            sys.exit("ERRO: não consegui localizar a CSP no texto do vercel.json. Nada foi alterado.")
        text = text.replace(json.dumps(old), json.dumps(new))
    return text


def main() -> None:
    html = INDEX.read_text(encoding="utf-8")
    modules = sorted(p.relative_to(ROOT).as_posix() for p in (ROOT / "js").rglob("*.js"))
    stamps = {m: stamp(ROOT / m) for m in modules}

    # 1. Folha de estilos
    css = "css/style.css"
    html, n_css = re.subn(r'href="css/style\.css(\?v=[0-9a-f]*)?"', f'href="{css}?v={stamp(ROOT / css)}"', html)

    # 2. Ponto de entrada e pré-carregamentos dos módulos
    def versioned(match: re.Match) -> str:
        attr, path = match.group(1), match.group(2)
        return f'{attr}="{path}?v={stamps[path]}"' if path in stamps else match.group(0)

    html, n_js = re.subn(r'(src|href)="(js/[^"?]+\.js)(?:\?v=[0-9a-f]*)?"', versioned, html)

    # 3. Importmap: bibliotecas + cada módulo local apontando para a versão carimbada
    imports = dict(LIBS)
    for m in modules:
        imports[f"./{m}"] = f"./{m}?v={stamps[m]}"
    block = json.dumps({"imports": imports}, indent=2).replace("\n", "\n    ")
    html, n_map = re.subn(
        r'(<script type="importmap">\s*)\{.*?\}(\s*</script>)',
        lambda m: f"{m.group(1)}{block}{m.group(2)}",
        html,
        count=1,
        flags=re.S,
    )

    # 4. Códigos dos scripts embutidos na CSP. Tudo é conferido antes de gravar:
    #    se algo faltar, o script para sem deixar um arquivo novo e outro velho.
    page = html.encode("utf-8")
    hashes = inline_hashes(page)
    vercel = updated_vercel(hashes)

    INDEX.write_bytes(page)
    VERCEL.write_text(vercel, encoding="utf-8")
    print(f"Versionado: {n_css} folha de estilos, {n_js} referências JS, importmap com {len(modules)} módulos ({n_map} bloco).")
    print(f"CSP: {len(hashes)} scripts embutidos liberados no vercel.json.")


if __name__ == "__main__":
    main()
