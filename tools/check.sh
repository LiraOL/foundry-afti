#!/bin/sh
# Comprueba la sintaxis de todos los .js (como módulos ES) y que los JSON sean válidos.
# NODE: cualquier node >= 16. Por defecto usa el que encuentre en el PATH.
NODE="${NODE:-node}"
TMP="${TMPDIR:-/tmp}/afti-check"; mkdir -p "$TMP"
fail=0
for f in $(find packages -name "*.js"); do
  cp "$f" "$TMP/check.mjs"
  out=$("$NODE" --check "$TMP/check.mjs" 2>&1) || { echo "ERROR $f"; echo "$out" | grep -v "^    at " | head -6; fail=1; }
done
for f in $(find packages -name "*.json") catalog.json; do
  python -I -c "import json,sys; json.load(open(sys.argv[1],encoding='utf-8'))" "$f" 2>/dev/null || { echo "JSON inválido: $f"; fail=1; }
done
# Una clave de idioma no puede ser también el prefijo de otra («X» y «X.y»): Foundry no cargaría el archivo.
for f in $(find packages -path "*/lang/*.json"); do
  python -I -c "
import json,sys
k=set(json.load(open(sys.argv[1],encoding='utf-8')))
bad=sorted({'.'.join(x.split('.')[:i]) for x in k for i in range(1,x.count('.')+1)} & k)
sys.exit(print('Claves que chocan en', sys.argv[1], bad) or 1 if bad else 0)" "$f" || fail=1
done
[ $fail = 0 ] && echo "Todo correcto"
