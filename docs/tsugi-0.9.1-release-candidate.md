# TSUGI 0.9.1 release candidate

**Internal verification only. Do not tag or publish without explicit maintainer approval.**
This is proposed as the next Windows update after the public v0.9.0 release (the Beta 2 installer served to in-app updates).

- Frozen app source: e492aeed23186dfe5bf01ac39c6b615414049263.
- Approved portable Windows ZIP SHA-256: 5abddd4aa67a637a12391ddf9092c62c743824cd594f4c1f51a21f89da31c636.
- The maintainer approved the combined build on 2026-12-18. Candidate preparation changes only packaging and this handoff, not app source.
- Package through the full Windows candidate workflow, with clean installs for both scopes, in-place upgrade from the public v0.9.0 asset (display version 0.9.0-beta.2), and artifact download/checksum round-trip. Keep the corresponding-source notices with the binaries.
- Run the resulting installer on Windows and check Movies Home/Discover resize, row order and score color, and both Music player surfaces before publication. A successful portable test is not a successful installed upgrade.

## Draft release notes

- **Movies & TV:** Home and Discover now use the same window resize behavior as the other hubs. The hero backdrop fades into Streaming Services. New Home layouts place Streaming Services directly below Continue Watching, and the featured score uses the theme accent. Existing custom row orders stay as saved.
- **Music:** The expanded player uses a soft, album-colored backdrop. The bottom player keeps a frosted appearance even when live backdrop blur is unavailable.
- **Windows:** Download and run the Windows x64 setup EXE. The matching SHA256SUMS.txt is optional for verifying the download.
