import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTargetCamera,
  DEFAULT_OPENFREEMAP_STYLE,
  getMarkerBadgeStyle,
  OPENFREEMAP_STYLES,
  resolveMapProvider,
  resolveOpenFreeMapStyleUrl,
  roundCoord5,
  toLngLat,
} from './mapConfig';

test('resolveMapProvider defaults to openfreemap and supports explicit vector fallback', () => {
  assert.equal(resolveMapProvider(undefined), 'openfreemap');
  assert.equal(resolveMapProvider(''), 'openfreemap');
  assert.equal(resolveMapProvider('openfreemap'), 'openfreemap');
  assert.equal(resolveMapProvider('vector'), 'vector');
  assert.equal(resolveMapProvider('offline'), 'vector');
});

test('resolveOpenFreeMapStyleUrl resolves presets, custom URLs, and safe default', () => {
  assert.equal(resolveOpenFreeMapStyleUrl(), DEFAULT_OPENFREEMAP_STYLE);
  assert.equal(resolveOpenFreeMapStyleUrl('bright'), OPENFREEMAP_STYLES.bright);
  assert.equal(resolveOpenFreeMapStyleUrl('positron'), OPENFREEMAP_STYLES.positron);
  assert.equal(
    resolveOpenFreeMapStyleUrl('https://tiles.openfreemap.org/styles/liberty'),
    'https://tiles.openfreemap.org/styles/liberty'
  );
  assert.equal(resolveOpenFreeMapStyleUrl('invalid-style'), DEFAULT_OPENFREEMAP_STYLE);
});

test('toLngLat and roundCoord5 preserve MapLibre [lng, lat] order and 5-decimal precision', () => {
  assert.deepEqual(toLngLat({ lat: 12.9716, lng: 77.5946 }), [77.5946, 12.9716]);
  assert.equal(roundCoord5(19.07609123), 19.07609);
});

test('computeTargetCamera calculates MapLibre center and zoom when focusing or picking', () => {
  assert.equal(computeTargetCamera({}), null);

  const focused = computeTargetCamera({
    focusCoords: { lat: 28.6139, lng: 77.209 },
    currentZoom: 4.4,
  });
  assert.deepEqual(focused, { center: [77.209, 28.6139], zoom: 11 });

  const picked = computeTargetCamera({
    pickerMode: true,
    pickedCoords: { lat: 19.076, lng: 72.8777 },
    currentZoom: 6,
  });
  assert.deepEqual(picked, { center: [72.8777, 19.076], zoom: 14 });

  const alreadyZoomed = computeTargetCamera({
    selectedCoords: { lat: 12.9716, lng: 77.5946 },
    currentZoom: 15.5,
  });
  assert.deepEqual(alreadyZoomed, { center: [77.5946, 12.9716], zoom: 15.5 });
});

test('getMarkerBadgeStyle returns accessible distinct severity shapes and resolved state', () => {
  const critical = getMarkerBadgeStyle('critical', false);
  assert.equal(critical.symbol, '!');
  assert.equal(critical.rotateInner, true);

  const resolved = getMarkerBadgeStyle('critical', true);
  assert.equal(resolved.symbol, '✓');
  assert.equal(resolved.bg, '#0F766E');
});
