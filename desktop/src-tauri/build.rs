fn main() {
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
    tauri_build::build();
}
