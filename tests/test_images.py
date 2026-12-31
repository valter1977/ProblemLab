import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image
import compile_set as compiler

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


class ImageTests(unittest.TestCase):
    def test_templates_records_and_preview(self):
        tag = "<img src='images/series.svg' alt='R &amp; R' width='210' height='56'/>"
        item = dict(topic="a", difficulty=1, question="First\n" + tag + "{pair.pic}",
                    answer=tag, variables={"pair": {"choices": [{"pic": tag, "n": 2}]}})
        assets = {}
        _, problems = compiler.compile_source(item, directory=EXAMPLES, assets=assets)
        self.assertEqual(len(assets), 1)
        key = next(iter(assets))
        for template in problems[0]["templates"]:
            self.assertIn(key, template)
            self.assertIn('alt="R &amp; R"', template)
        _, preview = compiler.compile_source(item, directory=EXAMPLES, preview=True)
        self.assertEqual(preview[0]["templates"][0].count(assets[key]), 2)

    def test_formats_and_invalid_files(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            for ext in ["png", "jpg", "jpeg", "webp"]:
                Image.new("RGB", (4, 3)).save(root / ("example." + ext))
            (root / "bad.png").write_bytes(b"not an image")
            (root / "bad.svg").write_text("<html/>")
            assets = {}
            images = compiler.Images(root, assets)
            for ext in ["png", "jpg", "jpeg", "webp"]:
                images.load("example." + ext)
            self.assertEqual(len(assets), 3)
            for src in ["bad.png", "bad.svg", "missing.jpg", "../outside.png",
                        "https://example.org/a.jpg", "data:image/png;base64,abc"]:
                with self.assertRaises(ValueError):
                    images.load(src)

    def test_image_dimensions(self):
        for size in ["280", "280px", "15.5em", ".75rem", "50%", "0.5px"]:
            with self.subTest(size=size):
                tag = f"<img src='images/series.svg' width='{size}' height='{size}'>"
                item = dict(topic="a", difficulty=1, question=tag, answer=tag)
                _, bank = compiler.compile_source(item, directory=EXAMPLES, assets={})
                _, preview = compiler.compile_source(item, directory=EXAMPLES, preview=True)
                for attr in ["width", "height"]:
                    self.assertIn(f'{attr}="{size}"', bank[0]["templates"][0])
                    expected = f'{attr}="{size}"' if size.isdigit() else f"{attr}:{size}"
                    self.assertIn(expected, preview[0]["templates"][1])
        for bad in ["0em", "-2px", "3.5", "10vh", "100000", "1em;color:red", "2 rem", "0%"]:
            self.assertFalse(compiler.valid_image_size(bad))

    def test_invalid_unselected_choice(self):
        item = compiler.read_source(EXAMPLES / "physics.json")
        problem = next(p for p in item if p.get("title") == "Equivalent resistance")
        compiler.compile_source(problem, directory=EXAMPLES, assets={})
        for attr in ["onerror='x'", "style='float:left'", "class='other'", "height='0'",
                     "width='10pt'", "src='other.svg'", "alt='{name}'"]:
            problem["variables"]["diagram"]["choices"][1] = f"<img src='images/series.svg' {attr}>"
            with self.subTest(attr=attr), self.assertRaisesRegex(ValueError, "Equivalent resistance"):
                compiler.compile_source(problem, directory=EXAMPLES, assets={})
