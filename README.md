# Bloody Dashboard

A demo, not a product. Open `index.html` in a browser; no server is needed.

- Blood 0.0.29 (`#60aab0c7`, pre-1.0) lays out, moves and draws 200,000 cells into a pixel buffer (`cells/root.blood`).
- JavaScript reads your data, handles clicks, copies the buffer to the canvas, writes the text and saves files.
- Five views: Columns, Ring, Cells, Waterfall, Out of 100. Paste two columns from a spreadsheet, or drop a text or CSV file. Beyond 8 rows, the smallest are grouped as Other. With a header row (`Month,2025,2026`), each column gets its own button. Paste anywhere on the page, sort largest first, or pick a style: Cells, Manga (ink, screentone and blobs with faces) or Liquid (particles falling under gravity, not a fluid simulation). The Cells style stops redrawing when nothing moves, and phones use 90,000 cells. Negative numbers and lines without a number are skipped. Save, copy or record the chart. Your data stays in this browser.
- No speed comparison with JavaScript has been made.

Rebuild with `sh build.sh`.

The earlier flow dashboard is on the `flow-dashboard` branch.
