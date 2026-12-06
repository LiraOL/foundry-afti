"""Comprueba la licencia en la página de cada sonido y descarga la vista previa HQ (ogg)."""
import re, sys, json, time, html, urllib.request, urllib.error, pathlib
OUT = pathlib.Path(sys.argv[1])
IDS = sys.argv[2:]
OUT.mkdir(parents=True, exist_ok=True)
def get(url, binary=False):
    for i in range(5):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            r = urllib.request.urlopen(req, timeout=60)
            data = r.read()
            return (data if binary else data.decode("utf-8", "replace")), r.geturl()
        except urllib.error.HTTPError as e:
            if e.code != 429: raise
            time.sleep(15 * (i + 1))
    raise RuntimeError("429")
meta_path = OUT / "meta.json"
meta = json.loads(meta_path.read_text("utf-8")) if meta_path.exists() else {}
for sid in IDS:
    if sid in meta and (OUT / f"{sid}.ogg").exists():
        print("ya", sid); continue
    time.sleep(5)
    page, url = get(f"https://freesound.org/s/{sid}/")
    lic = re.findall(r'href="(https?://creativecommons\.org/[^"]+)"', page)
    title = html.unescape((re.search(r'data-title="([^"]*)"', page) or [None, "?"])[1])
    user = (re.search(r'data-username="([^"]*)"', page) or [None, "?"])[1]
    ogg = (re.search(r'data-ogg="([^"]*)"', page) or [None, ""])[1].replace("-lq.", "-hq.")
    cc0 = any("publicdomain/zero" in l for l in lic)
    meta[sid] = {"title": title, "user": user, "url": url, "license": sorted(set(lic)), "cc0": cc0}
    print(sid, "CC0" if cc0 else f"NO-CC0 {lic}", user, "|", title)
    if cc0 and ogg:
        time.sleep(2)
        data, _ = get(ogg, binary=True)
        (OUT / f"{sid}.ogg").write_bytes(data)
        meta[sid]["bytes"] = len(data)
    meta_path.write_text(json.dumps(meta, indent=1, ensure_ascii=False), "utf-8")
