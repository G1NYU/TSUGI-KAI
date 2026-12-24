"""Emit the build-time trust manifest for the exact staged Redo JAR bytes."""
import hashlib
import json
from pathlib import Path
import re
import sys
import zipfile

REVISION = "d036a84e907d3a01751ba5cfd1606d65b163d703"
MAX_ASSET = 128 * 1024 * 1024
MAX_PACKAGE = 512 * 1024 * 1024


def make_manifest(root):
    root = Path(root)
    jars = root / "jars"
    if root.is_symlink() or jars.is_symlink():
        raise ValueError("Invalid runtime root")
    paths = [root / "tsugi-redo-gate.jar", *sorted(jars.iterdir())]
    if not 2 <= len(paths) <= 129:
        raise ValueError("Invalid runtime asset count")
    if jars / "tsugi-redo-inventory.jar" not in paths:
        raise ValueError("Missing inventory probe")
    files = []
    names = set()
    total = 0
    for path in paths:
        name = path.relative_to(root).as_posix()
        if path.is_symlink() or not path.is_file() or (
            name != "tsugi-redo-gate.jar"
            and (not re.fullmatch(r"jars/[A-Za-z0-9_+-][A-Za-z0-9_.+-]{0,199}\.jar", name)
                 or len(path.name) > 200 or ".." in path.name)
        ):
            raise ValueError("Unexpected staged runtime asset")
        if name.lower() in names:
            raise ValueError("Duplicate runtime asset")
        names.add(name.lower())
        size = path.stat().st_size
        total += size
        if not 0 < size <= MAX_ASSET or total > MAX_PACKAGE:
            raise ValueError("Runtime asset exceeds size limit")
        # A manifest Class-Path could ask Java to load files that are not
        # on the explicit verified classpath. Reject it in the candidate.
        with zipfile.ZipFile(path) as jar:
            for entry in jar.infolist():
                if entry.filename.upper() == "META-INF/MANIFEST.MF":
                    if entry.file_size > 256 * 1024:
                        raise ValueError("Oversized JAR manifest")
                    raw = jar.read(entry).replace(b"\r\n", b"\n").replace(b"\r", b"\n")
                    if re.search(rb"(?im)^class-path[ \t]*:", raw.replace(b"\n ", b"")):
                        raise ValueError("JAR manifest contains implicit Class-Path")
        with path.open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
        files.append({"path": name, "bytes": size, "sha256": digest})
    return {"revision": REVISION, "files": files}


if __name__ == "__main__":
    print(json.dumps(make_manifest(sys.argv[1]), separators=(",", ":"), ensure_ascii=True))
