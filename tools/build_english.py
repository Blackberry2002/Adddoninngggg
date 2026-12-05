#!/usr/bin/env python3
"""Rebuild the text-only English edition from the untouched original archive."""
from pathlib import Path
import hashlib
import json
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "the_knockerOBSSEDesp_v1_estable (2).mcaddon.zip"
OUTPUT = ROOT / "The_Knocker_OBSSED_v1_English.mcaddon"
SOURCE_SHA256 = "204065c0cfcdf03a52323f8dc7419ddc1728456ecc4e5473720e3ebb01d75bb1"


def translate_script(source: str, edits: list[dict]) -> str:
    # Acorn's source coordinates count UTF-16 units (including two for emoji).
    data = source.encode("utf-16-le")
    parts = []
    cursor = 0
    for edit in edits:
        start, end = edit["start"] * 2, edit["end"] * 2
        assert cursor <= start < end <= len(data), "Invalid or overlapping edit"
        assert data[start:end].decode("utf-16-le") == edit["original"], "Original text mismatch"
        parts.extend((data[cursor:start], edit["english"].encode("utf-16-le")))
        cursor = end
    parts.append(data[cursor:])
    return b"".join(parts).decode("utf-16-le")


def build() -> Path:
    assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == SOURCE_SHA256, "Original archive changed"
    translation = json.loads((ROOT / "translation/english.json").read_text(encoding="utf-8"))
    with zipfile.ZipFile(SOURCE) as original, zipfile.ZipFile(OUTPUT, "w") as english:
        for entry in original.infolist():
            data = original.read(entry.filename)
            if entry.filename == translation["script"]:
                data = translate_script(data.decode("utf-8"), translation["edits"]).encode("utf-8")
            elif entry.filename in ("KNOCKERbeh5/manifest.json", "KNOCKERres5/manifest.json"):
                text = data.decode("utf-8")
                for spanish, translated in (
                    ("Versión ESTABLE", "STABLE version"),
                    ("o superior, sin experimentos", "or later, no experiments"),
                    ("Comportamiento", "Behavior"),
                    ("Recursos", "Resources"),
                    ("§aESTABLE §7v1", "§aSTABLE §7v1 · English"),
                ):
                    text = text.replace(spanish, translated)
                data = text.encode("utf-8")
            # Preserve paths, timestamps, compression, pack identities, and all other files.
            english.writestr(entry, data)
    return OUTPUT


if __name__ == "__main__":
    print(build())
