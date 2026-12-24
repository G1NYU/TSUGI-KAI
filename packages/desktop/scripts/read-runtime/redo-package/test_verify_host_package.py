"""Original synthetic package fixtures; no third-party binaries needed."""
from pathlib import Path
import tempfile
import unittest
import zipfile

from verify_host_package import GATE, SESSION_GATE, PROBE, HOST_PREFIX, HOST_TYPES, verify_host_package


class HostPackageTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "jars").mkdir()
        self.host = [HOST_PREFIX + name + ".class" for name in sorted(HOST_TYPES)]
        self.jar("tsugi-redo-gate.jar", [GATE, SESSION_GATE])
        self.jar("jars/tsugi-redo-inventory.jar", [PROBE])
        self.jar("jars/parser.jar", self.host)

    def jar(self, name, entries):
        with zipfile.ZipFile(self.root / name, "w") as archive:
            for entry in entries:
                archive.writestr(entry, b"synthetic class fixture")

    def test_exact_package_and_nested_classes(self):
        self.jar("jars/parser.jar", self.host + [HOST_PREFIX + "RedoSourceSession$Companion.class"])
        self.assertEqual(len(verify_host_package(self.root)["files"]), 3)

    def test_missing_and_unexpected_host_classes(self):
        self.jar("jars/parser.jar", self.host[:-1])
        with self.assertRaisesRegex(ValueError, "Missing compiled"):
            verify_host_package(self.root)
        self.jar("jars/parser.jar", self.host + [HOST_PREFIX + "RedoOfflineSessionMain.class"])
        with self.assertRaisesRegex(ValueError, "Unexpected host class"):
            verify_host_package(self.root)

    def test_reject_test_runtime_and_duplicate_classes(self):
        self.jar("jars/dependency.jar", ["org/junit/jupiter/api/Test.class"])
        with self.assertRaisesRegex(ValueError, "Test runtime"):
            verify_host_package(self.root)
        self.jar("jars/dependency.jar", [self.host[0]])
        with self.assertRaisesRegex(ValueError, "Duplicate host class"):
            verify_host_package(self.root)

    def test_reject_wrong_gate_owner(self):
        self.jar("tsugi-redo-gate.jar", [SESSION_GATE, "original/Other.class"])
        self.jar("jars/parser.jar", self.host + [GATE])
        with self.assertRaisesRegex(ValueError, "Wrong inventory gate"):
            verify_host_package(self.root)


if __name__ == "__main__":
    unittest.main()
