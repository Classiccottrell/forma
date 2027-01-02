# Measure the saved PNGs

These thirteen PNGs are unmodified captures from the Studio work. They let a
reviewer try the [frame checks in Agentic Forge](https://github.com/Classiccottrell/Agentic_Forge/blob/f24fe10b4a9bf69ca6d7f4c43f9c37c4c7d3a63e/System_Config/README.md#measurements-on-saved-pngs)
without starting a browser. Use that revision of the script and run these
commands from this directory. The four calls with a trailing comment
are meant to fail. Exit code 1 means the image missed the stated threshold.

```sh
metric="$HOME/Agentic_Forge/System_Config/frame_check.py"

# Switch Glass → Chrome → Glass in Studio, with Floor shadow turned off.
python3 "$metric" subject studio-empty.png studio-empty.png --min-pixels 2500  # no subject
python3 "$metric" subject studio-glass-off.png studio-empty.png --other studio-chrome-off.png --again studio-glass-again.png --min-pixels 2500

# This pair uses the same saved Studio glass and transparent background.
python3 "$metric" glass glass-before.png --region 200 120 80 60  # flat face
python3 "$metric" glass glass-after.png --region 200 120 80 60

# Compare the spring at 46% Melt. A single pool is correct at 100%.
python3 "$metric" bands spring-before.png --min-columns 15 --min-covered 500  # closed turns
python3 "$metric" bands spring-after.png --min-columns 15 --min-covered 500
python3 "$metric" bands pool.png --max-columns 4 --min-covered 500

# Each pair uses the same room, chrome sphere and camera. Only Floor shadow changes.
python3 "$metric" shadow glow-on.png glow-off.png --min-darker 500  # floor brightens
python3 "$metric" shadow shadow-on.png shadow-off.png --min-darker 500
```

| What to look for | Earlier in this work | Revised |
| --- | --- | --- |
| Glass, chrome and empty Studio | Empty room against itself gives zero | 20,317 pixels differ from the empty room for glass and 21,394 for chrome. Switching materials changes 22,294. The glass returns exactly. |
| Glass face against charcoal and pale grey, in an 80 × 60 crop | 4,800 translucent pixels but no variation on either page | 4,794 translucent pixels. The dark and light spans are 117 and 81. |
| Columns crossing three separate bands in a low-density liquid spring | 4 columns at 46% | 44 at 46% and zero in the final pool. The pool covers 8,429 pixels. |
| Courtyard floor with the shadow enabled | 6,478 pixels became brighter and none darker | 8,391 became darker and none brighter |

`subject` compares the three pairs with a threshold of 12 in any RGB channel.
The fourth frame must match the first exactly. That catches a reset to a
different glass as well as a missing object.

Use the same camera and size within each comparison. These numbers
belong to the images here. A different silhouette needs a different
interior crop or a different region to check for gaps. Browser
compositing and direct PNG arithmetic can differ by a grey level.

[Compare the lighting and motion](../README.md) ·
[Check the live glass](../../../e2e/verify-saved-scenes.mjs) ·
[Check the spring](../../../e2e/verify-liquid.mjs) ·
[Check all fourteen rooms](../../../e2e/verify-rooms.mjs) ·
[Check Studio and Courtyard](../../../e2e/verify-material-studies.mjs)
