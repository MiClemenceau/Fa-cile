import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const html = await readFile(new URL('index.html', root), 'utf8');
const app = await readFile(new URL('src/app.js', root), 'utf8');
const css = await readFile(new URL('styles.css', root), 'utf8');
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);

test('les identifiants HTML sont uniques et tous les sélecteurs statiques existent', () => {
  assert.equal(new Set(ids).size, ids.length, 'Identifiants HTML dupliqués');
  const selectors = [...app.matchAll(/\$\('#([a-zA-Z0-9_-]+)'\)/g)].map((match) => match[1]);
  const missing = selectors.filter((selector) => !ids.includes(selector));
  assert.deepEqual(missing, [], `Sélecteurs sans élément HTML: ${missing.join(', ')}`);
  for (const view of ['training', 'progress', 'guide']) assert.ok(ids.includes(`view-${view}`));
});

test('les ressources locales et les symboles SVG référencés existent', async () => {
  const resources = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((match) => match[1]);
  for (const resource of resources) {
    const content = await readFile(new URL(resource.slice(2), root));
    assert.ok(content.length > 0, `Ressource vide: ${resource}`);
  }
  const symbols = new Set([...html.matchAll(/<symbol id="([^"]+)"/g)].map((match) => match[1]));
  const uses = [...html.matchAll(/<use href="#([^"]+)"/g)].map((match) => match[1]);
  assert.ok(uses.every((use) => symbols.has(use)));
  const dynamicIcons = [...app.matchAll(/icon\('([^']+)'\)/g)].map((match) => match[1]);
  assert.ok(dynamicIcons.every((name) => symbols.has(`icon-${name}`)), 'Icône dynamique manquante');
});

test('la feuille de style est équilibrée et ne contient pas de dépendance externe', () => {
  assert.equal((css.match(/{/g) || []).length, (css.match(/}/g) || []).length);
  assert.doesNotMatch(css, /@import|https?:\/\//);
  assert.doesNotMatch(html, /<script[^>]+src="https?:\/\//);
});

test('la gamme visible est française et se termine par le do octave', () => {
  assert.ok(html.includes('id="french-scale">do – ré – mi – fa – sol – la – si – do</p>'));
  assert.ok(app.includes('GAMME_FRANCAISE.map'));
  assert.doesNotMatch(html, />(?:A|B|C|D|E|F|G)(?:[0-9])?</);
});
