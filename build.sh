set -e
blood build swarm.cells.root --emit cdylib --target wasm32-unknown-unknown -o core.wasm
python3 -c 'import base64,urllib.parse;open("index.html","w").write(open("shell.html").read().replace("__WASM__",base64.b64encode(open("core.wasm","rb").read()).decode()).replace("__ICON__",urllib.parse.quote(open("icon.svg").read().strip())))'
