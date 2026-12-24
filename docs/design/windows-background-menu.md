# Windows notification-area menu

The inspiration was a compact Windows notification-area menu, not a reference for TSUGI’s colors or a request to change how the Close button works. This is separate from the taskbar thumbnail controls and from the already-published Beta 1 Windows installer.

## What appears

| Situation | Menu |
| --- | --- |
| No Music session | **Open TSUGI**, separator, **Exit TSUGI**. |
| Music paused or playing | Open, separator, Previous track, Play or Pause, Next track, separator, Exit. |
| Next is unavailable, or playback is loading | The affected actions are unavailable. Open and Exit are still available. |

The approved TSUGI executable icon identifies the notification-area entry. Inside the menu, **Open TSUGI** is the native default and has the same small mark. Playback and Exit remain text-only, grouped as above. If the mark cannot be drawn, the native title and action remain available. Left-click or keyboard activation restores the same window and workspace. Right-click or the keyboard context-menu command opens the native menu. It’s available for the installed and portable Windows app while running, even if the notification icon is in Windows’ overflow area. The existing taskbar thumbnail controls, normal Minimize, window Close, shortcuts, autostart and application identity are not changed.

## Implementation and checks

- The menu has a hidden native owner, so opening the menu does not restore the main app. Windows handles menu rendering, placement, keyboard dismissal and system colors. Explorer can recreate the notification icon; app exit removes it.
- Reuse the existing Windows thumbnail’s validated Music state and playback actions. Nothing new is sent over the renderer bridge. The menu contains no track text, artwork, source identity or URLs. A row is checked again after the popup returns, so a stale track or reversed Play/Pause state is not sent as a valid action.
- Native user acceptance: verify on Windows at 100% and 150% scaling that only Open carries the mark, Open is emphasized, and nothing clips; move the taskbar or use a secondary screen; open/close via pointer, Win+B and keyboard; minimize Movies Home and restore it from the tray; confirm clicking away and Escape dismiss the menu; verify media actions don’t restore the window; restart Explorer; confirm Exit takes the normal shutdown path and removes the icon. Confirm current Windows contrast settings are honored. A compiler check cannot prove these shell interactions by itself.
