import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bassClefMetrics, renderBassClef } from '../src/clef.js';

test('les points de la clé encadrent exactement la ligne de Fa', () => {
  const metrics = bassClefMetrics(82, 66, 18);
  assert.deepEqual(metrics.reference, { x: 92, y: 66, r: 5.5 });
  assert.deepEqual(metrics.upperDot, { x: 154, y: 57, r: 4.25 });
  assert.deepEqual(metrics.lowerDot, { x: 154, y: 75, r: 4.25 });
  assert.equal(metrics.upperDot.y, 66 - 18 / 2);
  assert.equal(metrics.lowerDot.y, 66 + 18 / 2);
});

test('le placement reste exact avec un autre espacement de portée', () => {
  const metrics = bassClefMetrics(52, 70, 20);
  assert.equal(metrics.reference.y, 70);
  assert.equal(metrics.upperDot.y, 60);
  assert.equal(metrics.lowerDot.y, 80);
  assert.equal(metrics.upperDot.x, 132);
  assert.ok(Math.abs(metrics.scale - 20 / 18) < 0.000001);
});

test('le SVG utilise des coordonnées globales et ne dépend plus de la police', () => {
  const svg = renderBassClef(82, 66, 18);
  assert.match(svg, /data-fa-line-y="66"/);
  assert.ok(svg.includes('class="bass-clef-dot bass-clef-reference" cx="92" cy="66" r="5.5"'));
  assert.ok(svg.includes('class="bass-clef-dot bass-clef-upper-dot" cx="154" cy="57" r="4.25"'));
  assert.ok(svg.includes('class="bass-clef-dot bass-clef-lower-dot" cx="154" cy="75" r="4.25"'));
  assert.doesNotMatch(svg, /<text|𝄢/);
});

test('les deux portées placent la clé sur leur deuxième ligne en partant du haut', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('renderBassClef(82, top + spacing, spacing)'));
  assert.ok(app.includes('renderBassClef(52, top + spacing, spacing)'));
  assert.doesNotMatch(app, /<text class="clef"/);
});
