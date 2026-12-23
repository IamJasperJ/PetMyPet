#!/bin/bash
set -eu
cd "$(dirname "$0")"
source env.sh
npm run build
export CC_x86_64_pc_windows_gnullvm=x86_64-w64-mingw32-clang
export AR_x86_64_pc_windows_gnullvm=llvm-ar
export RC_x86_64_pc_windows_gnullvm=x86_64-w64-mingw32-windres
cd src-tauri
cargo build -j 4 --target x86_64-pc-windows-gnullvm --release --features custom-protocol
