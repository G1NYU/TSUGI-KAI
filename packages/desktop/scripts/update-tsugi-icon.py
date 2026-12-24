#!/usr/bin/env python3
"""Regenerate the Windows icon from the approved app mark (requires Inkscape)."""

from pathlib import Path
import struct
import subprocess
import tempfile

SIZES = (16, 20, 24, 28, 32, 40, 48, 64, 96, 128, 256)
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def png_frame(source: Path, scratch: Path, size: int) -> bytes:
    output = scratch / f"icon-{size}.png"
    subprocess.run(
        [
            "inkscape", str(source), "--export-type=png", "--export-area-page",
            f"--export-width={size}", f"--export-height={size}",
            "--export-background-opacity=0", f"--export-filename={output}",
        ],
        check=True,
    )
    frame = output.read_bytes()
    header = frame[16:26]
    if not frame.startswith(PNG_SIGNATURE) or header != struct.pack(">IIBB", size, size, 8, 6):
        raise ValueError(f"{size}px icon is not an RGBA PNG of the expected size")
    return frame


def main() -> None:
    packages = Path(__file__).resolve().parents[2]
    source = packages / "web/src/assets/design/tsugi-pictorial-mark.svg"
    icons = packages / "desktop/app/icons"
    with tempfile.TemporaryDirectory() as temporary:
        frames = [png_frame(source, Path(temporary), size) for size in SIZES]

    directory = bytearray(struct.pack("<HHH", 0, 1, len(frames)))
    offset = 6 + 16 * len(frames)
    for size, frame in zip(SIZES, frames, strict=True):
        side = size % 256  # ICO represents 256 with a zero byte.
        directory.extend(struct.pack("<BBBBHHII", side, side, 0, 0, 1, 32, len(frame), offset))
        offset += len(frame)
    (icons / "tsugi.ico").write_bytes(directory + b"".join(frames))
    (icons / "tsugi.svg").write_bytes(source.read_bytes())


if __name__ == "__main__":
    main()
