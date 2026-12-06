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
[ $fail = 0 ] && echo "Todo correcto"
