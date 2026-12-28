#!/usr/bin/env python3
"""Build a static, password-protected ProblemLab catalog on the author's machine."""
from __future__ import annotations

import argparse
import ast
import base64
from decimal import Decimal, ROUND_CEILING, ROUND_FLOOR, localcontext
from fractions import Fraction
import unicodedata
import functools
import html
import io
import xml.etree.ElementTree as ET
import getpass
import hashlib
import itertools
import json
import keyword
import math
import operator
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
from html.parser import HTMLParser

DEFAULT_CATALOG = Path(__file__).resolve().parent / "web" / "sets.js"
PREFIX = "window.problemSets = "
ITERATIONS = 600_000
CONSTANTS = {
    "pi": math.pi, "e": math.e, "deg": math.pi / 180, "speed_of_light": 299792458.0,
    "planck_const": 6.62607015e-34, "elementary_charge": 1.602176634e-19,
    "avogadro_const": 6.02214076e23, "boltzmann_const": 1.380649e-23,
    "gas_const": 8.31446261815324, "standard_gravity": 9.80665,
    "electron_mass": 9.1093837139e-31, "electronvolt": 1.602176634e-19,
    "proton_mass": 1.67262192e-27, "neutron_mass": 1.67492750056e-27,
    "vacuum_permittivity": 8.8541878188e-12, "vacuum_permeability": 1.25663706127e-2,
    "stefan_boltzmann_const": 5.670374419e-8
}
FUNCTIONS = {name: getattr(math, name) for name in
             "sqrt exp log log10 sin cos tan asin acos atan atan2 radians degrees hypot floor ceil".split()}
FUNCTIONS.update(abs=abs, min=min, max=max, round=round)
BINARY = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
          ast.Div: operator.truediv, ast.Pow: math.pow, ast.Mod: operator.mod}
SLOT = re.compile(r"\{([a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*)*)\}")
TAGS = set("p br sub sup strong b em i u small span div ol ul li code var table thead tbody tr th td".split())


def unique_object(items):
    result = {}
    for key, value in items:
        if key in result:
            raise ValueError(f"duplicate JSON key {key!r}")
        result[key] = value
    return result


def read_source(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"), object_pairs_hook=unique_object)


def number(value):
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError(f"expected a finite number, got {value!r}")
    return value


def evaluate(node, env):
    """Interpret only numeric expressions. Never execute the author's Python."""
    if isinstance(node, ast.Constant):
        return number(node.value)
    if isinstance(node, ast.Name) and node.id in env:
        return number(env[node.id])
    if isinstance(node, ast.BinOp) and type(node.op) in BINARY:
        return number(BINARY[type(node.op)](evaluate(node.left, env), evaluate(node.right, env)))
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
        value = evaluate(node.operand, env)
        return -value if isinstance(node.op, ast.USub) else value
    if (isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
            and node.func.id in FUNCTIONS and not node.keywords):
        return number(FUNCTIONS[node.func.id](*(evaluate(arg, env) for arg in node.args)))
    raise ValueError(f"unknown name or unsupported expression {ast.unparse(node)!r}")


# Keep the dimension grammar in sync with renderText in web/app.js.
IMAGE_SIZE = re.compile(r"([0-9]{1,5}(?:\.[0-9]+)?|\.[0-9]+)(px|em|rem|%)")


def valid_image_size(size):
    if re.fullmatch(r"[1-9][0-9]{0,4}", size):
        return True
    match = IMAGE_SIZE.fullmatch(size)
    return bool(match and 0 < float(match[1]) <= 99999)


class MarkupCheck(HTMLParser):
    def __init__(self):
        super().__init__()
        self.stack = []

    def handle_starttag(self, tag, attrs):
        if tag == "img":
            props = dict(attrs)
            check_fields(props, "src width height alt class")
            if len(props) != len(attrs) or not props.get("src") or any(
                    value is None or re.search(r"[{}$]", value) for _, value in attrs):
                raise ValueError("img requires a static src and unique, literal attributes")
            if props.get("class", "center") not in ("left", "right", "center"):
                raise ValueError("img class must be left, right or center")
            for key in ("width", "height"):
                if key in props and not valid_image_size(props[key]):
                    raise ValueError(f"invalid img {key}")
            return
        if tag not in TAGS or attrs:
            raise ValueError(f"unsupported HTML element or attributes on <{tag}>")
        if tag != "br":
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if not self.stack or self.stack.pop() != tag:
            raise ValueError(f"unexpected </{tag}>")

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in ("br", "img"):
            self.handle_endtag(tag)

    def check(self, html):
        self.feed(html)
        self.close()
        if self.stack:
            raise ValueError(f"unclosed <{self.stack[-1]}>")


class Images:
    """One local file cache and one content-addressed asset table per set."""
    def __init__(self, directory, assets):
        self.root = directory.resolve() if directory is not None else None
        self.assets = assets
        self.paths = {}

    def load(self, src):
        if self.root is None or re.search(r"[:\\]", src) or Path(src).is_absolute():
            raise ValueError(f"expected a local image relative to the JSON file: {src}")
        path = (self.root / src).resolve()
        if not path.is_relative_to(self.root) or not path.is_file():
            raise ValueError(f"missing image or path outside source directory: {src}")
        if path in self.paths:
            return self.paths[path]
        try:
            data = path.read_bytes()
            ext = path.suffix.lower()
            if ext == ".svg":
                if ET.fromstring(data).tag != "{http://www.w3.org/2000/svg}svg":
                    raise ValueError("expected an SVG document with the SVG namespace")
                mime = "svg+xml"
            else:
                mime = {".png":"png", ".jpg":"jpeg", ".jpeg":"jpeg", ".webp":"webp"}.get(ext)
                if not mime:
                    raise ValueError("expected SVG, PNG, JPEG or WebP")
                from PIL import Image
                with Image.open(io.BytesIO(data), formats=[mime.upper()]) as image:
                    image.load()
        except (OSError, ET.ParseError, ValueError, SyntaxError) as err:
            raise ValueError(f"invalid image {src}: {err}") from err
        key = hashlib.sha256(data).hexdigest()
        if self.assets is None or key not in self.assets:
            url = f"data:image/{mime};base64," + base64.b64encode(data).decode("ascii")
            if self.assets is None:  # standalone preview
                key = url
            else:
                self.assets[key] = url
        self.paths[path] = key
        return key

    def embed(self, value):
        if isinstance(value, dict):
            return {k: self.embed(v) for k, v in value.items()}
        if isinstance(value, list):
            return [self.embed(v) for v in value]
        if not isinstance(value, str) or "<img" not in value.lower():
            return value
        return ImageMarkup.replace(value, self)


class ImageMarkup(MarkupCheck):
    """Replace image tags while preserving math, entities and other markup."""
    @classmethod
    def replace(cls, value, images=None):
        parser = cls(images, value)
        parser.feed(value)
        parser.close()
        for start, end, tag in reversed(parser.edits):
            value = value[:start] + tag + value[end:]
        return value

    def __init__(self, images, source):
        super().__init__()
        self.images = images
        self.edits = []
        self.offsets = [0] + [m.end() for m in re.finditer("\n", source)]

    def handle_starttag(self, tag, attrs):
        if tag != "img":
            return
        super().handle_starttag(tag, attrs)
        props = dict(attrs)
        if self.images is not None:
            props["src"] = self.images.load(props["src"])
        else:
            # Standalone preview HTML has no JS renderer to apply CSS units.
            styles = [f"{key}:{props.pop(key)}" for key in ("width", "height")
                      if key in props and IMAGE_SIZE.fullmatch(props[key])]
            if styles:
                props["style"] = ";".join(styles)
        tag_text = "<img" + "".join(f' {k}="{html.escape(v)}"' for k, v in props.items()) + ">"
        line, column = self.getpos()
        start = self.offsets[line-1] + column
        self.edits.append((start, start + len(self.get_starttag_text()), tag_text))

    handle_startendtag = handle_starttag

    def handle_endtag(self, tag):
        pass


def get_pandoc():
    path = shutil.which("pandoc")
    if not path:
        try:
            import pypandoc
            path = pypandoc.get_pandoc_path()
        except (ImportError, OSError):
            raise ValueError("LaTeX requires Pandoc. Run python -m pip install pypandoc_binary") from None
    return path


def typeset(expressions):
    """Batch-convert distinct LaTeX fragments on the authoring machine."""
    if not expressions:
        return {}
    pandoc = get_pandoc()

    def convert(args, data):
        proc = subprocess.run([pandoc, "--sandbox", *args], input=data, encoding="utf-8",
                              capture_output=True, timeout=60)
        if proc.returncode:
            raise ValueError(f"Pandoc failed: {proc.stderr.strip()}")
        return proc.stdout

    doc = json.loads(convert(["-f", "markdown", "-t", "json"], ""))
    doc["blocks"] = [{"t": "Para", "c": [{"t": "Math", "c": [{"t": "InlineMath"}, tex]}]}
                     for tex in expressions]
    html = convert(["-f", "json", "-t", "html5", "--mathml", "--wrap=none"], json.dumps(doc))
    results = re.findall(r"<p>(.*?)</p>", html, re.DOTALL)
    if len(results) != len(expressions):
        raise ValueError("unexpected MathML output from Pandoc")
    output = {}
    for tex, result in zip(expressions, results):
        if not result.startswith("<math ") or not result.endswith("</math>"):
            raise ValueError(f"{expressions[tex]}: cannot typeset {tex!r}, check your LaTeX")
        output[tex] = re.sub(r"<annotation\b.*?</annotation>", "", result, flags=re.DOTALL)
    return output


def require_text(value, label):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{label} must be a nonempty string")
    return value.strip()


def check_fields(obj, allowed):
    if not isinstance(obj, dict):
        raise ValueError("expected an object")
    if unknown := obj.keys() - set(allowed.split()):
        raise ValueError("unrecognized field(s): " + ", ".join(sorted(unknown)))


def formatted(value, spec, *, math_mode=False):
    if isinstance(value, str):
        if math_mode:
            raise ValueError("only numbers can be inserted into LaTeX")
        return value
    if spec.get("format") == "d" and isinstance(value, float) and value.is_integer():
        value = int(value)
    string = format(value, spec.get("format", ".6g"))
    if math_mode:
        if "e" in string.lower():
            mantissa, exp = string.lower().split("e")
            return rf"{{{mantissa}\times 10^{{{int(exp)}}}}}"
        return "{" + string + "}"
    if "e" in string.lower():
        mantissa, exp = string.lower().split("e")
        power = str(int(exp)).replace("-", "&minus;")
        string = mantissa.replace("-", "&minus;") + f"&times;10<sup>{power}</sup>"
    if unit := spec.get("unit"):
        string += "&nbsp;" + unit
    return string


@functools.lru_cache(maxsize=256)
def split_template(template):
    parts = re.split(r"(?<!\\)\$", template)
    if len(parts) % 2 == 0 or any(not part.strip() for part in parts[1::2]):
        raise ValueError("use one pair of $ delimiters per inline formula")
    MarkupCheck().check(" ".join(parts[::2]))
    return parts


def interpolate(template, specs, env, expressions):
    def substitute(match, math_mode=False):
        key = match.group(1)
        if key not in specs:
            raise ValueError(f"undefined placeholder {{{key}}}")
        return formatted(env[key], specs[key], math_mode=math_mode)

    parts = []
    for i, part in enumerate(split_template(template)):
        if i % 2:
            tex = re.sub(r"@" + SLOT.pattern, functools.partial(substitute, math_mode=True), part)
            expressions[tex] = None
            parts.append(tex)
        else:
            parts.append(SLOT.sub(substitute, part.replace(r"\$", "$")))
    return parts


def scalar_type(value):
    if isinstance(value, str):
        MarkupCheck().check(value)
        return str
    number(value)
    return float


def choice_schema(name, spec):
    """Validate every alternative and describe the available template fields."""
    choices = spec.get("choices")
    if not isinstance(choices, list) or not choices:
        raise ValueError(f"{name} needs a nonempty list of choices")
    expected = None
    for index, value in enumerate(choices, 1):
        try:
            if isinstance(value, dict):
                if not value:
                    raise ValueError("empty record")
                schema = {}
                for field, part in value.items():
                    if (not field.isidentifier() or keyword.iskeyword(field)
                            or not re.fullmatch(r"[a-zA-Z_]\w*", field)):
                        raise ValueError(f"invalid record field {field!r}")
                    schema[f"{name}.{field}"] = scalar_type(part)
            else:
                schema = {name: scalar_type(value)}
            if expected is not None and schema != expected:
                raise ValueError("choices must have matching types and record fields")
            expected = schema
            if schema.get(name) is float:
                formatted(value, spec)
            elif "format" in spec or "unit" in spec:
                raise ValueError("use format and unit on numeric variables only")
        except (ValueError, TypeError) as err:
            raise ValueError(f"{name} choice {index}: {err}") from err
    return expected


class RecordFields(ast.NodeTransformer):
    """Resolve a single declared field to a numeric environment key."""
    def __init__(self, fields):
        self.fields = fields

    def visit_Attribute(self, node):
        if not isinstance(node.value, ast.Name):
            raise ValueError("use a single field reference such as gas.molar_mass")
        key = f"{node.value.id}.{node.attr}"
        if key not in self.fields:
            raise ValueError(f"unknown or forward record field {key!r}")
        if self.fields[key] is not float:
            raise ValueError(f"{key} is text and cannot be used in a formula")
        return ast.copy_location(ast.Name(id=key, ctx=ast.Load()), node)


def inward_limit(value, fmt, direction):
    """First displayable number at or inside one end of the range."""
    if fmt is None or value == 0:
        return value
    mode = fmt[-1].lower()
    precision = int(fmt[1:-1]) if fmt.startswith(".") else 6
    x = Decimal(str(value))
    if mode == "d":
        places = 0
    elif mode == "f":
        places = precision
    else:
        significant = precision + 1 if mode == "e" else max(precision, 1)
        places = significant - 1 - x.adjusted()
    with localcontext() as ctx:
        ctx.prec = max(32, x.adjusted() + places + 2)
        rounded = x.quantize(Decimal(1).scaleb(-places), rounding=direction)
    return int(rounded) if mode == "d" else float(rounded)


def stepped_choices(name, bounds):
    # Decimal input such as 0.3 must land exactly on the grid 0, 0.1, 0.2, ...
    low, high, step = (Fraction(str(number(x))) for x in bounds)
    if low > high or step <= 0:
        raise ValueError(f"{name}.random requires minimum <= maximum and a positive step")
    count = (high - low) // step + 1
    if count > 1_000_000:
        raise ValueError(f"{name}.random expands to more than a million choices")
    def numeric(x):
        return int(x) if x.denominator == 1 else float(x)
    return [numeric(low + i * step) for i in range(count)]


def validate_range(name, spec):
    bounds = spec["random"]
    if not isinstance(bounds, list) or len(bounds) != 2:
        raise ValueError(f"{name}.random requires [minimum, maximum] or [minimum, maximum, step]")
    low, high = map(number, bounds)
    if low > high:
        raise ValueError(f"{name}.random minimum exceeds maximum")
    fmt = spec.get("format")
    if fmt == "d" and max(abs(low), abs(high)) > 2**53 - 1:
        raise ValueError(f"{name}.random exceeds the safe integer range")
    first = inward_limit(low, fmt, ROUND_CEILING)
    last = inward_limit(high, fmt, ROUND_FLOOR)
    if first > last:
        raise ValueError(f"{name}.random contains no value matching format {fmt!r}")
    if first != low or last != high:
        spec["limits"] = [first, last]


def sample_range(spec, fraction):
    low, high = spec["random"]
    value = low * (1 - fraction) + high * fraction
    fmt = spec.get("format")
    if fmt == "d":
        value = round(value)
    elif fmt:
        value = float(format(value, fmt))
    first, last = spec.get("limits", spec["random"])
    return min(max(value, first), last)


def combinations(inputs, exhaustive):
    choices = {k: v["choices"] for k, v in inputs.items() if "choices" in v}
    constants = {k: v["value"] for k, v in inputs.items() if "value" in v}
    fractions = (0.5, 0, 1) if exhaustive else (0.5,)
    # Keep the midpoint first and deduplicate only after rounding and clamping.
    for name, spec in inputs.items():
        if "random" in spec:
            choices[name] = tuple(dict.fromkeys(sample_range(spec, f) for f in fractions))
    for values in itertools.product(*choices.values()):
        env = constants.copy()
        for name, value in zip(choices, values):
            if isinstance(value, dict):
                env.update({f"{name}.{key}": part for key, part in value.items()})
            else:
                env[name] = value
        yield env


def encode_expr(node):
    """Emit a small numeric expression tree, never executable browser code."""
    if isinstance(node, ast.Constant):
        return number(node.value)
    if isinstance(node, ast.Name):
        return CONSTANTS.get(node.id, node.id)
    if isinstance(node, ast.Call):
        return [node.func.id, *map(encode_expr, node.args)]
    if isinstance(node, ast.UnaryOp):
        return [type(node.op).__name__, encode_expr(node.operand)]
    return [type(node.op).__name__, encode_expr(node.left), encode_expr(node.right)]


def runtime_template(template, specs, expressions, markers):
    def marker(match):
        name = match[1]
        if name not in specs:
            raise ValueError(f"unknown math input {name}")
        # A numeric stand-in preserves the structure inside fractions and scripts.
        key = str(9182736450123456789000 + len(markers))
        markers[key] = name
        return "{" + key + "}"

    parts = split_template(template).copy()
    for i in range(1, len(parts), 2):
        parts[i] = re.sub("@" + SLOT.pattern, marker, parts[i])
        expressions[parts[i]] = None
    return parts


def topic_names(topic):
    return topic if isinstance(topic, list) else [topic]


def topic_key(name):
    return unicodedata.normalize("NFC", name).lower()


def compile_problem(item, expressions, markers, images, exhaustive=False, preview=False,
                    allowed_topics=None):
    check_fields(item, "topic title difficulty variables problem question answer")
    names = topic_names(item["topic"])
    if not names:
        raise ValueError("topic must contain at least one name")
    topics = []
    for raw in names:
        name = require_text(raw, "topic")
        if allowed_topics and raw not in allowed_topics:
            raise ValueError(f"topic {raw!r} is missing from config.topics")
        topics.append(name)
    if len(set(map(topic_key, topics))) != len(topics):
        raise ValueError("duplicate topic in problem")
    topic = topics[0] if len(topics) == 1 else topics
    title = require_text(item["title"], "title") if "title" in item else None
    difficulty = item["difficulty"]
    if type(difficulty) is not int or not 1 <= difficulty <= 2**31 - 1:
        raise ValueError("difficulty must be a positive 32-bit integer")
    specs = item.get("variables", {})
    if not isinstance(specs, dict):
        raise ValueError("variables must be an object")
    
    if ("problem" in item) == ("question" in item):
        raise ValueError("specify exactly one of 'problem' or 'question'")

    key = "problem" if "problem" in item else "question"
    question_template = require_text(item[key], key)

    answer_template = require_text(item["answer"], "answer")
    question_template = images.embed(question_template)
    answer_template = images.embed(answer_template)
    sampled, calculated, steps = {}, {}, []
    available = set(CONSTANTS)
    fields = {}
    display_specs = {}
    # Validate all names before parsing formulas that may refer to them.
    for name in specs:
        if keyword.iskeyword(name):
            raise ValueError(f"{name!r} is a Python keyword. Rename it to {name + '_'!r} "
                             "in the declaration, formulas and placeholders.")
        if not re.fullmatch(r"[a-zA-Z_]\w*", name) or name in CONSTANTS or name in FUNCTIONS:
            raise ValueError(f"invalid or reserved name {name!r}")
    for name, spec in specs.items():
        check_fields(spec, "format unit value choices random formula comment")
        if len(spec.keys() & {"value", "choices", "random", "formula"}) != 1:
            raise ValueError(f"{name} requires exactly one of value, choices, random or formula")
        spec = {k:v for k,v in spec.items() if k != "comment"}
        if isinstance(spec.get("random"), list) and len(spec["random"]) == 3:
            spec["choices"] = stepped_choices(name, spec.pop("random"))
        if not re.fullmatch(r"(?:\.\d{1,2})?[eEfFgG]|d", spec.get("format", ".6g")):
            raise ValueError(f"bad numeric format for {name}")
        unit = spec.get("unit", "")
        if not isinstance(unit, str):
            raise ValueError(f"unit of {name} must be text")
        if "<img" in unit.lower():
            raise ValueError("images are not supported in units")
        MarkupCheck().check(unit)
        for field in ("value", "choices"):
            if field in spec:
                spec[field] = images.embed(spec[field])
        if "formula" in spec:
            formula = require_text(spec["formula"], f"{name}.formula")
            try:
                expr = ast.parse(formula, mode="eval").body
            except SyntaxError:
                raise ValueError(f"{name}.formula must be a single numerical expression") from None
            expr = RecordFields(fields).visit(expr)
            refs = {n.id for n in ast.walk(expr) if isinstance(n, ast.Name)}
            if unknown := refs - available - set(FUNCTIONS):
                raise ValueError(f"{name} needs previously defined variables: {sorted(unknown)}")
            steps.append((name, expr))
            calculated[name] = {k:v for k,v in spec.items() if k != "formula"}
            display_specs[name] = calculated[name]
            available.add(name)
        else:
            if "value" in spec:
                kind = scalar_type(spec["value"])
                if kind is str and ("format" in spec or "unit" in spec):
                    raise ValueError(f"{name}: use format and unit on numeric variables only")
                formatted(spec["value"], spec)
                schema = {name: kind}
            elif "random" in spec:
                validate_range(name, spec)
                schema = {name: float}
            else:
                schema = choice_schema(name, spec)
            sampled[name] = spec
            fields.update(schema)
            for key, kind in schema.items():
                display_specs[key] = spec if key == name else {}
                if kind is float:
                    available.add(key)
    first = None
    for index, row in enumerate(combinations(sampled, exhaustive), start=1):
        try:
            env = {**CONSTANTS, **row}
            for name, expr in steps:
                env[name] = evaluate(expr, env)
            if first is None:
                first = [interpolate(question_template, display_specs, env, expressions),
                         interpolate(answer_template, display_specs, env, expressions)]
            for name, spec in calculated.items():
                formatted(env[name], spec)
        except (ValueError, ArithmeticError, TypeError) as err:
            raise ValueError(f"variant {index} {row}: {err}") from err
        if not exhaustive:
            break
    templates = first if preview else [
        runtime_template(question_template, display_specs, expressions, markers),
        runtime_template(answer_template, display_specs, expressions, markers)]
    return dict(topic=topic, title=title, difficulty=difficulty, inputs=sampled, outputs=calculated,
                steps=[[name, encode_expr(expr)] for name, expr in steps],
                templates=templates)


LANGUAGES = {"en", "et"}


def validate_config(config):
    check_fields(config, "name language min_difficulty max_difficulty default_count spread_evenly topics")
    if "name" in config:
        require_text(config["name"], "config.name")
    language = config.get("language", "en")
    if not isinstance(language, str) or language not in LANGUAGES:
        raise ValueError("config.language must be one of " + ", ".join(sorted(LANGUAGES)))
    for key in ("min_difficulty", "max_difficulty", "default_count"):
        if key in config and (type(config[key]) is not int or not 1 <= config[key] <= 2**53 - 1):
            raise ValueError(f"config.{key} must be a positive safe integer")
    if config.get("min_difficulty", 1) > config.get("max_difficulty", math.inf):
        raise ValueError("config.min_difficulty exceeds config.max_difficulty")
    if type(config.get("spread_evenly", True)) is not bool:
        raise ValueError("config.spread_evenly must be true or false")
    if "topics" in config:
        topics = config["topics"]
        if not isinstance(topics, list) or not topics:
            raise ValueError("config.topics must be a nonempty array of topic names")
        for topic in topics:
            if require_text(topic, "config.topics entry") != topic:
                raise ValueError("remove surrounding whitespace from config.topics entries")


def compile_bank(source, *, exhaustive=False, preview=False):
    """Just the compiled problems, for callers that do not need set metadata."""
    return compile_source(source, exhaustive=exhaustive, preview=preview)[1]


def compile_source(source, *, exhaustive=False, preview=False, directory=None, assets=None):
    """For images pass the JSON directory and an empty assets dict to forward to seal()."""
    if directory is not None and not preview and assets is None:
        raise ValueError("supply an assets dictionary with the source directory")
    images = Images(directory, None if preview else assets)
    config = {}
    if isinstance(source, dict):
        source = [source]
    if not isinstance(source, list) or not source:
        raise ValueError("expected a problem object or a nonempty array of problems")
    if isinstance(source[0], dict) and "config" in source[0]:
        check_fields(source[0], "config")
        config = source[0]["config"]
        validate_config(config)
        source = source[1:]
        if not source:
            raise ValueError("config must be followed by at least one problem")
    allowed_topics = set(config.get("topics", []))
    expressions, problems, markers = {}, [], {}
    for index, item in enumerate(source, start=1):
        label = f"problem {index}"
        if isinstance(item, dict) and isinstance(item.get("title"), str) and item["title"].strip():
            label += f" ({item['title'].strip()!r})"
        local_math = {}
        try:
            if isinstance(item, dict) and "config" in item:
                raise ValueError("config is allowed only once as the first array element")
            problems.append(compile_problem(item, local_math, markers, images, exhaustive, preview,
                                            allowed_topics))
            for tex in local_math:
                expressions.setdefault(tex, label)
        except (ValueError, TypeError, SyntaxError, KeyError, ArithmeticError) as err:
            raise ValueError(f"{label}: {err}") from err
    mathml = typeset(expressions)
    def replace_marker(match):
        name = markers.get(match[1])
        return "@{" + name + "}" if name else match[0]
    for problem in problems:
        for index, parts in enumerate(problem["templates"]):
            segments = []
            for i, part in enumerate(parts):
                if i % 2:
                    segments.append(re.sub(r"<mn>(\d+)</mn>", replace_marker, mathml[part]))
                else:
                    segments.append(part.replace(r"\$", "$"))
            text = "".join(segments)
            if preview and "<img" in text:
                text = ImageMarkup.replace(text)
            problem["templates"][index] = text
    return config, problems


def variant_count(problem):
    if any("random" in spec for spec in problem["inputs"].values()):
        return None
    return math.prod(len(spec["choices"]) for spec in problem["inputs"].values() if "choices" in spec)


def seal(problems, name, password, demo=False, *, config=None, assets=None):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    def encode(data):
        return base64.b64encode(data).decode("ascii")

    if not password or (demo and password != "demo"):
        raise ValueError("invalid password for this set")
    salt = secrets.token_bytes(16)
    iv = secrets.token_bytes(12)
    key = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, ITERATIONS, 32)
    # The catalog carries the effective name. The topic whitelist is author-only.
    settings = {k: v for k, v in (config or {}).items() if k not in ("name", "topics")}
    payload = {"config": settings, "problems": problems} if settings or assets else problems
    if assets:
        payload["assets"] = assets
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
    aad = ("ProblemLab/1\n" + name).encode()
    ciphertext = AESGCM(key).encrypt(iv, data, aad)
    return dict(v=1, name=name, demo=demo, salt=encode(salt), iv=encode(iv), data=encode(ciphertext))


def read_catalog(path):
    if not path.exists():
        return []
    text = path.read_text(encoding="utf-8").strip()
    if not text.startswith(PREFIX) or not text.endswith(";"):
        raise ValueError(f"unexpected catalog format in {path}")
    catalog = json.loads(text[len(PREFIX):-1])
    if not isinstance(catalog, list) or not all(isinstance(x, dict) and "name" in x for x in catalog):
        raise ValueError("invalid catalog data")
    return catalog


def save_catalog(path, catalog):
    body = json.dumps(catalog, indent=2, ensure_ascii=True).replace("<", r"\u003c")
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, filename = tempfile.mkstemp(dir=path.parent)
    temp = Path(filename)
    try:
        with os.fdopen(fd, mode="w", encoding="utf-8") as f:
            f.write(PREFIX + body + ";\n")
        temp.chmod(0o644)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, nargs="?", help="local JSON file containing a problem or a list of problems")
    parser.add_argument("--name", help="public set name (overrides config.name, otherwise defaults to the source file stem)")
    parser.add_argument("--catalog", type=Path, default=DEFAULT_CATALOG, help="output catalog (default web/sets.js)")
    parser.add_argument("--replace", action="store_true", help="permit replacing a set with this name")
    parser.add_argument("--demo", action="store_true", help="PUBLIC example only, use the public password 'demo'")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--check", action="store_true", help="check all choices and stepped values with each continuous range's bounds and midpoint without saving")
    group.add_argument("--preview", action="store_true", help="print one variant per problem without saving")
    group.add_argument("--list", action="store_true", help="list public set names")
    group.add_argument("--remove", metavar="NAME", help="remove a set from the catalog")
    args = parser.parse_args()
    path = args.catalog
    if args.list or args.remove is not None:
        if args.source or args.name or args.demo or args.replace:
            parser.error("--list and --remove only accept --catalog")
        catalog = read_catalog(path)
        if args.list:
            for entry in catalog:
                print(entry["name"] + (" (demo)" if entry.get("demo") else ""))
            return
        kept = [entry for entry in catalog if entry["name"] != args.remove]
        if len(kept) == len(catalog):
            parser.error("set not found, use --list to check the exact name")
        save_catalog(path, kept)
        print(f"Removed {args.remove!r} from {path}")
        return

    if not args.source:
        parser.error("specify a source file or use --list")
    if args.source.resolve() == path.resolve():
        parser.error("choose a catalog separate from the source")
    assets = {}
    config, problems = compile_source(read_source(args.source), directory=args.source.parent, assets=assets,
                                       exhaustive=args.check, preview=args.preview)
    default_name = config.get("name", args.source.stem)
    name = require_text(args.name if args.name is not None else default_name, "set name")
    counts = [variant_count(problem) for problem in problems]
    summary = "random ranges" if None in counts else f"{sum(counts)} variants"
    topics = {topic_key(t) for p in problems for t in topic_names(p["topic"])}
    print(f"{len(problems)} problems, {len(topics)} topics, {summary}")
    if args.preview:
        for i, item in enumerate(problems, start=1):
            print(f"\n{i}. {item['title'] or ', '.join(topic_names(item['topic']))} ({item['difficulty']})")
            print(*item["templates"], sep="\n")
    if args.preview or args.check:
        return
    catalog = read_catalog(path)
    index = next((i for i, item in enumerate(catalog) if item["name"].casefold() == name.casefold()), len(catalog))
    if index < len(catalog) and not args.replace:
        parser.error(f"{name!r} already exists. Use --replace to update it.")
    if args.demo:
        password = "demo"
        print("PUBLIC DEMO ONLY. Anyone can open this set.", file=sys.stderr)
    else:
        password = getpass.getpass("New set password: ")
        if not password.strip() or password == "demo":
            parser.error("choose a strong, private password")
        if password != getpass.getpass("Confirm password: "):
            parser.error("passwords differ")
    entry = seal(problems, name, password, args.demo, config=config, assets=assets)
    catalog[index:index+1] = [entry]
    save_catalog(path, catalog)
    print(f"Saved {name!r} in {path}")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, ImportError, subprocess.SubprocessError, EOFError) as exc:
        sys.exit(f"Error: {exc}")
