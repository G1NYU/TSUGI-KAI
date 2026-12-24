# Updating an older TSUGI installation

1. Open the [latest stable release](https://github.com/G1NYU/TSUGI/releases/latest). If your copy has **App settings → Updates → Check stable release → Open official release**, you can start there instead. That old screen finds the release; it cannot download or install it.
2. Under **Assets**, download `Tsugi-windows-x64-setup.exe`. No other asset is needed to install TSUGI. Compare the installer's hash with its entry in `SHA256SUMS.txt` from the same release before running it: `Get-FileHash .\Tsugi-windows-x64-setup.exe -Algorithm SHA256`.
3. Back up your important library and app data. Close any player and reader windows normally, finish or pause transfers, and exit TSUGI. Run Setup using the same Windows account, installation folder, and scope (**Current user** or **All users**) as before. Do not uninstall first or delete your profile. If Setup will not offer the same folder and scope, stop rather than forcing a second installation.

Older builds cannot gain the in-app downloader remotely. Once a stable installer includes it, the one-time setup above is the bridge. Supported installed builds can then download and verify subsequent updates in **App settings → Updates** and install when you choose. This preview does not publish an update or change what old clients see.

- **No update shown:** Older checkers may not recognize the package or release. Check the latest stable page directly. If your running build is already that release or a newer preview, do not install an older version to clear the message.
- **Portable ZIP:** Keep the existing extracted folder intact. Do not run Setup into it or assume it imports the portable profile. Use TSUGI's backup/export before moving to an installed copy in a separate folder. If an official portable package is offered, follow that release's portable instructions; GitHub's generated source ZIP is not a Windows build.

## Release gate for older clients

The last public baseline checked was [v0.9.2](https://github.com/G1NYU/TSUGI/releases/tag/v0.9.2). Its old checker requires a **published, non-prerelease** `vX.Y.Z` release returned by GitHub's `releases/latest` endpoint. A version bump alone is not enough. For each stable publication:

1. Create a lightweight tag at the **exact tested installer source commit**; the tag ref must resolve directly to that commit, and GitHub release `target_commitish` must be the same full commit SHA. Keep the release commit descended from the supported public build commits. For each supported baseline, GitHub's compare API must report that exact baseline as both the base and merge base, with `status: ahead`, `ahead_by > 0`, and `behind_by: 0`. Keep prerelease and test artifacts separate.
2. Attach one fully uploaded `Tsugi-windows-x64-setup.exe` and one `SHA256SUMS.txt` using their canonical release URLs. Confirm the installer bytes and size match the candidate that passed Windows checks, and that GitHub's installer `digest` is the same SHA-256 as the entry in the downloaded checksum file. This is an integrity check, not an independent publisher signature.
3. Before directing users to the release, check the public Latest API and generic Latest page, then check discovery from a disposable installed copy of an older supported release. Distinguish an old client opening the official page from a new client completing download, verification, installation and reopen. Keep the manual setup steps in the same release notes so users on builds without a working checker have the same route.
4. Verify the one-time upgrade on disposable Windows installs, preserving the existing path, scope and data, and verify the full updater separately. Do not claim every historical binary was tested. [Windows candidate #219](https://github.com/G1NYU/TSUGI/actions/runs/50449307753) covered in-place setup from the exact published v0.9.1 on a Windows fixture, not discovery or in-app download. See the [native updater acceptance checklist](design/tsugi-updater-acceptance.md) for the remaining proof.

## Copy for the first updater-enabled release

**Already using an older installed TSUGI?** Download **Tsugi-windows-x64-setup.exe** from [Latest](https://github.com/G1NYU/TSUGI/releases/latest) and run it once over your existing installation, keeping the same Windows account, folder, and scope. Stop if Setup doesn't offer your existing installation. After upgrading, use **App settings → Updates → Download update** for future releases. Keep portable copies separate.

The private combined preview is configured to check the exact public v0.9.2 and v0.1.22 installer assets on disposable Windows. Future releases should keep Latest as a working manual fallback even after the in-app installer ships.
