import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileProgram, xlHelpers as xl, xlHelpersDoc, ProgramError, CalcError } from '../core/sandbox.js';

test('xl helpers follow Excel', () => {
  assert.equal(xl.round(2.675, 2), 2.68);
  assert.equal(xl.round(-2.5), -3);
  assert.equal(xl.round(1234.5678, -2), 1200);
  assert.equal(xl.roundUp(1.001, 2), 1.01);
  assert.equal(xl.roundDown(-1.999, 2), -1.99);
  assert.equal(xl.int(-2.5), -3);
  assert.equal(xl.mod(-1, 3), 2);
  assert.equal(xl.mod(5.5, -2), -0.5);
  assert.throws(() => xl.mod(1, 0), (e) => e.xlError === '#DIV/0!');
  assert.equal(xl.sum(1, '2', [3, 'x', true, null]), 6);
  assert.equal(xl.average([2, 'a', 4]), 3);
  assert.equal(xl.count([1, 'a', 2]), 2);
  assert.equal(xl.sumproduct([1, 2, 3], [4, 5, 6]), 32);
  assert.equal(xl.sumif([1, 5, 10], '>4'), 15);
  const tiers = [[0, 0], [100, 0.05], [500, 0.1]];
  assert.equal(xl.vlookup(250, tiers, 2), 0.05);
  assert.equal(xl.vlookup(500, tiers, 2), 0.1);
  assert.throws(() => xl.vlookup(-1, tiers, 2), (e) => e.xlError === '#N/A');
  assert.throws(() => xl.vlookup(250, tiers, 2, false), (e) => e.xlError === '#N/A');
  assert.equal(xl.hlookup(150, [[0, 100, 500], ['a', 'b', 'c']], 2), 'b');
  assert.equal(xl.match('B', ['a', 'b'], 0), 2);
  assert.equal(xl.match(7, [10, 8, 5, 1], -1), 2);
  assert.equal(xl.index([[1, 2], [3, 4]], 2, 1), 3);
  assert.equal(xl.iferror(() => xl.div(1, 0), 'n/a'), 'n/a');
  assert.equal(xl.num('5%'), 0.05);
  assert.ok(xlHelpersDoc.split('\n').length >= 15);
});

const PROGRAM = `
function calculate(input) {
  const subtotal = xl.round(input.qty * input.price, 2);
  return { subtotal, total: subtotal * 2, label: input.qty > 10 ? 'bulk' : 'small' };
}`;

test('compiles and runs a program in the sandbox, single and batched', () => {
  const p = compileProgram(PROGRAM);
  assert.deepEqual(p.run({ qty: 3, price: 1.005 }), { subtotal: 3.02, total: 6.04, label: 'small' });
  const many = p.runMany([{ qty: 20, price: 1 }, { qty: 1, price: 2 }]);
  assert.deepEqual(many.map((r) => r.outputs.label), ['bulk', 'small']);
});

test('program errors: Excel errors, NaN and plain throws are reported, not crashes', () => {
  const p = compileProgram(`function calculate(i) {
    if (i.mode === 'div') return { x: xl.div(1, 0) };
    if (i.mode === 'nan') return { x: 0 / 0 };
    if (i.mode === 'throw') throw new Error('boom');
    return { x: 1 };
  }`);
  assert.throws(() => p.run({ mode: 'div' }), (e) => e instanceof CalcError && e.isExcelError && e.message === '#DIV/0!');
  assert.ok(Number.isNaN(p.run({ mode: 'nan' }).x));
  assert.throws(() => p.run({ mode: 'throw' }), (e) => e instanceof CalcError && e.message === 'boom');
});

test('rejects dangerous sources and contains escapes', () => {
  for (const bad of [
    'function calculate(){ return require("fs") }',
    'function calculate(){ return process.env }',
    'function calculate(){ return globalThis }',
    'function calculate(){ return this.constructor.constructor("return process")() }',
    'function calculate(){ return eval("1") }',
    'function calculate(){ while(true){} }',
    'function calculate(){ return fetch("http://x") }',
    'import fs from "fs"; function calculate(){}',
    'const x = 1;',
  ]) assert.throws(() => compileProgram(bad), ProgramError, bad);

  // Comments may use banned words.
  assert.doesNotThrow(() => compileProgram('// process the order, import prices\nfunction calculate(i){ return { a: 1 } }'));

  // Computed property tricks reach only the sandbox realm, where code generation is off.
  const sneaky = compileProgram(`function calculate() {
    const k = 'constr' + 'uctor';
    try { return { r: String(xl.round[k][k]('return 1 + 1')()) }; } catch (e) { return { r: 'blocked' }; }
  }`);
  assert.equal(sneaky.run({}).r, 'blocked');
});

test('a slow program times out', () => {
  const p = compileProgram('function calculate(){ let i = 0; for (;;i++) { if (i < 0) break; } return {}; }'.replace('for (;;i++)', 'for (let j = 0; j < 1e12; j++)'));
  assert.throws(() => p.run({}), (e) => e instanceof CalcError && /timeout/.test(e.message));
});

test('banned words inside strings and comments are fine', () => {
  const p = compileProgram(`// import prices, process the order
  function calculate(i) {
    /* Function of the fee */
    return { label: 'import fee', note: "process \\"constructor\\" eval", t: \`fee \${i.x}\` };
  }`);
  assert.deepEqual(p.run({ x: 2 }), { label: 'import fee', note: 'process "constructor" eval', t: 'fee 2' });
  assert.throws(() => compileProgram('function calculate(i) { return { t: `${process.env}` }; }'), ProgramError);
});
