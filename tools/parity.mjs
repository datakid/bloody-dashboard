import { readFile, writeFile } from "node:fs/promises";
import { bindWasm, probe, sameResults } from "../js/engine.js";
import { twin } from "../js/twin.js";

const folder = new URL("../wasm/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.json", folder), "utf8"));
const module = await WebAssembly.compile(await readFile(new URL(manifest.file, folder)));
const imports = WebAssembly.Module.imports(module);
if (imports.length) throw new Error(`core.wasm should need no imports, found ${JSON.stringify(imports)}`);
const kernel = bindWasm(await WebAssembly.instantiate(module, {}));
if (!sameResults(probe(kernel), probe(twin))) throw new Error("Blood and JavaScript returned different results");
await writeFile(new URL("manifest.json", folder), `${JSON.stringify({ ...manifest, built: true }, null, 2)}\n`);
console.log("Blood and JavaScript agree exactly. wasm/manifest.json now has built: true.");

