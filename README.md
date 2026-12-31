# Bloody Dashboard

Paste a table and watch it flow. Cells move along a flow chart, and every other chart on the page follows what you pick.

**This is a small demo**, not a product. The sample numbers are invented.

## Run

```
npm start
```

Open http://localhost:8080. It needs a local server; opening `index.html` as a file will not work.

## What is on the page

- A flow chart. Click a part to follow it through; the other charts follow.
- A timeline you can drag or play, when the data has more than one period.
- Ranked bars, a dish of 100 cells showing shares, and a heat table.
- Export as PNG, SVG, video, CSV or JSON.
- Your data and title are kept in this browser's `localStorage` under `bloody-dashboard`. Nothing is uploaded.

## Data

Rows of `From,To,Amount`. Extra number columns become periods:

```
From,To,Jan,Feb
Type O,Red cells,231,217
Red cells,Surgery,190,176
```

A plain table with names down the side also works, as do TSV and JSON. Limits: 120 links or rows, 60 periods, no loops, and negative amounts count as 0.

## What is written in Blood

Written for **Blood 0.0.29**, a very young pre-1.0 language. Other versions may not compile it.

| Kernel | Job |
| --- | --- |
| `bd_flow` | Sizes and stacks the flow chart |
| `bd_drift` | Moves every cell, every frame |
| `bd_surface` | Smooths the timeline |
| `bd_order` | Ranks the bars |
| `bd_pack` | Settles the 100 cells |
| `bd_summary` | Finds lows and highs |

JavaScript does the drawing, data parsing, UI and export. `js/twin.js` is a JavaScript copy of the kernels. At startup each kernel is compared with its copy, and any that is missing or disagrees is replaced by the copy. The page shows which language is running each job.

**`bd_flow` and `bd_drift` are new and have not been compiled yet.** The `core.wasm` in this repo predates them, so they run in JavaScript until you rebuild.

The page can time `bd_pack` in both languages on your own device. No speed claim is made beyond what that shows.

## Build and test

```
npm test
cd blood
blood check && blood test
blood build bloody.core.root --emit cdylib --target wasm32-unknown-unknown -o ../wasm/core.wasm
cd .. && npm run parity
```

## Next

- Rebuild `core.wasm` so all six kernels run in Blood.
- Move the choice of each cell's next path into Blood.
