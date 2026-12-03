fn main() {
    std::fs::create_dir_all("resources/server").expect("dossier resources/server");
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["retry"])),
    )
    .expect("tauri-build");
}
