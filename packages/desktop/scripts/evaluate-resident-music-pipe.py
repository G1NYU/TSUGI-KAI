"""Research-only pinned yt-dlp -> framed pipe fixture; no external media."""

import argparse
import contextlib
import io
import os
from pathlib import Path
import re
import struct
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PIN = "2026.11.23"
MAX_MEDIA = 64 * 1024 * 1024
CHUNK = 16 * 1024
GATE_AT = 96 * 1024
NEXT_ATOM = b"\x00\x00\x00\x0cfreeNEXT"
COMMAND = re.compile(rb"([1-8]) (first|second|deny|short|opus)\n\Z")
FIXTURE = Path(__file__).resolve().parents[1] / "core/tests/fixtures/progressive-tone.m4a"
OPUS_FIXTURE = FIXTURE.with_suffix(".webm")


def frame(pipe, kind, request, payload=b""):
    if len(payload) > CHUNK:
        raise ValueError("Frame exceeds limit")
    pipe.write(struct.pack(">cII", kind, request, len(payload)))
    pipe.write(payload)
    pipe.flush()


class MediaSink:
    def __init__(self, pipe):
        self.pipe = pipe
        self.begin(0)

    def begin(self, request):
        self.request = request
        self.count = 0
        self.length = None
        self.finished = False

    def write(self, data):
        if not self.request or self.finished or self.count + len(data) > MAX_MEDIA:
            raise ValueError("Unexpected or oversized media")
        if self.length is not None and self.count + len(data) > self.length:
            raise ValueError("Media exceeds declared length")
        for start in range(0, len(data), CHUNK):
            frame(self.pipe, b"B", self.request, data[start:start + CHUNK])
        self.count += len(data)
        return len(data)

    def flush(self):
        self.pipe.flush()

    def hook(self, status):
        if status.get("status") not in ("downloading", "finished"):
            return
        length = status.get("total_bytes")
        if (status.get("downloaded_bytes") != self.count or not 0 < self.count <= MAX_MEDIA
                or self.finished or not self.request):
            raise ValueError("Invalid upstream progress")
        # Unknown total is legal until the upstream downloader completes, just
        # as in the existing native stdout transport. Never accept an estimate.
        if length is not None:
            if type(length) is not int or not self.count <= length <= MAX_MEDIA:
                raise ValueError("Invalid media length")
            if self.length is None:
                self.length = length
                frame(self.pipe, b"L", self.request, struct.pack(">Q", length))
            elif self.length != length:
                raise ValueError("Changed media length")
        if status["status"] == "finished":
            if length is None or self.count != length:
                raise ValueError("Incomplete transfer")
            self.finished = True

    def complete(self):
        if not self.finished or self.count != self.length:
            raise ValueError("Incomplete transfer")
        frame(self.pipe, b"D", self.request, struct.pack(">Q", self.count))
        self.begin(0)


class MediaStdout(io.TextIOBase):
    """Upstream sanitize_open('-') writes binary data to this buffer."""

    encoding = "utf-8"

    def __init__(self, sink):
        super().__init__()
        self.buffer = sink

    def write(self, message):
        # Do not place upstream human-readable output in the media protocol.
        return len(message)

    def flush(self):
        self.buffer.flush()

    def isatty(self):
        return False


class QuietLogger:
    def debug(self, message):
        pass

    warning = error = debug


@contextlib.contextmanager
def fixture_server(media, opus):
    tracks = {"/first.m4a": media, "/second.m4a": media + NEXT_ATOM,
              "/short.m4a": media, "/opus.webm": opus}
    requests = {}
    lock = threading.Lock()
    gated = threading.Event()
    release = threading.Event()

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            pass

        def serve(self, head_only=False):
            if self.path == "/release" and not head_only:
                ready = gated.wait(2)
                if ready:
                    release.set()
                self.send_response(204 if ready else 409)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            data = tracks.get(self.path)
            with lock:
                count = requests.get(self.path, 0)
                if not head_only:
                    requests[self.path] = count + 1
            short = self.path == "/short.m4a" and count >= 1 and not head_only
            status = 200 if data is not None else 403 if self.path == "/deny.m4a" else 404
            self.send_response(status)
            unknown = self.path == "/opus.webm" and count >= 1 and not head_only
            mime = "audio/webm" if self.path == "/opus.webm" else "audio/mp4"
            self.send_header("Content-Type", mime if data is not None else "text/plain")
            if not unknown:
                self.send_header("Content-Length", str(len(data) if data is not None else 0))
            if short or unknown:
                self.send_header("Connection", "close")
                self.close_connection = True
            self.end_headers()
            if head_only or data is None:
                return
            with contextlib.suppress(BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                if short:
                    self.wfile.write(data[:GATE_AT])
                elif self.path in ("/first.m4a", "/opus.webm") and count >= 1:
                    self.wfile.write(data[:GATE_AT])
                    self.wfile.flush()
                    gated.set()
                    if release.wait(7):
                        self.wfile.write(data[GATE_AT:])
                    else:
                        self.close_connection = True
                else:
                    self.wfile.write(data)

        def do_HEAD(self):
            self.serve(head_only=True)

        def do_GET(self):
            self.serve()

    class Server(ThreadingHTTPServer):
        def handle_error(self, request, client_address):
            # Generic extraction intentionally closes its probe response early.
            if isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError, ConnectionAbortedError)):
                return
            super().handle_error(request, client_address)

    with Server(("127.0.0.1", 0), Handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield server.server_port
        finally:
            release.set()
            server.shutdown()
            thread.join()


def worker():
    pipe = sys.stdout.buffer
    sequence = 0
    try:
        media = FIXTURE.read_bytes()
        if not GATE_AT < len(media) <= MAX_MEDIA - len(NEXT_ATOM) or media[4:8] != b"ftyp":
            raise ValueError("Missing or invalid checked-in fixture")
        opus = OPUS_FIXTURE.read_bytes()
        if not GATE_AT < len(opus) <= MAX_MEDIA or not opus.startswith(b"\x1a\x45\xdf\xa3"):
            raise ValueError("Missing or invalid checked-in Opus fixture")
        sink = MediaSink(pipe)
        with open(os.devnull, "w", encoding="utf-8") as quiet, contextlib.redirect_stderr(quiet), contextlib.redirect_stdout(MediaStdout(sink)):
            from yt_dlp import YoutubeDL, parse_options
            from yt_dlp.globals import plugin_dirs
            from yt_dlp.version import __version__
            if __version__ != PIN:
                raise ValueError("Wrong pinned upstream version")
            args = ["--ignore-config", "--no-plugin-dirs", "--no-cache-dir", "--no-playlist",
                    "--socket-timeout", "8", "--retries", "0", "--extractor-retries", "0",
                    "--fragment-retries", "0", "--no-js-runtimes", "--quiet", "--no-progress",
                    "--no-colors", "--proxy", "", "--use-extractors", "generic", "--format", "bestaudio",
                    "--max-filesize", "64M", "--no-continue", "--buffer-size", "16K", "--no-resize-buffer",
                    "--output", "-"]
            options = parse_options(args).ydl_opts
            plugin_dirs.value = []
            options.update(logger=QuietLogger(), progress_hooks=[sink.hook])
            with fixture_server(media, opus) as port, YoutubeDL(options) as resolver:
                frame(pipe, b"R", 0, struct.pack(">H", port))
                while True:
                    line = sys.stdin.buffer.readline(64)
                    if line in (b"", b"quit\n"):
                        return 0
                    sequence += 1
                    match = COMMAND.fullmatch(line)
                    if not match or int(match[1]) != sequence:
                        raise ValueError("Invalid selection")
                    sink.begin(sequence)
                    target = match[2].decode("ascii")
                    ext = "webm" if target == "opus" else "m4a"
                    resolver.extract_info(f"http://127.0.0.1:{port}/{target}.{ext}", download=True)
                    sink.complete()
    except Exception:
        with contextlib.suppress(OSError):
            frame(pipe, b"E", sequence)
        return 1


def self_test():
    pipe = io.BytesIO()
    sink = MediaSink(pipe)
    sink.begin(1)
    assert sink.write(b"test") == 4
    sink.hook({"status": "downloading", "downloaded_bytes": 4, "total_bytes": 8})
    sink.write(b"data")
    sink.hook({"status": "finished", "downloaded_bytes": 8, "total_bytes": 8})
    sink.complete()
    expected = io.BytesIO()
    for kind, data in [(b"B", b"test"), (b"L", struct.pack(">Q", 8)), (b"B", b"data"), (b"D", struct.pack(">Q", 8))]:
        frame(expected, kind, 1, data)
    assert pipe.getvalue() == expected.getvalue()
    assert MediaStdout(sink).write("discard") == 7
    sink.begin(2)
    sink.write(b"a")
    sink.hook({"status": "downloading", "downloaded_bytes": 1, "total_bytes": 2})
    for check in [lambda: sink.complete(), lambda: sink.write(b"bc"),
                  lambda: sink.hook({"status": "finished", "downloaded_bytes": 1, "total_bytes": 1})]:
        try:
            check()
        except ValueError:
            continue
        raise AssertionError("Invalid transfer accepted")
    pipe = io.BytesIO()
    sink = MediaSink(pipe)
    sink.begin(3)
    sink.write(b"opus")
    sink.hook({"status": "downloading", "downloaded_bytes": 4, "total_bytes": None})
    assert sink.length is None
    try:
        sink.hook({"status": "finished", "downloaded_bytes": 4, "total_bytes": None})
    except ValueError:
        pass
    else:
        raise AssertionError("Unknown final length accepted")
    sink.hook({"status": "finished", "downloaded_bytes": 4, "total_bytes": 4})
    sink.complete()
    expected = io.BytesIO()
    for kind, data in [(b"B", b"opus"), (b"L", struct.pack(">Q", 4)), (b"D", struct.pack(">Q", 4))]:
        frame(expected, kind, 3, data)
    assert pipe.getvalue() == expected.getvalue()
    assert COMMAND.fullmatch(b"1 opus\n") and not COMMAND.fullmatch(b"1 https://example.org\n")
    print("PASS: framing, known/unknown length, exact completion, oversized and changed-length rejection, closed target vocabulary")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--worker", action="store_true")
    mode.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
    else:
        raise SystemExit(worker())
