fn main() {
    // le serveur empaqueté arrive par packaging/build.py: le dossier doit au moins exister pour compiler sans lui
    std::fs::create_dir_all("resources/server").expect("dossier resources/server");
    // "retry" passe par les autorisations de Tauri: seule la page locale (capabilities/default.json) peut l'appeler
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["retry"])),
    )
    .expect("tauri-build");
}
