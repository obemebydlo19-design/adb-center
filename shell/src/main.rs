#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

//! ADB Center — настольная оболочка.
//! Создаёт безрамочное окно с WebView2 (Windows) / WebKitGTK (Linux),
//! запускает локальный Node-бэкенд (server.js) и связывает окно с интерфейсом.

use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Arc;
use std::time::{Duration, Instant};

use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::{Icon, Window, WindowBuilder};
use wry::WebViewBuilder;
#[cfg(windows)]
use wry::WebViewBuilderExtWindows;

#[derive(Debug, Clone)]
enum UserEvent {
    Action(String),
}

const MUTEX_PORT: u16 = 47321;

// ─────────────────────────── Пути ───────────────────────────

fn exe_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|x| x.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."))
}

fn data_dir() -> PathBuf {
    #[cfg(windows)]
    {
        let base = std::env::var("APPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from(std::env::var("USERPROFILE").unwrap_or_else(|_| ".".into())));
        return base.join("ADB Center");
    }
    #[cfg(not(windows))]
    {
        let base = std::env::var("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|_| {
                let home = std::env::var("HOME").unwrap_or_else(|_| ".".into());
                PathBuf::from(home).join(".config")
            });
        base.join("adb-center")
    }
}

fn app_root() -> PathBuf {
    if let Ok(p) = std::env::var("ADB_CENTER_ROOT") {
        let pb = PathBuf::from(p);
        if pb.join("server.js").exists() {
            return pb;
        }
    }
    let dir = exe_dir();
    if dir.join("app").join("server.js").exists() {
        return dir.join("app");
    }
    if dir.join("server.js").exists() {
        return dir;
    }
    // Режим разработки: target/release/adb-center.exe → корень проекта
    let dev = dir.join("..").join("..").join("..");
    if dev.join("server.js").exists() {
        return dev.canonicalize().unwrap_or(dev);
    }
    dir.join("app")
}

fn node_exe() -> PathBuf {
    let dir = exe_dir();
    #[cfg(windows)]
    let bundled = dir.join("node").join("node.exe");
    #[cfg(not(windows))]
    let bundled = dir.join("node").join("node");
    if bundled.exists() {
        return bundled;
    }
    if let Ok(p) = std::env::var("ADB_CENTER_NODE") {
        return PathBuf::from(p);
    }
    #[cfg(windows)]
    {
        PathBuf::from("node.exe")
    }
    #[cfg(not(windows))]
    {
        PathBuf::from("node")
    }
}

// ─────────────────────────── Состояние окна ───────────────────────────

#[derive(Default, Clone)]
struct WindowState {
    width: f64,
    height: f64,
    x: Option<f64>,
    y: Option<f64>,
    maximized: bool,
}

fn read_text(path: &Path) -> Option<String> {
    let bytes = fs::read(path).ok()?;
    let bytes = if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) { &bytes[3..] } else { &bytes[..] };
    String::from_utf8(bytes.to_vec()).ok()
}

fn load_window_state() -> WindowState {
    let path = data_dir().join("window.json");
    if let Some(text) = read_text(&path) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) {
            return WindowState {
                width: v.get("width").and_then(|x| x.as_f64()).unwrap_or(1320.0),
                height: v.get("height").and_then(|x| x.as_f64()).unwrap_or(860.0),
                x: v.get("x").and_then(|x| x.as_f64()),
                y: v.get("y").and_then(|x| x.as_f64()),
                maximized: v.get("maximized").and_then(|x| x.as_bool()).unwrap_or(false),
            };
        }
    }
    WindowState { width: 1320.0, height: 860.0, x: None, y: None, maximized: false }
}

fn save_window_state(window: &Window) {
    let dir = data_dir();
    let _ = fs::create_dir_all(&dir);
    let (w, h, x, y) = if window.is_maximized() {
        let old = load_window_state();
        (old.width, old.height, old.x, old.y)
    } else {
        let size = window.inner_size();
        let pos = window.outer_position().ok();
        (size.width as f64, size.height as f64, pos.map(|p| p.x as f64), pos.map(|p| p.y as f64))
    };
    let v = serde_json::json!({
        "width": w.max(1040.0),
        "height": h.max(680.0),
        "x": x,
        "y": y,
        "maximized": window.is_maximized(),
    });
    let _ = fs::write(dir.join("window.json"), serde_json::to_string_pretty(&v).unwrap_or_default());
}

// ─────────────────────────── Бэкенд ───────────────────────────

fn server_alive(port: u16) -> bool {
    use std::net::{SocketAddr, TcpStream};
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    TcpStream::connect_timeout(&addr, Duration::from_millis(350)).is_ok()
}

fn existing_server_port() -> Option<(u16, String)> {
    let text = read_text(&data_dir().join("port.txt"))?;
    let port: u16 = text.trim().parse().ok()?;
    if !server_alive(port) {
        return None;
    }
    let token = read_text(&data_dir().join("token.txt")).unwrap_or_default();
    Some((port, token.trim().to_string()))
}

fn spawn_server() -> Result<(u16, String, Child), String> {
    let root = app_root();
    let server_js = root.join("server.js");
    if !server_js.exists() {
        return Err(format!("Backend not found: {}", server_js.display()));
    }
    let node = node_exe();
    let _ = fs::create_dir_all(data_dir());
    let stderr_file = fs::File::create(data_dir().join("server.log")).ok();
    let mut cmd = Command::new(&node);
    cmd.arg(&server_js)
        .arg("--port")
        .arg("0")
        .arg("--print-port")
        .current_dir(&root)
        .stdout(Stdio::piped())
        .stdin(Stdio::null());
    match stderr_file {
        Some(f) => { cmd.stderr(Stdio::from(f)); }
        None => { cmd.stderr(Stdio::null()); }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let mut child = cmd.spawn().map_err(|e| format!("Failed to start Node.js ({}): {}", node.display(), e))?;
    let stdout = child.stdout.take().ok_or_else(|| "No stdout from backend".to_string())?;
    let start = Instant::now();
    let mut reader = BufReader::new(stdout);
    let mut line = String::new();
    let mut port: Option<u16> = None;
    let mut token = String::new();
    loop {
        line.clear();
        match reader.read_line(&mut line) {
            Ok(0) => {
                let tail = fs::read_to_string(data_dir().join("server.log")).unwrap_or_default();
                return Err(format!("Backend exited before server start: {}", tail.trim()));
            }
            Ok(_) => {
                let t = line.trim();
                if let Some(rest) = t.strip_prefix("ADB_CENTER_TOKEN=") {
                    token = rest.trim().to_string();
                } else if let Some(rest) = t.strip_prefix("ADB_CENTER_PORT=") {
                    if let Ok(p) = rest.trim().parse::<u16>() {
                        port = Some(p);
                    }
                }
                if let (Some(p), true) = (port, !token.is_empty()) {
                    return Ok((p, token, child));
                }
                if start.elapsed() > Duration::from_secs(25) {
                    return Err("Backend did not report address and token in 25s".into());
                }
            }
            Err(e) => return Err(format!("Error reading backend output: {e}")),
        }
    }
}

// ─────────────────────────── Окно ───────────────────────────

#[cfg(windows)]
mod win {
    use tao::platform::windows::WindowExtWindows;
    use tao::window::Window;
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::ReleaseCapture;
    use windows_sys::Win32::UI::WindowsAndMessaging::{SendMessageW, WM_NCLBUTTONDOWN};

    pub fn start_system_move(window: &Window, hit: i32) {
        let hwnd = window.hwnd() as HWND;
        unsafe {
            ReleaseCapture();
            SendMessageW(hwnd, WM_NCLBUTTONDOWN, hit as usize, 0);
        }
    }
}

fn hit_code(dir: &str) -> i32 {
    match dir {
        "left" => 10,
        "right" => 11,
        "top" => 12,
        "topleft" => 13,
        "topright" => 14,
        "bottom" => 15,
        "bottomleft" => 16,
        "bottomright" => 17,
        _ => 2, // HTCAPTION
    }
}

fn main() -> wry::Result<()> {
    // Одна копия на пользователя: порт-маркер. Если занят — работаем с уже запущенным сервером.
    let _guard = std::net::TcpListener::bind(("127.0.0.1", MUTEX_PORT)).ok();

    let (port, token, _child) = match existing_server_port() {
        Some((p, t)) => (p, t, None),
        None => match spawn_server() {
            Ok((p, t, c)) => (p, t, Some(c)),
            Err(e) => {
                eprintln!("{e}");
                // Показываем окно с ошибкой — без бэкенда интерфейс не поднимется
                let event_loop = tao::event_loop::EventLoop::new();
                let window = WindowBuilder::new()
                    .with_title("ADB Center — ошибка")
                    .with_inner_size(LogicalSize::new(760.0, 420.0))
                    .build(&event_loop)
                    .unwrap();
                let html = format!(
                    "<html><body style=\"background:#0b0f14;color:#e9f0fa;font-family:Segoe UI,sans-serif;padding:40px\">\
                     <h2 style=\"color:#ff5d76\">Не удалось запустить ADB Center</h2>\
                     <p style=\"color:#8695aa\">Бэкенд (Node.js) не запустился.</p>\
                     <pre style=\"background:#121a26;padding:16px;border-radius:12px;white-space:pre-wrap\">{}</pre>\
                     <p style=\"color:#8695aa\">Переустановите приложение. Если ошибка повторяется — проверьте, что антивирус не блокирует node.exe.</p>\
                     </body></html>",
                    e.replace('<', "&lt;")
                );
                let _ = WebViewBuilder::new().with_html(&html).build(&window);
                event_loop.run(move |event, _, control_flow| {
                    *control_flow = ControlFlow::Wait;
                    if let Event::WindowEvent { event: WindowEvent::CloseRequested, .. } = event {
                        *control_flow = ControlFlow::Exit;
                    }
                });
                return Ok(());
            }
        },
    };

    let icon: Option<Icon> = {
        let raw = include_bytes!("../../assets/icon_256.rgba");
        Icon::from_rgba(raw.to_vec(), 256, 256).ok()
    };

    let state = load_window_state();
    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();
    let proxy_send = proxy.clone();

    let mut builder = WindowBuilder::new()
        .with_title("ADB Center")
        .with_inner_size(tao::dpi::PhysicalSize::new(state.width, state.height))
        .with_min_inner_size(LogicalSize::new(1040.0, 680.0))
        .with_decorations(false)
        .with_resizable(true);
    if let Some(ic) = icon {
        builder = builder.with_window_icon(Some(ic));
    }
    if let (Some(x), Some(y)) = (state.x, state.y) {
        builder = builder.with_position(tao::dpi::PhysicalPosition::new(x, y));
    }
    let window = Arc::new(builder.build(&event_loop).expect("window"));
    if state.maximized {
        window.set_maximized(true);
    }

    let url = format!("http://127.0.0.1:{}/?token={}&shell=1", port, token);
    let handler_window = window.clone();
    let handler_proxy = proxy.clone();

    // Собственный каталог данных WebView2 — иначе браузерный профиль создаётся
    // рядом с exe (в Program Files писать нельзя).
    let webview_dir = data_dir().join("webview2");
    let _ = fs::create_dir_all(&webview_dir);

    let mut web_context = wry::WebContext::new(Some(webview_dir.clone()));
    let webview = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_url(&url)
        .with_background_color((11, 15, 20, 255))
        // Приватность: никакой фоновой сетевой активности браузерного движка
        .with_additional_browser_args(
            "--disable-background-networking --disable-component-update --disable-domain-reliability --disable-sync --no-pings --disable-breakpad --disable-crash-reporter --no-first-run --no-default-browser-check",
        )
        .with_devtools(cfg!(debug_assertions))
        .with_ipc_handler(move |request: wry::http::Request<String>| {
            let body = request.body().to_string();
            let v: serde_json::Value = match serde_json::from_str(&body) {
                Ok(v) => v,
                Err(_) => return,
            };
            if v.get("type").and_then(|x| x.as_str()) != Some("window") {
                return;
            }
            let action = v.get("action").and_then(|x| x.as_str()).unwrap_or("").to_string();
            if action == "drag" {
                #[cfg(windows)]
                win::start_system_move(&handler_window, 2);
                #[cfg(not(windows))]
                let _ = handler_window.drag_window();
                return;
            }
            if let Some(dir) = action.strip_prefix("resize:") {
                #[cfg(windows)]
                win::start_system_move(&handler_window, hit_code(dir));
                return;
            }
            let _ = handler_proxy.send_event(UserEvent::Action(action));
        })
        .build(&window)?;

    let _ = proxy_send.send_event(UserEvent::Action("shown".into()));

    // Node-процесс работает как общий локальный сервер; при закрытии окна он
    // завершится сам, когда интерфейс перестанет пинговаться (10 минут).
    // Child не уничтожает процесс при drop — сервер живёт дальше.
    drop(_child);

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => {
                save_window_state(&window);
                let _ = &webview;
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(UserEvent::Action(action)) => match action.as_str() {
                "minimize" => window.set_minimized(true),
                "maximize" => {
                    window.set_maximized(!window.is_maximized());
                }
                "close" => {
                    save_window_state(&window);
                    let _ = &webview;
                    *control_flow = ControlFlow::Exit;
                }
                _ => {}
            },
            Event::WindowEvent { event: WindowEvent::Resized(_) | WindowEvent::Moved(_), .. } => {
                save_window_state(&window);
            }

            _ => {}
        }
    });
}
