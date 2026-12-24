"""Exercise the exact staged JVM classpath without opening any source website."""
import json
import os
from pathlib import Path
import subprocess
import sys

REVISION = "d036a84e90"
MAX_BYTES = 8 * 1024 * 1024


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def main():
    classes, runtime, artifact = map(Path, sys.argv[1:])
    command = ["java", "-Xmx512m", "-Djava.awt.headless=true", "-cp",
               os.pathsep.join([str(classes), str(runtime / "*")]),
               "org.tsugi.reader.redo.SourceInventory"]

    def invoke(argument):
        return subprocess.run(command + [argument], capture_output=True, timeout=60, check=False)

    def inventory():
        result = invoke("inventory")
        require(result.returncode == 0, f"Redo inventory failed (exit {result.returncode})")
        require(0 < len(result.stdout) <= MAX_BYTES + 1, "Invalid inventory output size")
        return json.loads(result.stdout.decode("utf-8"))

    value = inventory()
    require(set(value) == {"engine", "apiVersion", "revision", "totalCount", "complete", "nodes"}, "Unexpected inventory envelope")
    require(value["engine"] == "kotatsu-redo" and value["apiVersion"] == 2, "Wrong engine or contract")
    require(value["revision"] == REVISION, "Wrong parser revision")
    nodes = value["nodes"]
    require(value["complete"] is True and 1000 < len(nodes) == value["totalCount"] <= 10000, "Incomplete inventory")
    ids = set()
    languages = set()
    for node in nodes:
        require({"identity", "name", "lang", "contentType", "upstreamBroken", "domains"} <= set(node)
                <= {"identity", "name", "lang", "contentType", "upstreamBroken", "domains", "supportsLatest", "supportsSearch"},
                "Unexpected source fields")
        require(isinstance(node["domains"], list) and len(node["domains"]) <= 32
                and all(isinstance(domain, str) and "." in domain for domain in node["domains"]),
                "Invalid source domains")
        for field in ("supportsLatest", "supportsSearch"):
            require(field not in node or type(node[field]) is bool, "Invalid source capability")
        identity = node["identity"]
        require(set(identity) == {"kind", "engine", "id"} and identity["kind"] == "source" and identity["engine"] == "kotatsu-redo", "Unqualified source")
        require(isinstance(identity["id"], str) and identity["id"] and identity["id"] not in ids, "Invalid or repeated source ID")
        ids.add(identity["id"])
        require(isinstance(node["name"], str) and node["name"].strip(), "Invalid source name")
        require(isinstance(node["lang"], str), "Lost source language")
        require(isinstance(node["contentType"], str) and type(node["upstreamBroken"]) is bool, "Invalid source metadata")
        languages.add(node["lang"])
    mangadex = next(node for node in nodes if node["identity"]["id"] == "MANGADEX")
    require("mangadex.org" in mangadex["domains"], "MangaDex descriptor lost its canonical domain")
    require(sum(bool(node["domains"]) for node in nodes) > 1000, "Too few parser domain descriptors")
    require("en" in languages and any(language not in {"", "en"} for language in languages), "Expected multilingual catalogue")
    require(inventory() == value, "Inventory changed across independent launches")
    rejected = invoke("unsupported")
    require(rejected.returncode == 2 and not rejected.stdout, "Unexpected command was accepted")
    artifact.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Verified {len(nodes)} Redo source identities across {len(languages)} declared language codes.")


if __name__ == "__main__":
    main()
