"use strict";
const Calculator = (() => {
  const initial = {
    pi: Math.PI, e: Math.E, deg: Math.PI / 180,
    c: 299792458, h: 6.62607015e-34,
    hbar: 6.62607015e-34 / (2 * Math.PI), k_B: 1.380649e-23,
    N_A: 6.02214076e23, R: 1.380649e-23 * 6.02214076e23,
    q_e: 1.602176634e-19, m_e: 9.1093837139e-31, m_p: 1.67262192595e-27,
    epsilon_0: 8.8541878188e-12, mu_0: 1.25663706127e-6, G: 6.67430e-11, g: 9.80665
  };

  const functions = {
    ln: Math.log, log: (x, base) => base === undefined ? Math.log(x) : Math.log(x) / Math.log(base),
    radians: x => x * (Math.PI / 180), degrees: x => x * (180 / Math.PI)
  };
  
  for (const name of ["abs", "sqrt", "cbrt", "exp", "expm1", "log10", "log2", "log1p", "sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sinh", "cosh", "tanh", "asinh", "acosh", "atanh", "pow", "hypot", "min", "max", "floor", "ceil", "round", "trunc", "sign"]) {
    functions[name] = Math[name];
  }

  let variables;
  function reset() {
    variables = new Map(Object.entries(initial));
  }
  reset();

  const identifier = /^[a-zA-Z_]\w*$/;
  const number = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
  const binary = {
    "+": [1, (a,b) => a+b], "-": [1, (a,b) => a-b],
    "*": [2, (a,b) => a*b], "/": [2, (a,b) => a/b], "%": [2, (a,b) => a%b],
    "^": [3, Math.pow], "**": [3, Math.pow]
  };
  const display = value => ExamSelection.format(value || 0, ".8g");
  const assignment = (name, value) => name + " = " + display(value);

  function evaluate(line, ui) {
    const tokens = line.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[a-zA-Z_]\w*|\*\*|\S/g);
    let pos = 0;
    function take(token) {
      if (tokens[pos] !== token) return false;
      pos++;
      return true;
    }
    function close() {
      if (!take(")")) throw Error(ui.missingParen);
    }
    function check(x) {
      if (!Number.isFinite(x)) throw Error(ui.domain);
      return x;
    }
    function call(name) {
      if (!Object.hasOwn(functions, name)) throw Error(ui.unknown + name);
      const args = [];
      if (!take(")")) {
        do { args.push(expression()); } while (take(","));
        close();
      }
      const fn = functions[name];
      const valid = ["min","max","hypot"].includes(name) ? args.length > 0
        : name === "log" ? [1,2].includes(args.length) : args.length === fn.length;
      if (!valid) throw Error(ui.arity + name);
      if (name === "log" && args[1] === 0) throw Error(ui.domain);
      return check(fn(...args));
    }
    function primary() {
      if (take("(")) {
        const value = expression();
        close();
        return value;
      }
      const token = tokens[pos++] ?? "";
      if (number.test(token)) return check(Number(token));
      if (!identifier.test(token)) throw Error(ui.syntax);
      if (take("(")) return call(token);
      if (!variables.has(token)) throw Error(ui.unknown + token);
      return variables.get(token);
    }
    // Powers associate to the right and bind more tightly than a leading sign.
    function expression(minimum = 1) {
      let value = take("-") ? -expression(3) : take("+") ? expression(3) : primary();
      while (Object.hasOwn(binary, tokens[pos])) {
        const operator = tokens[pos];
        const [priority, apply] = binary[operator];
        if (priority < minimum) break;
        pos++;
        const rhs = expression(priority === 3 ? priority : priority + 1);
        if ((operator === "/" || operator === "%") && rhs === 0) throw Error(ui.zero);
        value = check(apply(value, rhs));
      }
      return value;
    }
    const name = tokens[1] === "=" && identifier.test(tokens[0]) ? tokens[0] : null;
    if (name) pos = 2;
    const value = expression();
    if (pos !== tokens.length) throw Error(ui.syntax);
    if (!name) return display(value);
    variables.set(name, value);
    return assignment(name, value);
  }

  function run(script, ui) {
    const results = [];
    let error = "";
    for (const [index, line] of script.split(/\r?\n/).entries()) {
      if (!line.trim()) continue;
      try {
        results.push(evaluate(line, ui));
      } catch (err) {
        error = ui.line + (index + 1) + " · " + (err instanceof RangeError ? ui.complex : err.message);
        break;
      }
    }
    return {results: results.join("\n"), error};
  }
  return {run, reset, list: () => Array.from(variables, ([k,v]) => assignment(k,v)).join("\n")};
})();
