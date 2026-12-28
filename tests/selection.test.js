"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const select = require("../web/selection.js");
const decryptSet = require("../web/decrypt.js");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const root = path.join(__dirname, "..");

// Compile the actual source without reading or overwriting the deployed catalog.
const entry = JSON.parse(execFileSync(process.env.PYTHON || "python", ["-c", [
  "import compile_set as c, json",
  "from pathlib import Path",
  "config, bank = c.compile_source(c.read_source(Path('examples/physics.json')))",
  "print(json.dumps(c.seal(bank, config['name'], 'demo', True, config=config)))"
].join("\n")], {cwd:root, encoding:"utf8"}));

test("Web Crypto opens the configured Physics set and rejects a wrong password", async () => {
  const {config, problems} = await decryptSet(entry, "demo");
  assert.equal(entry.name, "Physics");
  assert.deepEqual(config, {language:"en", default_count:3, spread_evenly:true});
  assert.equal(problems.length, 5);
  assert.equal(select.group(problems,1,5).length, 3);
  await assert.rejects(decryptSet(entry, "wrong"));
});

test("repeatable draws respect the difficulty range and actual topic capacity", async () => {
  const {problems} = await decryptSet(entry, "demo");
  for (const spread of [false,true]) {
    const results = new Set();
    for (let i=0; i<100; i++) {
      const settings = {min:2,max:4,count:3,seed:String(i),spread};
      const exam = select.select(problems,settings);
      assert.deepEqual(exam,select.select(problems,settings));
      assert.deepEqual(exam.map(x=>x.difficulty).sort(),[2,3,4]);
      assert.deepEqual(exam.map(x=>x.topic).sort(),["circuits","mechanics","optics"]);
      results.add(JSON.stringify(exam));
    }
    assert.ok(results.size > 20);
  }
  for (const [min,max,count] of [[1,5,4],[1,3,3],[3,3,2]]) {
    assert.throws(()=>select.select(problems,{min,max,count,seed:"A"}),RangeError);
  }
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

test("seeded exam and full listing use different topic rules", async () => {
  const {problems,config} = await decryptSet(entry,"demo");
  const exam = select.select(problems,{min:1,max:5,count:config.default_count,
    seed:"85",spread:config.spread_evenly});
  assert.deepEqual(exam.map(x=>x.title),["Discharging a capacitor","Sun","Cyclist"]);
  assert.ok(exam[2].answer.includes("33.1&nbsp;km"));
  const all = select.listAll(problems,"85");
  assert.deepEqual(all,select.listAll(problems,"85"));
  assert.deepEqual(all.map(x=>x.title),["Cyclist","Thin lens","Ballistics",
    "Discharging a capacitor","Sun"]);
});

function pairs(p) {
  const size = Object.values(p.inputs).reduce((n,s)=>n*(s.choices?.length ?? 1),1);
  return Array.from({length:size}, (_,i)=>select.instantiate(p,()=>(i+0.5)/size));
}

test("all 18 capacitor choices produce the correct discharge time", async () => {
  const {problems} = await decryptSet(entry,"demo");
  const p = problems.find(x=>x.topic==="circuits");
  assert.equal(p.variants,undefined);
  const variants = pairs(p);
  assert.equal(variants.length,18);
  variants.forEach(([q,a],i)=>{
    const r = [10,22,47][Math.floor(i/6)];
    const c = [47,100][Math.floor(i/3)%2];
    const f = [20,35,60][i%3];
    assert.ok(q.includes(r.toFixed(1)+"&nbsp;kΩ") && q.includes(c+"&nbsp;µF"));
    assert.ok(q.includes(f+"&nbsp;%"));
    assert.ok(a.includes("<math"));
    const t = r*c*0.0005*Math.log(100/f);
    assert.ok(a.endsWith(" "+Number(t.toPrecision(3))+"&nbsp;s."));
  });
  p.inputs.percentage.choices=[0];
  assert.throws(()=>select.instantiate(p,()=>0),/Undefined numerical/);
});

test("cyclist speed and lens offset feed derived variables",async()=>{
  const {problems} = await decryptSet(entry,"demo");
  const [q,a] = select.instantiate(problems[0],()=>0);
  assert.ok(q.includes("1.20&nbsp;km") && q.includes("288&nbsp;s"));
  assert.ok(a.includes("15.0&nbsp;km h<sup>&minus;1</sup>"));
  const [lens,answer] = select.instantiate(problems[1],()=>0);
  assert.ok(lens.includes("20&nbsp;cm") && lens.includes("10&nbsp;cm"));
  assert.ok(answer.includes("20&nbsp;cm") && answer.endsWith("is -1."));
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

test("degree conversion works for ballistics and all 16 solar lens choices", async()=>{
  const {problems} = await decryptSet(entry,"demo");
  const [q,a] = select.instantiate(problems[2],()=>0);
  assert.ok(q.includes("25&nbsp;m") && q.includes("30&nbsp;°"));
  assert.equal(a,"The range is 55.2&nbsp;m.");
  const draws = pairs(problems[4]);
  assert.equal(draws.length,16);
  draws.forEach(([question,answer],i)=>{
    const focal = [50,75,100,150][Math.floor(i/4)];
    const diameter = [30,40,50,60][i%4];
    assert.ok(question.includes("length of "+focal+"&nbsp;mm"));
    assert.ok(question.includes("diameter of "+diameter+"&nbsp;mm"));
    const value = 1000*(diameter*360/(Math.PI*focal))**2;
    const [m,e] = value.toExponential(2).split("e");
    const formatted = Number(m)+"&times;10<sup>"+Number(e)+"</sup>";
    assert.ok(answer.includes(" "+formatted+"&nbsp;W"),answer);
  });
});

test("molecule names and molar masses remain paired",()=>{
  const gas = {choices:[{label:"O<sub>2</sub>",mass:32},{label:"NH<sub>3</sub>",mass:17}]};
  const p = {inputs:{gas,m:{choices:[32,64]}},outputs:{n:{format:".3g"}},
    steps:[["n",["Div","m","gas.mass"]]],templates:["{gas.label} {m}","{n}"]};
  assert.deepEqual(pairs(p),[["O<sub>2</sub> 32","1"],["O<sub>2</sub> 64","2"],
    ["NH<sub>3</sub> 32","1.88"],["NH<sub>3</sub> 64","3.76"]]);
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

test("constants preserve precision, literal strings and the seeded draw sequence", () => {
  const p = {
    inputs:{x:{value:1.25,format:".1f",unit:"m"}, label:{value:"<b>north</b>"},
            zero:{value:0}, blank:{value:""}},
    outputs:{y:{}}, steps:[["y",["Mult","x",2]]],
    templates:["{label} {x} {zero}{blank}", "{y} @{x} {label}"]
  };
  assert.deepEqual(select.instantiate(p,()=>assert.fail("unexpected draw")),
    ["<b>north</b> 1.2&nbsp;m 0", "2.5 <mn>1.2</mn> <b>north</b>"]);
  const inputs = {a:{choices:[1,2,3]},b:{random:[0,1]}};
  const base = {inputs,outputs:{},steps:[],templates:["{a}","{b}"]};
  const extra = {...base,inputs:{...p.inputs,...inputs}};
  assert.deepEqual(select.listAll([base,extra],"A"),select.listAll([base,base],"A"));
});

test("encrypted images resolve across fixed strings and seeded choices", async () => {
  const script = [
    "import compile_set as c, json",
    "from pathlib import Path",
    "path = Path('examples/images.json')",
    "assets = {}",
    "config, bank = c.compile_source(c.read_source(path), directory=path.parent, assets=assets)",
    "print(json.dumps(c.seal(bank, config['name'], 'demo', True, config=config, assets=assets)))"
  ].join("\n");
  const demo = JSON.parse(execFileSync(process.env.PYTHON || "python", ["-c", script],
    {cwd:root, encoding:"utf8"}));
  const {assets, problems} = await decryptSet(demo, "demo");
  assert.equal(Object.keys(assets).length, 2);
  for (const [draw, side] of [[0,"left"],[0.99,"right"]]) {
    const [q,a] = select.instantiate(problems[0],()=>draw);
    assert.ok(q.includes('class="'+side+'"'));
    assert.ok(a.includes('class="center"'));
    for (const text of [q,a]) {
      const key = text.match(/src="([^"]+)"/)[1];
      assert.ok(assets[key].startsWith("data:image/svg+xml;base64,"));
    }
  }
});

test("overlapping topics constrain capacity and both selection modes", () => {
  const bank = [[["speed","energy"],1], [["ENERGY","speed"],2],
                [["speed"],3], [" energy ",4], [["mass","time"],5]].map(
    ([topic,difficulty]) => ({topic,difficulty,inputs:{},outputs:{},steps:[],templates:["q","a"]}));
  assert.equal(select.group(bank,1,5).length,4);
  assert.equal(select.capacity(select.group(bank,1,5)),3);
  assert.equal(select.capacity(select.group(bank,1,3)),1);
  assert.equal(select.listAll(bank,"demo").length,5);
  for (const spread of [false,true]) {
    for (let i=0; i<20; ++i) {
      const options = {min:1,max:5,count:3,seed:String(i),spread};
      const exam = select.select(bank,options);
      assert.deepEqual(exam.map(p => p.difficulty).sort(),[3,4,5]);
      assert.deepEqual(select.select(bank,options),exam);
      assert.throws(() => select.select(bank,{...options,count:4}),RangeError);
    }
  }
});

test("capacity and balanced selection agree with exhaustive search", () => {
  const bank = ["ab","bc","cd","de","ef","fa","ace","gh","hi","ij"].map((s,i) =>
    ({topic:[...s],difficulty:[1,6,2,5,4,3,3,4,1,6][i],
      inputs:{},outputs:{},steps:[],templates:["q","a"]}));
  const valid = exam => {
    const names = exam.flatMap(select.topicNames);
    return new Set(names).size === names.length;
  };
  const cost = exam => exam.map(p=>p.difficulty).sort((a,b)=>a-b)
    .reduce((sum,d,i)=>sum+((d-1)*(exam.length-1)-5*i)**2,0);
  const optimum = [0];
  for (let mask=1; mask<2**bank.length; mask++) {
    const exam = bank.filter((_,i)=>mask & (1<<i));
    if (valid(exam)) optimum[exam.length] = Math.min(optimum[exam.length] ?? Infinity,cost(exam));
  }
  assert.equal(select.capacity(select.group(bank,1,6)),optimum.length-1);
  for (let count=1; count<optimum.length; count++) {
    for (const spread of [false,true]) {
      const exam = select.select(bank,{count,min:1,max:6,seed:"test",spread});
      assert.equal(exam.length,count);
      assert.ok(valid(exam));
      if (spread) assert.equal(cost(exam),optimum[count]);
    }
  }
});
