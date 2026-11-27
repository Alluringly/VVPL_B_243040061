#!/usr/bin/env bash
# Mutation: hapus pemeriksaan fingerprint untuk key yang sudah dipakai.
# Dijalankan pada SALINAN sementara; kode asli di src/ tidak diubah.
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="$ROOT/.tmp-mutation"
rm -rf "$WORK"; mkdir -p "$WORK"
cp -r "$ROOT/src" "$ROOT/test" "$ROOT/package.json" "$WORK/"

TARGET="$WORK/src/submitEnrollment.js"
if ! grep -q "if (existing.fingerprint !== fingerprint) {" "$TARGET"; then
  echo "SETUP ERROR: baris target mutation tidak ditemukan"; exit 2
fi
sed -i 's/if (existing.fingerprint !== fingerprint) {/if (false) { \/\/ MUTANT: pemeriksaan fingerprint dihapus/' "$TARGET"
echo "== Diff mutation (asli -> mutan) =="
diff "$ROOT/src/submitEnrollment.js" "$TARGET"

echo; echo "== Menjalankan test konflik payload (UT03) pada mutan =="
(cd "$WORK" && node --test --test-reporter=tap --test-name-pattern="^UT03 " "test/**/*.test.js" 2>&1 | grep -v '^    at ') | tee "$WORK/ut03.log"
echo; echo "== Menjalankan seluruh suite pada mutan =="
(cd "$WORK" && node --test --test-reporter=tap "test/**/*.test.js" 2>&1 | grep -v '^    at ') | tee "$WORK/all.log"

if grep -qE "SyntaxError|ERR_MODULE_NOT_FOUND|Cannot find module" "$WORK"/*.log; then
  echo "HASIL: TIDAK VALID - galat sintaks/import/setup, bukan mutation yang terdeteksi"; exit 3
fi
if grep -q "^not ok .*UT03" "$WORK/ut03.log" && grep -q "ERR_ASSERTION" "$WORK/ut03.log"; then
  echo "HASIL: MUTANT TERDETEKSI (UT03 gagal oleh assertion perilaku)"
else
  echo "HASIL: MUTANT LOLOS - suite lemah"
fi
