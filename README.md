# Bloody Dashboard

A demo, not a product. Paste two columns and they become a living, hand-inked chart. Open `index.html` in a browser; no server is needed.

- Blood 0.0.29 (pre-1.0) lays out and moves 200,000 cells, 90,000 on phones (`cells/root.blood`, compiled into `js/core.js`).
- `js/ink.js` turns Blood's density field into ink on the GPU (WebGL 2): outlines, screentone, highlights and the 2.5D cut-out edge. Without WebGL 2, Blood's own plainer picture is shown.
- `js/app.js` fits the layout to the page and draws faces, axes, labels and lettering. `js/data.js` reads the pasted text.
- Styles: Manga, Liquid, Cells. Charts: Columns, Ring, Bubbles, Waterfall, Out of 100.
- Hover or tap a shape to single it out. Drag through the chart to stir it.
- Paste anywhere, or drop a text or CSV file. With a header row (`Month,2025,2026`) each column gets a button. Beyond 8 rows, the smallest are grouped as Other. Negative numbers and lines without a number are skipped.
- Save, copy or record the chart. Recording tours all five charts.
- Data and settings stay in this browser (`localStorage`, key `bloody`).
- Reduced-motion settings are respected: the finished chart appears without animation.

Links: `index.html?style=manga|liquid|cells&chart=0..4`. Add `&still` for no motion.

Fonts come from Google Fonts; offline, system fonts are used.

Rebuild the core with `sh build.sh`. The rest needs no build. The redesign has not been deployed or pushed to the original GitHub repository.
