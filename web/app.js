"use strict";
(() => {
  const byId = id => document.getElementById(id);
  const catalog = window.problemSets || [];
  const set = byId("set"), password = byId("password"), unlock = byId("unlock");
  const min = byId("min"), max = byId("max"), count = byId("count"), seed = byId("seed");
  const options = byId("options"), list = byId("problems");
  const selected = () => catalog[set.selectedIndex];
  const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
  let problems = [], low, high, session = 0;

  function showPassword(visible) {
    const button = byId("seePassword");
    password.type = visible ? "text" : "password";
    button.title = visible ? "Hide password" : "Show password";
    button.setAttribute("aria-label", button.title);
    button.querySelector("use").setAttribute("href", visible ? "#eye-off" : "#eye");
  }

  function chooseSet() {
    const entry = selected();
    byId("demo").hidden = !entry?.demo;
    const icon = /chem/i.test(entry?.name) ? "#flask" : /phys/i.test(entry?.name) ? "#atom" : "#layers";
    document.querySelector(".set-icon use").setAttribute("href", icon);
    password.value = "";
    showPassword(false);
    byId("unlockError").textContent = "";
    if (!window.crypto?.subtle || !entry || entry.v !== 1) {
      byId("unlockError").textContent = !window.crypto?.subtle
        ? "Web Crypto is unavailable. Use HTTPS, localhost or a compatible browser."
        : !entry ? "No sets found. Add a set with the local compiler." : "Unsupported set version.";
      password.disabled = unlock.disabled = true;
      byId("demo").hidden = true;
    } else {
      password.disabled = unlock.disabled = false;
    }
  }

  function setBusy(busy) {
    for (const el of [set, password, unlock, byId("seePassword"), byId("demo")]) el.disabled = busy;
    unlock.querySelector("span").textContent = busy ? "Unlocking…" : "Unlock";
  }

  byId("unlockForm").addEventListener("submit", async event => {
    event.preventDefault();
    if (unlock.disabled) return;
    const entry = selected(), current = ++session;
    const operation = decryptSet(entry, password.value);
    password.value = "";
    showPassword(false);
    byId("unlockError").textContent = "";
    setBusy(true);
    let data;
    try {
      data = await operation;
      if (!Array.isArray(data) || !data.length) throw new Error("Empty set");
    } catch {
      if (current !== session) return;
      byId("unlockError").textContent = "Couldn’t open this set. Check the password or the set file.";
      setBusy(false);
      password.focus();
      return;
    }
    if (current !== session) return;
    setBusy(false);
    problems = data;
    low = high = data[0].difficulty;
    for (const p of data) {
      low = Math.min(low, p.difficulty);
      high = Math.max(high, p.difficulty);
    }
    const topics = ExamSelection.group(data, low, high).length;
    byId("course").textContent = entry.name;
    byId("summary").textContent = [plural(problems.length, "problem"), plural(topics, "topic"),
      "Difficulty " + low + (low === high ? "" : "–" + high)].join("  ·  ");
    min.placeholder = String(low);
    max.placeholder = String(high);
    options.reset();
    updateSettings();
    byId("entrance").hidden = true;
    byId("workspace").hidden = false;
    byId("course").focus({preventScroll:true});
    window.scrollTo(0, 0);
  });

  function lock() {
    ++session;
    problems = [];
    low = high = undefined;
    clearResults();
    for (const id of ["course", "summary", "configError", "capacity"]) {
      byId(id).textContent = "";
    }
    options.reset();
    min.placeholder = max.placeholder = count.placeholder = "";
    byId("workspace").hidden = true;
    byId("entrance").hidden = false;
    setBusy(false);
    chooseSet();
    window.scrollTo(0, 0);
  }

  function randomSeed() {
    return crypto.getRandomValues(new Uint32Array(2)).join("-");
  }

  function updateSettings() {
    if (!problems.length) return;
    const first = min.value === "" ? low : min.valueAsNumber;
    const last = max.value === "" ? high : max.valueAsNumber;
    const available = ExamSelection.group(problems, first, last).length;
    const defaultCount = Math.min(5, available);
    count.placeholder = String(defaultCount);
    const n = count.value === "" ? defaultCount : count.valueAsNumber;
    let message = "";
    if ([min, max].some(x => !x.validity.valid) || ![first,last].every(Number.isSafeInteger)) {
      message = "Use whole numbers for both difficulty limits.";
    } else if (first > last) {
      message = "Minimum difficulty cannot exceed the maximum.";
    } else if (!available) {
      message = "No problems in this range. Widen the limits.";
    } else if (!count.validity.valid || !Number.isSafeInteger(n) || n < 1 || n > available) {
      message = "Choose a whole number from 1 to " + available + " for this range.";
    }
    byId("capacity").textContent = plural(available, "topic") + " available · One per topic";
    byId("configError").textContent = message;
    byId("generate").disabled = !!message;
    if (!message) return {min:first, max:last, count:n, spread:byId("spread").checked};
  }

  // Only copy inert markup and typesetting elements into the live document.
  const htmlTags = new Set("p br sub sup strong b em i u small span div ol ul li code var table thead tbody tr th td".split(" "));
  const mathTags = new Set(("math semantics mrow mi mn mo mtext mspace ms mfrac msqrt mroot mstyle " +
    "merror mpadded mphantom mfenced menclose msub msup msubsup munder mover munderover " +
    "mmultiscripts mprescripts none mtable mtr mtd maligngroup malignmark").split(" "));
  const mathAttrs = new Set(("display mathvariant displaystyle scriptlevel accent accentunder stretchy " +
    "width height depth fence separator columnalign rowalign columnspacing rowspacing " +
    "linethickness lspace rspace largeop symmetric movablelimits form notation").split(" "));
  const mathNS = "http://www.w3.org/1998/Math/MathML";

  function renderText(element, source) {
    const template = document.createElement("template");
    template.innerHTML = source;
    function append(parent, node) {
      if (node.nodeType === Node.TEXT_NODE) {
        parent.append(document.createTextNode(node.data));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.localName;
      const math = node.namespaceURI === mathNS;
      if (!(math ? mathTags : htmlTags).has(tag)) return;
      const copy = math ? document.createElementNS(mathNS, tag) : document.createElement(tag);
      if (math) {
        for (const attr of node.attributes) {
          if (mathAttrs.has(attr.name)) copy.setAttribute(attr.name, attr.value);
        }
      }
      for (const child of node.childNodes) append(copy, child);
      parent.append(copy);
    }
    const block = template.content.querySelector("p,div,ol,ul,table");
    const parent = block ? element : document.createElement("p");
    for (const node of template.content.childNodes) append(parent, node);
    if (!block) element.append(parent);
  }

  function renderProblem(problem, index) {
    const li = byId("problemTemplate").content.firstElementChild.cloneNode(true);
    li.querySelector(".num").textContent = index + 1;
    const heading = li.querySelector(".topic");
    heading.textContent = problem.title || "";
    heading.hidden = !problem.title;
    li.querySelector(".level").textContent = "Difficulty " + problem.difficulty;
    renderText(li.querySelector(".question"), problem.question);
    const answer = li.querySelector(".answer"), button = li.querySelector("button");
    answer.id = "answer-" + index;
    button.setAttribute("aria-controls", answer.id);
    button.addEventListener("click", () => {
      if (!answer.hasChildNodes()) renderText(answer, problem.answer);
      answer.hidden = !answer.hidden;
      button.setAttribute("aria-expanded", String(!answer.hidden));
      button.querySelector("span").textContent = answer.hidden ? "Show answer" : "Hide answer";
    });
    return li;
  }

  function clearResults() {
    list.replaceChildren();
    byId("examTitle").textContent = "";
    byId("reuseSeed").textContent = "";
    byId("exam").hidden = true;
    byId("empty").hidden = false;
  }

  function showResults(settings) {
    const drawSeed = seed.value.trim() || randomSeed();
    let exam;
    try {
      exam = settings
        ? ExamSelection.select(problems, {...settings, seed: drawSeed})
        : ExamSelection.listAll(problems, drawSeed);
    } catch (error) {
      clearResults();
      byId("configError").textContent = error.message;
      return;
    }
    list.replaceChildren(...exam.map(renderProblem));
    byId("empty").hidden = true;
    byId("exam").hidden = false;
    const total = plural(exam.length, "problem");
    byId("examTitle").textContent = settings ? "Exam · " + total : "Total " + total + " in the set";
    byId("reuseSeed").textContent = drawSeed;
    byId("examTitle").focus({preventScroll:true});
    if (matchMedia("(max-width:840px)").matches || byId("exam").getBoundingClientRect().top < 0) {
      byId("exam").scrollIntoView({block:"start"});
    }
  }

  options.addEventListener("input", updateSettings);
  options.addEventListener("reset", () => queueMicrotask(updateSettings));
  options.addEventListener("submit", event => {
    event.preventDefault();
    const settings = updateSettings();
    if (settings) showResults(settings);
  });
  byId("listAll").addEventListener("click", () => {
    updateSettings();
    showResults(null);
  });
  byId("clearResults").addEventListener("click", () => {
    clearResults();
    updateSettings();
  });

  byId("reuseSeed").addEventListener("click", () => {
    seed.value = byId("reuseSeed").textContent;
    seed.focus();
    seed.select();
  });
  byId("diceButton").addEventListener("click", () => {
    seed.value = randomSeed();
    seed.focus();
  });
  byId("print").addEventListener("click", () => window.print());
  byId("relock").addEventListener("click", () => { lock(); set.focus(); });
  window.addEventListener("pagehide", lock);
  byId("closeGuide").addEventListener("click", () => byId("guide").close());
  byId("guideButton").addEventListener("click", () => byId("guide").showModal());
  byId("seePassword").addEventListener("click", () => showPassword(password.type === "password"));
  byId("demo").addEventListener("click", () => {
    if (selected()?.demo) {
      password.value = "demo";
      byId("unlockError").textContent = "";
      password.focus();
    }
  });
  set.addEventListener("change", chooseSet);
  for (const entry of catalog) set.add(new Option(entry.name));
  chooseSet();
})();
