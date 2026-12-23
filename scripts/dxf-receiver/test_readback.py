"""Receiver tests shared by the local suite and the required ezdxf check."""
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from ezdxf.document import Drawing


HERE = Path(__file__).resolve().parent
probe = runpy.run_path(str(HERE / "readback.py"))["probe"]


def node(*args):
    return subprocess.run(
        ["node", "--import", "tsx", *args],
        env={**os.environ, "ARCHLANG_DXF_PYTHON": sys.executable},
        capture_output=True,
        encoding="utf-8",
    )


class ReceiverTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = TemporaryDirectory()
        cls.addClassCleanup(folder.cleanup)
        cls.file = Path(folder.name) / "partition copy.dxf"
        cls.record = Path(folder.name) / "report.json"
        cls.original = sys.stdin.buffer.read()
        sender = node(HERE / "example.ts")
        sender.check_returncode()
        cls.sender = json.loads(sender.stdout)

    def receive(self, data, status, record=None):
        self.file.write_bytes(data)
        self.record.write_text(json.dumps(record or self.sender), encoding="utf-8")
        result = node(HERE / "example.ts", self.file, self.record)
        self.assertEqual(result.returncode, status, result.stderr or result.stdout)
        self.assertEqual(self.file.read_bytes(), data)
        self.assertTrue(result.stdout, result.stderr)
        report, = json.loads(result.stdout)["reports"]
        self.assertEqual(report["transfer"], "delivery")
        self.assertEqual(len(report["readable"]), 2)
        return report

    def test_writer_discarding_edits(self):
        data = self.original.decode("ascii")

        def discard(doc, stream, **kwargs):
            stream.write(data)

        with patch.object(Drawing, "write", discard):
            result = probe(data)
        self.assertEqual(result["textRoundTrip"], "preserved")
        self.assertEqual(result["edits"], dict.fromkeys(result["reading"]["items"], "failed"))

    def test_intact_and_stale_sender(self):
        report = self.receive(self.original, 0)
        self.assertEqual(report["mismatches"], [])
        self.assertEqual(report["edits"], {
            "dimensions": "text override", "doors": "insert x +1", "windows": "insert x +1",
            "loops": "vertex x +1", "note": "text override", "labels": "text override",
        })
        stale = {"reference": {**self.sender["reference"], "level": 2}}
        self.assertEqual(self.receive(self.original, 1, stale)["mismatches"], ["level"])

    def test_dimension_without_block_name(self):
        # Drop only group 2 of one model-space DIMENSION, leaving its block intact.
        lines = self.original.splitlines(keepends=True)
        i = lines.index(b"AcDbDimension\n", lines.index(b"ENTITIES\n")) + 1
        self.assertEqual(lines[i], b"2\n")
        del lines[i:i + 2]
        report = self.receive(b"".join(lines), 1)
        self.assertEqual(report["mismatches"], ["dxfSha256"])
        dims = next(c for c in report["classes"] if c["kind"] == "dimensions")
        self.assertEqual(dims["status"], "missing")
        self.assertEqual(dims["missing"], [["A-ANNO-DIMS", 0, True]])
        self.assertEqual(dims["extra"], [["A-ANNO-DIMS", 0, False]])


if __name__ == "__main__":
    unittest.main()
