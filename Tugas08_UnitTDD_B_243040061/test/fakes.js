// Test doubles dalam memori untuk semua port submitEnrollment.
// - FAKE : idempotency store, seat inventory, enrollment store (menyimpan state nyata di memori)
// - STUB : opsi seats=0 (kelas penuh) dan failSaveTimes (save melempar galat simulasi)
// - SPY  : objek `calls` menghitung pemanggilan tiap port
// Setiap pemanggilan createFakes() menghasilkan state baru -> fixture bersih per test.
export function createFakes({ seats = 1, failSaveTimes = 0 } = {}) {
  const state = {
    seatsAvailable: seats,
    activeReservations: new Set(),
    enrollments: [],
    claims: new Map(), // key -> { status, fingerprint, result }
    saveFailuresLeft: failSaveTimes,
    nextEnrollment: 1,
    nextReservation: 1,
    nextToken: 1,
  };
  const calls = { find: 0, reserve: 0, complete: 0, abort: 0, tryReserve: 0, save: 0, release: 0 };
  const log = { released: [], aborted: [] };

  const ports = {
    idempotency: {
      find(scope, key) {
        calls.find++;
        const c = state.claims.get(`${scope}#${key}`);
        return c && c.status === 'done' ? { fingerprint: c.fingerprint, result: { ...c.result } } : null;
      },
      reserve(scope, key, fingerprint) {
        calls.reserve++;
        const k = `${scope}#${key}`;
        if (state.claims.has(k)) return { conflict: true };
        state.claims.set(k, { status: 'pending', fingerprint, result: null });
        return { token: { id: state.nextToken++, k } };
      },
      complete(token, result) {
        calls.complete++;
        const c = token && state.claims.get(token.k);
        if (c) { c.status = 'done'; c.result = { ...result }; }
      },
      abort(token) {
        calls.abort++;
        log.aborted.push(token);
        if (token) state.claims.delete(token.k);
      },
    },
    seat: {
      tryReserve(classId) {
        calls.tryReserve++;
        if (state.seatsAvailable <= 0) return { full: true };
        state.seatsAvailable--;
        const reservation = { id: state.nextReservation++, classId };
        state.activeReservations.add(reservation.id);
        return { reservation };
      },
      release(reservation) {
        calls.release++;
        log.released.push(reservation);
        if (!reservation || !state.activeReservations.delete(reservation.id)) {
          throw new Error('release pada reservasi yang tidak aktif');
        }
        state.seatsAvailable++;
      },
    },
    enrollment: {
      save(record) {
        calls.save++;
        if (state.saveFailuresLeft > 0) {
          state.saveFailuresLeft--;
          throw new Error('SIMULATED_SAVE_ERROR');
        }
        const saved = { ...record, enrollmentId: `ENR${String(state.nextEnrollment++).padStart(3, '0')}` };
        state.enrollments.push(saved);
        return saved;
      },
    },
  };
  return { ports, state, calls, log };
}
