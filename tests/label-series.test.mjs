import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLabelPreview, resolveClipLabel } from '../shared/label-series.mjs';

test('resolveClipLabel increments series numbers, handles prefixes, padding, placeholders and fixed/custom modes', () => {
  assert.deepEqual(
    buildLabelPreview({ text: 'Part 1', mode: 'series', count: 4 }),
    ['Part 1', 'Part 2', 'Part 3', 'Part 4'],
  );
  assert.deepEqual(
    buildLabelPreview({ text: 'Part 5', mode: 'series', count: 3 }),
    ['Part 5', 'Part 6', 'Part 7'],
  );
  assert.deepEqual(
    buildLabelPreview({ text: 'Part 01', mode: 'series', count: 3 }),
    ['Part 01', 'Part 02', 'Part 03'],
  );
  assert.deepEqual(
    buildLabelPreview({ text: 'Episode', mode: 'series', count: 3 }),
    ['Episode 1', 'Episode 2', 'Episode 3'],
  );
  assert.deepEqual(
    buildLabelPreview({ text: 'Clip {n} · Highlights', mode: 'series', count: 2, startNumber: 10 }),
    ['Clip 10 · Highlights', 'Clip 11 · Highlights'],
  );
  assert.deepEqual(
    buildLabelPreview({ text: 'Series Intro', mode: 'fixed', count: 3 }),
    ['Series Intro', 'Series Intro', 'Series Intro'],
  );
  assert.equal(
    resolveClipLabel({ mode: 'custom', index: 1, customLabel: 'Bonus Scene' }),
    'Bonus Scene',
  );
  assert.equal(resolveClipLabel({ text: '', mode: 'series', index: 0 }), '');
});
