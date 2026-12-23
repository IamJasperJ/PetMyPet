fn main() {
    let output =
        std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("petmypet.vsix");
    assert!(std::process::Command::new("node")
        .current_dir("..")
        .arg("extension.mjs")
        .arg(output)
        .status()
        .expect("node required")
        .success());
    println!("cargo:rerun-if-changed=../extension.mjs");
    if std::env::var("CARGO_CFG_TARGET_OS").unwrap() == "macos" {
        cc::Build::new()
            .file("src/foreground.m")
            .flag("-fobjc-arc")
            .compile("foreground");
        println!("cargo:rustc-link-lib=framework=AppKit");
        println!("cargo:rustc-link-lib=framework=CoreGraphics");
        println!("cargo:rerun-if-changed=src/foreground.m");
    }
    println!("cargo:rerun-if-changed=../dist");
    println!("cargo:rerun-if-changed=../../Editor");
    tauri_build::build();
}
