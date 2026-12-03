#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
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
}

fn main() {
    #[cfg(target_os = "linux")]
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![HIDDEN])))
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![retry])
        .setup(|app| {
            let data = match std::env::var_os("DASHHUB_DATA") {
                Some(dir) => PathBuf::from(dir),
                None => app.path().app_data_dir()?,
            };
            std::fs::create_dir_all(&data)?;

            let hidden = std::env::args().any(|a| a == HIDDEN);
            app.manage(State { server: Mutex::new(Server::default()), data, splash: Url::parse(SPLASH)?, page: Mutex::new(None) });

            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("DashHub")
                .menu(&tray_menu(app.handle(), false)?)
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

fn tray_menu(app: &AppHandle, fr: bool) -> tauri::Result<Menu<tauri::Wry>> {
    let item = |id: &str, fr_text: &str, en_text: &str| MenuItem::with_id(app, id, if fr { fr_text } else { en_text }, true, None::<&str>);
    Menu::with_items(app, &[
        &item("open", "Ouvrir DashHub", "Open DashHub")?,
        &PredefinedMenuItem::separator(app)?,
        &item("recast", "Afficher sur le Hub", "Show on the Hub")?,
        &item("uncast", "Retirer du Hub", "Remove from the Hub")?,
        &PredefinedMenuItem::separator(app)?,
        &item("restart", "Redémarrer le serveur", "Restart the server")?,
        &item("log", "Ouvrir le journal", "Open the log")?,
        &PredefinedMenuItem::separator(app)?,
        &item("quit", "Quitter", "Quit")?,
    ])
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "open" => show(app),
        "recast" | "uncast" => send(app, id),
        "log" => {
            let log = app.state::<State>().data.join("dashhub.log");
            let _ = app.opener().open_path(log.to_string_lossy(), None::<&str>);
        }
        "restart" => {
            let app = app.clone();
            thread::spawn(move || {
                stop(&app);
                start(&app);
            });
        }
        "quit" => {
            let app = app.clone();
            thread::spawn(move || {
                stop(&app);
                app.exit(0);
            });
        }
        _ => {}
    }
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
    if server.child.is_some() {
        return;
    }
    let mut cmd = server_command(app);
    cmd.arg("--managed").arg("--data").arg(&state.data);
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
        thread::spawn(move || read(&app, stdout));
    }
    let app = app.clone();
    thread::spawn(move || watch(&app, gen, Instant::now()));
}
fn read(app: &AppHandle, stdout: ChildStdout) {
    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        let Some(msg) = line.strip_prefix("DASHHUB ").and_then(|json| serde_json::from_str::<Value>(json).ok()) else {
            continue;
        };
        let event = msg["event"].as_str().unwrap_or_default();
        if event == "ready" {
            if let Some(url) = msg["url"].as_str().and_then(|u| Url::parse(u).ok()) {
                go(app, url);
            }
        }
        if event == "ready" || event == "settings" {
            if let Some(tray) = app.tray_by_id("main") {
                let _ = tray.set_menu(tray_menu(app, msg["lang"] == "fr").ok());
            }
            autostart(app, msg["autostart"].as_bool().unwrap_or(false));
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

fn send(app: &AppHandle, command: &str) {
    if let Some(stdin) = app.state::<State>().server.lock().unwrap().stdin.as_mut() {
        let _ = writeln!(stdin, "{command}");
    }
}
fn stop(app: &AppHandle) {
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
        let deadline = Instant::now() + Duration::from_secs(3);
        while matches!(child.try_wait(), Ok(None)) && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(100));
        }
        let _ = child.kill();
        let _ = child.wait();
    }
}
