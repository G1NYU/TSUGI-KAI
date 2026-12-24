"""Research-only benchmark of pinned yt-dlp's real resident Python API.

Default: generated, loopback-only audio. Optional explicit authorized video IDs
use the normal upstream downloader, never a separate media URL or client.
No production integration, browser cookies, saved media or raw provider logs.
"""

import argparse
import contextlib
import hashlib
import http.client
import io
import json
import math
import os
from pathlib import Path
import re
import signal
import struct
import subprocess
import sys
import tempfile
import threading
import time
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PIN = "2026.11.23"
VIDEO_ID = re.compile(r"[A-Za-z0-9_-]{11}\Z")
FIXTURE_URL = re.compile(r"http://127\.0\.0\.1:[1-9][0-9]{0,4}/(?:track-[12]|deny)\.wav\Z")
BASE_ARGS = [
    "--ignore-config", "--no-plugin-dirs", "--no-cache-dir", "--no-playlist",
    "--socket-timeout", "8", "--retries", "0", "--extractor-retries", "0",
    "--fragment-retries", "0", "--no-js-runtimes", "--quiet", "--no-progress",
    "--no-colors",
]


def milliseconds(start):
    return round((time.perf_counter() - start) * 1000, 1)


def targets_for(mode, values):
    if not isinstance(values, list) or not 1 <= len(values) <= 8:
        raise ValueError("Invalid target count")
    pattern = FIXTURE_URL if mode == "fixture" else VIDEO_ID if mode == "authorized" else None
    if pattern is None or any(not isinstance(v, str) or not pattern.fullmatch(v) for v in values):
        raise ValueError("Invalid target")
    if len(set(values)) != len(values):
        raise ValueError("Targets must be distinct")
    if mode == "fixture":
        return values
    return [f"https://www.youtube.com/watch?v={v}" for v in values]


def resolver_args(mode, directory, deno):
    args = BASE_ARGS + ["--output", str(directory / "%(id)s.%(ext)s")]
    if mode == "fixture":
        return args + ["--use-extractors", "generic", "--format", "bestaudio", "--proxy", ""]
    if mode != "authorized" or not deno or not Path(deno).is_file():
        raise ValueError("A pinned Deno executable is required")
    # Match the existing anonymous native selection and extractor settings.
    return args + ["--format", "bestaudio[protocol=https]", "--js-runtimes", f"deno:{deno}",
                   "--use-extractors", "^youtube$",
                    "--extractor-args", "youtube:skip=hls,translated_subs;player_skip=initial_data"]


class QuietLogger:
    def debug(self, message):
        pass

    def warning(self, message):
        pass

    def error(self, message):
        pass


class TransferObservation:
    def begin(self):
        self.start = time.perf_counter()
        self.first_ms = None
        self.finished = []

    def hook(self, status):
        count = status.get("downloaded_bytes")
        if status.get("status") in ("downloading", "finished") and isinstance(count, int) and count > 0:
            if self.first_ms is None:
                self.first_ms = milliseconds(self.start)
        if status.get("status") == "finished":
            self.finished.append((status.get("filename"), status.get("downloaded_bytes")))

    def verify(self, directory, fixture=True):
        if self.first_ms is None or len(self.finished) != 1:
            raise ValueError("Incomplete transfer")
        filename, count = self.finished[0]
        if not isinstance(filename, str) or not isinstance(count, int) or count <= 0:
            raise ValueError("Invalid transfer report")
        path = Path(filename).resolve(strict=True)
        if not path.is_relative_to(directory.resolve()) or path.stat().st_size != count:
            raise ValueError("Incomplete or invalid output")
        result = {"first_progress_ms": self.first_ms, "complete_ms": milliseconds(self.start), "bytes": count}
        if fixture:
            with path.open("rb") as media:
                result["sha256"] = hashlib.file_digest(media, "sha256").hexdigest()
        path.unlink()
        return result


def worker(payload):
    results = []
    started = time.perf_counter()
    try:
        mode = payload["mode"]
        targets = targets_for(mode, payload["targets"])
        # Do not let upstream exceptions or diagnostics leak provider URLs or data.
        with open(os.devnull, "w", encoding="utf-8") as quiet, contextlib.redirect_stdout(quiet), contextlib.redirect_stderr(quiet):
            from yt_dlp import YoutubeDL, parse_options
            from yt_dlp.globals import plugin_dirs
            from yt_dlp.version import __version__
            if __version__ != PIN:
                return {"status": "wrong_runtime_version", "tracks": []}
            with tempfile.TemporaryDirectory(prefix="s27-resolver-") as temp:
                directory = Path(temp)
                parsed = parse_options(resolver_args(mode, directory, payload.get("deno")))
                plugin_dirs.value = []
                observation = TransferObservation()
                options = parsed.ydl_opts
                options.update(logger=QuietLogger(), progress_hooks=[observation.hook])
                # One real extractor / request director per process, not per track.
                with YoutubeDL(options) as resolver:
                    init_ms = milliseconds(started)
                    for target in targets:
                        observation.begin()
                        resolver.extract_info(target, download=True)
                        results.append(observation.verify(directory, fixture=(mode == "fixture")))
        return {"status": "ok", "init_ms": init_ms, "tracks": results}
    except ImportError:
        return {"status": "runtime_missing", "tracks": results}
    except Exception:
        # A refusal/error ends this process. No retries, alternate identity or fallback.
        return {"status": "failed", "tracks": results}


def run_worker(mode, values, deno=None):
    started = time.perf_counter()
    request = json.dumps({"mode": mode, "targets": values, "deno": deno})
    with tempfile.TemporaryDirectory(prefix="s27-worker-") as temp:
        env = dict(os.environ, TMP=temp, TEMP=temp, TMPDIR=temp, PYTHONNOUSERSITE="1")
        proc = subprocess.Popen([sys.executable, "-I", "-B", str(Path(__file__).resolve()), "--worker"],
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                text=True, encoding="utf-8", env=env,
                                start_new_session=(os.name != "nt"))
        try:
            stdout, _ = proc.communicate(request, timeout=45 * len(values) + 15)
        except subprocess.TimeoutExpired:
            if proc.poll() is None:
                if os.name == "nt":
                    subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
                    if proc.poll() is None:
                        proc.kill()
                else:
                    with contextlib.suppress(ProcessLookupError):
                        os.killpg(proc.pid, signal.SIGKILL)
            proc.communicate()
            return {"status": "timeout", "tracks": []}
        if proc.returncode != 0:
            return {"status": "worker_failed", "tracks": []}
        try:
            result = json.loads(stdout)
        except (ValueError, TypeError):
            return {"status": "invalid_worker_response", "tracks": []}
        if not isinstance(result, dict) or not isinstance(result.get("tracks"), list):
            return {"status": "invalid_worker_response", "tracks": []}
        result["wall_ms"] = milliseconds(started)
        return result


def generated_wav(frequency):
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        audio.writeframes(b"".join(struct.pack("<h", round(4000 * math.sin(2 * math.pi * frequency * i / 16000)))
                                   for i in range(32000)))
    return output.getvalue()


@contextlib.contextmanager
def fixture_server():
    media = {"/track-1.wav": generated_wav(330), "/track-2.wav": generated_wav(440)}
    requests = []
    request_lock = threading.Lock()

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            pass

        def serve(self, head_only=False):
            with request_lock:
                requests.append(self.path)
            data = media.get(self.path)
            self.send_response(200 if data is not None else 403 if self.path == "/deny.wav" else 404)
            self.send_header("Content-Type", "audio/wav" if data is not None else "text/plain")
            self.send_header("Content-Length", str(len(data) if data is not None else 0))
            self.end_headers()
            if not head_only and data is not None:
                with contextlib.suppress(BrokenPipeError, ConnectionResetError):
                    self.wfile.write(data)

        def do_HEAD(self):
            self.serve(head_only=True)

        def do_GET(self):
            self.serve()

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            origin = f"http://127.0.0.1:{server.server_port}"
            yield origin, media, requests
        finally:
            server.shutdown()
            thread.join()


def comparison(mode, values, deno=None):
    fresh = []
    for value in values:
        item = run_worker(mode, [value], deno)
        if item.get("status") != "ok" or len(item.get("tracks", [])) != 1:
            raise RuntimeError("Fresh resolver benchmark failed")
        fresh.append(item)
    resident = run_worker(mode, values, deno)
    if resident.get("status") != "ok" or len(resident.get("tracks", [])) != len(values):
        raise RuntimeError("Resident resolver benchmark failed")
    return {"fresh": fresh, "resident": resident,
            "fresh_total_wall_ms": round(sum(item["wall_ms"] for item in fresh), 1)}


def verify_fixture(result, media):
    expected = [hashlib.sha256(data).hexdigest() for data in media.values()]
    assert [row["tracks"][0]["sha256"] for row in result["fresh"]] == expected
    assert [row["sha256"] for row in result["resident"]["tracks"]] == expected


def self_test():
    assert targets_for("authorized", ["A1234567890", "B1234567890"]) == [
        "https://www.youtube.com/watch?v=A1234567890", "https://www.youtube.com/watch?v=B1234567890"]
    for mode, targets in [("fixture", ["http://example.org/track-1.wav"]), ("authorized", ["--cookies"]),
                          ("authorized", ["A1234567890", "A1234567890"]), ("unknown", ["A1234567890"])]:
        try:
            targets_for(mode, targets)
        except ValueError:
            continue
        raise AssertionError("Invalid target accepted")
    with fixture_server() as (origin, media, requests):
        port = int(origin.rsplit(":", 1)[1])
        with contextlib.closing(http.client.HTTPConnection("127.0.0.1", port, timeout=5)) as connection:
            for path, data in media.items():
                connection.request("GET", path)
                response = connection.getresponse()
                assert response.status == 200 and response.read() == data
            connection.request("GET", "/deny.wav")
            response = connection.getresponse()
            assert response.status == 403 and response.read() == b""
        assert requests == [*media, "/deny.wav"]
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        observation = TransferObservation()
        observation.begin()
        path = root / "fixture.wav"
        path.write_bytes(b"abc")
        observation.hook({"status": "downloading", "downloaded_bytes": 1})
        observation.hook({"status": "finished", "downloaded_bytes": 3, "filename": str(path)})
        assert observation.verify(root)["sha256"] == hashlib.sha256(b"abc").hexdigest()
        assert not path.exists()
    print("Self-test passed: target validation, loopback bytes/refusal, transfer observation and cleanup")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--worker", action="store_true", help=argparse.SUPPRESS)
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--authorized-video-id", action="append", default=[])
    parser.add_argument("--deno", help="Path to the existing pinned Deno runtime")
    args = parser.parse_args()
    if args.worker:
        try:
            request = json.load(sys.stdin)
        except (ValueError, TypeError):
            request = {}
        print(json.dumps(worker(request)))
        return 0
    if args.self_test:
        self_test()
        return 0
    try:
        if args.authorized_video_id:
            if len(args.authorized_video_id) < 2 or not args.deno:
                parser.error("Provide at least two distinct authorized video IDs and the pinned Deno path")
            targets_for("authorized", args.authorized_video_id)
            result = comparison("authorized", args.authorized_video_id, str(Path(args.deno).resolve()))
        else:
            with fixture_server() as (origin, media, requests):
                values = [origin + path for path in media]
                result = comparison("fixture", values)
                verify_fixture(result, media)
                start = len(requests)
                refused = run_worker("fixture", [origin + "/deny.wav", values[1]])
                assert refused["status"] == "failed" and refused["tracks"] == [], "Refusal must stop worker"
                denied_requests = requests[start:]
                assert denied_requests and set(denied_requests) == {"/deny.wav"}, "Refusal must reach origin and stop further selection"
                result["refusal"] = "terminal"
        print(json.dumps(result, indent=2))
        return 0
    except (RuntimeError, ValueError, AssertionError, OSError):
        print("Resolver evaluation failed; no provider diagnostics or media retained", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
