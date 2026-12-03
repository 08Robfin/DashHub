//! DashHub de bureau: lance le serveur empaqueté, montre ses pages dans une fenêtre, et vit dans la zone de notification.
//!
//! Le serveur parle par des lignes « DASHHUB {json} » sur sa sortie standard (ready, settings),
//! et reçoit recast, uncast ou quit sur son entrée standard. Il s'arrête de lui-même quand l'appli disparaît.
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

const QUICK: Duration = Duration::from_secs(30); // un arrêt avant ce délai compte comme un plantage rapide
const MAX_CRASHES: u32 = 3;
// adresse des pages locales de Tauri (http://tauri.localhost sous Windows). window.url() donne about:blank tant que la page n'est pas chargée.
const SPLASH: &str = if cfg!(windows) { "http://tauri.localhost/index.html" } else { "tauri://localhost/index.html" };
const HIDDEN: &str = "--hidden"; // lancement à l'ouverture de session: dans la zone de notification seulement

#[derive(Default)]
struct Server {
    gen: u64, // numéro du lancement en cours: un arrêt voulu l'incrémente, le guetteur sait alors que ce n'est pas un plantage
    child: Option<Child>,
    stdin: Option<ChildStdin>,
    crashes: u32,
}

struct State {
    server: Mutex<Server>,
    data: PathBuf,
    splash: Url, // la page locale d'attente, qui sert aussi de page d'erreur
    page: Mutex<Option<Url>>, // la page que la fenêtre doit montrer quand on l'ouvre (le serveur prêt, ou l'erreur)
}

fn main() {
    tauri::Builder::default()
        // en premier: un second lancement montre la fenêtre existante puis s'arrête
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
            // fermer la fenêtre ne quitte pas l'appli: le serveur continue, le Hub aussi. Seul Quitter (code donné) arrête tout.
            RunEvent::ExitRequested { api, code: None, .. } => api.prevent_exit(),
            RunEvent::Exit => stop(app),
            // macOS: un clic sur l'icône du Dock ramène la fenêtre cachée
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => show(app),
            _ => {}
        });
}

// ---------- Fenêtre ----------

/// Montre la fenêtre, en la créant si elle n'existe pas. Elle est détruite à la fermeture:
/// WebView2 et ses processus (près de 200 Mo) ne tournent que pendant qu'on s'en sert.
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
        None => WebviewUrl::App("index.html".into()), // le serveur démarre encore: la page d'attente
    };
    let (nav, popup) = (app.clone(), app.clone());
    let built = WebviewWindowBuilder::new(app, "main", url)
        .title("DashHub")
        .inner_size(1280.0, 820.0)
        .min_inner_size(1024.0, 700.0)
        .background_color(Color(8, 7, 13, 255)) // --ground de DESIGN.md: pas d'éclair blanc au chargement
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

/// Retient la page à montrer, et y emmène la fenêtre si elle est ouverte.
fn go(app: &AppHandle, url: Url) {
    *app.state::<State>().page.lock().unwrap() = Some(url.clone());
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.navigate(url);
    }
}

/// Le serveur local et la page d'attente restent dans la fenêtre.
fn local(url: &Url) -> bool {
    match url.scheme() {
        "http" => matches!(url.host_str(), Some("127.0.0.1" | "localhost" | "tauri.localhost")),
        "tauri" | "about" => true,
        _ => false,
    }
}

/// Le reste (la documentation en ligne, par exemple) part dans le navigateur. Renvoie false: la fenêtre ne le charge pas.
fn external(app: &AppHandle, url: &Url) -> bool {
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
    false
}

/// Après trois plantages rapides: la page locale, en mode erreur, avec le chemin du journal et un bouton Réessayer.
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
    *state.page.lock().unwrap() = None; // la page d'attente n'est pas une destination à retenir
    start(&app);
}

// ---------- Zone de notification ----------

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
        // arrêter le serveur peut prendre jusqu'à 3 s: hors du fil de l'interface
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

/// Lancement à l'ouverture de session, tel que réglé dans DashHub.
fn autostart(app: &AppHandle, wanted: bool) {
    if cfg!(debug_assertions) {
        return; // une version de développement ne s'inscrit jamais au démarrage du système
    }
    let launcher = app.autolaunch();
    if launcher.is_enabled().unwrap_or(!wanted) != wanted {
        let _ = if wanted { launcher.enable() } else { launcher.disable() };
    }
}

// ---------- Serveur ----------

fn server_command(app: &AppHandle) -> Command {
    // en développement, DASHHUB_SERVER_CMD="python -m dashhub" lance le serveur depuis les sources (dossier server/)
    #[cfg(debug_assertions)]
    if let Ok(line) = std::env::var("DASHHUB_SERVER_CMD") {
        // shortcut: découpé aux espaces, sans guillemets. Suffit pour « python -m dashhub ».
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
        return; // déjà lancé (double clic sur Réessayer, par exemple)
    }
    let mut cmd = server_command(app);
    cmd.arg("--managed").arg("--data").arg(&state.data);
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: pas de console à l'écran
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
    // un lancement raté passe par le même chemin qu'un plantage
    let app = app.clone();
    thread::spawn(move || watch(&app, gen, Instant::now()));
}

/// Les annonces du serveur, ligne par ligne.
fn read(app: &AppHandle, stdout: ChildStdout) {
    for line in BufReader::new(stdout).lines().map_while(Result::ok) {
        let Some(msg) = line.strip_prefix("DASHHUB ").and_then(|json| serde_json::from_str::<Value>(json).ok()) else {
            continue;
        };
        let event = msg["event"].as_str().unwrap_or_default();
        if event == "ready" {
            // aussi après un redémarrage sur place, avec un nouveau port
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

/// Guette la fin du serveur. On regarde le processus et non la sortie standard:
/// un programme lancé par le serveur peut en hériter et la garder ouverte.
fn watch(app: &AppHandle, gen: u64, started: Instant) {
    let state = app.state::<State>();
    loop {
        thread::sleep(Duration::from_millis(500));
        let mut server = state.server.lock().unwrap();
        if server.gen != gen {
            return; // arrêt voulu: redémarrage ou sortie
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

/// Arrêt voulu: quit, puis jusqu'à 3 s d'attente, puis on force.
fn stop(app: &AppHandle) {
    let state = app.state::<State>();
    let (child, stdin) = {
        let mut server = state.server.lock().unwrap();
        server.gen += 1;
        (server.child.take(), server.stdin.take())
    };
    if let Some(mut stdin) = stdin {
        let _ = stdin.write_all(b"quit\n");
    } // l'entrée se ferme ici, ce qui suffit aussi à arrêter le serveur
    if let Some(mut child) = child {
        let deadline = Instant::now() + Duration::from_secs(3);
        while matches!(child.try_wait(), Ok(None)) && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(100));
        }
        let _ = child.kill();
        let _ = child.wait();
    }
}
