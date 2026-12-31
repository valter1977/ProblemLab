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
        self.source = compiler.read_source(EXAMPLES / "physics.json")
        self.cyclist, self.lens, self.ball, self.resistors, self.capacitor, self.sun = self.source[1:]

    def test_physics(self):
        _, bank = compiler.compile_source(self.source, directory=EXAMPLES, assets={}, exhaustive=True)
        self.assertEqual([compiler.variant_count(p) for p in bank], [None, 255, None, 6, 18, 16])
        self.assertTrue(all("variants" not in p for p in bank))
        self.assertIn("{speed}", bank[0]["templates"][1])
        _, preview = compiler.compile_source(self.source, directory=EXAMPLES, preview=True)
        question, answer = preview[0]["templates"]
        self.assertIn("1.2&nbsp;km", question)
        self.assertIn("173&nbsp;s", question)
        self.assertIn("25.0&nbsp;km", answer)
        self.assertIn("91.2&nbsp;m", preview[2]["templates"][1])
        self.assertIn("20&nbsp;Ω", preview[3]["templates"][1])
        self.assertIn("<math", preview[4]["templates"][1])
        self.assertIn("4.73&times;10<sup>6</sup>", preview[5]["templates"][1])

    def test_chemistry(self):
        source = compiler.read_source(EXAMPLES / "chemistry.json")
        config, bank = compiler.compile_source(source, directory=EXAMPLES, assets={}, exhaustive=True)
        self.assertEqual(config["name"], "Chemistry")
        self.assertEqual([p["topic"] for p in bank], config["topics"])
        self.assertEqual([compiler.variant_count(p) for p in bank], [9, 18, None, None, 9])
        _, preview = compiler.compile_source(source, directory=EXAMPLES, preview=True)
        self.assertIn("0.0856&nbsp;mol", preview[0]["templates"][1])
        self.assertIn("0.4&nbsp;mol", preview[1]["templates"][1])
        self.assertIn("<math", preview[2]["templates"][1])

    def test_constant_values(self):
        item = {"topic":"Test", "difficulty":1, "problem":"{label} {x} {n}", "answer":"{y}",
                "variables":{"label":{"value":"<b>North</b>"}, "x":{"value":1.25, "format":".1f", "unit":"m"},
                             "n":{"value":2.0, "format":"d"}, "y":{"formula":"n*x"}}}
        preview = compiler.compile_bank(item, exhaustive=True, preview=True)[0]
        self.assertEqual(preview["templates"], ["<b>North</b> 1.2&nbsp;m 2", "2.5"])
        self.assertEqual(compiler.variant_count(preview), 1)
        item["answer"] = "$x=@{x}$"
        self.assertIn("@{x}", compiler.compile_bank(item)[0]["templates"][1])
        item["answer"] = "$x=@{label}$"
        with self.assertRaisesRegex(ValueError, "only numbers"):
            compiler.compile_bank(item)
        item["answer"] = "{y}"
        item["variables"]["y"]["formula"] = "label + 1"
        with self.assertRaises(ValueError):
            compiler.compile_bank(item)

    def test_invalid_constant_values(self):
        invalid = [{"value":v} for v in (None, True, [], {"x":1}, float("inf"), float("nan"), "<img>")]
        invalid.extend([{"value":"text", "unit":"m"}, {"value":"text", "format":"g"},
                        {"value":1, "random":[1,2]}, {"value":1, "choices":[1]},
                        {"value":1, "formula":"1"}, {"value":1.5, "format":"d"}])
        for spec in invalid:
            with self.subTest(spec=spec), self.assertRaises(ValueError):
                compiler.compile_bank(dict(self.cyclist, variables={"x":spec}, question="{x}", answer="{x}"))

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

    def test_check_crosses_ranges_with_choices(self):
        inputs = {"x":{"random":[1,3]}, "y":{"random":[10,20]},
                  "gas":{"choices":[{"mass":2}, {"mass":4}]}, "scale":{"value":5}}
        rows = list(compiler.combinations(inputs, exhaustive=True))
        self.assertEqual(len(rows), 18)
        self.assertEqual({(r["x"], r["y"], r["gas.mass"], r["scale"]) for r in rows},
                         {(x, y, m, 5) for x in (1,2,3) for y in (10,15,20) for m in (2,4)})

    def test_check_deduplicates_rounded_and_fixed_samples(self):
        inputs = {"x":{"random":[1.01,2.99], "format":".0f"},
                  "y":{"random":[0,1], "format":"d"}, "z":{"random":[7,7]}}
        for name, spec in inputs.items():
            compiler.validate_range(name, spec)
        rows = list(compiler.combinations(inputs, exhaustive=True))
        self.assertEqual(rows, [{"x":2, "y":0, "z":7}, {"x":2, "y":1, "z":7}])

    def test_check_reports_failure_at_mixed_range_positions(self):
        item = {"topic":"optics", "difficulty":1, "problem":"{f} {d}", "answer":"{image}",
                "variables":{"f":{"random":[10,20]}, "d":{"random":[15,25]},
                             "image":{"formula":"1 / (1/f - 1/d)"}}}
        compiler.compile_bank(item)
        self.assertEqual(compiler.compile_bank(item, preview=True)[0]["templates"], ["15 20", "60"])
        with self.assertRaisesRegex(ValueError, r"problem 1.*'f': 15.*'d': 15.*division by zero"):
            compiler.compile_bank(item, exhaustive=True)

    def test_invalid_ranges(self):
        item = {"topic":"Test", "difficulty":1, "title":"Invalid range",
                "problem":"{x}", "answer":"{x}"}
        invalid = [{"random":x} for x in [None, 42, [1], [1,2,3,4], [3,2], [1,2,0], [1,2,-1],
                                            [1,2,True], [1,2,"1"], [3,2,1],
                                            ["1",2], [False,1], [1,float("inf")]]]
        invalid.extend([{"random":[1,2],"formula":"2"}, {"random":[1,2],"choices":[1]},
                        {"random":[1.01,1.09],"format":".1f"}])
        for spec in invalid:
            with self.subTest(spec=spec), self.assertRaisesRegex(ValueError,"Invalid range"):
                compiler.compile_bank(dict(item,variables={"x":spec}))

    def test_multiple_topics(self):
        item = {"topic":"speed", "difficulty":1, "question":"Q", "answer":"A"}
        config = {"config":{"topics":["speed","energy"]}}
        def compile_topics(value):
            return compiler.compile_bank([config, dict(item, topic=value)])[0]
        self.assertEqual(compile_topics("speed"), compile_topics(["speed"]))
        both = ["speed", "energy"]
        self.assertEqual(compile_topics(both)["topic"], both)
        for value in ([], ["speed", "unknown"], ["speed", 2], [" "], ["speed", "speed"]):
            with self.subTest(value=value), self.assertRaises(ValueError):
                compile_topics(value)

    def test_stepped_choices(self):
        def compile_x(spec):
            return compiler.compile_bank({"topic":"test", "difficulty":1,
                "question":"{x}", "answer":"{y}",
                "variables":{"x":dict(spec, format=".0f", unit="m"),
                             "y":{"formula":"2*x"}}}, exhaustive=True)
        for bounds, values in [([15,35,5], [15,20,25,30,35]), ([10,17,2], [10,12,14,16]),
                               ([1,2,3], [1]), ([3,3,1], [3]),
                               ([-0.1,0.3,0.1], [-0.1,0,0.1,0.2,0.3])]:
            with self.subTest(bounds=bounds):
                self.assertEqual(compile_x({"random":bounds}), compile_x({"choices":values}))

    def test_check_stepped_interior(self):
        with self.assertRaisesRegex(ValueError, "division by zero"):
            compiler.compile_bank({"topic":"test", "difficulty":1, "question":"{x}",
                "answer":"{y}", "variables":{"x":{"random":[10,17,2]},
                "y":{"formula":"1/(x-12)"}}}, exhaustive=True)

    def test_config(self):
        config, problems = compiler.compile_source(self.source, directory=EXAMPLES, assets={})
        self.assertEqual(config["name"], "Physics")
        self.assertEqual(config["language"], "en")
        self.assertEqual(config["default_count"], 3)
        self.assertTrue(config["spread_evenly"])
        self.assertEqual({p["topic"] for p in problems}, {"kinematics", "optics", "circuits"})
        self.assertEqual(config["topics"], ["kinematics", "optics", "circuits"])
        with self.assertRaisesRegex(ValueError, "Cyclist"):
            compiler.compile_bank([{"config":{"topics":["Mechanics"]}}, self.cyclist])
        self.assertEqual(len(problems), 6)
        high = dict(self.cyclist, difficulty=17)
        self.assertEqual(compiler.compile_bank([{"config":{}}, high]), compiler.compile_bank(high))
        for value in [{"unknown":1}, {"topics":"Mechanics"}, {"language":"de"},
                      {"topics":["optics"]}, {"topics":[]}, {"default_count":0},
                      {"spread_evenly":1}, {"min_difficulty":0}, {"max_difficulty":False},
                      {"min_difficulty":3,"max_difficulty":2}]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                compiler.compile_bank([{"config":value}, high])
        for source in [[high,{"config":{}}], [{"config":{}}], [{"config":{}},{"config":{}},high],
                       [dict(high, difficulty=0)], [dict(high,config={})]]:
            with self.assertRaises(ValueError):
                compiler.compile_bank(source)

    def test_large_product(self):
        item = self.sun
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
        for key, formula in [("focal_length", "offset"), ("object_distance", "image_distance"),
                             ("object_distance", "object_distance"), ("object_distance", "missing")]:
            item = copy.deepcopy(self.lens)
            item["variables"][key] = {"formula": formula}
            with self.subTest(key=key, formula=formula), self.assertRaises(ValueError):
                compiler.compile_bank(item)

    def test_comments_and_expressions(self):
        item = self.capacitor
        original = compiler.compile_bank(item)
        for spec in item["variables"].values():
            spec.pop("comment", None)
        self.assertEqual(original, compiler.compile_bank(item))
        for bad in ["x = 2", "1; 2", "1 / 0", "open('test')", "[1,2]"]:
            item["variables"]["time"]["formula"] = bad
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
            {"difficulty":1.5}, {"topic":" "}, {"question":"{typo}"},
            {"question":"<script>test</script>"}, {"question":'<b onclick="run()">x</b>'},
            {"question":"$missing"}, {"question":r"$\notARealCommand{2}$"},
            {"variables":{"current":{"choices":[]}}}, {"rows":[{}]},
            {"input":{}}, {"output":{}}, {"template":"old"},
            {"answer":{"formula":"flux = 1", "template":"{flux}"}}]:
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                compiler.compile_bank([{**copy.deepcopy(self.cyclist), **patch}])

    def test_all_variants_validated(self):
        self.sun["variables"]["focal_length"]["choices"].append(0)
        with self.assertRaisesRegex(ValueError, "variant 17"):
            compiler.compile_bank(self.sun, exhaustive=True)

    def test_private_catalog_roundtrip(self):
        name, password = "Füüsika </script>", "Üks mittekorduv fraas!"
        assets = {}
        config, bank = compiler.compile_source(self.source, directory=EXAMPLES, assets=assets)
        self.assertEqual(len(assets), 2)
        entry = compiler.seal(bank, name, password, config=config, assets=assets)
        self.assertFalse(entry["demo"])
        with TemporaryDirectory() as directory:
            path = Path(directory) / "sets.js"
            compiler.save_catalog(path, [entry])
            self.assertEqual(compiler.read_catalog(path), [entry])
            for literal in (password, "capacitor", "focal_length", "</script>"):
                self.assertNotIn(literal, path.read_text())
        key = hashlib.pbkdf2_hmac("sha256", password.encode(), b64decode(entry["salt"]), 600000, 32)
        data = AESGCM(key).decrypt(b64decode(entry["iv"]), b64decode(entry["data"]), ("ProblemLab/1\n"+name).encode())
        self.assertEqual(json.loads(data), {
            "config": {"language":"en", "default_count":3, "spread_evenly":True},
            "problems": bank, "assets": assets,
        })

    def test_portable(self):
        html = make_portable.bundle()
        self.assertFalse(re.search(r'<script[^>]+src=|href="styles.css"|src="prism.svg"|url\("fonts/', html))
        scripts = re.findall(r'<script defer src="([^"]+)"></script>', (ROOT / "web/index.html").read_text(encoding="utf-8"))
        self.assertEqual(html.count("<script>"), len(scripts))
        for filename in scripts:
            self.assertIn("<script>" + (ROOT / "web" / filename).read_text(encoding="utf-8") + "</script>", html)
        for code in re.findall(r"<(?:script|style)>(.*?)</(?:script|style)>",html,re.S):
            self.assertIn(make_portable.integrity(code), html[:1800])


if __name__ == "__main__":
    unittest.main()
