// Local contract tests for the skill-router edge function (no Deno/Postgres needed):
// the source is loaded with the jsr/npm imports shimmed, and the captured handler is driven
// with real Request objects. Run: node --test orchestrator/supabase/functions/skill-router/router.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SOURCE = path.resolve(import.meta.dirname, 'index.ts');

function makeSql(impl) {
  const sql = (strings, ...values) => impl(strings.join(' '), values);
  return sql;
}

async function loadHandler(sqlImpl) {
  let src = readFileSync(SOURCE, 'utf8');
  src = src.replace(/^import 'jsr:[^']+'\n/m, '');
  src = src.replace(/^import postgres from 'npm:[^']+'\n/m, 'const postgres = globalThis.__pgMock;\n');
  globalThis.__pgMock = () => makeSql(sqlImpl);
  let handler;
  globalThis.Deno = {
    env: { get: () => 'postgres://test-only' },
    serve: (fn) => { handler = fn; },
  };
  const dir = mkdtempSync(path.join(tmpdir(), 'skill-router-test-'));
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

const ROWS = [
  { skill_key: 'alpha', score: 0.9, risk_level: 'low', quality_score: 0.5, success_rate: 0.5, trigger_phrases: ['do alpha'], instructions: 'ALPHA-INSTRUCTIONS', checksum: 'c1' },
  { skill_key: 'beta', score: 0.9, risk_level: 'low', quality_score: 0.1, success_rate: 0.1, trigger_phrases: ['other phrase'], instructions: 'BETA-INSTRUCTIONS', checksum: 'c2' },
  { skill_key: 'danger', score: 0.99, risk_level: 'high', quality_score: 1, success_rate: 1, trigger_phrases: ['do danger'], instructions: 'DANGER', checksum: 'c3' },
];

test('non-POST is rejected with 405', async () => {
  const handler = await loadHandler(() => []);
  const res = await handler(post({}, 'GET'));
  assert.equal(res.status, 405);
  const body = await res.json();
  assert.equal(body.ok, false);
});

test('health reports preinstalled-only mode and readiness', async () => {
  const handler = await loadHandler(() => [{ skills: 3000, triggers: 15000 }]);
  const res = await handler(post({ action: 'health' }));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.service, 'skill-router');
  assert.equal(body.mode, 'preinstalled-only');
  assert.equal(body.lazy_install, false);
  assert.equal(body.ready, true);
});

test('route without query fails closed with 400', async () => {
  const handler = await loadHandler(() => { throw new Error('must not query'); });
  const res = await handler(post({ action: 'route' }));
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.match(body.error, /query required/);
});

test('exact trigger match outranks raw score; high-risk excluded unless allowed', async () => {
  const handler = await loadHandler(() => ROWS);
  const res = await handler(post({ action: 'route', query: 'do alpha', top_k: 20, compose: true, max_skills: 3 }));
  const body = await res.json();
  assert.equal(body.ok, true);
  // exact trigger 'do alpha' boosts alpha above danger's raw 0.99 — but danger is high-risk and filtered
  assert.equal(body.selected[0].skill_key, 'alpha');
  assert.ok(body.selected[0].final_score >= 1.12, `expected trigger boost, got ${body.selected[0].final_score}`);
  assert.ok(!body.selected.some((s) => s.skill_key === 'danger'));
  // tie on raw score -> beta (lower bonuses) ranks after alpha
  assert.equal(body.selected[1].skill_key, 'beta');
  assert.ok(body.selected[0].final_score > body.selected[1].final_score);
});

test('allow_high_risk admits the high-risk skill', async () => {
  const handler = await loadHandler(() => ROWS);
  const res = await handler(post({ action: 'route', query: 'do danger', allow_high_risk: true }));
  const body = await res.json();
  assert.ok(body.selected.some((s) => s.skill_key === 'danger'));
});

test('top_k and max_skills are clamped to [1,100] and [1,5]', async () => {
  let seen;
  const SIX = Array.from({ length: 6 }, (_, i) => ({
    skill_key: `k${i}`, score: 0.5, risk_level: 'low', quality_score: 0, success_rate: 0,
    trigger_phrases: ['zzz'], instructions: `I${i}`, checksum: `c${i}`,
  }));
  const handler = await loadHandler((sql, vals) => { seen = vals; return SIX; });
  await handler(post({ action: 'route', query: 'q', top_k: 999, max_skills: 99, compose: true }));
  // search_skills(query, topK) — topK is the second bound value
  assert.ok(seen.includes(100), `top_k should clamp to 100, got ${JSON.stringify(seen)}`);
  const res2 = await handler(post({ action: 'route', query: 'q', max_skills: 99, compose: true }));
  const body2 = await res2.json();
  assert.equal(body2.selected.length, 5, `compose selection must cap at 5, got ${body2.selected.length}`);
});

test('compose=false selects exactly one skill; route carries instructions for the compiler, search strips them', async () => {
  const handler = await loadHandler(() => ROWS);
  const route = await (await handler(post({ action: 'route', query: 'q' }))).json();
  assert.equal(route.selected.length, 1);
  // route -> prompt-compiler hop REQUIRES instructions (compiler throws without them)
  assert.equal(typeof route.selected[0].instructions, 'string', 'route must carry instructions to the compiler');
  assert.ok(!('skill' in route.selected[0]), 'nested skill blob must be flattened, not re-nested');
  // search is the public listing: nothing instruction-shaped may leave
  const search = await (await handler(post({ action: 'search', query: 'q' }))).json();
  assert.equal(search.ok, true);
  assert.ok(search.candidates.length >= 2);
  for (const c of search.candidates) {
    assert.ok(!('instructions' in c), 'instructions must never leave via search');
    assert.ok(!('skill' in c), 'raw skill blob must not leak');
  }
});

test('load requires skill_key, returns 404 on miss, 200 on hit', async () => {
  const handler = await loadHandler((sql, vals) =>
    String(sql).includes('load_skill') ? (vals[0] === 'alpha' ? [{ skill: { skill_key: 'alpha' } }] : []) : []);
  const missing = await handler(post({ action: 'load' }));
  assert.equal(missing.status, 400);
  const miss = await handler(post({ action: 'load', skill_key: 'nope' }));
  assert.equal(miss.status, 404);
  const hit = await handler(post({ action: 'load', skill_key: 'alpha' }));
  const hitBody = await hit.json();
  assert.equal(hit.status, 200);
  assert.equal(hitBody.skill.skill_key, 'alpha');
});

test('backend errors surface as ok:false 500 (never a fake success)', async () => {
  const handler = await loadHandler(() => { throw new Error('db down'); });
  const res = await handler(post({ action: 'route', query: 'q' }));
  assert.equal(res.status, 500);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.match(body.error, /db down/);
});
