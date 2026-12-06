"""Herramienta de Afti Tools.

Uso:
  python tools/build.py manifests   # regenera module.json de cada paquete y catalog.json
  python tools/build.py zip         # crea dist/<id>.zip y dist/<id>.json (manifiesto) por módulo
  python tools/build.py install     # copia los paquetes a la carpeta de módulos de Foundry
  python tools/build.py all         # las tres cosas
"""
import json, os, shutil, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from modules_meta import MODULES, REPO, AUTHOR, VERSION, FOUNDRY_MIN, FOUNDRY_VERIFIED, DND5E  # noqa: E402

PKG = ROOT / "packages"
DIST = ROOT / "dist"
FOUNDRY_MODULES = Path(os.environ.get("LOCALAPPDATA", "")) / "FoundryVTT" / "Data" / "modules"


def dep(mid):
    """Dependencia con su manifiesto, para que Foundry la instale si falta."""
    return {"id": mid, "type": "module", "manifest": f"{REPO}/releases/latest/download/{mid}.json"}


def module_json(m):
    mid = m["id"]
    version = m.get("version", VERSION)
    data = {
        "id": mid,
        "title": f"Afti Tools · {m['name']}" if mid != "afti-gallery" else "Afti Tools",
        "description": m["description"],
        "version": version,
        "compatibility": {"minimum": FOUNDRY_MIN, "verified": FOUNDRY_VERIFIED},
        "authors": [{"name": AUTHOR}],
        "esmodules": ["scripts/main.js"],
        "styles": [f"styles/{mid}.css"],
        "languages": [
            {"lang": "es", "name": "Español", "path": "lang/es.json"},
            {"lang": "en", "name": "English", "path": "lang/en.json"},
        ],
        "relationships": {
            "requires": [dep(r) for r in (["afti-core"] if mid != "afti-core" else []) + m["requires"]],
        },
        "url": REPO,
        # Cada versión publica los 18 módulos en una misma release «v<VERSION>».
        "manifest": f"{REPO}/releases/latest/download/{mid}.json",
        "download": f"{REPO}/releases/download/v{VERSION}/{mid}.zip",
        "flags": {"afti": {"key": m["key"], "category": m["category"], "code": m["code"]}},
    }
    if m.get("dnd5e"):
        data["relationships"]["systems"] = [DND5E]
    recommends = m.get("recommends")
    if recommends == "all":
        recommends = [x["id"] for x in MODULES if x["id"] not in (mid, "afti-core")]
    optional = [dep(r) for r in recommends or []] + [{"type": "module", **x} for x in m.get("external", [])]
    if optional:
        data["relationships"]["recommends"] = optional
    if m.get("socket"):
        data["socket"] = True
    if m.get("documentTypes"):
        data["documentTypes"] = m["documentTypes"]
    return data


def write_manifests():
    catalog = {"modules": []}
    for m in MODULES:
        d = PKG / m["id"]
        d.mkdir(parents=True, exist_ok=True)
        mj = module_json(m)
        (d / "module.json").write_text(json.dumps(mj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        catalog["modules"].append({
            "id": m["id"], "name": m["name"] if m["id"] != "afti-gallery" else "Afti Tools",
            "category": m["category"], "description": m["description"],
            "image": f"modules/afti-gallery/assets/{m['key']}.webp",
            "version": mj["version"], "status": m.get("status", "released"),
            "manifest": mj["manifest"],
            "requires": [r["id"] for r in mj["relationships"]["requires"]] + (["dnd5e"] if m.get("dnd5e") else []),
        })
    text = json.dumps(catalog, ensure_ascii=False, indent=2) + "\n"
    (ROOT / "catalog.json").write_text(text, encoding="utf-8")
    (PKG / "afti-gallery" / "catalog.json").write_text(text, encoding="utf-8")
    print(f"module.json y catalog.json escritos para {len(MODULES)} módulos")


def make_zips():
    DIST.mkdir(exist_ok=True)
    for m in MODULES:
        src = PKG / m["id"]
        zpath = DIST / f"{m['id']}.zip"
        with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
            for f in sorted(src.rglob("*")):
                if f.is_file():
                    z.write(f, f.relative_to(src).as_posix())   # module.json en la raíz del zip
        shutil.copy(src / "module.json", DIST / f"{m['id']}.json")
    print(f"zips en {DIST}")


def install(only=None):
    if not FOUNDRY_MODULES.exists():
        sys.exit(f"No encuentro {FOUNDRY_MODULES}")
    for m in MODULES:
        if only and m["id"] not in only and m["key"] not in only:
            continue
        dst = FOUNDRY_MODULES / m["id"]
        if dst.exists():
            shutil.rmtree(dst)
        shutil.copytree(PKG / m["id"], dst)
    print(f"Instalados en {FOUNDRY_MODULES}: {', '.join(only) if only else 'todos'}")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "all"
    if cmd in ("manifests", "all"):
        write_manifests()
    if cmd in ("zip", "all"):
        make_zips()
    if cmd in ("install", "all"):
        install(sys.argv[2:] or None)
