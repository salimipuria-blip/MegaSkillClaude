// Local contract tests for the prompt-compiler edge function (no Deno needed):
// source loaded with the jsr import shimmed; captured handler driven with real Requests.
// Run: node --test orchestrator/supabase/functions/prompt-compiler/compiler.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SOURCE = path.resolve(import.meta.dirname, 'index.ts');

async function loadHandler() {
  let src = readFileSync(SOURCE, 'utf8');
  src = src.replace(/^import 'jsr:[^']+'\n/m, '');
  let handler;
  globalThis.Deno = {
    env: { get: () => '' },
    serve: (fn) => { handler = fn; },
  };
  const dir = mkdtempSync(path.join(tmpdir(), 'prompt-compiler-test-'));
  const file = path.join(dir, 'index.ts');
  writeFileSync(file, src);
  await import(pathToFileURL(file).href);
  return handler;
}

const post = (body, method = 'POST') =>
  new Request('http://local.test/', {
    method,
    headers: { 'content-type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body),
  });

const skill = (key, instructions, checksum = `sum-${key}`) => ({ skill_key: key, instructions, checksum });

test('non-POST is rejected with 405', async () => {
  const handler = await loadHandler();
  const res = await handler(post({}, 'GET'));
  assert.equal(res.status, 405);
});

test('health reports verbatim skill mode', async () => {
  const handler = await loadHandler();
  const body = await (await handler(post({ action: 'health' }))).json();
  assert.equal(body.ok, true);
  assert.equal(body.service, 'prompt-compiler');
  assert.equal(body.skill_mode, 'verbatim');
});

test('missing task fails closed with 400', async () => {
  const handler = await loadHandler();
  const res = await handler(post({ task: '   ', skills: [] }));
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.match(body.error, /task is required/);
});

test('skill without instructions string fails closed with 400', async () => {
  const handler = await loadHandler();
  const res = await handler(post({ task: 't', skills: [{ skill_key: 'broken' }] }));
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.match(body.error, /instructions missing/);
});

test('prompt structure: policy, user_task, verbatim skill block, execution rules', async () => {
  const handler = await loadHandler();
  const body = await (await handler(post({
    task: '  write a frog test  ',
    skills: [skill('frogger', 'FROG-RULES-VERBATIM')],
    system_policy: 'POLICY-FIRST',
  }))).json();
  assert.equal(body.ok, true);
  assert.deepEqual(body.included, ['frogger']);
  assert.deepEqual(body.omitted, []);
  const p = body.prompt;
  assert.ok(p.startsWith('POLICY-FIRST'), 'system policy must lead the prompt');
  assert.ok(p.includes('<user_task>\nwrite a frog test\n</user_task>'), 'task trimmed inside user_task');
  assert.ok(p.includes('<skill index="1" key="frogger" checksum="sum-frogger">'), 'skill block indexed/keyed/checksummed');
  assert.ok(p.includes('FROG-RULES-VERBATIM'), 'skill text included verbatim');
  assert.ok(p.includes('<installed_skills mode="verbatim">'), 'installed_skills declared verbatim');
  assert.ok(p.includes('Never claim an omitted skill was loaded.'), 'anti-hallucination rule present');
});

test('max_skill_chars budget omits oversized skills instead of truncating', async () => {
  const handler = await loadHandler();
  const big = skill('big', 'X'.repeat(500));
  const small = skill('small', 'S'.repeat(100));
  const body = await (await handler(post({
    task: 't',
    skills: [big, small],
    max_skill_chars: 200,
  }))).json();
  assert.equal(body.ok, true);
  assert.deepEqual(body.included, ['small']);
  assert.deepEqual(body.omitted, ['big']);
  assert.equal(body.skill_chars, 100);
  assert.ok(!body.prompt.includes('XXXX'), 'omitted skill text must not leak into the prompt');
  assert.ok(body.prompt.includes('key="small"'));
});

test('negative max_skill_chars clamps to 0 — everything omitted, task still compiles', async () => {
  const handler = await loadHandler();
  const body = await (await handler(post({
    task: 't',
    skills: [skill('a', 'AAA')],
    max_skill_chars: -5,
  }))).json();
  assert.equal(body.ok, true);
  assert.deepEqual(body.included, []);
  assert.deepEqual(body.omitted, ['a']);
  assert.equal(body.skill_chars, 0);
  assert.ok(body.prompt.includes('<user_task>'));
});
