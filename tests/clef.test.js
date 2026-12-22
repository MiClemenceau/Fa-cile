import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bassClefMetrics, renderBassClef } from '../src/clef.js';

test('la géométrie de référence est alignée sur les cinq lignes de la portée', () => {
  const metrics = bassClefMetrics(82, 66, 18);
  assert.equal(metrics.topLineY, 48.015);
  assert.equal(metrics.faLineY, 66);
  assert.equal(metrics.bottomLineY, 120.015);
  assert.equal(metrics.scale, 0.030483);
});

test('les points de la clé utilisent les centres exacts du tracé de référence', () => {
  const metrics = bassClefMetrics(82, 66, 18);
  assert.deepEqual(metrics.upperDot, { x: 136.137, y: 57.77 });
  assert.deepEqual(metrics.lowerDot, { x: 136.137, y: 73.743 });
  assert.ok(metrics.upperDot.y < metrics.faLineY);
  assert.ok(metrics.lowerDot.y > metrics.faLineY);
});

test('le mapping reste proportionnel avec un autre espacement', () => {
  const metrics = bassClefMetrics(52, 70, 20);
  const scale = 20 / 590.5;
  const expectedTop = 70 + (6378 - 6968) * scale;
  const expectedBottom = 70 + (8740 - 6968) * scale;
  assert.equal(metrics.faLineY, 70);
  assert.ok(Math.abs(metrics.topLineY - expectedTop) < 0.001);
  assert.ok(Math.abs(metrics.bottomLineY - expectedBottom) < 0.001);
  assert.ok(metrics.upperDot.y < 70);
  assert.ok(metrics.lowerDot.y > 70);
});

test('le SVG contient le tracé de référence et sa transformation exacte', () => {
  const svg = renderBassClef(82, 66, 18);
  assert.match(svg, /data-fa-line-y="66"/);
  assert.match(svg, /data-upper-dot-y="57.77"/);
  assert.match(svg, /data-lower-dot-y="73.743"/);
  assert.ok(svg.includes('transform="translate(82 66) scale(0.030483) translate(-984 -6968)"'));
  assert.ok(svg.includes('M 1239,8245'));
  assert.ok(svg.includes('M 2628,6698'));
  assert.ok(svg.includes('M 2628,7222'));
  assert.ok(svg.includes('fill-rule="evenodd"'));
  assert.doesNotMatch(svg, /<text|𝄢/);
});

test('les deux portées placent la clé sur leur deuxième ligne en partant du haut', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('renderBassClef(82, top + spacing, spacing)'));
  assert.ok(app.includes('renderBassClef(52, top + spacing, spacing)'));
  assert.doesNotMatch(app, /<text class="clef"/);
});
