"""Research-only isolated Windows x64 Python runtime; never stage an installer."""

import argparse
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import zipfile

VERSION = "3.14.10"
# https://www.python.org/downloads/release/python-31410/
ARCHIVE_URL = "https://www.python.org/ftp/python/3.14.10/python-3.14.10-embed-amd64.zip"
ARCHIVE_SHA256 = "90905e64a840557d8c1bc4f5b74db3d7ee85e3ffb217611cac1c7813acea4159"
LOCK = Path(__file__).with_name("resident-runtime-win-x64.txt")
MANIFEST = "RESIDENT-RUNTIME-SHA256.json"
PTH = "python314.zip\n.\nsite-packages\n"
LOCK_LINE = re.compile(r"([a-z0-9-]+)(?:\[pin,pin-curl-cffi\])?==([0-9.]+) --hash=sha256:([a-f0-9]{64})\Z")


def digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def locked_versions():
    expected = {}
    for line in LOCK.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        match = LOCK_LINE.fullmatch(line)
        if not match or match[1] in expected:
            raise ValueError("Invalid or duplicated lock entry")
        expected[match[1]] = match[2]
    if len(expected) != 14 or expected.get("yt-dlp") != "2026.11.23":
        raise ValueError("Unexpected lock inventory")
    return expected


def inventory(root):
    files = {}
    for path in sorted(root.rglob("*")):
        if path.is_symlink() or path.is_junction():
            raise ValueError("Unexpected linked runtime entry")
        name = path.relative_to(root).as_posix()
        if path.is_file() and name != MANIFEST:
            files[name] = digest(path)
    return files


def write_manifest(root):
    (root / MANIFEST).write_text(json.dumps(inventory(root), indent=2, sort_keys=True) + "\n", encoding="utf-8")


def verify(root):
    recorded = json.loads((root / MANIFEST).read_text(encoding="utf-8"))
    if not recorded or inventory(root) != recorded:
        raise ValueError("Runtime inventory or checksum mismatch")
    return len(recorded), sum(p.stat().st_size for p in root.rglob("*") if p.is_file())


def check_versions(root):
    actual = {re.sub(r"[-_.]+", "-", dist.metadata["Name"]).lower(): dist.version
              for dist in importlib.metadata.distributions(path=[str(root / "site-packages")])}
    if actual != locked_versions():
        raise ValueError("Staged packages differ from lock")


def smoke(root):
    # Use the absolute private interpreter, no PATH Python, no host site or CWD imports.
    code = """
import importlib.util, pathlib, sys
import brotli, certifi, cffi, charset_normalizer, curl_cffi, idna, mutagen
import Cryptodome, pycparser, requests, urllib3, websockets, yt_dlp
from yt_dlp.version import __version__
root = pathlib.Path(sys.executable).resolve().parent
assert sys.version_info[:3] == (3, 14, 10)
assert sys.flags.isolated and sys.flags.no_site and sys.flags.dont_write_bytecode
assert all(pathlib.Path(p).resolve().is_relative_to(root) for p in sys.path)
assert pathlib.Path(yt_dlp.__file__).resolve().is_relative_to(root)
assert __version__ == '2026.11.23'
assert importlib.util.find_spec('pip') is None
print('PASS: private interpreter, exact versions, imports, isolated module paths, no pip')
"""
    with tempfile.TemporaryDirectory(prefix="s27-untrusted-cwd-") as temp:
        cwd = Path(temp)
        (cwd / "yt_dlp.py").write_text("raise RuntimeError('untrusted import')\n", encoding="utf-8")
        env = dict(os.environ, PYTHONPATH=temp, PYTHONHOME=temp)
        subprocess.run([str(root / "python.exe"), "-I", "-B", "-c", code],
                       cwd=cwd, env=env, check=True, timeout=30)


def stage(destination):
    if (sys.platform != "win32" or platform.machine().lower() not in ("amd64", "x86_64")
            or sys.version_info[:3] != (3, 14, 10)):
        raise ValueError("Use exact Windows x64 build Python 3.14.10")
    locked_versions()
    if destination.exists() or destination.is_symlink():
        raise ValueError("Destination must not exist")
    with tempfile.TemporaryDirectory(prefix="s27-runtime-stage-", dir=destination.parent) as temp:
        work = Path(temp)
        archive = work / "python.zip"
        with urllib.request.urlopen(ARCHIVE_URL, timeout=60) as response, archive.open("xb") as output:
            shutil.copyfileobj(response, output)
        if digest(archive) != ARCHIVE_SHA256:
            raise ValueError("CPython archive checksum mismatch")
        payload = work / "payload"
        payload.mkdir()
        # The archive is verified against the official published digest before extraction.
        with zipfile.ZipFile(archive) as source:
            source.extractall(payload)
        if not all((payload / name).is_file() for name in ("python.exe", "python314.dll", "python314.zip", "python314._pth", "LICENSE.txt")):
            raise ValueError("Unexpected CPython embedded archive layout")
        (payload / "python314._pth").write_text(PTH, encoding="ascii")
        env = dict(os.environ, PIP_CONFIG_FILE=os.devnull)
        subprocess.run([sys.executable, "-I", "-m", "pip", "--isolated", "--disable-pip-version-check", "--no-cache-dir",
                        "install", "--index-url", "https://pypi.org/simple", "--only-binary=:all:", "--require-hashes",
                        "--ignore-installed", "--no-compile", "--target", str(payload / "site-packages"), "-r", str(LOCK)],
                       env=env, check=True, timeout=300)
        # Include the exact checked-in native worker in the integrity inventory.
        shutil.copyfile(Path(__file__).with_name("resident-music-worker.py"), payload / "resident-music-worker.py")
        check_versions(payload)
        smoke(payload)
        write_manifest(payload)
        verify(payload)
        if destination.exists() or destination.is_symlink():
            raise ValueError("Destination appeared during staging")
        payload.rename(destination)
    # Re-run under a different absolute path to verify relocatability.
    smoke(destination)
    count, size = verify(destination)
    print(f"PRIVATE RESIDENT RUNTIME: {count} files, {size} bytes, pinned CPython and wheel hashes verified")


def self_test():
    assert len(ARCHIVE_SHA256) == 64 and len(locked_versions()) == 14
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        (root / "a").write_bytes(b"abc")
        write_manifest(root)
        assert verify(root)[0] == 1
        for name, value in [("a", b"changed"), ("new", b"extra")]:
            original = root / name
            original.write_bytes(value)
            try:
                verify(root)
            except ValueError:
                pass
            else:
                raise AssertionError("Unexpected runtime mutation accepted")
            if name == "a":
                original.write_bytes(b"abc")
            else:
                original.unlink()
        (root / "a").unlink()
        try:
            verify(root)
        except ValueError:
            pass
        else:
            raise AssertionError("Missing runtime file accepted")
    print("PASS: exact wheel lock and missing/changed/extra runtime file rejection")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--self-test", action="store_true")
    mode.add_argument("--stage", type=Path)
    mode.add_argument("--verify", type=Path)
    args = parser.parse_args()
    if args.self_test:
        self_test()
    elif args.stage:
        stage(args.stage.resolve())
    else:
        root = args.verify.resolve(strict=True)
        check_versions(root)
        count, size = verify(root)
        print(f"PASS: {count} unchanged runtime files, {size} bytes")
