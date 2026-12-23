# Optional local toolchain, sourced from the desktop directory.
if [ -x "$PWD/.tools/cargo/bin/cargo" ]; then
  export CARGO_HOME="$PWD/.tools/cargo" RUSTUP_HOME="$PWD/.tools/rustup"
  export PATH="$CARGO_HOME/bin:$PWD/.tools/mingw/bin:$PATH"
fi
