import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCameraFlight,
  MAX_CAMERA_FLIGHT_MS,
  resolveWorldPlace,
  shouldAnimateCameraFlight,
  WORLD_PLACES,
} from './worldMap.ts';

test('registers all 8 canonical MeghJhanpi places with unique ids and coordinates', () => {
  assert.equal(WORLD_PLACES.length, 8);
  const ids = new Set(WORLD_PLACES.map((p) => p.id));
  assert.equal(ids.size, 8);
  assert.deepEqual(Array.from(ids), [
    'dashboard',
    'files',
    'seasons',
    'map',
    'kantha',
    'storage',
    'notes',
    'trash',
  ]);
  for (const place of WORLD_PLACES) {
    assert.ok(place.x >= 0 && place.x <= 100);
    assert.ok(place.y >= 0 && place.y <= 100);
    assert.ok(place.labelBn.length > 0);
  }
});

test('maps sub-sections cleanly back to their parent world place', () => {
  assert.equal(resolveWorldPlace('folders'), 'files');
  assert.equal(resolveWorldPlace('recent'), 'files');
  assert.equal(resolveWorldPlace('favourites'), 'files');
  assert.equal(resolveWorldPlace('storage-pools'), 'storage');
  assert.equal(resolveWorldPlace('kantha'), 'kantha');
  assert.equal(resolveWorldPlace('notes'), 'notes');
  assert.equal(resolveWorldPlace('trash'), 'trash');
});

test('computes directional camera flights strictly under 900 ms for every distinct pair', () => {
  for (const from of WORLD_PLACES) {
    assert.equal(computeCameraFlight(from.id, from.id), null);
    for (const to of WORLD_PLACES) {
      if (from.id === to.id) continue;
      const spec = computeCameraFlight(from.id, to.id);
      assert.ok(spec, `Expected flight spec for ${from.id} -> ${to.id}`);
      assert.ok(spec.durationMs < 900, `Flight ${from.id} -> ${to.id} exceeded 900ms: ${spec.durationMs}`);
      assert.ok(spec.durationMs <= MAX_CAMERA_FLIGHT_MS);
      assert.ok(spec.distance > 0);
    }
  }
});

test('skips camera flight in quick mode, calm mode, reduced motion, or within same place', () => {
  assert.equal(
    shouldAnimateCameraFlight({
      fromSection: 'dashboard',
      toSection: 'kantha',
      quickMode: false,
      calmMode: false,
      reducedMotion: false,
    }),
    true
  );
  assert.equal(
    shouldAnimateCameraFlight({
      fromSection: 'dashboard',
      toSection: 'kantha',
      quickMode: true,
      calmMode: false,
      reducedMotion: false,
    }),
    false
  );
  assert.equal(
    shouldAnimateCameraFlight({
      fromSection: 'dashboard',
      toSection: 'kantha',
      quickMode: false,
      calmMode: true,
      reducedMotion: false,
    }),
    false
  );
  assert.equal(
    shouldAnimateCameraFlight({
      fromSection: 'dashboard',
      toSection: 'kantha',
      quickMode: false,
      calmMode: false,
      reducedMotion: true,
    }),
    false
  );
  assert.equal(
    shouldAnimateCameraFlight({
      fromSection: 'files',
      toSection: 'folders',
      quickMode: false,
      calmMode: false,
      reducedMotion: false,
    }),
    false
  );
  assert.equal(
    shouldAnimateCameraFlight({
      fromSection: 'dashboard',
      toSection: 'settings',
      quickMode: false,
      calmMode: false,
      reducedMotion: false,
    }),
    false
  );
});
