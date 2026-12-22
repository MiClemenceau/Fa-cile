import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));

async function startServer(t) {
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  t.after(() => child.kill());
  let output = '';
  let errors = '';
  const origin = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`Serveur trop lent: ${output} ${errors}`)), 5000);
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
      const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(`http://127.0.0.1:${match[1]}`);
      }
    });
    child.stderr.on('data', (chunk) => {
      errors += chunk.toString();
    });
    child.once('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`Serveur arrêté (${code}): ${errors}`));
    });
  });
  return { child, origin };
}

test('le serveur local livre l’application, ses modules et une vraie page 404', async (t) => {
  const { origin } = await startServer(t);
  const page = await fetch(`${origin}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /<title>Fa·cile — Lire la clé de Fa<\/title>/);

  const module = await fetch(`${origin}/src/app.js`);
  assert.equal(module.status, 200);
  assert.match(module.headers.get('content-type'), /text\/javascript/);
  assert.match(await module.text(), /function startSession/);

  const audio = await fetch(`${origin}/src/audio.js`);
  assert.equal(audio.status, 200);
  assert.match(await audio.text(), /schedulePiano/);

  const styles = await fetch(`${origin}/styles.css`);
  assert.equal(styles.status, 200);
  assert.match(styles.headers.get('content-type'), /text\/css/);

  const missing = await fetch(`${origin}/inexistant`);
  assert.equal(missing.status, 404);
});
