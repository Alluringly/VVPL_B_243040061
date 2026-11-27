# Tugas 08 – Pengujian Unit dan TDD: `submitEnrollment` (Portal KRS, Paket Kasus U8 v1.0)

| | |
|---|---|
| Nama | Rizki Anugerah |
| NPM | 243040061 |
| Kelas | B|
| Mata kuliah | IF21W0504 – Verifikasi dan Validasi Perangkat Lunak |
| Versi paket kasus | U8 v1.0 (latihan, bukan kebijakan akademik resmi) |

## Kebutuhan runtime
- Node.js ≥ 20 (dikembangkan dan dijalankan dengan **v22.23.5**), ESM (`"type": "module"`)
- Test runner: **`node:test`** bawaan Node. **Tidak ada dependensi eksternal**, jadi tidak ada lockfile dan tidak perlu `npm install`.
- Git ≥ 2.x (riwayat red–green–refactor ada di `git log`; jangan di-squash/rebase).

## Instalasi
```bash
# tidak ada dependensi; cukup pastikan Node tersedia
node --version
```

## Menjalankan test
```bash
npm test                                   # seluruh suite (17 test)
npm run test:one --name="^UT03 "           # satu test (cocokkan nama, mis. UT03)
node --test --test-name-pattern="^UT05 " "test/**/*.test.js"   # perintah setara tanpa npm
npm run test:each                          # tiap test dijalankan sendirian
```
Catatan: `--test-randomize` **tidak didukung** pada Node 22.23.5. Ketidakbergantungan urutan dibuktikan dengan
`npm run test:each` dan fixture baru per test (lihat "Isolasi" di bawah).

## Mutation
```bash
npm run mutation                 # mutasi utama: hapus pemeriksaan fingerprint (dijalankan pada SALINAN .tmp-mutation/)
bash scripts/mutation-extra.sh   # 8 mutan tambahan (opsional)
```
Kode di `src/` tidak pernah diubah oleh skrip; setelah mutation, `npm test` tetap hijau.

## Struktur
```
src/submitEnrollment.js     implementasi
test/fakes.js               test doubles dalam memori (fake/stub/spy) untuk semua port
test/submitEnrollment.test.js   UT01–UT16 (komentar tiap test: data awal, aksi, hasil, efek samping)
test/baseline.test.js       baseline test
scripts/                    mutation-fingerprint.sh, mutation-extra.sh, run-each.sh
evidence/                   log teks hasil aktual tiap fase (red/green/refactor, run bersih, mutation)
docs/                       laporan
```

## Batas unit dan test doubles
Unit = fungsi `submitEnrollment(request, ports)`. Semua port diganti double dalam memori:
- **Fake**: `idempotency` (store klaim/hasil), `seat` (inventori kursi + pelacakan reservasi aktif), `enrollment` (store).
- **Stub**: `seats: 0` memaksa kelas penuh; `failSaveTimes` memaksa `save` melempar galat; `reserve` diganti stub pada UT16.
- **Spy**: objek `calls` menghitung pemanggilan setiap port; `log.released`/`log.aborted` menyimpan argumen.

Tidak ada jaringan, basis data nyata, waktu nyata, atau acak. Test tidak mengacu pada fungsi privat.

## Isolasi
Setiap test memanggil `createFakes()` sendiri → state baru; tidak ada variabel global yang berubah antar test.
Hanya ada satu modul bersama (`fakes.js`) yang hanya berisi fabrik fungsi.

## Batas pembuktian (U8-R08)
Pemanggilan berurutan. **Atomisitas transaksi dan race condition pada storage tidak dibuktikan** oleh unit test ini;
permintaan paralel, integrasi, UI, pembayaran, dan persetujuan PA di luar ruang lingkup.

## Penggunaan AI
Lihat bagian "Pernyataan penggunaan AI" pada laporan di `docs/`. Tidak ada starter dari dosen; modul minimum dibuat sendiri (commit baseline).
