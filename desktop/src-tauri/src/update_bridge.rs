//! Windows installation boundary for the authenticated update service in dashhub-server.
//! We invoke only the pinned Velopack helper; in particular this code never asks
//! Velopack to autodiscover or apply an arbitrary cached package.
use std::io;
use std::path::{Path, PathBuf};

#[cfg(windows)]
const APP_ID: &str = "com.dashhub.desktop";

#[cfg(any(windows, test))]
fn recognized_hook(hook: Option<&str>, has_version: bool) -> bool {
    has_version
        && matches!(
            hook,
            Some(
                "--veloapp-install"
                    | "--veloapp-updated"
                    | "--veloapp-obsolete"
                    | "--veloapp-uninstall"
            )
        )
}

/// Fast installer callbacks must finish without starting Tauri or the server.
pub fn is_lifecycle_hook() -> bool {
    #[cfg(windows)]
    {
        let mut args = std::env::args_os().skip(1);
        let hook = args.next();
        let version = args.next();
        return recognized_hook(hook.as_deref().and_then(|s| s.to_str()), version.is_some());
    }
    #[cfg(not(windows))]
    false
}

#[cfg(all(windows, not(debug_assertions)))]
fn name_is(path: &Path, expected: &str) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.eq_ignore_ascii_case(expected))
}

/// Match the Velopack layout, not merely an EXE running on Windows. The old
/// NSIS/MSI install and source/dev builds intentionally do not get an updater.
pub fn installed_root() -> Option<PathBuf> {
    #[cfg(all(windows, not(debug_assertions)))]
    {
        let exe = std::env::current_exe().ok()?.canonicalize().ok()?;
        let current = exe.parent()?;
        let root = current.parent()?;
        let updater = root.join("Update.exe").canonicalize().ok()?;
        let packages = root.join("packages").canonicalize().ok()?;
        let manifest = std::fs::read_to_string(current.join("sq.version")).ok()?;
        if name_is(&exe, "dashhub.exe")
            && name_is(current, "current")
            && updater.parent() == Some(root)
            && updater.is_file()
            && packages.parent() == Some(root)
            && packages.is_dir()
            && manifest.contains(&format!("<id>{APP_ID}</id>"))
        {
            return Some(root.to_path_buf());
        }
    }
    None
}

pub fn set_process_identity() {
    #[cfg(windows)]
    {
        #[link(name = "shell32")]
        extern "system" {
            fn SetCurrentProcessExplicitAppUserModelID(app_id: *const u16) -> i32;
        }

        let wide: Vec<u16> = APP_ID.encode_utf16().chain([0]).collect();
        // Windows only retains its own copy of this NUL-terminated string.
        unsafe { SetCurrentProcessExplicitAppUserModelID(wide.as_ptr()) };
    }
}

#[cfg(any(windows, test))]
fn checked_package(root: &Path, package: &Path) -> io::Result<PathBuf> {
    let packages = root.join("packages").canonicalize()?;
    let name = package
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or_default();
    let canonical_package = package.canonicalize()?;
    if packages.parent() != Some(root)
        || !package.is_absolute()
        || canonical_package.parent() != Some(packages.as_path())
        || canonical_package.file_name() != package.file_name()
        || !name.ends_with("-full.nupkg")
        || !canonical_package.is_file()
    {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "invalid Velopack package path",
        ));
    }
    Ok(canonical_package)
}

#[cfg(windows)]
fn native_windows_path(path: &Path) -> PathBuf {
    use std::ffi::OsString;
    use std::os::windows::ffi::{OsStrExt, OsStringExt};

    let wide: Vec<u16> = path.as_os_str().encode_wide().collect();
    // Velopack enumerates Win32 process image paths, which omit the extended
    // path prefix. Preserve the prefix for long names that need it.
    if wide.len() <= 240 {
        let disk: Vec<u16> = r"\\?\".encode_utf16().collect();
        let unc: Vec<u16> = r"\\?\UNC\".encode_utf16().collect();
        if let Some(tail) = wide.strip_prefix(unc.as_slice()) {
            let unc_native: Vec<u16> = r"\\".encode_utf16().chain(tail.iter().copied()).collect();
            return PathBuf::from(OsString::from_wide(&unc_native));
        }
        if let Some(tail) = wide.strip_prefix(disk.as_slice()) {
            if tail.get(1) == Some(&(b':' as u16)) {
                return PathBuf::from(OsString::from_wide(tail));
            }
        }
    }
    path.to_path_buf()
}

pub fn launch(root: &Path, package: &Path, restart: bool, log: &Path) -> io::Result<()> {
    #[cfg(windows)]
    {
        use std::process::{Command, Stdio};
        let package = checked_package(root, package)?;
        let packages = package.parent().expect("checked package has a parent");
        let helper = root.join("Update.exe").canonicalize()?;
        if helper.parent() != Some(root) || !helper.is_file() {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "invalid Velopack helper path",
            ));
        }

        // Mirrors UpdateManager::wait_exit_then_apply_updates (Velopack 1.3.39-g8d2844f).
        // Keep the child running independently while it waits for the desktop
        // PID to exit. stdin must not inherit the managed server's protocol.
        let mut cmd = Command::new(helper);
        cmd.arg("apply")
            .arg("--package")
            .arg(native_windows_path(&package))
            .arg("--waitPid")
            .arg(std::process::id().to_string())
            .arg("--root")
            .arg(native_windows_path(root))
            .arg("--packageDir")
            .arg(native_windows_path(packages))
            .arg("--log")
            .arg(native_windows_path(log))
            .current_dir(root)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        if !restart {
            cmd.arg("--norestart");
        }
        cmd.spawn().map(|_| ())
    }
    #[cfg(not(windows))]
    {
        let _ = (root, package, restart, log);
        Err(io::Error::new(
            io::ErrorKind::Unsupported,
            "updating is unsupported on this platform",
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fast_hooks_do_not_conflict_with_normal_startup() {
        for hook in ["install", "updated", "obsolete", "uninstall"] {
            assert!(recognized_hook(Some(&format!("--veloapp-{hook}")), true));
        }
        assert!(!recognized_hook(Some("--hidden"), false));
        assert!(!recognized_hook(Some("--veloapp-install"), false));
        assert!(!recognized_hook(Some("--veloapp-unknown"), true));
    }

    #[test]
    fn launch_input_only_accepts_a_full_package_inside_packages_folder() {
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("dashhub-bridge-test-{unique}"));
        std::fs::create_dir_all(dir.join("packages")).unwrap();
        let root = dir.canonicalize().unwrap();
        let packages = root.join("packages");
        let approved = packages.join("DashHub-1.0.0-full.nupkg");
        let delta = packages.join("DashHub-1.0.0-delta.nupkg");
        let foreign = root.join("other-1.0.0-full.nupkg");
        for file in [&approved, &delta, &foreign] {
            std::fs::write(file, b"fixture").unwrap();
        }
        assert_eq!(checked_package(&root, &approved).unwrap(), approved);
        assert!(checked_package(&root, &delta).is_err());
        assert!(checked_package(&root, &foreign).is_err());
        #[cfg(unix)]
        {
            let link = packages.join("symlink-full.nupkg");
            std::os::unix::fs::symlink(&foreign, &link).unwrap();
            assert!(checked_package(&root, &link).is_err());
        }
        std::fs::remove_dir_all(&root).unwrap();
    }
}
