#!/usr/bin/env bash
# Mutan tambahan (opsional) untuk menilai kekuatan suite. Semua dijalankan pada salinan sementara.
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
run_mutant() { # nama, pola, pengganti
  W="$(mktemp -d)"; cp -r "$ROOT/src" "$ROOT/test" "$ROOT/package.json" "$W/"
  F="$W/src/submitEnrollment.js"
  python3 - "$F" "$2" "$3" <<'PY'
import sys
p,a,b=sys.argv[1:4]; s=open(p).read()
assert a in s, "pola tidak ditemukan"; open(p,'w').write(s.replace(a,b,1))
PY
  [ $? -ne 0 ] && { echo "$1: SETUP ERROR"; return; }
  out=$(cd "$W" && node --test "test/**/*.test.js" 2>&1)
  if echo "$out" | grep -qE "SyntaxError|ERR_MODULE_NOT_FOUND"; then echo "$1: TIDAK VALID (galat sintaks/import)"; return; fi
  failed=$(echo "$out" | grep -E "^not ok" | grep -oE "UT[0-9]+" | tr '\n' ' ')
  [ -n "$failed" ] && echo "$1: TERDETEKSI oleh $failed" || echo "$1: LOLOS (suite lemah)"
  rm -rf "$W"
}
run_mutant "M2 hapus release saat save gagal"      "await ports.seat.release(reservation);" "/* mutan */"
run_mutant "M3 hapus abort saat save gagal"        "await ports.idempotency.abort(token);" "/* mutan */"
run_mutant "M4 hapus abort saat kelas penuh"       "await ports.idempotency.abort(claim.token);
    return { code: 'CLASS_FULL' };" "return { code: 'CLASS_FULL' };"
run_mutant "M5 batas bawah key 16 -> 17"           "KEY_MIN_LENGTH = 16" "KEY_MIN_LENGTH = 17"
run_mutant "M6 batas atas key 64 -> 65"            "KEY_MAX_LENGTH = 64" "KEY_MAX_LENGTH = 65"
run_mutant "M7 scope hanya studentId (tanpa term)" "JSON.stringify([studentId, term])" "JSON.stringify([studentId])"
run_mutant "M8 replay tidak mengembalikan hasil pertama" "return replayOf(existing);" "return { code: 'OK', enrollmentId: 'ENR999' };"
run_mutant "M9 complete tidak dipanggil"           "await ports.idempotency.complete(claim.token, result);" "/* mutan */"
