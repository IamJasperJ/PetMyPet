#!/bin/bash
# Build local ad-hoc macOS app and Windows x64 portable package.
set -eu
cd "$(dirname "$0")/../desktop"
source env.sh
v=$(node -p "require('./package.json').version")
out="$PWD/../build/v$v"
mkdir -p "$out"
npm test
node ../Tests/editor.js
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri build -- --bundles app
app="$out/PetMyPet Desktop.app"
ditto "src-tauri/target/release/bundle/macos/PetMyPet Desktop.app" "$app"
codesign --force --sign - "$app"
codesign --verify --strict --deep "$app"
binary="$app/Contents/MacOS/petmypet"
"$binary" --check
ditto -c -k --keepParent "$app" "$out/PetMyPet-macOS-arm64.zip"
./windows-cross.sh
target=src-tauri/target/x86_64-pc-windows-gnullvm/release
file "$target/petmypet.exe" "$target/WebView2Loader.dll"
python3 - "$out" "$target" <<'PY'
from pathlib import Path
import sys,zipfile
out,target=map(Path,sys.argv[1:])
for binary in [target/'petmypet.exe',out/'PetMyPet Desktop.app/Contents/MacOS/petmypet']:
    data=binary.read_bytes()
    for asset in Path('dist/assets').glob('*'):
        assert asset.name.encode() in data, asset
with zipfile.ZipFile(out/'PetMyPet-Windows-x64.zip','w',zipfile.ZIP_DEFLATED) as archive:
    archive.write(target/'petmypet.exe','PetMyPet.exe')
    archive.write(target/'WebView2Loader.dll','WebView2Loader.dll')
    archive.write('../README.md','README.md')
    for name in ['Heart','Wave','Miso']:
        archive.write(f'../Examples/{name}.zip',f'Examples/{name}.zip')
for path in out.glob('PetMyPet-*.zip'):
    with zipfile.ZipFile(path) as archive:
        assert archive.testzip() is None
PY
cd "$out"
shasum -a 256 PetMyPet-*.zip > SHA256SUMS.txt
shasum -c SHA256SUMS.txt
