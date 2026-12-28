# Focal

[Open the colour extractor](https://remiuko.github.io/Colour-extraction-test/)

Upload, paste or drop an image to find a standout colour and a palette of up to eight distinct shades. Images stay in the browser. Tap a swatch to copy its HEX value or hold it to preview its source. The ring marks the sample and matching regions stay bright. With keyboard focus on a swatch, hold Space to preview or press Enter to copy.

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

## Analysis tab

Compare the source and saliency heatmap, RGB groups, saliency-weighted linear luminance, OKLab colour distribution and unweighted perceptual lightness. The plots update with the current image and margin setting.

Focal automatically excludes likely black or white page frames when all four edges surround a filled rectangle. Use **Exclude page margins** to compare with the full page, or pass `ignoreMargins: false` to the module. Exported coordinates remain relative to the full image. The JSON field `analysisArea` describes the selected rectangle in sampled pixels.

## Focal selection

The automatic ranking considers both small, vivid details and bands of related shades spanning the scene between darker areas. A concentrated light near a winning band can take the second palette slot as a highlight. This is a visual heuristic and can miss the subject you had in mind.

Tap the source image or use the arrow keys to pick a sample and choose **Reset to auto** to undo it. Pass `focus: {x: 0.5, y: 0.5}` to the module to sample near the centre. The nearest visible analysis pixel becomes the first swatch. The saliency heatmap stays automatic.

## Decision weights

Analysis shows the automatic top three and the point contribution of each signal. The defaults are heuristic starting values. Flash (23) measures local chroma lift, Coverage (12) uses the square root of visible area, Glow (16) measures a luminous core or proximity to bright surroundings, Band (23) measures the horizontal extent of a lighter hue family between darker fields, Contrast (11) combines local OKLab distance and global lightness contrast, and Distinctness (15) rewards vivid colours outside common hue families. Spatial coherence and sample support damp isolated noise.

Pass `weights: {flash:23, coverage:12, glow:16, band:23, contrast:11, colour:15}` to customise. Each value ranges from 0 to 100. Missing keys use defaults. The module normalises the total to 100 and falls back to defaults for all zeros. Equal scores favour greater coverage. The browser saves relative weights locally.

The exported `decision` includes effective weights, automatic ranking with raw signals and points, and winner changes when each active factor is removed in turn. This sensitivity check compares all candidates. It measures dependence on individual factors, not prediction accuracy. Palette order after the winner favours highlights and diversity and can differ from the ranking.

## Inspect colour measurements

Under Analysis, expand **Inspect colour measurements** to compare the automatic candidates. The JSON export provides the underlying values in each ranking entry's `metrics` object.

- `scales` contains average local OKLab distances at the sampled resolution, half resolution and quarter resolution. Each pixel's strongest contrast and chroma lift inform Contrast and Flash. All levels derive from the same 420-pixel maximum sample, so subpixel details can still disappear.
- `cluster` measures the fraction of a shade in its largest four-connected region, weighted by opacity. Fragmented shades receive less emphasis, with an allowance for broad bands split by foreground objects. Coverage stays independent.
- `core` measures lightness above the surrounding fields. `halo` measures coloured areas near brighter pixels with a drop in surrounding light. Both feed Glow.
- `rarity` measures local colour scarcity in OKLab using a Gaussian kernel with bandwidth 0.085. Negative log base two of the nearby mass fraction is capped at six bits and scaled to 0–1. This adjusts Distinctness alongside hue frequency.

These are relative signals, not probabilities. Previously saved slider values still apply.

## Adaptive weights

Adaptive scoring is on by default. Switch it off in Analysis or pass `adaptive: false` to use the fixed six-factor model. The switch is saved separately from your base sliders. Reset restores the slider defaults. The comparison always shows both automatic winners, even when a sample is picked by hand.

Composition recognition uses measured image structure. Small intense or unusual accents favour Flash and Distinctness, concentrated light favours Glow, bright horizontal bands favour Band, broad connected colour fields favour Coverage, and muted scenes favour Contrast. Multiple cues can contribute together. A single shade or a scene with no strong cue uses the base weights. These heuristics do not identify objects or faces.

Each cue above 0.18 gradually scales the base weights. Multipliers are bounded between 0.6 and 1.8 before normalising to 100 points. Zero weights remain disabled. The exported decision contains the leading profile, cue strengths, base weights, adjusted weights, applied weights and both automatic winners. Cue strengths are descriptive measurements, not probabilities.

## Exploring results

In Analysis choose Overall for the weighted heatmap, or one of six factors to see its unweighted strength on a 0–1 scale. Each factor map colours all pixels in the same OKLab group equally. Excluded regions have no score.

Drag the RGB cloud to rotate it and tap to inspect a nearby group. Tap either histogram or the OKLab plot to inspect values. Focus a chart and use the left and right arrow keys to step through its data. Chart selection does not change the extracted palette.

**Run checks** compares the automatic winner with six variants of the sampled image. Two are resized, two are cropped symmetrically and two are JPEG compressed with the original alpha channel restored. The worker reuses the current slider, adaptive and margin settings. Each result lists its OKLab distance from the original winner. A match has distance below 0.055. The fraction of valid trials matching describes repeatability under these transformations, not accuracy. This is a test of the sample, which is at most 420 pixels on its longest side. A completed report is included under `stability` in the JSON export until the next extraction.

## Personal learning

Press **Teach Focal** to confirm the current shade, or tap the source image first to correct it. Only explicit submissions train the model. Each distinct sampled image can be submitted once. One-shade images have no alternative to learn from. Use **Analysis → Personal learning** to pause scoring and training, undo the last example, or clear all lessons without changing the base sliders.

Each lesson compares the chosen group's six signals with the strongest alternative. A logistic function of the pre-update score margin gives stronger corrections more influence. Log multipliers decay by 2% per lesson and are bounded between −1 and 1 before exponentiation. They adjust the active fixed or adaptive weights before normalisation. Disabled factors stay off. This model learns general preferences for visual factors, so it cannot guarantee a particular HEX or memorise a particular subject.

The personal and standard match rates compare each choice with both predictions **before** learning from that image. Standard means the same sliders and adaptive setting without personal adjustments. Matches require an OKLab distance below 0.055. These are feedback statistics and depend on which images you submit. Confirm correct picks as well as correcting misses. Recent rates compare the last ten lessons with up to ten preceding lessons.

The browser stores the sampled image fingerprint, preferred HEX, two match flags and six update values per lesson in local storage. Images and filenames are not saved in feedback. The generated code includes the current multipliers for reproducibility. Stability checks use them too. Palette exports include the scores and predictions for the current image without the history.

## Tracker palette

Focal keeps your chosen colour as Primary. It looks across the full set of up to eight extracted shades for a dark Base, a distinct Accent, a supporting Secondary and a light Highlight. If there are too few suitable choices, it generates extra tones. Monochrome images use grey tones with distinct brightness levels. Muted palettes borrow a subtle tint from the image. The five roles stay independent of the number of raw swatches shown. Tap a role to copy its HEX value.

The preview measures WCAG contrast for Highlight on Base, the button label on Accent and the Accent boundary against Base. Real text over moving artwork or translucent surfaces can have different contrast. The JSON export includes the roles, generated role names, label and contrast ratios under `theme`.

**Send to tracker** stages only the five colours in the current browser's local storage on the shared GitHub Pages origin. In [Clean tracker](https://remiuko.github.io/Clean_tracker/), select a Showcase image, open **Palette and backgrounds → Import a Focal palette**, review the preview and choose **Apply to current image**. For another browser or device, use **Export JSON** and **Import JSON** in the same Focal panel. Applying replaces colour overrides for just that image. **Use automatic** returns to the image palette.

Clean tracker also runs this site's analysis and theme modules in a worker for Showcase images. The two sites share saved weights, adaptive mode and personal lessons in the same browser profile and origin. **Open in Focal** transfers the selected saved image directly between tabs using BroadcastChannel. The image stays on the device and the URL contains only a temporary channel identifier.
