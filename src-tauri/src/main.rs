#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use tauri::{Emitter, Manager, RunEvent, State};

const OPEN_URI_EVENT: &str = "kintsugi://open-uri";

struct PendingUri(Mutex<Option<String>>);
struct DaemonHandle(Mutex<Option<Child>>);

fn is_kintsugi_uri(arg: &str) -> bool {
    let lower = arg.trim().to_ascii_lowercase();
    lower.starts_with("x9://")
        || lower.starts_with("xp://")
        || lower.starts_with("live://")
        || lower.starts_with("hash://")
        || lower.starts_with("cap://")
}

fn find_startup_uri() -> Option<String> {
    std::env::args()
        .skip(1)
        .find(|arg| is_kintsugi_uri(arg))
        .map(|arg| arg.trim().to_string())
}

fn spawn_local_x9d() -> Option<Child> {
    // Gracefully start a local `x9d` daemon if installed on $PATH.
    // Non-fatal if absent: Kintsugi automatically falls back to its built-in loopback simulator.
    Command::new("x9d")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .ok()
}

fn forward_uri(app: &tauri::AppHandle, uri: String) {
    if let Some(pending) = app.try_state::<PendingUri>() {
        if let Ok(mut guard) = pending.0.lock() {
            *guard = Some(uri.clone());
        }
    }
    let _ = app.emit(OPEN_URI_EVENT, uri);
}

#[tauri::command]
fn take_pending_uri(state: State<'_, PendingUri>) -> Option<String> {
    state.0.lock().ok().and_then(|mut guard| guard.take())
}

fn main() {
    let startup_uri = find_startup_uri();
    let daemon_child = spawn_local_x9d();

    let app = tauri::Builder::default()
        .manage(PendingUri(Mutex::new(startup_uri.clone())))
        .manage(DaemonHandle(Mutex::new(daemon_child)))
        .invoke_handler(tauri::generate_handler![take_pending_uri])
        .setup(move |app| {
            if let Some(uri) = startup_uri {
                let _ = app.emit(OPEN_URI_EVENT, uri);
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("failed to build Kintsugi desktop shell");

    app.run(|app_handle, event| match event {
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        RunEvent::Opened { urls } => {
            for url in urls {
                let raw = url.as_str().to_string();
                if is_kintsugi_uri(&raw) {
                    forward_uri(app_handle, raw);
                }
            }
        }
        RunEvent::Exit => {
            if let Some(handle) = app_handle.try_state::<DaemonHandle>() {
                if let Ok(mut guard) = handle.0.lock() {
                    if let Some(mut child) = guard.take() {
                        let _ = child.kill();
                        let _ = child.wait();
                    }
                }
            }
        }
        _ => {}
    });
}
