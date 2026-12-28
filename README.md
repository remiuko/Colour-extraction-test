# Focal

[Open the colour extractor](https://remiuko.github.io/Colour-extraction-test/)

Upload, paste or drop an image to find a standout colour and a palette of up to eight distinct shades. Images stay in the browser. Select a swatch to copy its HEX value or export the palette as JSON.

The extractor samples at most 420 pixels on the longest side, groups nearby OKLab shades and ranks them using chroma, local and global contrast, spatial support and coverage. The focal colour is a sample from the winning group. The most common colour is calculated separately. Coverage is an estimate weighted by opacity. Small details can disappear when downsampled, and visual emphasis is subjective.

## Local use

Run `python3 -m http.server 8192` and open http://localhost:8192/. Run `node test.mjs` with Node 22.12 or later to check extraction. GitHub Pages serves the repository root on `gh-pages` without a build step. To publish a tested update, fast-forward `gh-pages` to the new `main` commit.

## Browser module

Pass a loaded image or canvas that permits reading its pixels.

```js
import { extractFocalColors } from './focal_palette.js';
const { focalColor, palette, common } = extractFocalColors(image, { paletteSize: 5 });
```

Each swatch includes HEX, RGB, percentage share and normalised marker coordinates. The dashboard export adds HSV and approximate names. The previous demo's confidence estimate has been removed because it was uncalibrated.
