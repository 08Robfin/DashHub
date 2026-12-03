#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use serde_json::Value;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::NewWindowResponse;
use tauri::window::Color;
use tauri::{AppHandle, Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_opener::OpenerExt;

const QUICK: Duration = Duration::from_secs(30);
const MAX_CRASHES: u32 = 3;
const SPLASH: &str = if cfg!(windows) { "http://tauri.localhost/index.html" } else { "tauri://localhost/index.html" };
const HIDDEN: &str = "--hidden";
const UPDATE_QUIT_TIMEOUT: Duration = Duration::from_secs(30);
// Velopack waits up to 60 seconds for DashHub to exit before applying. Leave
// time for the managed services to release resources, but stay below that limit.
const UPDATE_SHUTDOWN_GRACE: Duration = Duration::from_secs(15);
const SERVER_SHUTDOWN_GRACE: Duration = Duration::from_secs(3);

mod update_bridge;

#[derive(Default)]
struct UpdateTray {
    fr: bool,
    status: String,
    quit_requested: bool,
    applying: bool,
}

#[derive(Default)]
struct Server {
    gen: u64,
    child: Option<Child>,
    stdin: Option<ChildStdin>,
    crashes: u32,
}

struct State {
    server: Mutex<Server>,
    data: PathBuf,
    splash: Url,
    page: Mutex<Option<Url>>,
    update_root: Option<PathBuf>,
    update_tray: Mutex<UpdateTray>,
    exiting: AtomicBool,
}

fn main() {
    if update_bridge::is_lifecycle_hook() {
        return;
    }
    let update_root = update_bridge::installed_root();
    if update_root.is_some() {
        update_bridge::set_process_identity();
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![HIDDEN])))
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![retry])
        .setup(move |app| {
            let data = match std::env::var_os("DASHHUB_DATA") {
                Some(dir) => PathBuf::from(dir),
                None => app.path().app_data_dir()?,
            };
            std::fs::create_dir_all(&data)?;

            let hidden = std::env::args().any(|a| a == HIDDEN);
            app.manage(State {
                server: Mutex::new(Server::default()),
                data,
                splash: Url::parse(SPLASH)?,
                page: Mutex::new(None),
                update_root,
                update_tray: Mutex::new(UpdateTray::default()),
                exiting: AtomicBool::new(false),
            });

            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("DashHub")
                .menu(&tray_menu(app.handle())?)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| on_menu(app, event.id().as_ref()))
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        show(tray.app_handle());
                    }
                })
                .build(app)?;

            start(app.handle());
            if !hidden {
                show(app.handle());
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("démarrage de DashHub")
        .run(|app, event| match event {
            RunEvent::ExitRequested { api, code: None, .. } => api.prevent_exit(),
            RunEvent::Exit => stop(app),
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => show(app),
            _ => {}
        });
}

fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
        return;
    }
    let state = app.state::<State>();
    let page = state.page.lock().unwrap().clone();
    let url = match page {
        Some(url) => WebviewUrl::External(url),
        None => WebviewUrl::App("index.html".into()),
    };
    let (nav, popup) = (app.clone(), app.clone());
    let built = WebviewWindowBuilder::new(app, "main", url)
        .title("DashHub")
        .inner_size(1280.0, 820.0)
        .min_inner_size(1024.0, 700.0)
        .background_color(Color(8, 7, 13, 255))
        .center()
        .focused(true)
        .on_navigation(move |url| local(url) || external(&nav, url))
        .on_new_window(move |url, _| {
            external(&popup, &url);
            NewWindowResponse::Deny
        })
        .build();
    if let Ok(window) = built {
        let _ = window.set_focus();
    }
}
fn go(app: &AppHandle, url: Url) {
    *app.state::<State>().page.lock().unwrap() = Some(url.clone());
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.navigate(url);
    }
}
fn local(url: &Url) -> bool {
    match url.scheme() {
        "http" => matches!(url.host_str(), Some("127.0.0.1" | "localhost" | "tauri.localhost")),
        "tauri" | "about" => true,
        _ => false,
    }
}
fn external(app: &AppHandle, url: &Url) -> bool {
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
    false
}
fn show_error(app: &AppHandle) {
    let state = app.state::<State>();
    let mut url = state.splash.clone();
    url.query_pairs_mut()
        .append_pair("error", "1")
        .append_pair("log", &state.data.join("dashhub.log").to_string_lossy());
    go(app, url);
    show(app);
}

#[tauri::command]
fn retry(app: AppHandle) {
    let state = app.state::<State>();
    state.server.lock().unwrap().crashes = 0;
    go(&app, state.splash.clone());
    *state.page.lock().unwrap() = None;
    start(&app);
}

fn tray_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let state = app.state::<State>();
    let (fr, status, busy) = {
        let update = state.update_tray.lock().unwrap();
        (
            update.fr,
            update.status.clone(),
            update.applying || update.quit_requested,
        )
    };
    let item = |id: &str, fr_text: &str, en_text: &str| {
        MenuItem::with_id(
            app,
            id,
            if fr { fr_text } else { en_text },
            true,
            None::<&str>,
        )
    };
    let menu = Menu::with_items(
        app,
        &[
            &item("open", "Ouvrir DashHub", "Open DashHub")?,
            &PredefinedMenuItem::separator(app)?,
            &item("recast", "Afficher sur le Hub", "Show on the Hub")?,
            &item("uncast", "Retirer du Hub", "Remove from the Hub")?,
            &PredefinedMenuItem::separator(app)?,
            &item("restart", "Redémarrer le serveur", "Restart the server")?,
            &item("log", "Ouvrir le journal", "Open the log")?,
            &PredefinedMenuItem::separator(app)?,
        ],
    )?;
    if state.update_root.is_some() {
        if status == "ready" && !busy {
            menu.append(&item(
                "update_install",
                "Redémarrer et installer",
                "Restart and install",
            )?)?;
        } else {
            let checking = matches!(
                status.as_str(),
                "checking" | "downloading" | "verifying" | "installing"
            );
            menu.append(&MenuItem::with_id(
                app,
                "update_check",
                if fr {
                    "Vérifier les mises à jour"
                } else {
                    "Check for updates"
                },
                !checking && !busy,
                None::<&str>,
            )?)?;
        }
        menu.append(&PredefinedMenuItem::separator(app)?)?;
    }
    menu.append(&item("quit", "Quitter", "Quit")?)?;
    Ok(menu)
}

fn refresh_tray(app: &AppHandle) {
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(tray) = handle.tray_by_id("main") {
            if let Ok(menu) = tray_menu(&handle) {
                let _ = tray.set_menu(Some(menu));
            }
            let state = handle.state::<State>();
            let tooltip = {
                let update = state.update_tray.lock().unwrap();
                match (update.status.as_str(), update.fr) {
                    ("ready", true) => "DashHub : mise à jour prête",
                    ("ready", false) => "DashHub: update ready",
                    ("available", true) => "DashHub : mise à jour disponible",
                    ("available", false) => "DashHub: update available",
                    ("downloading" | "verifying", true) => {
                        "DashHub : téléchargement de la mise à jour"
                    }
                    ("downloading" | "verifying", false) => "DashHub: downloading update",
                    ("error", true) => "DashHub : échec de la mise à jour",
                    ("error", false) => "DashHub: update failed",
                    _ => "DashHub",
                }
            };
            let _ = tray.set_tooltip(Some(tooltip));
        }
    });
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "open" => show(app),
        "recast" | "uncast" | "update_check" | "update_install" => {
            send(app, id);
        }
        "log" => {
            let log = app.state::<State>().data.join("dashhub.log");
            let _ = app.opener().open_path(log.to_string_lossy(), None::<&str>);
        }
        "restart" => {
            let state = app.state::<State>();
            let update = state.update_tray.lock().unwrap();
            if update.applying || update.quit_requested || state.exiting.load(Ordering::Acquire) {
                return;
            }
            let app = app.clone();
            thread::spawn(move || {
                stop(&app);
                start(&app);
            });
        }
        "quit" => request_quit(app),
        _ => {}
    }
}

fn finish_exit(app: &AppHandle) {
    if app.state::<State>().exiting.swap(true, Ordering::AcqRel) {
        return;
    }
    let app = app.clone();
    thread::spawn(move || {
        let applying = app.state::<State>().update_tray.lock().unwrap().applying;
        let grace = if applying {
            UPDATE_SHUTDOWN_GRACE
        } else {
            SERVER_SHUTDOWN_GRACE
        };
        stop_with_grace(&app, grace);
        app.exit(0);
    });
}

fn request_quit(app: &AppHandle) {
    let state = app.state::<State>();
    {
        let mut update = state.update_tray.lock().unwrap();
        if update.applying || update.quit_requested || state.exiting.load(Ordering::Acquire) {
            return;
        }
        if state.update_root.is_none() || !matches!(update.status.as_str(), "ready" | "installing")
        {
            finish_exit(app);
            return;
        }
        // The server re-checks authenticity and preference immediately before
        // apply, not when the tray item was created.
        update.quit_requested = true;
    }
    if !send(app, "update_quit") {
        finish_exit(app);
        return;
    }
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(UPDATE_QUIT_TIMEOUT);
        let state = app.state::<State>();
        let update = state.update_tray.lock().unwrap();
        if update.quit_requested && !update.applying {
            finish_exit(&app);
        }
    });
}

fn apply_update(app: &AppHandle, msg: &Value) {
    let state = app.state::<State>();
    let mut update = state.update_tray.lock().unwrap();
    if update.applying || state.exiting.load(Ordering::Acquire) {
        return;
    }
    update.applying = true;
    let result = state
        .update_root
        .as_ref()
        .zip(msg["package"].as_str())
        .zip(msg["restart"].as_bool())
        .ok_or_else(|| {
            std::io::Error::new(std::io::ErrorKind::InvalidInput, "invalid update request")
        })
        .and_then(|((root, package), restart)| {
            update_bridge::launch(
                root,
                Path::new(package),
                restart,
                &state.data.join("dashhub-update.log"),
            )
        });
    if let Err(error) = result {
        use std::fs::OpenOptions;
        if let Ok(mut log) = OpenOptions::new()
            .create(true)
            .append(true)
            .open(state.data.join("dashhub.log"))
        {
            let _ = writeln!(log, "Unable to start DashHub updater: {error}");
        }
        update.applying = false;
        update.quit_requested = false;
        update.status = "error".to_string();
        drop(update);
        send(app, "update_install_failed");
        refresh_tray(app);
        return;
    }
    finish_exit(app);
}
fn autostart(app: &AppHandle, wanted: bool) {
    if cfg!(debug_assertions) {
        return;
    }
    let launcher = app.autolaunch();
    if launcher.is_enabled().unwrap_or(!wanted) != wanted {
        let _ = if wanted { launcher.enable() } else { launcher.disable() };
    }
}

fn server_command(app: &AppHandle) -> Command {
    #[cfg(debug_assertions)]
    if let Ok(line) = std::env::var("DASHHUB_SERVER_CMD") {
        let mut parts = line.split_whitespace();
        let mut cmd = Command::new(parts.next().unwrap_or("python"));
        cmd.args(parts).current_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../../server"));
        return cmd;
    }
    let exe = if cfg!(windows) { "dashhub-server.exe" } else { "dashhub-server" };
    Command::new(app.path().resource_dir().unwrap_or_default().join("server").join(exe))
}

fn start(app: &AppHandle) {
    let state = app.state::<State>();
    let mut server = state.server.lock().unwrap();
    if server.child.is_some() || state.exiting.load(Ordering::Acquire) {
        return;
    }
    let mut cmd = server_command(app);
    cmd.arg("--managed").arg("--data").arg(&state.data);
    cmd.env("DASHHUB_DESKTOP_VERSION", app.package_info().version.to_string());
    cmd.env_remove("DASHHUB_VELOPACK_ROOT");
    if let Some(root) = &state.update_root {
        cmd.env("DASHHUB_VELOPACK_ROOT", root);
    }
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    server.gen += 1;
    let gen = server.gen;
    if let Ok(mut child) = cmd.spawn() {
        let stdout = child.stdout.take().unwrap();
        server.stdin = child.stdin.take();
        server.child = Some(child);
        let app = app.clone();
        thread::spawn(move || read(&app, gen, stdout));
    }
    let app = app.clone();
    thread::spawn(move || watch(&app, gen, Instant::now()));
}
fn read(app: &AppHandle, generation: u64, stdout: ChildStdout) {
    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        let Some(msg) = line.strip_prefix("DASHHUB ").and_then(|json| serde_json::from_str::<Value>(json).ok()) else {
            continue;
        };
        let state = app.state::<State>();
        if state.server.lock().unwrap().gen != generation || state.exiting.load(Ordering::Acquire) {
            return;
        }
        let event = msg["event"].as_str().unwrap_or_default();
        if event == "ready" {
            if let Some(url) = msg["url"].as_str().and_then(|u| Url::parse(u).ok()) {
                go(app, url);
            }
        }
        if event == "ready" || event == "settings" {
            state.update_tray.lock().unwrap().fr = msg["lang"] == "fr";
            refresh_tray(app);
            autostart(app, msg["autostart"].as_bool().unwrap_or(false));
        }
        match event {
            "update_state" => {
                let Some(status) = msg["status"].as_str() else { continue; };
                let mut update = state.update_tray.lock().unwrap();
                if update.status != status {
                    update.status = status.to_string();
                    drop(update);
                    refresh_tray(app);
                }
            }
            "update_install" => apply_update(app, &msg),
            "update_exit" => {
                let update = state.update_tray.lock().unwrap();
                if update.quit_requested && !update.applying {
                    finish_exit(app);
                }
            }
            _ => {}
        }
    }
}
fn watch(app: &AppHandle, gen: u64, started: Instant) {
    let state = app.state::<State>();
    loop {
        thread::sleep(Duration::from_millis(500));
        let mut server = state.server.lock().unwrap();
        if server.gen != gen {
            return;
        }
        if let Some(child) = server.child.as_mut() {
            if matches!(child.try_wait(), Ok(None)) {
                continue;
            }
        }
        server.child = None;
        server.stdin = None;
        server.crashes = if started.elapsed() < QUICK { server.crashes + 1 } else { 1 };
        if server.crashes >= MAX_CRASHES {
            drop(server);
            return show_error(app);
        }
        break;
    }
    thread::sleep(Duration::from_secs(2));
    if state.server.lock().unwrap().gen == gen {
        start(app);
    }
}

fn send(app: &AppHandle, command: &str) -> bool {
    app.state::<State>().server.lock().unwrap().stdin.as_mut()
        .is_some_and(|stdin| writeln!(stdin, "{command}").is_ok())
}
fn stop(app: &AppHandle) {
    stop_with_grace(app, SERVER_SHUTDOWN_GRACE);
}

fn stop_with_grace(app: &AppHandle, grace: Duration) {
    let state = app.state::<State>();
    let (child, stdin) = {
        let mut server = state.server.lock().unwrap();
        server.gen += 1;
        (server.child.take(), server.stdin.take())
    };
    if let Some(mut stdin) = stdin {
        let _ = stdin.write_all(b"quit\n");
    }
    if let Some(mut child) = child {
        let deadline = Instant::now() + grace;
        while matches!(child.try_wait(), Ok(None)) && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(100));
        }
        let _ = child.kill();
        let _ = child.wait();
    }
}
