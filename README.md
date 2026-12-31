# Bloody Dashboard

Paste numbers, get animated 2D and 3D charts, export them as PNG, SVG, video, CSV or JSON.

**This is a demo**, not a product.

## Run

```
npm start
```

Open http://localhost:8080. It needs a local server; opening `index.html` as a file will not work.

## What is written in Blood

Built and tested with **Blood 0.0.29** (`#60aab0c7`), a very young pre-1.0 language. Other versions may not compile it.

- In Blood (`blood/`, compiled to WebAssembly): summary statistics, surface interpolation, 3D projection, depth ordering, cell packing.
- In JavaScript: everything else, including drawing, animation, data parsing, UI and export.
- `js/twin.js` is a JavaScript copy of the core. At startup the two are compared on sample input; if the WASM fails to load or disagrees, the copy is used and the page says so.
- No benchmarks were run, so no claim is made that Blood is faster than the JavaScript.

## Build and test

```
npm test
cd blood
blood check && blood test
blood build bloody.core.root --emit cdylib --target wasm32-unknown-unknown -o ../wasm/core.wasm
cd .. && npm run parity
```

## Limits

- Up to 120 rows and 8 number columns.
- Video export depends on the browser.
- Fonts come from Google Fonts, with system fallbacks offline.
