# ProblemLab

Keep the app static and usable offline by opening `web/index.html`. Run commands from the project root. See `README.md` and `examples/` for the authoring format.

## Project files and folders

- `compile_set.py` validates and compiles JSON source files, and encrypts problem sets. Keep its output compatible with `web/decrypt.js` and `web/selection.js`.
- `web/selection.js` handles seeded selection, variable evaluation and formatting. Keep this logic independent of the DOM.
- `web/app.js` manages the interface and translations. Share markup and styles in `web/index.html` and `web/styles.css`. Update English and Estonian together. Restore English on lock.
- Generate `ProblemLab.html` with `python make_portable.py`. Use a temporary `--catalog` for compiler experiments to protect existing sets in `web/sets.js`.
- `examples/` contains the JSON sources of sample problem sets

## Behavior to preserve

- In JSON, an optional first array entry holds `config`. CLI `--name` takes precedence. Validate configured topics during compilation. Keep topic identifiers hidden from students.
- Generate at most one problem per topic within inclusive difficulty limits. Preserve seeded replay. **List all** bypasses these constraints but shares the exam renderer.
- Evaluate `variables` in declaration order in the browser. Draw each record once so its fields stay paired. Round formatted `random` values before dependent formulas. Revealing an answer must reuse the original draw.
- Keep formulas restricted to supported numerical expressions. Never execute source strings as code. Preserve HTML validation and keep passwords and decrypted sets out of logs, storage and network requests.

## Verification

Install dependencies with `python -m pip install -r requirements.txt`. Use Node.js 22+ with Python on PATH. Add regression tests for changed behavior and update examples and documentation when the format changes.

```sh
python -m unittest discover -s tests -v
node --test tests/selection.test.js
```

For UI or packaging changes, use the demo catalog and Playwright Chromium (setup in `README.md`).

```sh
python make_portable.py
python tests/browser.py web/index.html ProblemLab.html
```
