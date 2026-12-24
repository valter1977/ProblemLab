/* Deterministic sampling only. Passwords and encryption never use this generator. */
"use strict";
const ExamSelection = (() => {
  function randomFrom(seed) {
    // FNV-1a on the seed's UTF-8 bytes, followed by Mulberry32.
    let state = 2166136261;
    for (const byte of new TextEncoder().encode(seed)) {
      state = Math.imul(state ^ byte, 16777619);
    }
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let x = Math.imul(state ^ (state >>> 15), 1 | state);
      x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  function group(problems, min, max) {
    const groups = new Map();
    for (const problem of problems) {
      if (problem.difficulty < min || problem.difficulty > max) continue;
      const topic = problem.topic.trim().normalize("NFC").toLowerCase();
      if (!groups.has(topic)) groups.set(topic, []);
      groups.get(topic).push(problem);
    }
    return Array.from(groups.values());
  }

  function shuffle(items, random) {
    for (let end = items.length - 1; end > 0; --end) {
      const index = Math.floor(random() * (end + 1));
      [items[end], items[index]] = [items[index], items[end]];
    }
    return items;
  }

  // Rectangular Hungarian algorithm. A row is a target difficulty and a column
  // a topic. It assigns every target to a different topic at minimum total cost.
  function assign(costs) {
    const n = costs.length, m = costs[0].length;
    const u = new Float64Array(n + 1), v = new Float64Array(m + 1);
    const match = new Int32Array(m + 1), prev = new Int32Array(m + 1);
    for (let row = 1; row <= n; row++) {
      const slack = new Float64Array(m + 1).fill(Infinity);
      const used = new Uint8Array(m + 1);
      match[0] = row;
      let j = 0;
      do {
        used[j] = 1;
        const i = match[j];
        let delta = Infinity, next = 0;
        for (let k = 1; k <= m; k++) {
          if (used[k]) continue;
          const cost = costs[i - 1][k - 1] - u[i] - v[k];
          if (cost < slack[k]) {
            slack[k] = cost;
            prev[k] = j;
          }
          if (slack[k] < delta) {
            delta = slack[k];
            next = k;
          }
        }
        for (let k = 0; k <= m; k++) {
          if (used[k]) {
            u[match[k]] += delta;
            v[k] -= delta;
          } else slack[k] -= delta;
        }
        j = next;
      } while (match[j] !== 0);
      do {
        const earlier = prev[j];
        match[j] = match[earlier];
        j = earlier;
      } while (j);
    }
    const result = Array(n);
    for (let j = 1; j <= m; j++) {
      if (match[j]) result[match[j] - 1] = j - 1;
    }
    return result;
  }

  // Decimal rounding of the exact binary64 value, including Python's ties-to-even.
  function decimal(value, places) {
    const view = new DataView(new ArrayBuffer(8));
    view.setFloat64(0, Math.abs(value));
    const bits = view.getBigUint64(0);
    const exp = Number(bits >> 52n);
    let numerator = (bits & ((1n << 52n) - 1n)) + (exp ? 1n << 52n : 0n);
    let divisor = 1n;
    const shift = (exp || 1) - 1075;
    if (shift >= 0) numerator <<= BigInt(shift);
    else divisor <<= BigInt(-shift);
    if (places >= 0) numerator *= 10n ** BigInt(places);
    else divisor *= 10n ** BigInt(-places);
    let q = numerator / divisor;
    const twice = 2n * (numerator % divisor);
    if (twice > divisor || (twice === divisor && q % 2n)) ++q;
    return String(q);
  }

  function fixed(digits, places) {
    if (places <= 0) return digits + "0".repeat(-places);
    digits = digits.padStart(places + 1, "0");
    return digits.slice(0, -places) + "." + digits.slice(-places);
  }

  function format(x, spec = ".6g") {
    const mode = spec.slice(-1).toLowerCase();
    const precision = spec.length > 1 ? Number(spec.slice(1,-1)) : 6;
    const sign = x < 0 || Object.is(x,-0) ? "-" : "";
    if (mode === "d" && !Number.isInteger(x)) throw Error("Expected an integer");
    if (mode === "d" || mode === "f") {
      const n = mode === "d" ? 0 : precision;
      return sign + fixed(decimal(x,n),n);
    }
    const n = mode === "g" ? Math.max(1,precision) : precision + 1;
    let exponent = Number(Math.abs(x).toExponential().split("e")[1]);
    let digits = decimal(x, n - 1 - exponent).padStart(n,"0");
    if (digits.length > n) { digits = digits.slice(0,n); exponent++; }
    const scientific = mode === "e" || exponent < -4 || exponent >= n;
    let body = fixed(digits, n - 1 - (scientific ? 0 : exponent));
    if (mode === "g" && body.includes(".")) body = body.replace(/0+$/, "").replace(/\.$/,"");
    if (!scientific) return sign + body;
    return sign + body + (spec.endsWith(spec.toUpperCase()) ? "E" : "e") +
      (exponent < 0 ? "-" : "+") + String(Math.abs(exponent)).padStart(2,"0");
  }

  const operations = Object.assign(Object.create(null), {
    Add:(a,b)=>a+b, Sub:(a,b)=>a-b, Mult:(a,b)=>a*b, Div:(a,b)=>a/b,
    Pow:Math.pow, Mod:(a,b)=>a%b && Math.sign(a)!==Math.sign(b) ? a%b+b : a%b,
    USub:a=>-a, UAdd:a=>a, radians:a=>a*(Math.PI/180), degrees:a=>a*(180/Math.PI),
    log:(a,b)=>b===undefined ? Math.log(a) : Math.log(a)/Math.log(b),
    round:(a,n=0)=> n>330 ? a : n < -310 ? 0 : Math.sign(a)*Number(decimal(a,n)+"e"+(-n))
  });
  for (const name of "sqrt exp log10 sin cos tan asin acos atan atan2 hypot floor ceil abs min max".split(" ")) {
    operations[name] = Math[name];
  }

  function evaluate(expr, env) {
    let result;
    if (Array.isArray(expr)) {
      const [op,...args] = expr;
      result = operations[op](...args.map(arg=>evaluate(arg,env)));
    } else result = typeof expr === "string" ? env[expr] : expr;
    if (!Number.isFinite(result)) throw Error("Undefined numerical result");
    return result;
  }

  function sampleRange(spec, random) {
    const [low, high] = spec.random;
    const fraction = random();
    // Weighted interpolation also works if high - low would overflow.
    let value = low * (1 - fraction) + high * fraction;
    if (spec.format) {
      const fmt = spec.format === "d" ? ".0f" : spec.format;
      value = Number(format(value, fmt));
    }
    const [first, last] = spec.limits || spec.random;
    const rounded = Math.min(last, Math.max(first, value));
    return rounded === 0 ? 0 : rounded;
  }

  function instantiate(problem, random) {
    const {inputs, outputs, steps, templates} = problem;
    const env = Object.create(null);
    const specs = Object.assign(Object.create(null), inputs, outputs);

    function bind(name, value) {
      if (typeof value === "object") {
        // Use only the selected record's own fields. Dotted keys are literal.
        for (const [field, part] of Object.entries(value)) {
          const key = name + "." + field;
          env[key] = part;
          specs[key] = {};
        }
      } else {
        env[name] = value;
      }
    }

    const names = [];
    for (const [name, spec] of Object.entries(inputs)) {
      if (Object.hasOwn(spec, "value")) env[name] = spec.value;
      else if (spec.random) env[name] = sampleRange(spec, random);
      else names.push(name);
    }
    const size = names.reduce((s,k)=>s*inputs[k].choices.length,1);
    if (size <= 4294967296) {
      // Decode one seeded index in mixed radix to preserve earlier exam seeds.
      let index = names.length ? Math.floor(random()*size) : 0;
      for (const key of names.reverse()) {
        const values = inputs[key].choices;
        bind(key, values[index % values.length]);
        index = Math.floor(index / values.length);
      }
    } else {
      for (const key of names) {
        const values = inputs[key].choices;
        bind(key, values[Math.floor(random()*values.length)]);
      }
    }
    try {
      for (const [name,expr] of steps) env[name] = evaluate(expr,env);
      return templates.map(template=>template.replace(/(@?)\{([a-zA-Z_][\p{L}\p{N}_]*(?:\.[a-zA-Z_][\p{L}\p{N}_]*)?)\}/gu,
        (match,math,name)=>{
          const spec = specs[name];
          if (!spec) return match;
          if (typeof env[name] === "string") return env[name];
          const value = format(env[name],spec.format);
          const [mantissa,exponent] = value.split(/e/i);
          const power = exponent === undefined ? null : String(Number(exponent));
          if (math) {
            const base = "<mn>"+mantissa.replace(/^-/,"−")+"</mn>";
            if (power === null) return base;
            const exp = power.replace(/^-/,"−");
            return "<mrow>"+base+"<mo>×</mo><msup><mn>10</mn><mn>"+exp+"</mn></msup></mrow>";
          }
          const number = power === null ? value : mantissa.replace(/^-/,"&minus;") +
            "&times;10<sup>" + power.replace(/^-/,"&minus;") + "</sup>";
          return number + (spec.unit ? "&nbsp;"+spec.unit : "");
        }));
    } catch (error) {
      error.problemTitle = problem.title;
      throw error;
    }
  }

  function select(problems, { min, max, count, seed, spread }) {
    const random = randomFrom(seed);
    const pick = list => list[Math.floor(random() * list.length)];
    const topics = shuffle(group(problems, min, max), random);
    if (!Number.isInteger(count) || count < 1 || count > topics.length) {
      throw new RangeError("Choose a count within the number of eligible topics.");
    }
    let chosen;
    if (spread && count > 1 && min < max) {
      // Scale targets by count-1 to avoid fractional tie-breaking errors.
      const distance = (problem, slot) =>
        ((problem.difficulty - min) * (count - 1) - slot * (max - min)) ** 2;
      const costs = Array.from({ length: count }, (_, slot) => topics.map(topic =>
        topic.reduce((best, p) => Math.min(best, distance(p, slot)), Infinity)));
      chosen = assign(costs).map((topic, slot) =>
        pick(topics[topic].filter(p => distance(p, slot) === costs[slot][topic])));
      shuffle(chosen, random);
    } else {
      chosen = topics.slice(0, count).map(pick);
    }
    return materialize(chosen, random);
  }

  function listAll(problems, seed) {
    return materialize(problems, randomFrom(seed));
  }

  function materialize(chosen, random) {
    return chosen.map(problem => {
      const [question, answer] = instantiate(problem,random);
      return {topic: problem.topic, title: problem.title, difficulty: problem.difficulty, question, answer};
    });
  }

  return { group, select, listAll, instantiate };
})();
if (typeof module !== "undefined" && module.exports) module.exports = ExamSelection;
