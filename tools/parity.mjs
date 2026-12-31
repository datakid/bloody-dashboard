import { readFile, writeFile } from "node:fs/promises";
import { NAMES, agrees, bindWasm } from "../js/engine.js";
import { twin } from "../js/twin.js";

const folder = new URL("../wasm/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.json", folder), "utf8"));
const module = await WebAssembly.compile(await readFile(new URL(manifest.file, folder)));
const imports = WebAssembly.Module.imports(module);
if (imports.length) throw new Error(`core.wasm should need no imports, found ${JSON.stringify(imports)}`);

const kernel = bindWasm(await WebAssembly.instantiate(module, {}));
const results = NAMES.map((name) => [name, !kernel[name] ? "not in core.wasm, rebuild it" : agrees(name, kernel, twin) ? "agrees" : "DIFFERENT RESULTS"]);
for (const [name, result] of results) console.log(`${name.padEnd(12)} ${result}`);

const built = results.every(([, result]) => result === "agrees");
await writeFile(new URL("manifest.json", folder), `${JSON.stringify({ ...manifest, built }, null, 2)}\n`);
if (!built) process.exitCode = 1;
