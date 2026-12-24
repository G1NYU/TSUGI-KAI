"""Verify the deployable Redo host classpath, not the upstream test runtime."""
import json
import os
from pathlib import Path
import subprocess
import sys
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "redo"))
from package_manifest import make_manifest

HOST_PREFIX = "org/tsugi/reader/redo/host/"
HOST_TYPES = frozenset({
    "CatalogueMode", "TitleSummary", "SavedTitle", "CatalogueBatch",
    "ChapterSummary", "TitleDetails", "PageSet", "PageBytes",
    "DesktopLoaderContext", "RedoSourceSession", "RedoSessionProtocol",
    "RedoSessionMain", "MangaDexTransport", "RedoPublicTransport",
})
TEST_PREFIXES = (
    "org/junit/", "junit/", "org/opentest4j/", "org/apiguardian/",
    "io/webfolder/quickjs/", "kotlinx/coroutines/test/",
)
GATE = "org/tsugi/reader/redo/InventoryGate.class"
SESSION_GATE = "org/tsugi/reader/redo/SessionGate.class"
PROBE = "org/tsugi/reader/redo/SourceInventory.class"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify_host_package(root):
    root = Path(root)
    manifest = make_manifest(root)
    owners = {}
    host_jars = set()
    for asset in manifest["files"]:
        name = asset["path"]
        with zipfile.ZipFile(root / name) as archive:
            for entry in archive.infolist():
                path = entry.filename
                if not path.endswith(".class"):
                    continue
                if path.startswith("META-INF/versions/"):
                    path = path.split("/", 3)[-1]
                require(not path.startswith(TEST_PREFIXES), "Test runtime dependency in package")
                if path.startswith(HOST_PREFIX):
                    # Reject fixtures, unknown entry points and unexpected
                    # package additions instead of silently including them.
                    local = path[len(HOST_PREFIX):]
                    owner = local.removesuffix(".class").split("$", 1)[0]
                    require(owner in HOST_TYPES, "Unexpected host class: " + path)
                    host_jars.add(name)
                elif path not in (GATE, SESSION_GATE, PROBE):
                    continue
                require(path not in owners, "Duplicate host class: " + path)
                owners[path] = name
    required = {HOST_PREFIX + owner + ".class" for owner in HOST_TYPES}
    require(required <= owners.keys(), "Missing compiled production host classes")
    require(len(host_jars) == 1, "Host classes must belong to one pinned parser JAR")
    require(owners.get(GATE) == "tsugi-redo-gate.jar", "Wrong inventory gate owner")
    require(owners.get(SESSION_GATE) == "tsugi-redo-gate.jar", "Wrong session gate owner")
    require(owners.get(PROBE) == "jars/tsugi-redo-inventory.jar", "Wrong inventory probe owner")
    require(not host_jars & {owners[GATE], owners[PROBE]}, "Host must not be packed with gate or probe")
    return manifest


def smoke_runtime(root, manifest, java, probe_classes):
    root = Path(root).resolve()
    # Use the same gate-first, explicit, verified JAR order as native.
    cp = os.pathsep.join(str(root / asset["path"]) for asset in manifest["files"])
    env = os.environ.copy()
    for name in ("JAVA_TOOL_OPTIONS", "JDK_JAVA_OPTIONS", "_JAVA_OPTIONS", "CLASSPATH"):
        env.pop(name, None)
    base = [str(Path(java).resolve()), "-Xmx512m", "-Djava.awt.headless=true", "-cp"]
    linked = subprocess.run(
        base + [os.pathsep.join([str(Path(probe_classes).resolve()), cp]),
                "org.tsugi.reader.redo.qa.PackageLinkage"],
        capture_output=True, timeout=60, env=env, cwd=root,
    )
    require(linked.returncode == 0, "Production host classes did not link: " +
            linked.stderr.decode("utf-8", errors="replace")[-2000:])
    command = base + [cp, "org.tsugi.reader.redo.InventoryGate"]
    denied = subprocess.run(command, input=b"", capture_output=True, timeout=60, env=env, cwd=root)
    require(denied.returncode == 2 and not denied.stdout, "Inventory gate accepted missing startup byte")
    result = subprocess.run(command, input=b"\x01", capture_output=True, timeout=60, env=env, cwd=root)
    require(result.returncode == 0 and 0 < len(result.stdout) <= 8 * 1024 * 1024 + 1,
            "Packaged inventory failed")
    inventory = json.loads(result.stdout)
    nodes = inventory["nodes"]
    require(inventory["engine"] == "kotatsu-redo" and inventory["apiVersion"] == 2
            and inventory["revision"] == manifest["revision"][:10]
            and inventory["complete"] is True and 1000 < len(nodes) == inventory["totalCount"] <= 10000,
            "Packaged inventory identity mismatch")
    ids = {node["identity"]["id"] for node in nodes}
    languages = {node["lang"] for node in nodes}
    require(len(ids) == len(nodes) and "en" in languages and len(languages) > 1
            and all(node["identity"]["engine"] == "kotatsu-redo" and node["identity"]["kind"] == "source"
                    for node in nodes), "Packaged inventory lost identity or language")
    print(f"Linked production host and verified {len(nodes)} sources on the shared Reader JRE.", file=sys.stderr)


if __name__ == "__main__":
    if len(sys.argv) not in (2, 4):
        raise SystemExit("Usage: verify_host_package.py ROOT [JAVA PROBE_CLASSES]")
    manifest = verify_host_package(sys.argv[1])
    if len(sys.argv) == 4:
        smoke_runtime(sys.argv[1], manifest, sys.argv[2], sys.argv[3])
    print(json.dumps(manifest, separators=(",", ":"), ensure_ascii=True))
