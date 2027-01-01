set -e
blood build swarm.cells.root --emit cdylib --target wasm32-unknown-unknown -o core.wasm
python3 -c 'import base64;open("js/core.js","w").write("// Compiled from cells/root.blood by build.sh\nwindow.BLOOD_WASM=\""+base64.b64encode(open("core.wasm","rb").read()).decode()+"\";\n")'
