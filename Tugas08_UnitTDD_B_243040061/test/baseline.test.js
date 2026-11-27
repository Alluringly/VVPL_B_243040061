import test from 'node:test';
import assert from 'node:assert/strict';
import { createFakes } from './fakes.js';

test('BASELINE fake seat: tryReserve mengurangi kursi, release mengembalikan', () => {
  const f = createFakes({ seats: 2 });
  const r = f.ports.seat.tryReserve('KLS001');
  assert.equal(f.state.seatsAvailable, 1);
  f.ports.seat.release(r.reservation);
  assert.equal(f.state.seatsAvailable, 2);
});
