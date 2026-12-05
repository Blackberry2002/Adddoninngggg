"""Archive integrity and text-only localization checks (no Minecraft runtime required)."""
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("build_english", ROOT / "tools/build_english.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class EnglishEditionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        builder.build()
        cls.source = zipfile.ZipFile(builder.SOURCE)
        cls.english = zipfile.ZipFile(builder.OUTPUT)

    @classmethod
    def tearDownClass(cls):
        cls.source.close()
        cls.english.close()

    def test_original_untouched(self):
        self.assertEqual(hashlib.sha256(builder.SOURCE.read_bytes()).hexdigest(), builder.SOURCE_SHA256)

    def test_valid_archive_and_same_paths(self):
        self.assertIsNone(self.english.testzip())
        self.assertEqual(self.source.namelist(), self.english.namelist())

    def test_only_script_and_manifest_text_changed(self):
        changed = {name for name in self.source.namelist()
                   if self.source.read(name) != self.english.read(name)}
        self.assertEqual(changed, {"KNOCKERbeh5/scripts/main.js", "KNOCKERbeh5/manifest.json",
                                   "KNOCKERres5/manifest.json"})
        # This covers all audio, textures, animations, entity definitions and sound mappings.

    def test_manifest_identities_versions_and_dependencies_unchanged(self):
        for pack in ("KNOCKERbeh5", "KNOCKERres5"):
            path = f"{pack}/manifest.json"
            old = json.loads(self.source.read(path))
            new = json.loads(self.english.read(path))
            self.assertIn("English", new["header"]["name"])
            self.assertIn("no experiments", new["header"]["description"])
            for field in ("name", "description"):
                old["header"].pop(field)
                new["header"].pop(field)
            self.assertEqual(old, new)

    def test_script_matches_reviewed_translation(self):
        translations = json.loads((ROOT / "translation/english.json").read_text(encoding="utf-8"))
        source = self.source.read(translations["script"]).decode("utf-8")
        expected = builder.translate_script(source, translations["edits"])
        actual = self.english.read(translations["script"]).decode("utf-8")
        self.assertEqual(actual, expected)
        self.assertIn('"§7What do you want to do?"', actual)
        self.assertIn('"§2▲  YES"', actual)
        self.assertIn('"§6◀  I DON\'T KNOW"', actual)
        self.assertNotIn('"§7¿Qué quieres hacer?"', actual)
        self.assertIn('t.endsWith("?")', actual)
        # Original command IDs are deliberately preserved.
        self.assertIn('"knocker:di"', actual)
        self.assertIn('"knocker:menu"', actual)

    @unittest.skipUnless(shutil.which("node"), "Node.js is needed for JavaScript syntax validation")
    def test_javascript_syntax(self):
        scratch = ROOT / ".arena"
        scratch.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=scratch) as folder:
            path = Path(folder) / "main.mjs"
            path.write_bytes(self.english.read("KNOCKERbeh5/scripts/main.js"))
            result = subprocess.run(["node", "--check", str(path)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
