fn main() {
    println!("cargo:rerun-if-changed=icons/tsugi.ico");
    println!("cargo:rerun-if-changed=tsugi.exe.manifest");
    match std::env::var("CARGO_CFG_TARGET_OS").as_deref() {
        Ok("windows") => {
            winresource::WindowsResource::new()
                .set_icon("icons/tsugi.ico")
                .set_manifest_file("tsugi.exe.manifest")
                .set("ProductName", "TSUGI Kai")
                .set("FileDescription", "TSUGI Kai — Media, Music & Reading")
                .set("OriginalFilename", "Tsugi-Kai.exe")
                .set("FileVersion", "1.0.0")
                .set("ProductVersion", "1.0.0")
                .set_version_info(winresource::VersionInfo::FILEVERSION, 0x0001000000000000)
                .set_version_info(winresource::VersionInfo::PRODUCTVERSION, 0x0001000000000000)
                .compile()
                .expect("could not embed the Windows resources");
        }
        // libmpv's libraries find each other through the run paths of the app that loads them.
        Ok("macos") => {
            println!("cargo:rustc-link-arg-bins=-Wl,-rpath,@executable_path/../Frameworks");
            if std::env::var("PROFILE").as_deref() == Ok("debug") {
                let arch = match std::env::var("CARGO_CFG_TARGET_ARCH").as_deref() {
                    Ok("aarch64") => "arm64",
                    _ => "x86_64",
                };
                let vendor = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../vendor")
                    .join(format!("macos-{arch}"));
                println!("cargo:rustc-link-arg-bins=-Wl,-rpath,{}", vendor.display());
            }
        }
        _ => {}
    }
}
