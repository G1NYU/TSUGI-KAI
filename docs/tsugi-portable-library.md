# Portable Library collections

In **App Settings → Portable backup → Other saved collections**, optionally include Light Novel shelves, saved Anime Music themes, or AMV bookmarks. None is added automatically. AMVs come from the active Watch profile shown next to the checkbox; profile names and IDs are never included in the exported archive.

Light Novel metadata includes edition labels where safe, exact catalogue IDs and manual volume/chapter progress. It does not carry ebook associations, source links, or the online chapter reader’s position. Anime Music entries contain title and credit metadata, not artwork or playable downloads. AMV bookmarks carry canonical video IDs and labels, not URLs, watch history, or sign-ins. Preferences, Music, book progress, and existing optional manga sections keep their original format.

Open and verify a backup before preparing a restore checkpoint. Review and apply each section independently. Duplicate records keep their current local data. AMVs only write to the active Watch profile verified when you prepared the checkpoint. If you switch profiles, go back to that profile before retrying. No source requests, playback, or library writes happen when you open the preview.

Archives without the new collections are still version 1. Archives containing one or more new collections are version 2 and require a compatible TSUGI version. Existing automatic backups only include their previously configured sections. Managed copies are verified before apply but are still on the same drive, so export a separate copy for disk-loss recovery.

Validation: exact format/digests, duplicate import, clean-data reconstruction, prevention of cross-profile AMV writes, and legacy archive parsing have focused regression coverage. The Windows workflow verifies native managed archives; an installed Windows clean-profile/upgrade check is still required before packaging a release candidate.
