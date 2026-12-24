"""Measure bundled yt-dlp from launch to its first HTTPS request without reaching YouTube."""
import os
from pathlib import Path
import socket
import statistics
import subprocess
import time


def first_request(exe, deno, scoped):
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen(1)
        listener.settimeout(15)
        port = listener.getsockname()[1]
        args = [exe, "--ignore-config", "--no-plugin-dirs", "--no-cache-dir", "--no-playlist",
                "--proxy", f"http://127.0.0.1:{port}", "--no-js-runtimes", "--js-runtimes",
                f"deno:{deno}", "--format", "bestaudio[protocol=https]"]
        if scoped:
            args.extend(["--use-extractors", "^youtube$"])
        args.extend(["--", "https://www.youtube.com/watch?v=Fixture0001"])
        start = time.perf_counter()
        with subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                              env={**os.environ, "no_proxy": ""}) as process:
            try:
                connection, _ = listener.accept()
                with connection:
                    connection.settimeout(5)
                    with connection.makefile("rb") as stream:
                        line = stream.readline(256).split()
                    if line[:2] != [b"CONNECT", b"www.youtube.com:443"]:
                        raise RuntimeError("Unexpected first request")
                    return round(1000 * (time.perf_counter() - start))
            finally:
                process.kill()


if __name__ == "__main__":
    deno = Path(os.environ["TSUGI_RESIDENT_EVALUATION_DENO"]).resolve(strict=True)
    exe = deno.with_name("yt-dlp.exe")
    samples = {False: [], True: []}
    for pair in range(9):
        for scoped in ((False, True) if pair % 2 == 0 else (True, False)):
            elapsed = first_request(exe, deno, scoped)
            if pair:  # Warm filesystem for both variants. Each observation starts a new process.
                samples[scoped].append(elapsed)
    for scoped, times in samples.items():
        name = "YouTube only" if scoped else "All extractors"
        print(f"{name}: launch to first CONNECT (ms) {times}, median {statistics.median(times)}")
