# store/

Assets for the Google Play and App Store listings. Text and form answers live in `docs/STORE-LISTING.md`.
- `feature-graphic.html`: 1024x500 Play feature graphic. Capture: `chrome --headless --hide-scrollbars --screenshot=store/feature-graphic.png --window-size=1024,500 file:///<abs path>/store/feature-graphic.html`.
- Phone screenshots: start the emulator, open the app, then `adb exec-out screencap -p > shot.png` for each screen.
- Play wants 1080x1920 (minimum 2); Apple wants 1320x2868. Resize if the emulator differs.
- Put final PNGs here (`feature-graphic.png`, `shot-*.png`); the 512x512 icon is `public/icon-512.png`.
- Stop the emulator and adb when you are done capturing.
