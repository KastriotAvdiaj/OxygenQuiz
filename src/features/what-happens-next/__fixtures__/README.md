Story fixtures for the what-happens-next player, made with ffmpeg's test sources (no third-party
footage). Imported only by stories, so they never reach the app bundle. To make them again:

```sh
ffmpeg -f lavfi -i "testsrc2=size=320x180:rate=15:duration=3" -f lavfi -i "sine=frequency=330:duration=3" -shortest -c:v libx264 -preset veryslow -crf 36 -pix_fmt yuv420p -c:a aac -b:a 24k -movflags +faststart lead-up.mp4
ffmpeg -f lavfi -i "smptebars=size=320x180:rate=15:duration=2" -f lavfi -i "sine=frequency=550:duration=2" -shortest -c:v libx264 -preset veryslow -crf 36 -pix_fmt yuv420p -c:a aac -b:a 24k -movflags +faststart reveal.mp4
ffmpeg -sseof -0.3 -i lead-up.mp4 -update 1 -frames:v 10 stop-frame.png
```
