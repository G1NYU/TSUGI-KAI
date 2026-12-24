# Player Settings: native color swatches

During the compact AIO follow-up, the 480 px Player Settings drawer showed the same mismatch on another control: a sharp color chip inside a rounded button. Chromium's native wrapper stacked its own padding and border on TSUGI's frame, putting the swatch 7 px from the sides and about 9–10 px from the top and bottom.

Seek bar and visualizer colors share one native swatch treatment: 1 px frame, 3 px padding, and an inner corner radius equal to the control radius minus that 4 px inset. The picker, labels, keyboard target and color/reset behavior are unchanged.

The browser regression samples the actual painted edges and corners at 480 and 2048 px. It must reject the old build, keep the 44 px target, and exercise changing and resetting the seek color in the real drawer. The native OS color-picker popup is not under test.
