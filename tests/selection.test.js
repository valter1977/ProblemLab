"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const select = require("../web/selection.js");
const decryptSet = require("../web/decrypt.js");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const root = path.join(__dirname, "..");

// Use fresh temporary demo data. Tests also work after the public samples are removed.
const catalog = JSON.parse(execFileSync(process.env.PYTHON || "python", ["-c", [
  "import compile_set as c, json",
  "from pathlib import Path",
  "print(json.dumps([c.seal(c.compile_bank(c.read_source(Path('examples')/(s+'.json'))),s,'demo',True) for s in ('physics','chemistry','raman')]))"
].join("\n")], {cwd:root, encoding:"utf8"}));

test("Web Crypto can decrypt both Python sets and rejects a wrong password", async () => {
  const [p,c] = await Promise.all(catalog.map(entry => decryptSet(entry, "demo")));
  assert.equal(p.length, 10);
  assert.equal(c.length, 7);
  assert.match(select.instantiate(p[0],()=>0)[1], /10.4&nbsp;mW/);
  assert.match(select.instantiate(c[1],()=>0)[0], /<sub>3<\/sub>/);
  await assert.rejects(decryptSet(catalog[0], "wrong"));
});

test("repeatable draws include the order, problem and input variant", async () => {
  const p = await decryptSet(catalog[0], "demo");
  for (const spread of [false,true]) {
    const results = new Set();
    for (let i=0; i<100; i++) {
      const settings = {min:2,max:4,count:4,seed:String(i),spread};
      const exam = select.select(p,settings);
      assert.deepEqual(exam,select.select(p,settings));
      assert.equal(exam.length,4);
      assert.equal(new Set(exam.map(x=>x.topic)).size,4);
      assert.ok(exam.every(x=>x.difficulty>=2 && x.difficulty<=4));
      for (const item of exam) {
        assert.ok(p.some(x=>x.topic===item.topic && x.difficulty===item.difficulty &&
          pairs(x).some(([question, answer])=>question===item.question && answer===item.answer)));
      }
      results.add(JSON.stringify(exam));
    }
    assert.ok(results.size > 20);
  }
  assert.throws(()=>select.select(p,{min:3,max:3,count:3,seed:"A"}),RangeError);
  const exam = select.select(p,{min:1,max:5,count:8,seed:"0",spread:true});
  assert.equal(new Set(exam.map(x=>x.topic)).size,8);
});

test("balanced difficulty matches the optimum even with competing topics", () => {
  const p = [["X",1],["x ",5],["Y",1],["Z",3],["W",2]].map(([topic,difficulty]) =>
    ({topic,difficulty,inputs:{},outputs:{},steps:[],templates:["q","a"]}));
  for (let i=0; i<30; i++) {
    const exam = select.select(p,{min:1,max:5,count:3,seed:String(i),spread:true});
    assert.deepEqual(exam.map(x=>x.difficulty).sort(),[1,3,5]);
    assert.deepEqual(exam.map(x=>x.topic.trim().toUpperCase()).sort(),["X","Y","Z"]);
  }
  assert.equal(select.group(p,1,5).length,4);
});

test("all shipped browser scripts parse", () => {
  for (const file of ["app.js","sets.js","selection.js","decrypt.js"]) {
    const text = fs.readFileSync(path.join(root,"web",file),"utf8");
    new (require("node:vm").Script)(text);
  }
});

test("documented seed reproduces the example as question one", async () => {
  const p = await decryptSet(catalog[0], "demo");
  const [first] = select.select(p, {min:1,max:5,count:5,seed:"85",spread:true});
  assert.equal(first.topic,"Photoeffect");
  assert.match(first.question,/380&nbsp;nm.*3.2&nbsp;mA/);
  assert.match(first.answer,/0.306&nbsp;mA\/mW.*10.4&nbsp;mW/);
});

function pairs(p) {
  const size = Object.values(p.inputs).reduce((n,s)=>n*s.choices.length,1);
  return Array.from({length:size}, (_,i)=>select.instantiate(p,()=>(i+0.5)/size));
}

test("all photodiode combinations are calculated on demand", async () => {
  const [p] = await decryptSet(catalog[0],"demo");
  assert.equal(p.variants,undefined);
  const variants = pairs(p);
  assert.equal(variants.length,16);
  variants.forEach(([q,a],i)=>{
    const wavelength = [380,450,560,680][Math.floor(i/4)];
    const current = [3.2,5.7,8.3,11.5][i%4];
    assert.ok(q.includes(wavelength+"&nbsp;nm") && q.includes(current+"&nbsp;mA"));
    const flux=Number((current*1239.841984332/wavelength).toPrecision(3));
    assert.ok(a.includes(flux+"&nbsp;mW"));
  });
  p.inputs.wavelength.choices=[0];
  assert.throws(()=>select.instantiate(p,()=>0),/Undefined numerical/);
});

test("linked data stay paired and math slots use the chosen value",async()=>{
  const bank=await decryptSet(catalog[0],"demo");
  const lens=pairs(bank[6]);
  assert.equal(lens.length,4);
  assert.ok(lens[1][0].includes("36&nbsp;cm") && lens[1][0].includes("15&nbsp;cm"));
  assert.ok(pairs(bank[9])[2][0].includes("<mn>5</mn>"));
});

test("scientific HTML for inputs, calculated outputs and MathML",()=>{
  const problem = {
    inputs:{charge:{choices:[1.6e-19],unit:"C"}, big:{choices:[6.022e23]}, x:{choices:[320]}},
    outputs:{result:{format:".2E",unit:"J"}, small:{format:".1e"}},
    steps:[["result",["Mult","x",2]],["small",["USub",0.003]]],
    templates:["{charge} {big} {x}", "{result} {small} <math>@{charge}</math>"]
  };
  const [q,a]=select.instantiate(problem,()=>0);
  assert.equal(q,"1.6&times;10<sup>&minus;19</sup>&nbsp;C 6.022&times;10<sup>23</sup> 320");
  assert.equal(a,"6.40&times;10<sup>2</sup>&nbsp;J &minus;3.0&times;10<sup>&minus;3</sup> <math><mrow><mn>1.6</mn><mo>×</mo><msup><mn>10</mn><mn>−19</mn></msup></mrow></math>");
});

test("Raman question and both outputs agree for all 16 draws", async()=>{
  const [p] = await decryptSet(catalog[2],"demo");
  assert.deepEqual(Object.keys(p.inputs),["incident","shift"]);
  const draws = pairs(p);
  assert.equal(draws.length,16);
  draws.forEach(([q,a],i)=>{
    const incident=[514.5,532,633,780][Math.floor(i/4)];
    const shift=[14,19,32,46][i%4];
    const scattered=incident+shift;
    const wave=1e7*shift/(incident*scattered);
    assert.ok(q.includes(incident.toFixed(1)+"&nbsp;nm"));
    assert.ok(q.includes(scattered.toFixed(1)+"&nbsp;nm"));
    assert.ok(a.includes(wave.toFixed(1)+"&nbsp;cm<sup>&minus;1</sup>"));
    assert.ok(a.includes(Number((wave*0.0299792458).toPrecision(3))+"&nbsp;THz"));
  });
});

test("each molecule retains its molar mass across independent sample masses",async()=>{
  const chemistry = await decryptSet(catalog[1],"demo");
  const draws = pairs(chemistry[0]);
  assert.equal(draws.length,9);
  const compounds = [["O<sub>2</sub>",32],["NH<sub>3</sub>",17.03],["CO<sub>2</sub>",44.01]];
  for (const [i,[q,a]] of draws.entries()) {
    const [label,molarMass] = compounds[Math.floor(i/3)];
    const mass = [5,12,17.5][i%3];
    assert.ok(q.includes(label) && a.includes(label));
    assert.ok(q.includes(molarMass.toFixed(2)+"&nbsp;g/mol"));
    assert.ok(a.includes(Number((mass/molarMass).toPrecision(3))+"&nbsp;mol"));
  }
  assert.ok(pairs(chemistry[3]).some(([q])=>q.includes("N<sub>2</sub>")));
});

test("two record draws and a string choice are independent",()=>{
  const p = {
    inputs:{a:{choices:[{v:2},{v:3}]},b:{choices:[{v:5},{v:7}]},text:{choices:["A","B"]}},
    outputs:{n:{}},steps:[["n",["Mult","a.v","b.v"]]],
    templates:["{text} {a.v} <math>@{b.v}</math>","{n}"]
  };
  const draws=pairs(p);
  assert.equal(new Set(draws.map(([q])=>q)).size,8);
  assert.deepEqual(draws[7],["B 3 <math><mn>7</mn></math>","21"]);
});

test("random draws are rounded once before use in formulas and templates", () => {
  const problem = {
    inputs: {x: {random:[200,600],format:".1f"}, gas:{choices:[{m:2},{m:3}]}},
    outputs: {y:{format:".4f"}}, steps:[["y",["Mult","x","gas.m"]]],
    templates:["{x} <math>@{x}</math> {gas.m}", "{y}"]
  };
  const draws = [0.123456789, 0.75];
  assert.deepEqual(select.instantiate(problem,()=>draws.shift()),
    ["249.4 <math><mn>249.4</mn></math> 3","748.2000"]);
  assert.equal(draws.length,0);
});

test("ranges respect precision, bounds and seeded replay", () => {
  const p = {
    topic:"test", difficulty:1,
    inputs:{x:{random:[-2,2]}}, outputs:{y:{format:".9f"}},
    steps:[["y","x"]],templates:["{x}","{y}"]
  };
  for (const [fmt,expected] of [[".2g","1.500000000"],[".2e","1.510000000"],
      [".1f","1.500000000"],["d","2.000000000"],[undefined,"1.506172844"]]) {
    p.inputs.x.format=fmt;
    assert.equal(select.instantiate(p,()=>0.876543211)[1],expected);
  }
  p.inputs.x={random:[1.01,1.99],limits:[1.1,1.9],format:".1f"};
  assert.equal(select.instantiate(p,()=>0)[0],"1.1");
  assert.equal(select.instantiate(p,()=>0.99999)[0],"1.9");
  const results=new Set();
  for(let i=0;i<50;i++){
    const settings={min:1,max:1,count:1,seed:String(i)};
    const exam=select.select([p],settings);
    assert.deepEqual(exam,select.select([p],settings));
    assert.deepEqual(select.listAll([p],settings.seed),select.listAll([p],settings.seed));
    results.add(exam[0].question);
  }
  assert.ok(results.size>3);
});
