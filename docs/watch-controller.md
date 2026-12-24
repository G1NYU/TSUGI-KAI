# Movies & TV controller controls

Open **App settings → Controller → Controller settings** for the Xbox-layout diagram and default mappings. Use an Xbox-compatible controller that Windows/WebView exposes to the standard Gamepad API. Keyboard and mouse are still available without switching modes.

## Play from the couch

1. Switch to **Movies & TV**. The D-pad and left stick travel between the existing rail, title cards, buttons and menus. **A** selects the focused item; **Y** opens the focused card’s options. The focus ring uses the current TSUGI accent.
2. Press **Menu**, or select the **Search** action with **A**, to open the on-screen keyboard. Move to letters or digits, **Space**, **Backspace**, then **Done**. The title is only searched after confirming the controller draft. The physical keyboard can still edit the field.
3. After **Done**, move down into the results and select a title. Use the existing **Play** and stream-choice controls. While playing, **X** toggles pause, **LB/RB** seek, and **A** selects or shows the player controls.
4. **B** backs out one layer at a time: an item menu, keyboard, search dialog, stream chooser, playback, or title detail. Canceling the on-screen keyboard discards only its unsubmitted draft.

The first on-screen layout is A–Z, 0–9 and common editing actions. Type with a physical keyboard if a title needs another alphabet or punctuation.

## Reference and scope

[Stremio's controller guide](https://blog.stremio.com/stremio-joystick-control/) provided the navigation and back/select reference. TSUGI retains its existing **X** playback shortcut and uses bumpers for video seek, not global tab changes; **Menu** opens the palette instead of assigning a competing action to **A**, **B**, or **Y**. The Xbox-layout diagram is an original TSUGI illustration. Input follows the [W3C Standard Gamepad mapping](https://www.w3.org/TR/gamepad/#remapping) through the existing input dispatcher rather than adding a second navigation system.

Automated verification uses a synthetic gamepad and video engine through the running renderer. This is not a physical Xbox controller or installed Windows WebView2 test. Before release, repeat the flow with USB and Bluetooth on Windows, verify controller discovery after the app starts, unplug/reconnect, focus on the active card after leaving playback, and verify that held input never fires on app blur.
