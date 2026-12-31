"use strict";
(() => {
  const byId = id => document.getElementById(id);
  const catalog = window.problemSets || [];
  const set = byId("set"), password = byId("password"), unlock = byId("unlock");
  const min = byId("min"), max = byId("max"), count = byId("count"), seed = byId("seed");
  const options = byId("options"), list = byId("problems");
  const selected = () => catalog[set.selectedIndex];
  // Static English labels come from the single HTML layout. Only bundled
  // translation strings may supply markup, never values from the catalog.
  const labels = Array.from(document.querySelectorAll("[data-i18n]"));
  const english = Object.fromEntries(labels.map(el => [el.dataset.i18n, el.innerHTML]));
  const languages = {
    en: {
      ...english,
      calculator: "Calculator", calcClose: "Close calculator", calcReset: "Reset variables", calcList: "List variables",
      line: "Line ", unknown: "Unknown name · ", syntax: "Invalid expression", zero: "Division by zero",
      missingParen: "Expected )", arity: "Wrong argument count · ", domain: "No finite real result", complex: "Expression too complex",
      page: "Exam generator", close: "Close guide", seedLabel: "Random seed",
      placeholder: "Random seed (optional)", pick: "Pick a random seed",
      reuse: "Use this seed in exam settings", printHint: "Print questions without answers",
      difficulty: "Difficulty", show: "Show answer", hide: "Hide answer",
      problems: n => n + (n === 1 ? " problem" : " problems"),
      topics: n => n + (n === 1 ? " topic" : " topics"),
      capacity: n => "Up to " + n + " · No repeated topics",
      exam: total => "Exam · " + total, all: total => "The set contains " + total,
      limits: "Use positive whole numbers for both difficulty limits.",
      order: "Minimum difficulty cannot exceed the maximum.",
      noMatches: "No problems in this range. Widen the limits.",
      invalidCount: n => "Choose a whole number from 1 to " + n + " for this range.",
      calculation: "Couldn’t calculate the answer. Check the input combination and formula."
    },
    et: {
      calculator: "Kalkulaator", calcClose: "Sulge kalkulaator", calcReset: "Lähtesta muutujad", calcList: "Kuva muutujad",
      script: "Skript", results: "Tulemused",
      line: "Rida ", unknown: "Tundmatu nimi · ", syntax: "Vigane avaldis", zero: "Nulliga jagamine",
      missingParen: "Puudub )", arity: "Vale argumentide arv · ", domain: "Tulemus ei ole lõplik reaalarv", complex: "Liiga keeruline avaldis",
      page: "Eksami koostamine", guide: "Juhend", close: "Sulge juhend",
      lock: "Lukusta", settings: "Eksami seaded", reset: "Lähtesta",
      count: "Ülesannete arv", min: "Min raskusaste", max: "Max raskusaste",
      spread: "Jaota ühtlaselt", generate: "Genereeri",
      list: "Kuva kõik", clear: "Tühjenda",
      empty: "Seadista ja vajuta <strong>Genereeri</strong>.<br>Teemad ei kordu.",
      seed: "Seeme", seedLabel: "Juhuarvugeneraatori seeme",
      placeholder: "Seeme (valikuline)", pick: "Vali juhuslik seeme",
      reuse: "Kasuta seda seemet eksami seadetes", print: "Prindi",
      printHint: "Prindi ülesanded ilma vastusteta", difficulty: "Raskusaste",
      show: "Näita vastust", hide: "Peida vastus",
      problems: n => n + (n === 1 ? " ülesanne" : " ülesannet"),
      topics: n => n + (n === 1 ? " teema" : " teemat"),
      capacity: n => "Kuni " + n + " · Teemad ei kordu",
      exam: total => "Eksam · " + total, all: total => "Kogus on " + total,
      limits: "Mõlemad raskusastmed peavad olema positiivsed täisarvud.",
      order: "Minimaalne raskusaste ei tohi ületada maksimaalset raskusastet.",
      noMatches: "Selles vahemikus pole ülesandeid. Laienda vahemikku.",
      invalidCount: n => "Vali ülesannete arv vahemikus 1 kuni " + n + ".",
      calculation: "Vastust ei saanud arvutada. Kontrolli lähteandmeid ja valemit.",
      guideOpen: "Ülesandekogu avamine",
      openHelp: "Vali kogu ja sisesta parool. Näidiskogude parool on <strong>demo</strong>. Kogu vahetamiseks vajuta <strong>Lukusta kogu</strong>.",
      guideBuild: "Eksami koostamine",
      buildHelp: "Tühjade väljade korral kasutatakse kogu vaikeväärtusi. Nupp <strong>Lähtesta</strong> taastab vaikeseaded. Igast teemast valitakse kuni üks ülesanne. Juhuslikuks valikuks etteantud vahemikus eemalda märge <strong>Jaota raskusastmed ühtlaselt</strong>.",
      listHelp: "Nupp <strong>Kuva kõik</strong> näitab iga ülesande üht varianti algses järjekorras. Nupp <strong>Tühjenda</strong> eemaldab ülesanded ekraanilt ja säilitab seaded.",
      guideRepeat: "Valiku kordamine",
      repeatHelp: "Sama kogu, samade seadete ja sama seemnega saad samad ülesanded ja arvväärtused. Tühi seemneväli annab iga kord uue valiku. Seemne taaskasutamiseks klõpsa selle väärtusel eksami kohal.",
      guidePrint: "Kontrollimine ja printimine",
      printHelp: "Nupp <strong>Näita vastust</strong> avab ülesande vastuse. Nupp <strong>Prindi eksam</strong> prindib ülesanded ilma vastuste, teemade ja raskusastmeteta. Igaüks, kes kogu avab, saab kõiki vastuseid vaadata."
    }
  };
  let ui = languages.en;
  function setLanguage(code) {
    const language = Object.hasOwn(languages, code) ? code : "en";
    ui = languages[language];
    document.documentElement.lang = language;
    document.title = "ProblemLab · " + ui.page;
    for (const label of labels) label.innerHTML = ui[label.dataset.i18n];
    byId("closeGuide").setAttribute("aria-label", ui.close);
    seed.placeholder = ui.placeholder;
    seed.setAttribute("aria-label", ui.seedLabel);
    byId("diceButton").title = ui.pick;
    byId("diceButton").setAttribute("aria-label", ui.pick);
    byId("reuseSeed").title = ui.reuse;
    panel.setAttribute("aria-label", ui.calculator);
    for (const button of [toggle, byId("calcClose"), byId("calcReset"), byId("calcList")]) {
      button.title = button === toggle ? ui.calculator : ui[button.id];
      button.setAttribute("aria-label", button.title);
    }
    byId("print").title = ui.printHint;
  }

  let problems = [], assets = {}, defaults = {}, highest, session = 0;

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
    let data, config, images;
    try {
      const payload = await operation;
      data = Array.isArray(payload) ? payload : payload.problems;
      images = payload.assets ?? {};
      config = payload.config ?? {};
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
    assets = images;
    problems = data;
    defaults = config;
    setLanguage(defaults.language ?? "en");
    let lowest = data[0].difficulty;
    highest = lowest;
    for (const p of data) {
      lowest = Math.min(lowest, p.difficulty);
      highest = Math.max(highest, p.difficulty);
    }
    const topics = new Set(data.flatMap(ExamSelection.topicNames)).size;
    byId("course").textContent = entry.name;
    const range = lowest === highest ? String(lowest) : lowest + "–" + highest;
    byId("summary").textContent = [ui.problems(problems.length), ui.topics(topics),
      ui.difficulty + " " + range].join("  ·  ");
    min.placeholder = String(defaults.min_difficulty ?? 1);
    min.max = defaults.max_difficulty ?? highest;
    max.placeholder = String(defaults.max_difficulty ?? highest);
    max.max = defaults.max_difficulty ?? highest;
    byId("spread").defaultChecked = defaults.spread_evenly ?? true;
    options.reset();
    updateSettings();
    byId("empty").prepend(toggle);
    byId("entrance").hidden = true;
    byId("workspace").hidden = false;
    byId("course").focus({preventScroll:true});
    window.scrollTo(0, 0);
  });

  function lock() {
    showCalculator(false);
    resetCalculator();
    script.value = "";
    panel.removeAttribute("style");
    ++session;
    assets = {};
    problems = [];
    defaults = {};
    highest = undefined;
    byId("spread").defaultChecked = true;
    setLanguage("en");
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
    const first = min.value === "" ? (defaults.min_difficulty ?? 1) : min.valueAsNumber;
    const last = max.value === "" ? (defaults.max_difficulty ?? highest) : max.valueAsNumber;
    const available = ExamSelection.capacity(ExamSelection.group(problems, first, last));
    const defaultCount = Math.min(defaults.default_count ?? 5, available);
    count.placeholder = String(defaultCount);
    const n = count.value === "" ? defaultCount : count.valueAsNumber;
    let message = "";
    if ([min, max].some(x => !x.validity.valid) || ![first,last].every(n => Number.isSafeInteger(n) && n >= 1)) {
      message = ui.limits;
    } else if (first > last) {
      message = ui.order;
    } else if (!available) {
      message = ui.noMatches;
    } else if (!count.validity.valid || !Number.isSafeInteger(n) || n < 1 || n > available) {
      message = ui.invalidCount(available);
    }
    byId("capacity").textContent = ui.capacity(ui.problems(available));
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
      if (!math && tag === "img") {
        const key = node.getAttribute("src");
        if (!Object.hasOwn(assets, key)) return;
        const url = assets[key];
        if (typeof url !== "string" || !/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(url)) return;
        const image = document.createElement("img");
        image.alt = node.getAttribute("alt") ?? "";
        if (["left", "right", "center"].includes(node.className)) image.className = node.className;
        for (const attr of ["width", "height"]) {
          const size = node.getAttribute(attr);
          if (/^[1-9][0-9]{0,4}$/.test(size)) {
            image.setAttribute(attr, size);
          } else {
            // HTML dimension attributes accept integers. Apply explicit units as CSS.
            const match = /^([0-9]{1,5}(?:\.[0-9]+)?|\.[0-9]+)(px|em|rem|%)$/.exec(size);
            if (match && +match[1] > 0 && +match[1] <= 99999) image.style[attr] = size;
          }
        }
        image.src = url;
        parent.append(image);
        return;
      }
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
    li.querySelector(".level").textContent = ui.difficulty + " " + problem.difficulty;
    renderText(li.querySelector(".question"), problem.question);
    const answer = li.querySelector(".answer"), button = li.querySelector("button");
    button.querySelector("span").textContent = ui.show;
    answer.id = "answer-" + index;
    button.setAttribute("aria-controls", answer.id);
    button.addEventListener("click", () => {
      if (!answer.hasChildNodes()) renderText(answer, problem.answer);
      answer.hidden = !answer.hidden;
      button.setAttribute("aria-expanded", String(!answer.hidden));
      button.querySelector("span").textContent = answer.hidden ? ui.show : ui.hide;
    });
    return li;
  }

  function clearResults() {
    list.replaceChildren();
    byId("examTitle").textContent = "";
    byId("reuseSeed").textContent = "";
    byId("exam").hidden = true;
    byId("empty").prepend(toggle);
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
      byId("configError").textContent = error.problemTitle
        ? error.problemTitle + " — " + ui.calculation : ui.calculation;
      return;
    }
    list.replaceChildren(...exam.map(renderProblem));
    byId("print").before(toggle);
    byId("empty").hidden = true;
    byId("exam").hidden = false;
    const total = ui.problems(exam.length);
    byId("examTitle").textContent = settings ? ui.exam(total) : ui.all(total);
    byId("seedContainer").style.display = settings ? '' : 'none';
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
  const panel = byId("calculator"), toggle = byId("calcToggle");
  const script = byId("calcScript"), results = byId("calcResults"), calcError = byId("calcError");
  function place(x, y, width, height) {
    const w = document.documentElement.clientWidth, h = document.documentElement.clientHeight;
    width = Math.min(width, w);
    height = Math.min(height, h);
    panel.style.width = width + "px";
    panel.style.height = height + "px";
    panel.style.left = Math.max(0, Math.min(x, w - width)) + "px";
    panel.style.top = Math.max(0, Math.min(y, h - height)) + "px";
  }
  function fit() {
    if (panel.hidden) return;
    const rect = panel.getBoundingClientRect();
    place(rect.x, rect.y, rect.width, rect.height);
  }
  window.addEventListener("resize", fit);
  function showCalculator(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (!open) return;
    if (!panel.style.left) {
      const anchor = toggle.getBoundingClientRect();
      place(anchor.right - panel.offsetWidth, anchor.bottom + 8, panel.offsetWidth, panel.offsetHeight);
    } else fit();
    script.focus({preventScroll:true});
  }
  toggle.addEventListener("click", () => showCalculator(panel.hidden));
  function dismiss() {
    showCalculator(false);
    toggle.focus({preventScroll:true});
  }
  byId("calcClose").addEventListener("click", dismiss);
  panel.addEventListener("keydown", event => {
    if (event.key === "Escape") dismiss();
  });
  for (const handle of [byId("calcBar"), byId("calcGrip")]) {
    handle.addEventListener("pointerdown", start => {
      if (start.button !== 0 || !start.isPrimary || start.target.closest("button")) return;
      start.preventDefault();
      const rect = panel.getBoundingClientRect();
      handle.setPointerCapture(start.pointerId);
      function move(event) {
        if (event.pointerId !== start.pointerId) return;
        const dx = event.clientX - start.clientX, dy = event.clientY - start.clientY;
        if (handle.id === "calcBar") {
          place(rect.x + dx, rect.y + dy, rect.width, rect.height);
        } else {
          place(rect.x, rect.y,
            Math.min(document.documentElement.clientWidth - rect.x, Math.max(220, rect.width + dx)),
            Math.min(document.documentElement.clientHeight - rect.y, Math.max(218, rect.height + dy)));
        }
      }
      handle.addEventListener("pointermove", move);
      handle.addEventListener("lostpointercapture", () => handle.removeEventListener("pointermove", move), {once:true});
    });
  }
  function resetCalculator() {
    Calculator.reset();
    results.value = calcError.textContent = "";
  }
  byId("calcReset").addEventListener("click", () => {
    resetCalculator();
    script.focus();
  });
  byId("calcList").addEventListener("click", () => {
    results.value = Calculator.list();
    results.scrollTop = 0;
    calcError.textContent = "";
  });
  script.addEventListener("keydown", event => {
    if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    const output = Calculator.run(script.value, ui);
    results.value = output.results;
    results.scrollTop = results.scrollHeight;
    calcError.textContent = output.error;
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
      byId("unlockForm").requestSubmit();
    }
  });
  set.addEventListener("change", chooseSet);
  for (const entry of catalog) set.add(new Option(entry.name));
  chooseSet();
})();
