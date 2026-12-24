# ProblemLab

ProblemLab generates printable numerical exams from password-protected physics and chemistry problem sets. The browser does all the interactive work. Python is used only when an author builds a set.

## Try it in a minute

1. Extract the archive and open `web/index.html` in a recent browser with Web Crypto and MathML support. Keep the directory structure intact.
2. Select **General Physics** or **General Chemistry**. Choose **Use demo password** or type `demo`, then select **Unlock set**.
3. For an exact example, open **General Physics**, leave the default settings alone, enter `85` in **Random seed** and select **Generate**. The first problem uses 380 nm and 3.2 mA. **Show answer** gives a responsivity of 0.306 mA/mW and a radiant flux of 10.4 mW.
4. Select **Print exam** for a student copy without solutions, topics, difficulties or the seed. Use your browser’s print dialog to save a PDF. Select **Lock set** to clear the page and switch sets.

**Keep the instructor password private.** Anyone who can unlock a set can read all its questions and answers. For a closed exam, distribute only the printed questions or the resulting PDF.

## Updating an existing installation

The compiler accepts only the unified `variables` format. Convert existing source files before rebuilding. Merge the former input and output fields in dependency order. Give every intermediate calculation its own name and put only its right-hand expression in `formula`. Move the question and solution text to `problem` and `answer`. Use strict JSON without trailing commas.

Rebuild sets that use `rows` before deploying the updated JavaScript. Put the former list of rows in a single variable’s `choices` array. Refer to its fields with dot notation. Keep your own catalog and recompile affected sets with `--replace`. The included `web/sets.js` contains public samples only.

**Generate** draws inputs, evaluates the formulas in order and formats the question and solution in the browser. **Show answer** reveals the result for that same draw. No arbitrary JavaScript is evaluated. A numerical error such as division by zero stops generation and identifies the problem by title if present. Group related values in records. The browser uses double-precision numbers, so keep exact integer calculations within the safe integer range. Transcendental functions may differ from Python in the last digits.

For independent products of up to 2³² combinations, the browser decodes a single seeded index into the individual choices, preserving the previous sampling order. Larger products use a separate draw per input. Neither path builds the product.

## Prepare a set

Use Python 3.10 or later. Open a terminal in the extracted `ProblemLab` directory. On Windows, `py` can replace `python`. A virtual environment is optional.

```sh
python -m pip install -r requirements.txt
python compile_set.py examples/photodiode.json --preview
python compile_set.py examples/photodiode.json --name "Photodetectors"
```

The last command asks twice for a new password without echoing it. Use a strong, unique passphrase. Open or reload `web/index.html` and choose **Photodetectors**. The web app needs no Python installation, network access, CDN, account or database.

The authoring dependencies are `cryptography` for AES-GCM and Pandoc for LaTeX. The requirements file installs a bundled Pandoc through `pypandoc_binary`. If Pandoc is on your PATH, or if you use no LaTeX, you can install `cryptography` alone.

### Manage the catalog

```sh
python compile_set.py --list
python compile_set.py examples/physics.json --check
python compile_set.py examples/photodiode.json --name "Photodetectors" --replace
python compile_set.py --remove "General Physics"
python compile_set.py --remove "General Chemistry"
```

- `--check` evaluates all discrete combinations without saving. For each combination it samples the random ranges together at their midpoints, lower bounds and upper bounds. This optional exhaustive check can take a long time. Normal compilation validates all input values and tests the first discrete combination with ranges at their midpoints. `--preview` also prints the first compiled question and answer for each problem as HTML.
- Each compilation updates just the named entry in `web/sets.js`. The other sets retain their passwords. Updating an existing name requires `--replace`. Supply the original password or choose a new one.
- `--remove` deletes the named entry from the local catalog. Keep a backup of your editable sources. The compiled catalog cannot recover a lost password. Anyone who unlocks a new set can inspect its formula logic.
- `--catalog PATH` selects an alternative catalog for any command. The default website reads the file named `sets.js` next to `index.html`.
- `--demo` deliberately uses the public password `demo` and enables the fill button. Use it only for public examples.
- An omitted `--name` uses the file name without its extension. Set names are public. Use the same exact spelling for `--remove`.

### Publish

Upload **only the contents of `web/`** to an HTTPS static host. Preserve all relative paths, including `fonts/`. After updating sets, upload the new `web/sets.js` and refresh the browser cache if needed. Keep all source JSON outside the public directory.

For a single portable HTML file, run the following command after compiling your sets.

```sh
python make_portable.py
```

This writes `ProblemLab.html` in the project directory with the current encrypted catalog, scripts, styles, illustration and fonts embedded. You can rename that file to `index.html` when publishing it on its own. Regenerate it after changes. Its content security policy is tied to the exact script and style contents.

If your browser restricts local files, serve the public directory on the loopback interface and open [the local page](http://127.0.0.1:8000/).

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory web
```

## Write a problem

Use a UTF-8 JSON object for one problem or an array of objects for a set.

### Variables and formulas

An optional `title` supplies a student-facing heading. Every problem has a `topic`, integer `difficulty`, an ordered `variables` object, and two strings named `problem` and `answer`. Use an empty object for a fixed question. Both strings may reference any defined variable using `{name}`.

- Use `choices` for independent alternatives. The browser samples one value from each list.
- Use `random` for a seeded numerical draw between two bounds.
- Use `formula` for a single numerical expression referencing constants and previously defined variables. Keep the keys in dependency order. Do not sort them alphabetically. Assignments, multiple statements, forward references and cycles are rejected.
- Use optional `format` and `unit` fields for display. Only explicitly formatted random draws are rounded before calculations. Helper variables need never appear in the text.
- An optional `comment` on any variable stays in the source file. The compiler omits it from the encrypted data.

The complete `examples/raman.json` example is available in the **Ramani nihe** demo. Its two lists generate 16 combinations. The remaining three quantities are calculated in order.

```json
{
  "topic": "Ramani nihe",
  "difficulty": 3,
  "variables": {
    "incident": {
      "choices": [
        514.5,
        532,
        633,
        780
      ],
      "format": ".1f",
      "unit": "nm"
    },
    "shift": {
      "choices": [
        14,
        19,
        32,
        46
      ],
      "comment": "change of wavelength"
    },
    "scattered": {
      "formula": "incident + shift",
      "format": ".1f",
      "unit": "nm"
    },
    "wavenumbers": {
      "formula": "1e7 / incident - 1e7 / scattered",
      "format": ".1f",
      "unit": "cm<sup>&minus;1</sup>",
      "comment": "frequency in wavenumbers"
    },
    "frequency": {
      "formula": "1e-10 * speed_of_light * wavenumbers",
      "format": ".3g",
      "unit": "THz"
    }
  },
  "problem": "Laserkiir lainepikkusega {incident} hajub teatud molekulidel. Hajunud kiirguse spektris täheldatakse nõrka täiendavat spektrijoont lainepikkusel {scattered}. Eeldades, et see on tingitud Raman-hajumisest, kui suur on molekuli võnkesagedus (THz)?",
  "answer": "Molekuli võnkesagedus on {wavenumbers} ehk {frequency}."
}
```

### Random numerical ranges

Give each variable exactly one of `choices`, `random` or `formula`. A range uses two finite numbers in ascending order. Equal bounds give a constant. Each variable gets one independent draw per problem, shared by every occurrence in the question, solution and formulas. Reusing the seed and settings reproduces those draws.

```json
{
  "topic": "Waves",
  "difficulty": 2,
  "variables": {
    "frequency": {"random": [200, 600], "format": ".1f", "unit": "Hz"},
    "wavelength": {"formula": "343 / frequency", "format": ".3g", "unit": "m"}
  },
  "problem": "A sound wave has a frequency of {frequency}. Find its wavelength at a sound speed of 343&nbsp;m/s.",
  "answer": "The wavelength is {wavelength}."
}
```

The browser samples uniformly over the continuous interval, then rounds using the specified format before evaluating formulas. Use `.0f` or `d` for whole numbers, `.1f` for tenths, `.3g` for three significant digits, or `.2e` for scientific notation with two decimal places. Rounding a continuous draw can make endpoint values less frequent. Use `choices` to give each listed value equal probability.

The compiler finds the first and last representable values inside the bounds and rejects empty ranges. For example, `[1.01, 1.99]` with `.1f` gives values from 1.1 through 1.9. Omit `format` to keep the full draw for calculations and use the standard `.6g` display. Choose an explicit format whenever the student should calculate from the exact displayed data.

The Python preview uses the midpoint. The optional range checks sample three positions and cannot cover every possible draw.

### Strings and records

A `choices` list contains either numbers, HTML strings, or records. Use a string directly in the question or answer, for example `"direction": {"choices": ["north", "south"]}` and `{direction}`. Text uses the same HTML rules as the templates. Formulas and LaTeX value slots require numbers.

The browser draws one record per list. Fields in a record stay together. Other variables draw independently, including any additional record lists. In this example two gases, two masses and two sample labels give eight combinations.

```json
{
  "topic": "Amount of substance",
  "difficulty": 1,
  "variables": {
    "sample": {"choices": ["A", "B"]},
    "gas": {
      "choices": [
        {"molecule": "O<sub>2</sub>", "molar_mass": 32.00},
        {"molecule": "NH<sub>3</sub>", "molar_mass": 17.03}
      ]
    },
    "mass": {"choices": [5, 12], "unit": "g"},
    "M": {"formula": "gas.molar_mass", "format": ".2f", "unit": "g/mol"},
    "amount": {"formula": "mass / gas.molar_mass", "format": ".3g", "unit": "mol"}
  },
  "problem": "Sample {sample} contains {mass} of {gas.molecule}. How many moles are present? Use {M}.",
  "answer": "Sample {sample} contains {amount} of {gas.molecule}."
}
```

Use the same field names and types in each record. Fields hold numbers or strings one level deep. Use identifier names such as `molar_mass`. Reference a field directly as `{gas.molecule}` or `{gas.molar_mass}`. Numeric fields also work in LaTeX as `@{gas.molar_mass}`. For custom precision or a unit, define a numeric variable such as `M` above. See the thin lens and titration problems for correlated measurements.

### Numbers, units and calculations

- Calculations with discrete choices use the original numbers. Pick inputs that display at the intended precision. The compiler does not infer unit conversions. In the photodiode example, the formula converts nanometres to metres. A/W has the same numerical value as mA/mW.
- Use Python formats such as `.0f` for whole numbers, `.2f` for two decimal places, `.3g` for three significant figures with trailing zeros removed, and `.2e` for scientific notation. The default is `.6g`. Integer inputs also accept `d`. Units are optional and separated by a nonbreaking space.
- Scientific notation renders as 1.6 × 10⁻¹⁹ in questions and solutions. Formats `e` and `E` always use powers of ten. General formats `g` and `G` switch to them when the rounded exponent is below −4 or at least the precision. Explicit fixed-point formats remain fixed. Units follow the exponent.
- Use variable names such as `mass` and `heat_capacity`. The compiler accepts numeric literals, previous names, parentheses, unary signs, `+`, `-`, `*`, `/`, `%` and `**` for powers.
- Functions include `abs`, `min`, `max`, `round`, `sqrt`, `exp`, `log` (natural by default), `log10`, `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `atan2`, `radians`, `degrees`, `hypot`, `floor` and `ceil`. Trigonometric functions use radians.
- Constants include `pi`, `e`, `speed_of_light`, `planck_const`, `elementary_charge`, `electron_mass`, `avogadro_const`, `boltzmann_const`, `gas_const` and `standard_gravity`. Physical constants use SI units. The values are defined in `CONSTANTS` in the compiler.
- The formula interpreter accepts a restricted set of Python expressions. It rejects imports, attribute access, loops and arbitrary calls. Check the physical assumptions and numerical answers yourself before using an exam.

### Formatting and LaTeX

Plain text becomes a paragraph. For HTML use `p`, `br`, `sub`, `sup`, `strong`, `b`, `em`, `i`, `u`, `small`, `span`, `div`, `ol`, `ul`, `li`, `code`, `var`, `table`, `thead`, `tbody`, `tr`, `th` and `td` without attributes. For example, `H<sub>2</sub>SO<sub>4</sub>` and `m/s<sup>2</sup>` work in text or unit fields.

Enclose inline LaTeX in single dollar signs. Double each backslash when writing JSON. Within math, braces belong to LaTeX. Use `@{name}` to insert only the formatted number inside a formula. Supply the mathematical unit yourself. A literal dollar sign in JSON text is `\\$`.

```json
{
  "topic": "Sound",
  "difficulty": 2,
  "variables": {
    "frequency": {"choices": [440, 880], "unit": "Hz"},
    "wavelength": {"formula": "343 / frequency", "format": ".3g", "unit": "m"}
  },
  "problem": "A wave has frequency {frequency} and speed 343&nbsp;m/s. Find $\\lambda$ using $v=f\\lambda$.",
  "answer": "From $\\lambda = \\frac{v}{f}$, the wavelength is {wavelength}."
}
```

Pandoc converts supported LaTeX to MathML at compile time. Unsupported commands stop compilation. Use standard mathematical commands and HTML for chemical subscripts. Full TeX packages and custom preambles are outside the template format.

## Selection and reproducibility

Blank limits use the minimum and maximum difficulties in the set. A blank count selects up to five eligible topics. A request exceeding the available topic count displays a validation message.

With **Spread difficulties evenly** checked, the app places equally spaced targets between the two limits and assigns each to a distinct topic. A minimum-cost assignment minimizes the sum of squared deviations from the target levels. The seed affects ties, order and the numerical variants. For one question, a single difficulty, or when balancing is off, the app randomly samples distinct eligible topics and then one eligible problem per topic.

A blank seed creates a fresh draw. Click the displayed seed to put it back in the settings. Reproduction requires the same source data and order, settings, seed and selection code. Save the original catalog and code with any exam you need to reproduce. A seed is a selection aid and has no role in encryption.

## Boundaries and maintenance

The compiler stores templates, choice lists, formats and a restricted expression tree. It encrypts the set with AES-256-GCM. It derives a separate key from each UTF-8 password using PBKDF2-HMAC-SHA-256 with 600,000 iterations, a fresh 16-byte salt and a fresh 12-byte GCM nonce. The public set name is authenticated. The browser uses Web Crypto. It sends no password or decrypted material to a server and writes no application data to local storage.

The public catalog exposes set names, demo flags and approximate sizes. An observer can download it, so choose long private passphrases. Serve the app from a trusted HTTPS origin. A compromised page could capture passwords. Locking removes the app’s references to the bank and clears displayed content. Browsers do not guarantee immediate memory erasure. Anyone who knows a password can inspect the complete decrypted set. Replacing a file does not recall copies already downloaded.

The bundled fonts are DM Sans and Latin Modern Math. Their license and attribution files are under `web/fonts/`.

### Tests

Run the following from the project directory. The JavaScript tests use Node.js 22 or later with `python` on PATH. Set the `PYTHON` environment variable if you use a different Python executable.

```sh
python -m unittest discover -s tests -v
node --test tests/selection.test.js
```

For an optional browser check, keep the original demo sets in the catalog and run the following.

```sh
python -m pip install playwright
python -m playwright install chromium
python make_portable.py
python tests/browser.py web/index.html ProblemLab.html
```
