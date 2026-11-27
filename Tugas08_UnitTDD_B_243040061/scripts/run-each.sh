#!/usr/bin/env bash
# Menjalankan setiap test SENDIRIAN (bukti test tidak bergantung urutan/test lain).
# Catatan: Node ikut menghitung entri file di "# pass"; karena itu yang dicetak adalah baris hasil test bernama.
cd "$(dirname "$0")/.." || exit 1
fail=0
for id in $(grep -ohE "^test\('(UT[0-9]+|BASELINE)" test/*.test.js | grep -oE "UT[0-9]+|BASELINE"); do
  out=$(node --test --test-reporter=tap --test-name-pattern="^$id " "test/**/*.test.js" 2>&1)
  line=$(echo "$out" | grep -E "^(not )?ok [0-9]+ - $id " | cut -c1-70)
  echo "[sendiri] $line"
  echo "$line" | grep -q "^ok" || fail=1
done
exit $fail
