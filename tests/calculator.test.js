"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const code = fs.readFileSync(require.resolve("../web/calculator.js"), "utf8");
const calc = vm.runInNewContext(code + "\nCalculator", {ExamSelection: require("../web/selection.js")});
const ui = new Proxy({}, {get: (_, key) => key + " "});
const run = script => calc.run(script, ui);

test("precedence, powers, functions and general format", () => {
  const output = run("a = 2*pi\na/2\na-2*pi\n-2^2\n2**3^2\n2^-3\nsqrt(1e-4)\nlog(8,2)\nsin(pi/2)\nc\nmax(1,2,3)\n(5+3)%3");
  assert.equal(output.error, "");
  assert.equal(output.results, "a = 6.2831853\n3.1415927\n0\n-4\n512\n0.125\n0.01\n3\n1\n2.9979246e+08\n3\n2");
});

test("stop before committing an invalid line or evaluating subsequent lines", () => {
  for (const bad of ["sqrt(-1)", "1/0", "(3+2", "1 +", "sin(2,3)", "constructor(2)", "2 4",
    "1e999", "missing", "1e300*1e300", "2=3", "log(2,0)", "x.y", "2;3", "alert(1)"]) {
    const output = run("b = 3\n\nb = " + bad + "\nlate = 9");
    assert.equal(output.results, "b = 3");
    assert.match(output.error, /^line 3/);
    assert.equal(run("b").results, "3");
    assert.doesNotMatch(calc.list(), /late/);
  }
});

test("reset restores constants and removes user variables", () => {
  run("pi = 2\nz = pi");
  assert.match(calc.list(), /^z = 2$/m);
  calc.reset();
  assert.match(calc.list(), /^pi = 3\.1415927$/m);
  assert.doesNotMatch(calc.list(), /^z =/m);
});
