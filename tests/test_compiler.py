"""Run from the project directory with python -m unittest discover -s tests."""
from base64 import b64decode
import copy
import hashlib
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
import unittest

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

import compile_set as compiler
import make_portable

ROOT = Path(__file__).resolve().parents[1]
EXAMPLES = ROOT / "examples"


class CompilerTests(unittest.TestCase):
    def setUp(self):
        self.example = compiler.read_source(EXAMPLES / "photodiode.json")

    def test_photodiode(self):
        data = compiler.compile_bank(self.example)
        self.assertEqual(compiler.variant_count(data[0]), 16)
        q, a = compiler.compile_bank(self.example, preview=True)[0]["templates"]
        self.assertIn("380&nbsp;nm", q)
        self.assertIn("3.2&nbsp;mA", q)
        self.assertIn("0.306&nbsp;mA/mW", a)
        self.assertIn("10.4&nbsp;mW", a)
        self.assertNotIn("variants",data[0])
        self.assertIn("{flux}",data[0]["templates"][1])

    def test_random_ranges(self):
        item = {"topic":"Distance", "difficulty":1, "title":"Travel",
                "problem":"{x}", "answer":"{result}"}
        for fmt, expected, result in [
                (".1f", "12.3", "123"), (".2g", "12", "120"),
                (".2e", "1.23&times;10<sup>1</sup>", "123"), ("d", "12", "120")]:
            item["variables"] = {"x":{"random":[10,14.68],"format":fmt},
                                 "result":{"formula":"10*x"}}
            compiled = compiler.compile_bank(item, preview=True, exhaustive=True)[0]
            self.assertEqual(compiled["templates"], [expected,result])
            self.assertIsNone(compiler.variant_count(compiled))
        for bounds, fmt, limits in [
                ([1.01,1.99],".1f",[1.1,1.9]), ([-1.99,-1.01],".1f",[-1.9,-1.1]),
                ([9.81,10.99],".2g",[9.9,10]), ([1.001e-9,1.099e-9],".2e",[1.01e-9,1.09e-9])]:
            spec = {"random":bounds,"format":fmt}
            compiler.validate_range("x",spec)
            self.assertEqual(spec["limits"],limits)
        self.assertEqual(compiler.sample_range({"random":[1,2]},0.123456789),1.123456789)

    def test_invalid_ranges(self):
        item = {"topic":"Test", "difficulty":1, "title":"Invalid range",
                "problem":"{x}", "answer":"{x}"}
        invalid = [{"random":x} for x in [None, 42, [1], [1,2,3], [3,2],
                                            ["1",2], [False,1], [1,float("inf")]]]
        invalid.extend([{"random":[1,2],"formula":"2"}, {"random":[1,2],"choices":[1]},
                        {"random":[1.01,1.09],"format":".1f"}])
        for spec in invalid:
            with self.subTest(spec=spec), self.assertRaisesRegex(ValueError,"Invalid range"):
                compiler.compile_bank(dict(item,variables={"x":spec}))

    def test_large_product(self):
        item = self.example[0]
        for i in range(10):
            item["variables"][f"x{i}"] = {"choices":list(range(100))}
        result = compiler.compile_bank([item])[0]
        self.assertEqual(compiler.variant_count(result),16*100**10)
        self.assertLess(len(json.dumps(result)),10000)

    def test_scientific_html(self):
        self.assertEqual(compiler.formatted(1.6e-19, {"unit":"C"}),
                         "1.6&times;10<sup>&minus;19</sup>&nbsp;C")
        self.assertEqual(compiler.formatted(320, {"format":".2E"}),
                         "3.20&times;10<sup>2</sup>")
        self.assertEqual(compiler.formatted(1e8, {}), "1&times;10<sup>8</sup>")

    def test_record_validation(self):
        item = {"topic":"Gas", "difficulty":1, "problem":"{gas.label}", "answer":"{n}"}
        first = {"label":"O<sub>2</sub>", "mass":32}
        for other in [42, {}, {"mass":3}, {"mass":"3","label":"A"},
                      {"mass":4,"label":"<script>x</script>"}, {"label":"B","mass":{"x":1}}]:
            item["variables"] = {"gas":{"choices":[first,other]}, "n":{"formula":"gas.mass"}}
            with self.subTest(other=other), self.assertRaises(ValueError):
                compiler.compile_bank(item)
        item["variables"] = {"gas":{"choices":[first]}, "n":{"formula":"gas.mass"}}
        for formula in ["gas", "gas.label", "gas.unknown", "gas.__class__", "gas.mass.real",
                        "gas.mass()", "gas['mass']", "gas.mass + gas.label"]:
            item["variables"]["n"]["formula"] = formula
            with self.subTest(formula=formula), self.assertRaises(ValueError):
                compiler.compile_bank(item)

    def test_string_validation(self):
        item = {"topic":"Gas", "difficulty":1, "problem":"{gas}", "answer":"{gas}"}
        for choices in [["A",42], ["A","<img src=x>"], ["A",None]]:
            with self.assertRaises(ValueError):
                compiler.compile_bank(dict(item,variables={"gas":{"choices":choices}}))
        item["variables"] = {"gas":{"choices":["N<sub>2</sub>","He"]}}
        self.assertEqual(compiler.compile_bank(item,preview=True)[0]["templates"][0],"N<sub>2</sub>")
        for problem in ["$@{gas}$", "{gas.name}"]:
            with self.assertRaises(ValueError):
                compiler.compile_bank(dict(item,problem=problem))

    def test_invalid_dependencies(self):
        for key, formula in [("shift","incident"),("scattered","frequency"),
                             ("scattered","scattered"),("scattered","missing")]:
            item = compiler.read_source(EXAMPLES / "raman.json")
            item["variables"][key]["formula"] = formula
            with self.assertRaises(ValueError):
                compiler.compile_bank(item)

    def test_comments_and_expressions(self):
        item = compiler.read_source(EXAMPLES / "raman.json")
        original = compiler.compile_bank(item)
        for spec in item["variables"].values():
            spec.pop("comment", None)
        self.assertEqual(original, compiler.compile_bank(item))
        for bad in ["x = 2", "1; 2", "1 / 0", "open('test')", "[1,2]"]:
            item["variables"]["frequency"]["formula"] = bad
            with self.assertRaises(ValueError):
                compiler.compile_bank(item)

    def test_legacy_notation(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "legacy.json"
            path.write_text('''[{"variables":["x":{"choices":[1,2],},],"output":[],
            "problem":"keep this string [,] unchanged",},]''', encoding="utf-8")
            with self.assertRaises(ValueError):
                compiler.read_source(path)
            path.write_text('[{"difficulty":1,"difficulty":2}]')
            with self.assertRaisesRegex(ValueError, "duplicate"):
                compiler.read_source(path)

    def test_record_math_and_independent_choices(self):
        item = {
            "topic":"Gas", "difficulty":1,
            "variables":{
                "gas":{"choices":[{"name":"He","mass":4},{"name":"Ar","mass":40}]},
                "sample":{"choices":[{"mass":2},{"mass":6}]},
                "label":{"choices":["A","B"]},
                "amount":{"formula":"sample.mass / gas.mass"}},
            "problem":r"{label} {gas.name} $M=@{gas.mass}$ $\frac{m}{M}$",
            "answer":"{amount}"}
        compiled = compiler.compile_bank(item,exhaustive=True)[0]
        self.assertEqual(compiler.variant_count(compiled),8)
        self.assertIn("@{gas.mass}",compiled["templates"][0])
        q,a = compiler.compile_bank(item,preview=True)[0]["templates"]
        self.assertIn("<mfrac>",q)
        self.assertIn("<mn>4</mn>",q)
        self.assertEqual(a,"0.5")

    def test_reject_bad_inputs(self):
        for patch in [
            {"difficulty":1.5}, {"topic":" "}, {"problem":"{typo}"},
            {"problem":"<script>test</script>"}, {"problem":'<b onclick="run()">x</b>'},
            {"problem":"$missing"}, {"problem":r"$\notARealCommand{2}$"},
            {"variables":{"current":{"choices":[]}}}, {"rows":[{}]},
            {"input":{}}, {"output":{}}, {"template":"old"},
            {"answer":{"formula":"flux = 1", "template":"{flux}"}}]:
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                compiler.compile_bank([{**copy.deepcopy(self.example[0]), **patch}])

    def test_all_variants_validated(self):
        self.example[0]["variables"]["wavelength"]["choices"].append(0)
        with self.assertRaisesRegex(ValueError, "variant 17"):
            compiler.compile_bank(self.example, exhaustive=True)

    def test_private_catalog_roundtrip(self):
        name, password = "Füüsika </script>", "Üks mittekorduv fraas!"
        bank = compiler.compile_bank(self.example)
        entry = compiler.seal(bank, name, password)
        self.assertFalse(entry["demo"])
        with TemporaryDirectory() as directory:
            path = Path(directory) / "sets.js"
            compiler.save_catalog(path, [entry])
            self.assertEqual(compiler.read_catalog(path), [entry])
            for literal in (password, "photodiode", "responsivity", "</script>"):
                self.assertNotIn(literal, path.read_text())
        key = hashlib.pbkdf2_hmac("sha256", password.encode(), b64decode(entry["salt"]), 600000, 32)
        data = AESGCM(key).decrypt(b64decode(entry["iv"]), b64decode(entry["data"]), ("ProblemLab/1\n"+name).encode())
        self.assertEqual(json.loads(data), bank)

    def test_portable(self):
        html = make_portable.bundle()
        self.assertFalse(re.search(r'<script[^>]+src=|href="styles.css"|src="prism.svg"|url\("fonts/', html))
        self.assertEqual(len(re.findall(r"<script>", html)), 4)
        for code in re.findall(r"<(?:script|style)>(.*?)</(?:script|style)>",html,re.S):
            self.assertIn(make_portable.integrity(code), html[:1800])


if __name__ == "__main__":
    unittest.main()
