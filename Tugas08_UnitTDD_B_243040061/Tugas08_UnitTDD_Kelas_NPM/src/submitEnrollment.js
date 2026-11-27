// submitEnrollment - paket kasus U8 v1.0 (latihan, bukan kebijakan akademik resmi).
// Pemanggilan diasumsikan berurutan (U8-R08): atomisitas dan race condition storage
// tidak dibuktikan oleh unit test ini.

const KEY_MIN_LENGTH = 16;
const KEY_MAX_LENGTH = 64;

const isValidKey = (key) =>
  typeof key === 'string' && key.length >= KEY_MIN_LENGTH && key.length <= KEY_MAX_LENGTH;

// Scope key = mahasiswa + term. Fingerprint = studentId, classId, term (deterministik,
// dibangun dari field bernama sehingga urutan properti objek input tidak berpengaruh).
const scopeOf = ({ studentId, term }) => JSON.stringify([studentId, term]);
const fingerprintOf = ({ studentId, classId, term }) => JSON.stringify([studentId, classId, term]);

// Replay: kembalikan salinan hasil pertama agar pemanggil tidak dapat mengubah hasil tersimpan.
const replayOf = (existing) => ({ ...existing.result });

async function rollbackAfterSaveFailure(ports, reservation, token) {
  await ports.seat.release(reservation);
  await ports.idempotency.abort(token);
  return { code: 'SAVE_FAILED' };
}

export async function submitEnrollment(request, ports) {
  const { studentId, classId, term, idempotencyKey } = request;
  if (!isValidKey(idempotencyKey)) {
    return { code: 'INVALID_KEY' };
  }
  const scope = scopeOf(request);
  const fingerprint = fingerprintOf(request);

  const existing = await ports.idempotency.find(scope, idempotencyKey);
  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      return { code: 'IDEMPOTENCY_CONFLICT' };
    }
    return replayOf(existing);
  }

  const claim = await ports.idempotency.reserve(scope, idempotencyKey, fingerprint);
  if (claim.conflict) {
    return { code: 'IDEMPOTENCY_CONFLICT' };
  }

  const attempt = await ports.seat.tryReserve(classId);
  if (attempt.full) {
    await ports.idempotency.abort(claim.token);
    return { code: 'CLASS_FULL' };
  }

  let saved;
  try {
    saved = await ports.enrollment.save({ studentId, classId, term });
  } catch {
    return rollbackAfterSaveFailure(ports, attempt.reservation, claim.token);
  }

  const result = { code: 'OK', enrollmentId: saved.enrollmentId };
  await ports.idempotency.complete(claim.token, result);
  return { ...result };
}
