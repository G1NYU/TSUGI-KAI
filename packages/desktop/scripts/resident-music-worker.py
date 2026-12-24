"""Experimental anonymous playback worker. Local initialization only until a selection.

Uses the same pinned upstream library and normal provider access requirements.
No cookies, alternate identities, persisted URLs, or retry after failure.
"""

import argparse
import contextlib
import io
import os
from pathlib import Path
import re
import struct
import sys

PIN = "2026.11.23"
MAX_MEDIA = 64 * 1024 * 1024
CHUNK = 16 * 1024
COMMAND = re.compile(rb"([1-8]) ([A-Za-z0-9_-]{11})\n\Z")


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
    def __init__(self):
        self.code = 0

    def debug(self, message):
        pass

    warning = debug

    def error(self, message):
        # Fixed categories only; never send raw diagnostics to the parent.
        self.code = failure_code(message)


def failure_code(message):
    value = str(message).lower()
    if any(term in value for term in ("not a bot", "sign in", "sign-in", "login_required", "age-restricted", "age verification")):
        return 1
    if "403" in value and "http" in value:
        return 2
    if "429" in value and "http" in value:
        return 3
    if any(term in value for term in ("timed out", "connection reset", "temporary failure", "http error 50")):
        return 4
    return 0


def worker(deno):
    pipe = sys.stdout.buffer
    sequence = 0
    logger = QuietLogger()
    try:
        # Do not initialize upstream code until the native process has assigned
        # this child to its kill-on-close Windows job.
        if sys.stdin.buffer.read(1) != b"1" or not deno.is_absolute() or not deno.is_file():
            raise ValueError("Invalid worker startup")
        sink = MediaSink(pipe)
        with open(os.devnull, "w", encoding="utf-8") as quiet, contextlib.redirect_stderr(quiet), contextlib.redirect_stdout(MediaStdout(sink)):
            from yt_dlp import YoutubeDL, parse_options
            from yt_dlp.globals import plugin_dirs
            from yt_dlp.version import __version__
            if __version__ != PIN:
                raise ValueError("Wrong pinned upstream version")
            args = ["--ignore-config", "--no-plugin-dirs", "--no-cache-dir", "--no-playlist",
                    "--socket-timeout", "8", "--retries", "0", "--extractor-retries", "0",
                    "--fragment-retries", "0", "--no-js-runtimes", "--js-runtimes", f"deno:{deno}",
                    "--quiet", "--no-progress", "--no-colors", "--format", "bestaudio[protocol=https]",
                    "--use-extractors", "^youtube$",
                    "--extractor-args", "youtube:skip=hls,translated_subs;player_skip=initial_data", "--max-filesize", "64M",
                    "--no-continue", "--buffer-size", "16K", "--no-resize-buffer", "--output", "-"]
            options = parse_options(args).ydl_opts
            plugin_dirs.value = []
            options.update(logger=logger, progress_hooks=[sink.hook])
            with YoutubeDL(options) as resolver:
                frame(pipe, b"R", 0, b"\x00\x00")
                while True:
                    line = sys.stdin.buffer.readline(64)
                    if line in (b"", b"quit\n"):
                        return 0
                    sequence += 1
                    match = COMMAND.fullmatch(line)
                    if not match or int(match[1]) != sequence:
                        raise ValueError("Invalid selection")
                    logger.code = 0
                    sink.begin(sequence)
                    target = "https://www.youtube.com/watch?v=" + match[2].decode("ascii")
                    resolver.extract_info(target, download=True)
                    sink.complete()
    except Exception as error:
        # Failure is terminal. In particular, do not try a different provider
        # identity or fall back to another transport after a refusal.
        with contextlib.suppress(OSError):
            frame(pipe, b"E", sequence, bytes([logger.code or failure_code(error)]))
        return 1


def self_test():
    assert COMMAND.fullmatch(b"1 A1234567890\n")
    assert [failure_code(x) for x in ("Sign in to confirm", "HTTP Error 403", "HTTP Error 429", "Connection timed out", "Unknown error")] == [1, 2, 3, 4, 0]
    for value in (b"1 https://example.com\n", b"9 A1234567890\n", b"1 --cookies\n", b"1 A1234567890 extra\n"):
        assert not COMMAND.fullmatch(value)
    pipe = io.BytesIO()
    sink = MediaSink(pipe)
    sink.begin(1)
    sink.write(b"test")
    sink.hook({"status": "downloading", "downloaded_bytes": 4, "total_bytes": None})
    assert sink.length is None
    sink.hook({"status": "finished", "downloaded_bytes": 4, "total_bytes": 4})
    sink.complete()
    expected = io.BytesIO()
    for kind, data in [(b"B", b"test"), (b"L", struct.pack(">Q", 4)), (b"D", struct.pack(">Q", 4))]:
        frame(expected, kind, 1, data)
    assert pipe.getvalue() == expected.getvalue()
    print("PASS: experimental worker target vocabulary and exact framed completion")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--deno", type=Path)
    mode.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
    else:
        raise SystemExit(worker(args.deno))
