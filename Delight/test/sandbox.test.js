import { test } from 'node:test';
import assert from 'node:assert/strict';
import { staticCheck, runSandboxed } from '../server/pipeline/sandbox.js';

const good = 'function simulate(p, rng){ const x=[], y=[]; for(let i=0;i<=10;i++){ x.push(i); y.push(p.a*i); } return {x, series:{y}}; }';

test('accepts a plain simulation and runs it', async () => {
  assert.deepEqual(staticCheck(good), []);
  const [run] = await runSandboxed(good, [{ a: 2 }]);
  assert.equal(run.ok, true);
  assert.deepEqual(run.result.series.y.slice(0, 3), [0, 2, 4]);
});

test('rejects escape attempts and typed-in data', () => {
  assert.ok(staticCheck('function simulate(p){ return this.constructor.constructor("x")() }').length);
  assert.ok(staticCheck('function simulate(p){ return Math.random() }').length);
  assert.ok(staticCheck('function simulate(p){ return require("fs") }').length);
  assert.ok(staticCheck('function simulate(p){ const d=[1,2,3,4,5,6,7,8,9,10,11,12,13,14]; }').length);
  assert.deepEqual(staticCheck('function simulate(p){ return Math.exp(1) }'), []);
});

test('stops an endless loop', async () => {
  const [run] = await runSandboxed('function simulate(p){ while(true){} }', [{}]);
  assert.equal(run.ok, false);
});

test('reports code that does not load', async () => {
  await assert.rejects(runSandboxed('function simulate(p){ return ( }', [{}]), /does not load/);
});

test('string code generation is blocked inside the sandbox', async () => {
  const [run] = await runSandboxed('function simulate(p){ return simulate["constr"+"uctor"]("return 1")() }', [{}]);
  assert.equal(run.ok, false);
});
