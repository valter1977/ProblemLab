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

  function topicNames(problem) {
    return [problem.topic].flat().map(t => t.trim().normalize("NFC").toLowerCase());
  }

  function group(problems, min, max) {
    const groups = new Map();
    for (const problem of problems) {
      if (problem.difficulty < min || problem.difficulty > max) continue;
      const names = topicNames(problem).sort();
      const key = JSON.stringify(names);
      if (!groups.has(key)) groups.set(key, {names, problems: []});
      groups.get(key).problems.push(problem);
    }
    return [...groups.values()];
  }

  function disjoint(a, b) {
    return !a.names.some(t => b.names.includes(t));
  }

  // A singleton can always replace a larger group containing its topic
  // when computing capacity. Selection itself still considers both.
  function capacity(groups, memo = new Map()) {
    if (!groups.length) return 0;
    if (groups.every(g => g.names.length === 1)) return groups.length;
    const singles = new Set(groups.filter(g => g.names.length === 1).map(g => g.names[0]));
    const remaining = groups.filter(g => !g.names.some(t => singles.has(t)));
    const byTopic = new Map();
    for (const g of remaining) {
      for (const t of g.names) {
        if (!byTopic.has(t)) byTopic.set(t, []);
        byTopic.get(t).push(g);
      }
    }
    // Solve independent components separately. Within each, either take
    // the pivot and remove its neighbors, or skip it.
    let total = singles.size;
    const unseen = new Set(remaining);
    for (const pivot of unseen) {
      const component = [pivot];
      unseen.delete(pivot);
      for (const g of component) {
        for (const t of g.names) {
          for (const other of byTopic.get(t) || []) {
            if (unseen.delete(other)) component.push(other);
          }
          byTopic.delete(t);
        }
      }
      if (component.length <= 2 || pivot.names.some(t => component.every(g => g.names.includes(t)))) {
        total++;
        continue;
      }
      const key = JSON.stringify(component.map(g => JSON.stringify(g.names)).sort());
      if (!memo.has(key)) {
        const rest = component.slice(1);
        const take = 1 + capacity(rest.filter(g => disjoint(pivot, g)), memo);
        memo.set(key, take >= rest.length ? take : Math.max(take, capacity(rest, memo)));
      }
      total += memo.get(key);
    }
    return total;
  }

  function shuffle(items, random) {
    for (let end = items.length - 1; end > 0; --end) {
      const index = Math.floor(random() * (end + 1));
      [items[end], items[index]] = [items[index], items[end]];
    }
    return items;
  }

  // Rectangular Hungarian algorithm. A row is a target difficulty and a column
  // a shared topic. Overlap between columns is handled by balanced().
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

  function balanced(groups, count, distance, pick) {
    let best = Infinity, result;
    function search(pool) {
      if (pool.length < count || best === 0) return;
      // Assign each group to one of its topics, favoring common ones.
      // Groups in the same column can never coexist. Ignoring conflicts
      // between columns gives a lower bound on the cost of a valid exam.
      const frequency = new Map(), buckets = new Map();
      for (const g of pool) {
        for (const t of g.names) frequency.set(t, (frequency.get(t) || 0) + 1);
      }
      for (const g of pool) {
        const key = g.names.reduce((a,b) => frequency.get(a) >= frequency.get(b) ? a : b);
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(g);
      }
      const columns = [...buckets.values()];
      if (columns.length < count) return;
      const winners = [];
      const costs = Array.from({length: count}, (_, slot) => {
        winners[slot] = [];
        return columns.map(bucket => {
          let cost = Infinity, winner;
          for (const g of bucket) {
            for (const p of g.problems) {
              const d = distance(p, slot);
              if (d < cost) { cost = d; winner = g; }
            }
          }
          winners[slot].push(winner);
          return cost;
        });
      });
      const assignment = assign(costs);
      const score = assignment.reduce((sum, col, slot) => sum + costs[slot][col], 0);
      if (score >= best) return;
      const selected = assignment.map((col, slot) => winners[slot][col]);
      const seen = new Set();
      for (const g of selected) {
        if (g.names.some(t => seen.has(t))) {
          // Every valid exam either skips g or excludes all its neighbors.
          for (const branch of [pool.filter(h => h !== g),
                                pool.filter(h => h === g || disjoint(g, h))]) {
            if (score < best && capacity(branch) >= count) search(branch);
          }
          return;
        }
        for (const t of g.names) seen.add(t);
      }
      best = score;
      result = selected.map((g, slot) =>
        pick(g.problems.filter(p => distance(p, slot) === costs[slot][assignment[slot]])));
    }
    search(groups);
    return result;
  }

  function select(problems, { min, max, count, seed, spread }) {
    const random = randomFrom(seed);
    const pick = list => list[Math.floor(random() * list.length)];
    let pool = shuffle(group(problems, min, max), random);
    if (!Number.isInteger(count) || count < 1 || count > capacity(pool)) {
      throw new RangeError("Choose a count within the number of compatible problems.");
    }
    const chosen = [];
    if (spread && count > 1 && min < max) {
      const distance = (problem, slot) =>
        ((problem.difficulty - min) * (count - 1) - slot * (max - min)) ** 2;
      return materialize(shuffle(balanced(pool, count, distance, pick), random), random);
    }
    if (pool.every(g => g.names.length === 1)) {
      return materialize(pool.slice(0, count).map(g => pick(g.problems)), random);
    }
    while (chosen.length < count) {
      const [candidate, ...rest] = pool;
      const compatible = rest.filter(g => disjoint(candidate, g));
      if (chosen.length + 1 + capacity(compatible) >= count) {
        chosen.push(pick(candidate.problems));
        pool = compatible;
      } else pool = rest;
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

  return { group, topicNames, capacity, select, listAll, instantiate, format };
})();
if (typeof module !== "undefined" && module.exports) module.exports = ExamSelection;
