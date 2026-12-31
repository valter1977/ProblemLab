# ProblemLab

<img src="problemlab.png" style="width: 90%; display: block; margin: 0 auto 5px auto;" />

ProblemLab generates a printable listing (**exam**) of randomly selected problems from a password-protected problem set, compiled from special JSON-formatted source files. The browser does all the interactive work. Python is required only when building a problem set. The web app needs no network access, CDN, account or database.

The program was mostly vibecoded with the help of GPT-6.3 Astra.

## Demo

1. Extract the archive and open `web/index.html` in a modern browser with Web Crypto and MathML support. Keep the directory structure intact.
2. Select **Physics** and then click **Use demo password** (or type `demo` and click **Unlock set**).
3. Click **List all** to get an overview of the entire set or click **Generate** to select randomly the specified number of problems without repeating a topic.
4. Click **Print exam** for a student copy without answers. Use your browser’s print dialog to save a PDF. Click **Lock set** to clear the page and return to the problem set selection view.

If your browser restricts local files, serve the public directory on the loopback interface and open [the local page](http://127.0.0.1:8000/).

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory web
```

## Calculator

Click the calculator icon to open an on-screen calculator. The calculator panel is draggable, resizable, stays in place while scrolling, and is excluded from printouts.

Press <kbd>Enter</kbd> to evaluate the expressions and <kbd>Shift</kbd>+<kbd>Enter</kbd> for a new line. Blank lines are ignored. A failed line stops execution and leaves earlier results and assignments intact. The list button displays current variables. The reset button restores the initial variables and keeps the script. The state of the calculator is preserved until you lock the set.

```text
wavelen = 532e-9
energy = h*c/wavelen
energy/q_e
```

Names are case-sensitive. Values retain full JavaScript number precision between lines. Results show up to eight significant digits. Both `^` and `**` raise a number to a power. Use explicit multiplication and a decimal point. Angles are in radians. Use `radians` and `degrees` (or the constant `deg`) for angular conversions. The functions `ln(x)` and `log(x)` give the natural logarithm. Other options include `log(x, base)`, `log10`, `log2`, `exp`, `sqrt`, `cbrt`, trigonometric and hyperbolic functions, `abs`, `min`, `max`, `floor`, `ceil` and `round`.

Initial variables include `pi`, `e`, `deg` and several physical constants in SI units: `c` (speed of light), `h` and `hbar` (Planck and reduced Planck constants), `k_B` (Boltzmann constant), `N_A` (Avogadro constant), `R` (gas constant), `q_e` (elementary charge), `m_e` and `m_p` (electron and proton masses), `epsilon_0` (vacuum permittivity), `mu_0` (vacuum permeability), `G` (gravitational constant) and `g` (standard gravity).

## Compile a set and manage the catalog

Use Python 3.10 or later. Open a terminal in the extracted `ProblemLab` directory. On Windows, `py` can replace `python`. A virtual environment is optional.

```sh
python -m pip install -r requirements.txt
```

The authoring dependencies are `cryptography` for AES-GCM and Pandoc for LaTeX. The requirements file installs a bundled Pandoc through `pypandoc_binary`. If Pandoc is on your PATH, or if you use no LaTeX, you can install `cryptography` alone.

```sh
python compile_set.py examples/physics.json --replace
python compile_set.py --list
python compile_set.py examples/physics.json --check
python compile_set.py examples/physics.json --preview
python compile_set.py examples/physics.json --name "Physics"
python compile_set.py --remove "Physics"
```

- The first command is the main compilation command. It validates the JSON source, all input values and tests the first discrete combination with ranges at their midpoints. Thereafter it asks twice for a new password without echoing it. Use a strong, unique passphrase. Each compilation updates just the named entry in `web/sets.js`. The other sets retain their passwords. Updating an existing name requires `--replace`.
- The set name comes from `--name`, then `config.name`, then the source file stem, in that order. Set names are public. Use the same exact spelling for `--remove`.
- `--check` evaluates every combination of `choices` and sampled `random` values without saving. It stops at the first failure and reports the problem, input values and error.
- `--preview` prints questions and answers as HTML without saving.
- `--remove` deletes the named entry from the local catalog. Keep a backup of your editable sources. The compiled catalog cannot recover a lost password.
- `--catalog PATH` selects an alternative catalog for any command. The default website reads the file named `sets.js` next to `index.html`.
- `--demo` deliberately uses the public password `demo` and enables the fill button. Use it only for public examples.

**Keep the instructor password private.** Anyone who can unlock a set can read all its questions and answers. For a closed exam, distribute only the printed questions or the resulting PDF.

## Publish

Upload **only the contents of `web/`** to an HTTPS static host. Preserve all relative paths, including `fonts/`. After updating sets, upload the new `web/sets.js` and refresh the browser cache if needed. Keep all source JSON outside the public directory.

For a single portable HTML file, run the following command after compiling your sets.

```sh
python make_portable.py
```

This writes `ProblemLab.html` in the project directory with the current encrypted catalog, scripts, styles, illustration and fonts embedded. You can rename that file to `index.html` when publishing it on its own. Regenerate it after changes. Its content security policy is tied to the exact script and style contents.

## Basic JSON format and configuration

A problem set is described as an array of UTF-8 JSON objects. Optinally, you can insert a single `config` object at the start of the array. Keep all problem objects at the same level. The compiler counts and numbers only the problems.

```json
[
  {
    "config": {
      "name": "Physics",
      "language": "en",
      "min_difficulty": 1,
      "max_difficulty": 5,
      "default_count": 3,
      "spread_evenly": true,
      "topics": ["mechanics", "optics", "circuits"]
    }
  },
  {
    "title": "Thin lens",
    "topic": "optics",
    "difficulty": 2,
    "variables": {
      "focal_length": {
        "choices": [12.5, 15, 17.5, 20],
        "format": ".0f", "unit": "cm"
      },
      "offset": {
        "random": [10, 20, 0.2]
      },
      "object_distance": {
        "formula": "focal_length + offset", "format": ".0f", "unit": "cm"
      },
      "image_distance": {
        "formula": "1 / (1 / focal_length - 1 / object_distance)",
        "format": ".3g",
        "unit": "cm"
      },
      "magnification": {
        "formula": "-image_distance / object_distance",
        "format": ".3g"
      }
    },
    "question": "An object is placed {object_distance} in front of a thin converging lens of focal length {focal_length}. Determine the image distance and the signed transverse magnification.",
    "answer": "The image distance is {image_distance} on the far side. The magnification is {magnification}."
  }
]
```

Use `"topic": "speed"` or `"topic": ["speed"]` for a single topic and `"topic": ["speed", "energy"]` for multiple topics. If selected, it rules out every other problem tagged with the same topics. Topic arrays must contain at least one name, with no blanks or duplicates. Selection ignores surrounding whitespace, capitalization and differences in Unicode normalization. When `config.topics` is present, each name must also match an entry exactly.

An optional `title` supplies a student-facing heading. Every problem has a `topic`, positive integer `difficulty`, an optional ordered `variables` object, and two strings named `question` (or `problem`) and `answer`. The latter specify the templates for question and answer, and both may reference any defined variable using `{variable_name}`.

The configuration settings are as follows.

| Optional key | Default | Behavior |
| --- | --- | --- |
| `name` | Source file stem | Public catalog name. The command-line option `--name` takes precedence. |
| `language` | `en` | Choose `en` for English or `et` for Estonian. The interface and guide switch after unlocking. Authors supply the actual problem and answer text. |
| `min_difficulty` | 1 | Initial lower limit, inclusive. |
| `max_difficulty` | Unlimited | Initial upper limit, inclusive. Omit the field for unlimited difficulty. The highest available level supplies the endpoint for balancing. |
| `default_count` | 5 | The suggested count is capped at the maximum number of problems with no shared topics. |
| `spread_evenly` | `true` | Initial checkbox state. |
| `topics` | Any topic | Nonempty list of allowed topic strings. Spelling, capitalization and whitespace must match exactly. Unused topics are allowed. |

To add a language, register its code in `LANGUAGES` in the compiler and add a dictionary to `languages` in `web/app.js`. The layout is shared. The English labels in the page supply the original text when switching back.

## Variables and formulas

Give each variable exactly one of `value`, `choices`, `random` or `formula`.

- Use `value` for a fixed numeric or string value, for example `"gravity": {"value": 9.81, "unit": "m/s²"}` or `"direction": {"value": "north"}`. Constants consume no random draws. Numeric constants retain their full precision in formulas. Strings follow the same HTML rules as text choices and cannot use `format`, `unit`, formulas or LaTeX slots.
- Use `choices` for independent alternatives. The browser samples one value from each list.
- Use `random` for a seeded numerical draw between two bounds.
- Use `formula` for a single numerical expression referencing constants and previously defined variables. Keep the keys in dependency order. Do not sort them alphabetically. Assignments, multiple statements, forward references and cycles are rejected.
- Use optional `format` and `unit` fields for display. Only explicitly formatted continuous draws are rounded before calculations. Helper variables need never appear in the text.
- An optional `comment` on any variable stays in the source file. The compiler omits it from the encrypted data.

Each random variable gets one independent draw per problem, shared by every occurrence in the question, answer and formulas. Reusing the seed and settings reproduces the random draws.

With a positive third number, `random` is shorthand for equally likely discrete `choices`. Start at the minimum and add the step until the next value would exceed the maximum.

| Stepped range | Equivalent choices |
| --- | --- |
| `[15, 35, 5]` | `[15, 20, 25, 30, 35]` |
| `[10, 17, 2]` | `[10, 12, 14, 16]` |
| `[0, 0.3, 0.1]` | `[0, 0.1, 0.2, 0.3]` |

The compiler expands each stepped range into a list of up to 1,000,000 values. The equivalent list gives the same seeded results. As with other choices, `format` affects only display and `--check` tests every value in combination with the other variables.

With two bounds and no step, the browser samples uniformly over the continuous interval, then rounds using the specified format before evaluating formulas. Use `.0f` or `d` for whole numbers, `.1f` for tenths, `.3g` for three significant digits, or `.2e` for scientific notation with two decimal places. Rounding a continuous draw can make endpoint values less frequent. Use `choices` to give each listed value equal probability.

The compiler finds the first and last representable values inside the bounds and rejects empty ranges. For example, `[1.01, 1.99]` with `.1f` gives values from 1.1 through 1.9. Omit `format` to keep the full draw for calculations and use the standard `.6g` display. Choose an explicit format whenever the student should calculate from the exact displayed data.

For `--check`, the compiler samples each continuous range independently at its midpoint and both bounds. It applies the usual rounding and range limits, then removes duplicate samples within each range. A fixed range therefore contributes just one value.

For example, with `f` in `[10, 20]` and `d` in `[15, 25]`, the compiler checks up to nine pairs. The midpoint pair works for `1 / (1/f - 1/d)`, but the check catches division by zero when both values are 15. A failure between sample points can still go undetected.

With `n` continuous ranges, each combination of choices requires up to `3^n` evaluations. Two ranges and a list of four choices give up to 36 evaluations for that problem.

## Strings and records

A `choices` list can contain either numbers, HTML strings, or records. Use a string directly in the question or answer, for example `"direction": {"choices": ["north", "south"]}` and `{direction}`. Text uses the same HTML rules as the templates. Formulas and LaTeX value slots require numbers.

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
    "molar_mass": {"formula": "gas.molar_mass", "format": ".2f", "unit": "g/mol"},
    "amount": {"formula": "mass / molar_mass", "format": ".3g", "unit": "mol"}
  },
  "question": "Sample {sample} contains {mass} of {gas.molecule} with molar mass {molar_mass}. How many moles are present?",
  "answer": "Sample {sample} contains {amount} of {gas.molecule}."
}
```

Use the same field names and types in each record. Fields hold numbers or strings one level deep. Use identifier names such as `molar_mass`. Reference a field directly as `{gas.molecule}` or `{gas.molar_mass}`. Numeric fields also work in LaTeX as `@{gas.molar_mass}`. For custom precision or a unit, define a derived numeric variable such as `molar_mass` above.

## Numbers, units and calculations

- Calculations with discrete choices use the original numbers. Pick inputs that display at the intended precision. The compiler does not infer unit conversions.
- Use Python formats such as `.0f` for whole numbers, `.2f` for two decimal places, `.3g` for three significant figures with trailing zeros removed, and `.2e` for scientific notation. The default is `.6g`. Integer inputs also accept `d`. Units are optional and separated by a nonbreaking space.
- Scientific notation renders as 1.6 × 10⁻¹⁹ in questions and solutions. Formats `e` and `E` always use powers of ten. General formats `g` and `G` switch to them when the rounded exponent is below −4 or at least the precision. Explicit fixed-point formats remain fixed. Units follow the exponent.
- Use variable names such as `mass` and `heat_capacity`. The compiler accepts numeric literals, previous names, parentheses, unary signs, `+`, `-`, `*`, `/`, `%` and `**` for powers.
- Functions include `abs`, `min`, `max`, `round`, `sqrt`, `exp`, `log` (natural by default), `log10`, `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `atan2`, `radians`, `degrees`, `hypot`, `floor` and `ceil`. Trigonometric functions use radians.
- Constants include `pi`, `e`, `deg`, `speed_of_light`, `planck_const`, `elementary_charge`, `electron_mass`, `avogadro_const`, `boltzmann_const`, `gas_const` and `standard_gravity`. Physical constants use SI units. The values are defined in `CONSTANTS` in the compiler.
- The formula interpreter accepts a restricted set of Python expressions. It rejects imports, attribute access, loops and arbitrary calls. Check the physical assumptions and numerical answers yourself before using an exam.

## Formatting and LaTeX

Plain text becomes a paragraph. For HTML use `p`, `br`, `sub`, `sup`, `strong`, `b`, `em`, `i`, `u`, `small`, `span`, `div`, `ol`, `ul`, `li`, `code`, `var`, `table`, `thead`, `tbody`, `tr`, `th` and `td` without attributes. For example, `H<sub>2</sub>SO<sub>4</sub>` and `m s<sup>&minus;2</sup>` work in text or unit fields.

Enclose inline LaTeX in single dollar signs. Double each backslash when writing JSON. Within math, braces belong to LaTeX. Use `@{name}` to insert only the formatted number inside a formula. Supply the mathematical unit yourself. A literal dollar sign in JSON text is `\\$`.

```json
{
  "topic": "waves",
  "difficulty": 2,
  "variables": {
    "speed": {"value": 343, "format": ".0f", "unit": "m s<sup>&minus;1</sup>"},
    "frequency": {"choices": [440, 880], "unit": "Hz"},
    "wavelength": {"formula": "speed / frequency", "format": ".3g", "unit": "m"}
  },
  "question": "A sound wave has frequency {frequency} and speed {speed}. Find the wavelength.",
  "answer": "Solve $v=f\\lambda$ for wavelength, $\\lambda = \\frac{v}{f}=@{wavelength}\\,\\text{m}$."
}
```

Pandoc converts supported LaTeX to MathML at compile time. Standard notation such as fractions, roots, Greek letters, subscripts, and superscripts works. Unsupported commands stop compilation. Full TeX packages and custom preambles are outside the template format.

Use standard LaTeX or HTML for chemical formulas or other constructs requiring subscripts or superscripts. Note, though, that LaTeX doesn't use the same font family as the surrounding text.

## Images

Use `<img>` in questions, answers, fixed string values, string choices or text fields of choice records. Keep images beside the JSON file or in a subdirectory. Use forward slashes and literal filenames. The compiler checks all choices, embeds each distinct file once inside the encrypted set and needs no image files at deployment. SVG files must be self-contained with the standard SVG namespace. PNG, JPEG and WebP files require Pillow (included in `requirements.txt`).

```json
{
  "topic": "circuits", "difficulty": 1,
  "question": "<img src='images/series.svg' class='right' width='260' alt='Two equal resistors in series'>Each resistor is 10 Ω. Find the equivalent resistance.",
  "answer": "20 Ω.<img src='images/equivalent.svg' class='center' width='320' alt='One equivalent resistor'>"
}
```

- Omit `class` for inline placement. Use `class='left'` or `class='right'` **before** the text that should wrap around the image. Floats occupy at most 55% of the text area. Use `class='center'` for a separate centered line.
- Optional `width` and `height` accept positive values up to 99999. Integer pixels (`width='300'`) still work. With units you can use decimals, e.g. `width='300.5px'`, `width='16.5em'` (local font size), `height='8rem'` (root font size) or `width='75%'` (containing block width). Percentage height usually behaves like auto because the text container has no fixed height. Specify only width to retain the natural proportions. Images shrink to fit, and print mode hides answers.
- Provide meaningful `alt` text. Only `src`, `class`, `width`, `height` and `alt` are accepted. Attribute values must be static and may not contain braces or dollar signs. For variations, choose between complete tags. Remote URLs, data URLs in source JSON and images in units are unsupported.
- Try `python compile_set.py examples/images.json --demo` and open the **Images** set. Regenerate the portable file with `python make_portable.py`. The `--preview` command emits embedded data URLs, so its output can be large.

## Selection and reproducibility

Blank limits and counts follow the set configuration. The app displays the largest possible exam size within the difficulty limits. For example, problems tagged `["speed", "energy"]`, `"speed"` and `"energy"` allow a maximum of two questions. Only the two single-topic problems fit together.

With **Spread evenly** checked, the app places equally spaced targets between the two limits and minimizes the sum of squared deviations subject to the topic constraint. The seed affects ties, order and numerical variants. For one question, a single difficulty, or when balancing is off, the app shuffles eligible topic sets and skips any choice that would prevent a complete exam. It then samples one problem per selected topic set. Large banks with many overlapping topics can take longer to solve.

A blank seed creates a fresh draw. Click the displayed seed to put it back in the settings. Reproduction requires the same source data and order, settings, seed and selection code. Save the original catalog and code with any exam you need to reproduce. A seed is a selection aid and has no role in encryption.

## Boundaries and maintenance

The compiler stores templates, choice lists, formats and a restricted expression tree. It encrypts the set with AES-256-GCM. It derives a separate key from each UTF-8 password using PBKDF2-HMAC-SHA-256 with 600,000 iterations, a fresh 16-byte salt and a fresh 12-byte GCM nonce. The public set name is authenticated. The browser uses Web Crypto. It sends no password or decrypted material to a server and writes no application data to local storage.

The public catalog exposes set names, demo flags and approximate sizes. An observer can download it, so choose long private passphrases. Serve the app from a trusted HTTPS origin. A compromised page could capture passwords. Locking removes the app’s references to the bank and clears displayed content. Browsers do not guarantee immediate memory erasure. Anyone who knows a password can inspect the complete decrypted set. Replacing a file does not recall copies already downloaded.

The bundled fonts are DM Sans and Latin Modern Math. Their license and attribution files are under `web/fonts/`.

## Tests

Run the following from the project directory. The JavaScript tests use Node.js 22 or later with `python` on PATH. Set the `PYTHON` environment variable if you use a different Python executable.

```sh
python -m unittest discover -s tests -v
node --test tests/selection.test.js
node --test tests/calculator.test.js
```

For an optional browser check, keep the original demo set in the catalog and run the following.

```sh
python -m pip install playwright
python -m playwright install chromium
python make_portable.py
python tests/browser.py web/index.html ProblemLab.html
python tests/calculator.py web/index.html ProblemLab.html
```
