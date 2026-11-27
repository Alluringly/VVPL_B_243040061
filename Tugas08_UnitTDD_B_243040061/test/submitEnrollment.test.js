import test from 'node:test';
import assert from 'node:assert/strict';
import { submitEnrollment } from '../src/submitEnrollment.js';
import { createFakes } from './fakes.js';

const KEY = 'abcdefghijklmnop'; // 16 karakter
const req = (over = {}) => ({
  studentId: 'MHS001',
  classId: 'KLS001',
  term: '2026-GANJIL',
  idempotencyKey: KEY,
  ...over,
});

// UT01 | Data awal: key baru, 1 kursi tersedia | Aksi: submit
// Hasil: {OK, enrollmentId} | Efek: 1 enrollment disimpan, 1 kursi diambil, hasil final dicatat
test('UT01 key baru + kursi ada -> OK, satu enrollment, satu kursi diambil, hasil dicatat', async () => {
  const f = createFakes({ seats: 1 });
  const res = await submitEnrollment(req(), f.ports);

  assert.equal(res.code, 'OK');
  assert.match(res.enrollmentId, /^ENR\d+$/);
  assert.equal(f.state.enrollments.length, 1);
  assert.equal(f.state.enrollments[0].enrollmentId, res.enrollmentId);
  assert.equal(f.state.seatsAvailable, 0);
  assert.equal(f.calls.save, 1);
  assert.equal(f.calls.tryReserve, 1);
  assert.equal(f.calls.complete, 1);
  assert.equal(f.calls.release, 0);
  const stored = f.ports.idempotency.find(JSON.stringify(['MHS001', '2026-GANJIL']), KEY);
  assert.deepEqual(stored.result, res);
  assert.ok(stored.fingerprint);
});

// UT02 | Data awal: submit pertama sukses (5 kursi) | Aksi: submit ulang key+payload sama
// Hasil: code & enrollmentId sama dengan yang pertama
// Efek: TIDAK ada enrollment kedua, TIDAK ada kursi diambil lagi, TIDAK ada complete kedua, TIDAK ada reserve kedua
test('UT02 replay key+payload sama -> hasil pertama, tanpa efek tambahan', async () => {
  const f = createFakes({ seats: 5 });
  const first = await submitEnrollment(req(), f.ports);
  const before = { seats: f.state.seatsAvailable, enrollments: f.state.enrollments.length, calls: { ...f.calls } };

  const second = await submitEnrollment(req(), f.ports);

  assert.deepEqual(second, first);
  assert.equal(second.enrollmentId, first.enrollmentId);
  assert.equal(f.state.enrollments.length, 1);
  assert.equal(f.state.seatsAvailable, before.seats);
  assert.equal(f.calls.save, before.calls.save);
  assert.equal(f.calls.tryReserve, before.calls.tryReserve);
  assert.equal(f.calls.reserve, before.calls.reserve);
  assert.equal(f.calls.complete, before.calls.complete);
});

// UT12 | Data awal: submit pertama sukses lalu kursi kini penuh (seat.seatsAvailable = 0)
// Aksi: replay | Hasil: tetap hasil pertama (OK), bukan CLASS_FULL | Efek: tidak ada pemanggilan tryReserve/save baru
test('UT12 replay tetap hasil pertama walau kursi kini penuh', async () => {
  const f = createFakes({ seats: 1 });
  const first = await submitEnrollment(req(), f.ports);
  assert.equal(f.state.seatsAvailable, 0); // kini penuh

  const second = await submitEnrollment(req(), f.ports);

  assert.deepEqual(second, first);
  assert.equal(f.state.enrollments.length, 1);
  assert.equal(f.calls.tryReserve, 1);
  assert.equal(f.calls.save, 1);
});

// UT03 | Data awal: submit pertama sukses (kelas KLS001, 5 kursi) | Aksi: key sama, classId KLS002
// Hasil: {IDEMPOTENCY_CONFLICT} tanpa enrollmentId
// Efek: hasil pertama tetap utuh; tidak ada enrollment baru, kursi tidak berubah, tidak ada reserve/save/complete tambahan
test('UT03 key sama + classId berbeda -> IDEMPOTENCY_CONFLICT, hasil pertama tidak berubah', async () => {
  const f = createFakes({ seats: 5 });
  const first = await submitEnrollment(req(), f.ports);
  const seatsBefore = f.state.seatsAvailable;
  const callsBefore = { ...f.calls };

  const second = await submitEnrollment(req({ classId: 'KLS002' }), f.ports);

  assert.equal(second.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(second.enrollmentId, undefined);
  assert.equal(f.state.enrollments.length, 1);
  assert.equal(f.state.seatsAvailable, seatsBefore);
  assert.equal(f.calls.save, callsBefore.save);
  assert.equal(f.calls.tryReserve, callsBefore.tryReserve);
  assert.equal(f.calls.complete, callsBefore.complete);
  const stored = f.ports.idempotency.find(JSON.stringify(['MHS001', '2026-GANJIL']), KEY);
  assert.deepEqual(stored.result, first);
  assert.equal(stored.fingerprint, JSON.stringify(['MHS001', 'KLS001', '2026-GANJIL']));
});

// UT04 | Data awal: kelas penuh (0 kursi) | Aksi: submit key baru
// Hasil: {CLASS_FULL} | Efek: tidak ada enrollment, kursi tetap 0 (tidak negatif), tidak ada hasil tersimpan (bukan sukses), tidak ada klaim tersisa
test('UT04 kelas penuh -> CLASS_FULL, tanpa enrollment, tanpa pengurangan kursi, bukan hasil sukses', async () => {
  const f = createFakes({ seats: 0 });
  const res = await submitEnrollment(req(), f.ports);

  assert.deepEqual(res, { code: 'CLASS_FULL' });
  assert.equal(f.state.enrollments.length, 0);
  assert.equal(f.calls.save, 0);
  assert.equal(f.state.seatsAvailable, 0);
  assert.equal(f.calls.complete, 0);
  assert.equal(f.ports.idempotency.find(JSON.stringify(['MHS001', '2026-GANJIL']), KEY), null);
  assert.equal(f.state.claims.size, 0);
});

// UT13 (tambahan, U8-R06) | Data awal: CLASS_FULL lalu kursi tersedia | Aksi: retry key sama
// Hasil: OK (kegagalan tidak disimpan sebagai hasil) | Efek: 1 enrollment, 1 kursi diambil
test('UT13 key dapat dicoba lagi setelah CLASS_FULL ketika kursi tersedia', async () => {
  const f = createFakes({ seats: 0 });
  const full = await submitEnrollment(req(), f.ports);
  assert.equal(full.code, 'CLASS_FULL');
  f.state.seatsAvailable = 1; // kursi dibuka (manipulasi fixture, bukan perilaku sasaran)

  const retry = await submitEnrollment(req(), f.ports);

  assert.equal(retry.code, 'OK');
  assert.equal(f.state.enrollments.length, 1);
  assert.equal(f.state.seatsAvailable, 0);
});

// UT05 | Data awal: 1 kursi, save diatur gagal (stub) | Aksi: submit key baru
// Hasil: {SAVE_FAILED} | Efek: release dipanggil TEPAT sekali dengan reservasi yang diambil, kursi pulih,
// tidak ada enrollment, klaim key dibersihkan (abort sekali, tidak ada complete, find -> null)
test('UT05 save gagal setelah reservasi -> SAVE_FAILED, kursi dilepas sekali, klaim dibersihkan', async () => {
  const f = createFakes({ seats: 1, failSaveTimes: 1 });
  const res = await submitEnrollment(req(), f.ports);

  assert.deepEqual(res, { code: 'SAVE_FAILED' });
  assert.equal(f.calls.tryReserve, 1);
  assert.equal(f.calls.release, 1);
  assert.equal(f.log.released[0].classId, 'KLS001');
  assert.equal(f.state.seatsAvailable, 1);
  assert.equal(f.state.activeReservations.size, 0);
  assert.equal(f.state.enrollments.length, 0);
  assert.equal(f.calls.abort, 1);
  assert.equal(f.calls.complete, 0);
  assert.equal(f.state.claims.size, 0);
  assert.equal(f.ports.idempotency.find(JSON.stringify(['MHS001', '2026-GANJIL']), KEY), null);
});

// UT06 | Data awal: UT05 baru terjadi (save gagal sekali) | Aksi: retry key+payload sama
// Hasil: OK | Efek: tepat 1 enrollment, kursi berkurang tepat 1 dari awal (tidak hilang, tidak ganda), release total 1
test('UT06 retry setelah save gagal berhasil tanpa kehilangan/menggandakan kursi', async () => {
  const f = createFakes({ seats: 1, failSaveTimes: 1 });
  const failed = await submitEnrollment(req(), f.ports);
  assert.equal(failed.code, 'SAVE_FAILED');

  const retry = await submitEnrollment(req(), f.ports);

  assert.equal(retry.code, 'OK');
  assert.equal(f.state.enrollments.length, 1);
  assert.equal(f.state.enrollments[0].enrollmentId, retry.enrollmentId);
  assert.equal(f.state.seatsAvailable, 0);
  assert.equal(f.state.activeReservations.size, 1);
  assert.equal(f.calls.release, 1);
  assert.equal(f.calls.complete, 1);
});

// ---- Batas panjang key (U8-R01): string nyata dengan panjang yang diperiksa eksplisit ----
const keyOf = (n) => 'k'.repeat(n);
const noMutation = (f) => {
  assert.equal(f.calls.reserve, 0);
  assert.equal(f.calls.tryReserve, 0);
  assert.equal(f.calls.save, 0);
  assert.equal(f.calls.complete, 0);
  assert.equal(f.calls.release, 0);
  assert.equal(f.calls.abort, 0);
  assert.equal(f.state.enrollments.length, 0);
  assert.equal(f.state.claims.size, 0);
  assert.equal(f.state.seatsAvailable, 1);
};

// UT07 | key 15 karakter | Hasil: INVALID_KEY | Efek: tidak ada pemanggilan port pengubah data
test('UT07 panjang key 15 ditolak INVALID_KEY tanpa mutasi', async () => {
  const key = keyOf(15);
  assert.equal(key.length, 15);
  const f = createFakes({ seats: 1 });
  const res = await submitEnrollment(req({ idempotencyKey: key }), f.ports);
  assert.deepEqual(res, { code: 'INVALID_KEY' });
  noMutation(f);
});

// UT08 | key 16 karakter (batas bawah, inklusif) | Hasil: OK | Efek: 1 enrollment, 1 kursi
test('UT08 panjang key 16 diterima', async () => {
  const key = keyOf(16);
  assert.equal(key.length, 16);
  const f = createFakes({ seats: 1 });
  const res = await submitEnrollment(req({ idempotencyKey: key }), f.ports);
  assert.equal(res.code, 'OK');
  assert.equal(f.state.enrollments.length, 1);
  assert.equal(f.state.seatsAvailable, 0);
});

// UT09 | key 64 karakter (batas atas, inklusif) | Hasil: OK | Efek: 1 enrollment, 1 kursi
test('UT09 panjang key 64 diterima', async () => {
  const key = keyOf(64);
  assert.equal(key.length, 64);
  const f = createFakes({ seats: 1 });
  const res = await submitEnrollment(req({ idempotencyKey: key }), f.ports);
  assert.equal(res.code, 'OK');
  assert.equal(f.state.enrollments.length, 1);
  assert.equal(f.state.seatsAvailable, 0);
});

// UT10 | key 65 karakter | Hasil: INVALID_KEY | Efek: tidak ada mutasi
test('UT10 panjang key 65 ditolak INVALID_KEY tanpa mutasi', async () => {
  const key = keyOf(65);
  assert.equal(key.length, 65);
  const f = createFakes({ seats: 1 });
  const res = await submitEnrollment(req({ idempotencyKey: key }), f.ports);
  assert.deepEqual(res, { code: 'INVALID_KEY' });
  noMutation(f);
});

// UT11 | Data awal: MHS001 sukses dengan KEY di term 2026-GANJIL | Aksi: KEY yang sama oleh MHS002, dan oleh MHS001 di term 2026-GENAP
// Hasil: masing-masing diproses terpisah (OK dengan enrollmentId baru, bukan replay) | Efek: 3 enrollment, 3 kursi diambil
test('UT11 key sama pada mahasiswa atau term berbeda tidak saling mengambil hasil', async () => {
  const f = createFakes({ seats: 5 });
  const a = await submitEnrollment(req(), f.ports);
  const otherStudent = await submitEnrollment(req({ studentId: 'MHS002' }), f.ports);
  const otherTerm = await submitEnrollment(req({ term: '2026-GENAP' }), f.ports);

  assert.equal(a.code, 'OK');
  assert.equal(otherStudent.code, 'OK');
  assert.equal(otherTerm.code, 'OK');
  const ids = new Set([a.enrollmentId, otherStudent.enrollmentId, otherTerm.enrollmentId]);
  assert.equal(ids.size, 3);
  assert.equal(f.state.enrollments.length, 3);
  assert.equal(f.state.seatsAvailable, 2);
});

// UT14 (tambahan, U8-R02) | Urutan properti objek berbeda, nilai sama | Hasil: dianggap payload sama -> replay, bukan conflict
test('UT14 urutan properti objek tidak memengaruhi kesamaan payload', async () => {
  const f = createFakes({ seats: 5 });
  const first = await submitEnrollment(
    { idempotencyKey: KEY, term: '2026-GANJIL', classId: 'KLS001', studentId: 'MHS001' }, f.ports);
  const second = await submitEnrollment(
    { studentId: 'MHS001', classId: 'KLS001', term: '2026-GANJIL', idempotencyKey: KEY }, f.ports);

  assert.deepEqual(second, first);
  assert.equal(f.state.enrollments.length, 1);
  assert.equal(f.state.seatsAvailable, 4);
});

// UT15 (tambahan, U8-R01) | key bukan string (angka 20 digit) | Hasil: INVALID_KEY tanpa mutasi
test('UT15 key bukan string ditolak INVALID_KEY tanpa mutasi', async () => {
  const f = createFakes({ seats: 1 });
  const res = await submitEnrollment(req({ idempotencyKey: 12345678901234567890 }), f.ports);
  assert.deepEqual(res, { code: 'INVALID_KEY' });
  noMutation(f);
});

// UT16 (tambahan, kontrak port reserve) | STUB: idempotency.reserve mengembalikan conflict (klaim sudah ada)
// Aksi: submit key baru menurut find | Hasil: IDEMPOTENCY_CONFLICT | Efek: kursi tidak diambil, tidak ada save/complete
test('UT16 reserve mengembalikan conflict -> IDEMPOTENCY_CONFLICT tanpa efek samping', async () => {
  const f = createFakes({ seats: 1 });
  f.ports.idempotency.reserve = () => ({ conflict: true }); // stub
  const res = await submitEnrollment(req(), f.ports);

  assert.deepEqual(res, { code: 'IDEMPOTENCY_CONFLICT' });
  assert.equal(f.calls.tryReserve, 0);
  assert.equal(f.calls.save, 0);
  assert.equal(f.calls.complete, 0);
  assert.equal(f.state.enrollments.length, 0);
  assert.equal(f.state.seatsAvailable, 1);
});
