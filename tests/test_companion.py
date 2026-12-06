"""Build, integrity, safety, and offline runtime tests for the mobile edition."""
from pathlib import Path
import hashlib
import importlib.util
import json
import shutil
import subprocess
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("companion_builder", ROOT / "tools/build_companion.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class CompanionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        builder.build()
        cls.original = zipfile.ZipFile(ROOT / "The_Knocker_OBSSED_v1_English.mcaddon")
        cls.pack = zipfile.ZipFile(builder.OUTPUT)
        cls.script = cls.pack.read("KNOCKERbeh5/scripts/main.js").decode("utf-8")

    @classmethod
    def tearDownClass(cls):
        cls.original.close()
        cls.pack.close()

    def test_valid_archive_original_assets_unchanged(self):
        self.assertIsNone(self.pack.testzip())
        self.assertEqual(set(self.pack.namelist()) - set(self.original.namelist()),
                         {"KNOCKERbeh5/scripts/companion_support.js"})
        changed = {name for name in self.original.namelist() if self.original.read(name) != self.pack.read(name)}
        self.assertEqual(changed, {"KNOCKERbeh5/manifest.json", "KNOCKERres5/manifest.json",
                                   "KNOCKERbeh5/scripts/main.js", "KNOCKERbeh5/entities/knocker.json"})
        for name in self.original.namelist():
            if name.endswith(".ogg"):
                self.assertEqual(self.original.read(name), self.pack.read(name))

    def test_no_native_player_attack_or_retaliation(self):
        entity = json.loads(self.pack.read("KNOCKERbeh5/entities/knocker.json"))["minecraft:entity"]
        self.assertEqual(entity["components"]["minecraft:attack"]["damage"], 0)
        for components in [entity["components"], *entity["component_groups"].values()]:
            self.assertNotIn("minecraft:behavior.melee_attack", components)
            self.assertNotIn("minecraft:behavior.hurt_by_target", components)
            self.assertNotIn("minecraft:behavior.nearest_attackable_target", components)
        self.assertNotIn("add", entity["events"]["k_enrage"])
        self.assertIn('t.typeId === "minecraft:player"', self.script)
        self.assertNotIn("p.teleport(", self.script)
        self.assertNotIn(".onScreenDisplay.setTitle(", self.script)
        self.assertNotIn("titleraw @s title", self.script)

    def test_pack_upgrade_and_matching_resource_dependency(self):
        behavior = json.loads(self.pack.read("KNOCKERbeh5/manifest.json"))
        resource = json.loads(self.pack.read("KNOCKERres5/manifest.json"))
        for pack in (behavior, resource):
            self.assertEqual(pack["header"]["version"], [61, 0, 0])
            self.assertIn("Mobile Companion", pack["header"]["name"])
            for module in pack["modules"]:
                self.assertEqual(module["version"], [61, 0, 0])
        dep = next(d for d in behavior["dependencies"] if "uuid" in d)
        self.assertEqual(dep["uuid"], resource["header"]["uuid"])
        self.assertEqual(dep["version"], resource["header"]["version"])
        for path in ("KNOCKERbeh5/manifest.json", "KNOCKERres5/manifest.json"):
            self.assertEqual(json.loads(self.original.read(path))["header"]["uuid"], json.loads(self.pack.read(path))["header"]["uuid"])

    def test_device_report_not_shipped(self):
        for name in self.pack.namelist():
            self.assertFalse(name.endswith(".txt"))
            if name.endswith((".js", ".json", ".lang")):
                data = self.pack.read(name)
                self.assertNotIn(b"Build Fingerprint", data)

    def test_reproducible_build(self):
        first = hashlib.sha256(builder.OUTPUT.read_bytes()).digest()
        builder.build()
        self.assertEqual(first, hashlib.sha256(builder.OUTPUT.read_bytes()).digest())

    @unittest.skipUnless(shutil.which("node"), "Node.js needed for script runtime and syntax checks")
    def test_runtime_and_mobile_helpers(self):
        scratch = ROOT / ".arena"
        scratch.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=scratch) as folder:
            main = Path(folder) / "main.mjs"
            support = Path(folder) / "companion_support.mjs"
            main.write_text(self.script, encoding="utf-8")
            support.write_bytes(self.pack.read("KNOCKERbeh5/scripts/companion_support.js"))
            for path in (main, support):
                result = subprocess.run(["node", "--check", str(path)], capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)
            result = subprocess.run(["node", str(ROOT / "tests/companion_runtime.mjs"), str(main), str(support)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
