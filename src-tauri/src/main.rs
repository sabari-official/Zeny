#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use hmac::{Hmac, Mac};
use rand::{rngs::OsRng, RngCore};
use reqwest::{Client, Method, StatusCode};
use serde::Serialize;
use serde_json::Value;
use sha2::Sha256;
#[cfg(debug_assertions)]
use std::path::PathBuf;
use std::{
    fs::{self, OpenOptions},
    io::{Error as IoError, ErrorKind, Write},
    net::TcpListener,
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
    sync::{Arc, Mutex, RwLock},
    time::Duration,
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, LogicalSize, Manager, PhysicalPosition, PhysicalSize, Position, RunEvent, Size, State,
    WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_shell::{
    process::{CommandChild, CommandEvent},
    ShellExt,
};
use uuid::Uuid;

const MAX_RESPONSE_BYTES: usize = 10 * 1024 * 1024;
const MAX_REQUEST_BYTES: usize = 1024 * 1024;
const API_PREFIXES: &[&str] = &[
    "/api/v1/accounts",
    "/api/v1/assistant",
    "/api/v1/backups",
    "/api/v1/brain",
    "/api/v1/compose",
    "/api/v1/emails",
    "/api/v1/health",
    "/api/v1/models",
    "/api/v1/ready",
    "/api/v1/system",
    "/api/v1/tasks",
    "/api/v1/threads",
];

#[derive(Clone)]
struct SidecarConnection {
    base_url: String,
    session_secret: String,
}

struct AppState {
    app_handle: tauri::AppHandle,
    client: Client,
    connection: RwLock<Option<SidecarConnection>>,
    sidecar: Mutex<Option<CommandChild>>,
    is_shutting_down: Arc<AtomicBool>,
    notification_payload: Mutex<Option<Value>>,
}

#[derive(Serialize)]
struct ApiResponse {
    status: u16,
    body: Value,
}

fn io_error(message: impl Into<String>) -> IoError {
    IoError::new(std::io::ErrorKind::Other, message.into())
}

fn random_session_secret() -> Result<String, IoError> {
    let mut bytes = [0_u8; 32];
    OsRng.fill_bytes(&mut bytes);
    Ok(hex::encode(bytes))
}

fn load_or_create_profile_id(path: &Path) -> Result<String, IoError> {
    match fs::read_to_string(path) {
        Ok(value) => Uuid::parse_str(value.trim())
            .map(|id| id.to_string())
            .map_err(|_| io_error("The saved desktop profile identity is invalid.")),
        Err(error) if error.kind() == ErrorKind::NotFound => {
            let profile_id = Uuid::new_v4();
            match OpenOptions::new().write(true).create_new(true).open(path) {
                Ok(mut file) => {
                    if let Err(error) = writeln!(file, "{profile_id}").and_then(|()| file.sync_all())
                    {
                        let _ = fs::remove_file(path);
                        return Err(error);
                    }
                    Ok(profile_id.to_string())
                }
                Err(error) if error.kind() == ErrorKind::AlreadyExists => {
                    let value = fs::read_to_string(path)?;
                    Uuid::parse_str(value.trim())
                        .map(|id| id.to_string())
                        .map_err(|_| io_error("The saved desktop profile identity is invalid."))
                }
                Err(error) => Err(error),
            }
        }
        Err(error) => Err(error),
    }
}

#[cfg(test)]
fn startup_proof(secret: &str, nonce: &str) -> Result<Vec<u8>, IoError> {
    let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes())
        .map_err(|_| io_error("Could not initialize sidecar authentication."))?;
    mac.update(nonce.as_bytes());
    Ok(mac.finalize().into_bytes().to_vec())
}

fn available_loopback_port() -> Result<u16, IoError> {
    let listener = TcpListener::bind(("127.0.0.1", 0))?;
    Ok(listener.local_addr()?.port())
}

async fn spawn_and_verify_sidecar(
    app: &tauri::AppHandle,
    client: &Client,
) -> Result<(CommandChild, SidecarConnection, tauri::async_runtime::Receiver<CommandEvent>), IoError> {
    let port = available_loopback_port()?;
    let secret = random_session_secret()?;
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|err| io_error(format!("Could not locate application data: {err}")))?;
    std::fs::create_dir_all(&app_data)?;

    // Desktop installations are single-user and must remain usable without a
    // hosted database or an open internet connection. Keep mailbox records in
    // the Windows application data folder, even if a copied development .env
    // file contains a remote DATABASE_URL.
    let database_file = app_data.join("zeny_mailbox.db");
    let database_url = format!(
        "sqlite+aiosqlite:///{}",
        database_file.to_string_lossy().replace('\\', "/")
    );

    // Preserve existing profile and credentials when transitioning to Zeny branding
    if let Some(parent) = app_data.parent() {
        let legacy_dir = parent.join("com.santhosh.gmailaiagent");
        if legacy_dir.exists() {
            let legacy_profile = legacy_dir.join("local-profile-id");
            let target_profile = app_data.join("local-profile-id");
            if legacy_profile.exists() && !target_profile.exists() {
                let _ = std::fs::copy(&legacy_profile, &target_profile);
            }
            let legacy_env = legacy_dir.join(".env");
            let target_env = app_data.join(".env");
            if legacy_env.exists() && !target_env.exists() {
                let _ = std::fs::copy(&legacy_env, &target_env);
            }
            if let Ok(entries) = std::fs::read_dir(&legacy_dir) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                        if name.starts_with("client_secret") && name.ends_with(".json") {
                            let target_secret = app_data.join(name);
                            if !target_secret.exists() {
                                let _ = std::fs::copy(&path, &target_secret);
                            }
                        }
                    }
                }
            }
        }
    }

    let profile_id = load_or_create_profile_id(&app_data.join("local-profile-id"))?;
    let port_text = port.to_string();

    let mut command = app
        .shell()
        .sidecar("aura_backend")
        .map_err(|err| io_error(format!("Could not locate the backend sidecar: {err}")))?
        .args(["--tauri-sidecar"])
        .env("APP_ENV", "production")
        .env("LOCAL_API_HOST", "127.0.0.1")
        .env("LOCAL_API_PORT", port_text.clone())
        .env("APP_DATA_DIR", app_data.to_string_lossy().to_string())
        .env("DATABASE_URL", database_url);

    #[cfg(debug_assertions)]
    {
        let repo_root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .ok_or_else(|| io_error("Could not locate the development workspace."))?
            .to_path_buf();
        command = command.current_dir(repo_root);
    }

    #[cfg(not(debug_assertions))]
    {
        command = command.current_dir(app_data);
    }

    let (events, mut child) = command
        .spawn()
        .map_err(|err| io_error(format!("Could not start the backend sidecar: {err}")))?;

    let handshake = serde_json::json!({
        "port": port,
        "session_secret": secret,
        "profile_id": profile_id,
    });
    let mut handshake_line = serde_json::to_vec(&handshake)
        .map_err(|err| io_error(format!("Could not prepare sidecar startup: {err}")))?;
    handshake_line.push(b'\n');
    child.write(&handshake_line).map_err(|err| {
        io_error(format!(
            "Could not establish the private sidecar session: {err}"
        ))
    })?;

    let base_url = format!("http://127.0.0.1:{port}");
    let mut ready = false;
    for _ in 0..60 {
        let mut nonce_bytes = [0_u8; 32];
        OsRng.fill_bytes(&mut nonce_bytes);
        let nonce = hex::encode(nonce_bytes);
        if let Ok(response) = client
            .get(format!("{base_url}/api/v1/health"))
            .header("X-Startup-Challenge", &nonce)
            .send()
            .await
        {
            if response.status().is_success() {
                if let Ok(proof) = response
                    .headers()
                    .get("X-Startup-Proof")
                    .ok_or(())
                    .and_then(|value| value.to_str().map_err(|_| ()))
                    .and_then(|value| hex::decode(value).map_err(|_| ()))
                {
                    let mut verifier = Hmac::<Sha256>::new_from_slice(secret.as_bytes())
                        .map_err(|_| io_error("Could not initialize sidecar authentication."))?;
                    verifier.update(nonce.as_bytes());
                    if verifier.verify_slice(&proof).is_ok() {
                        ready = true;
                        break;
                    }
                }
            }
        }
        tokio_sleep(Duration::from_millis(500)).await;
    }

    if !ready {
        let _ = child.kill();
        return Err(io_error(
            "The local backend did not become ready. Check SQLite and app settings.",
        ));
    }

    Ok((
        child,
        SidecarConnection {
            base_url,
            session_secret: secret,
        },
        events,
    ))
}

fn attach_watchdog(
    app: tauri::AppHandle,
    mut events: tauri::async_runtime::Receiver<CommandEvent>,
    is_shutting_down: Arc<AtomicBool>,
) {
    tauri::async_runtime::spawn(async move {
        while let Some(event) = events.recv().await {
            match event {
                CommandEvent::Terminated(payload) => {
                    eprintln!("backend sidecar exited with code {:?}", payload.code);
                    if !is_shutting_down.load(Ordering::SeqCst) {
                        eprintln!("[watchdog] Backend sidecar terminated unexpectedly. Initiating supervisor restart...");
                        restart_sidecar_supervisor(app.clone(), Arc::clone(&is_shutting_down)).await;
                    }
                    break;
                }
                CommandEvent::Stdout(line) => {
                    println!("[sidecar] {}", String::from_utf8_lossy(&line));
                }
                CommandEvent::Stderr(line) => {
                    eprintln!("[sidecar err] {}", String::from_utf8_lossy(&line));
                }
                _ => {}
            }
        }
    });
}

async fn restart_sidecar_supervisor(
    app: tauri::AppHandle,
    is_shutting_down: Arc<AtomicBool>,
) {
    if is_shutting_down.load(Ordering::SeqCst) {
        return;
    }

    let (client, app_for_reattach) = {
        let state = match app.try_state::<AppState>() {
            Some(s) => s,
            None => return,
        };

        // Terminate any stale process reference if still held
        if let Ok(mut child_lock) = state.sidecar.lock() {
            if let Some(child) = child_lock.take() {
                let _ = child.kill();
            }
        }
        (state.client.clone(), state.app_handle.clone())
    };

    // Attempt respawning with exponential backoff up to 5 attempts
    for attempt in 1..=5 {
        if is_shutting_down.load(Ordering::SeqCst) {
            return;
        }
        eprintln!("[watchdog] Supervisor restart attempt {} of 5...", attempt);
        match spawn_and_verify_sidecar(&app, &client).await {
            Ok((new_child, new_conn, new_events)) => {
                if let Some(state) = app.try_state::<AppState>() {
                    if let Ok(mut conn_lock) = state.connection.write() {
                        *conn_lock = Some(new_conn.clone());
                    }
                    if let Ok(mut child_lock) = state.sidecar.lock() {
                        *child_lock = Some(new_child);
                    }
                }
                eprintln!("[watchdog] Supervisor successfully restored sidecar at {}", new_conn.base_url);
                attach_watchdog(app_for_reattach, new_events, is_shutting_down);
                return;
            }
            Err(err) => {
                eprintln!("[watchdog] Supervisor restart attempt {} failed: {}", attempt, err);
                tokio_sleep(Duration::from_millis(1000 * attempt)).await;
            }
        }
    }
    eprintln!("[watchdog] Supervisor could not restore sidecar after 5 attempts.");
}

async fn init_sidecar_background(app: tauri::AppHandle, is_shutting_down: Arc<AtomicBool>) {
    let client = {
        let state = match app.try_state::<AppState>() {
            Some(s) => s,
            None => return,
        };
        state.client.clone()
    };

    println!("[sidecar] Spawning backend sidecar in background...");
    match spawn_and_verify_sidecar(&app, &client).await {
        Ok((child, conn, events)) => {
            if let Some(state) = app.try_state::<AppState>() {
                if let Ok(mut conn_lock) = state.connection.write() {
                    *conn_lock = Some(conn.clone());
                }
                if let Ok(mut child_lock) = state.sidecar.lock() {
                    *child_lock = Some(child);
                }
                println!("[sidecar] Backend verified and active at {}", conn.base_url);
            }
            attach_watchdog(app, events, is_shutting_down);
        }
        Err(err) => {
            eprintln!("[sidecar] Failed to start backend sidecar: {}", err);
        }
    }
}

async fn tokio_sleep(duration: Duration) {
    tauri::async_runtime::spawn_blocking(move || std::thread::sleep(duration))
        .await
        .ok();
}

fn allowed_endpoint(endpoint: &str) -> bool {
    let (path, query) = endpoint
        .split_once('?')
        .map_or((endpoint, None), |(path, query)| (path, Some(query)));
    if path.starts_with("//")
        || path.contains("..")
        || path.contains('\\')
        || path.contains('%')
        || path.contains('#')
        || path.chars().any(char::is_control)
        || query.is_some_and(|value| !valid_query(value))
    {
        return false;
    }

    path.starts_with("/api/v1/")
        && API_PREFIXES.iter().any(|prefix| {
            path == *prefix
                || path
                    .strip_prefix(prefix)
                    .is_some_and(|tail| tail.starts_with('/'))
        })
}

fn serialize_request_body(body: &Value) -> Result<Vec<u8>, String> {
    let bytes = serde_json::to_vec(body)
        .map_err(|_| "The request body could not be serialized.".to_owned())?;
    if bytes.len() > MAX_REQUEST_BYTES {
        return Err("The request body exceeded the allowed size.".to_owned());
    }
    Ok(bytes)
}

async fn wait_for_sidecar_connection(state: &AppState) -> Option<SidecarConnection> {
    let mut conn_opt = state.connection.read().ok().and_then(|c| c.clone());
    if conn_opt.is_none() {
        // Match the 30s sidecar startup verification window so cold-boot requests do not fail prematurely.
        for _ in 0..70 {
            tokio_sleep(Duration::from_millis(500)).await;
            conn_opt = state.connection.read().ok().and_then(|c| c.clone());
            if conn_opt.is_some() {
                break;
            }
        }
    }
    conn_opt
}

#[tauri::command]
async fn download_attachment(
    state: State<'_, AppState>,
    endpoint: String,
) -> Result<Vec<u8>, String> {
    if !allowed_endpoint(&endpoint) {
        return Err("This API operation is not available from the desktop UI.".to_owned());
    }

    let Some(conn) = wait_for_sidecar_connection(&state).await else {
        return Err("The local backend is currently initializing. Please try again in a moment.".to_owned());
    };

    let (base_url, session_secret) = (conn.base_url, conn.session_secret);

    let response = state
        .client
        .get(format!("{}{}", base_url, endpoint))
        .header("X-Session-Token", &session_secret)
        .send()
        .await
        .map_err(|_| "The local backend is unavailable.".to_owned())?;

    if !response.status().is_success() {
        return Err(format!("Download failed with status {}", response.status()));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|_| "Could not read attachment payload.".to_owned())?;

    if bytes.len() > MAX_RESPONSE_BYTES {
        return Err("Attachment exceeded the allowed download size.".to_owned());
    }

    Ok(bytes.to_vec())
}

fn allowed_api_method(method: &Method) -> bool {
    matches!(
        *method,
        Method::GET | Method::POST | Method::PUT | Method::PATCH | Method::DELETE
    )
}

#[tauri::command]
async fn api_request(
    state: State<'_, AppState>,
    endpoint: String,
    method: String,
    body: Option<Value>,
) -> Result<ApiResponse, String> {
    if !allowed_endpoint(&endpoint) {
        return Err("This API operation is not available from the desktop UI.".to_owned());
    }

    let method =
        Method::from_bytes(method.as_bytes()).map_err(|_| "Unsupported API method.".to_owned())?;
    if !allowed_api_method(&method) {
        return Err("Unsupported API method.".to_owned());
    }

    let conn_opt = state.connection.read().ok().and_then(|c| c.clone());
    if conn_opt.is_none() {
        let probe_path = endpoint.split('?').next().unwrap_or(&endpoint);
        if probe_path == "/api/v1/health" || probe_path == "/api/v1/ready" {
            return Ok(ApiResponse {
                status: 503,
                body: serde_json::json!({
                    "ready": false,
                    "status": "starting",
                    "healthy": false,
                    "message": "Initializing local services..."
                }),
            });
        }
    }

    let conn = match conn_opt {
        Some(conn) => conn,
        None => match wait_for_sidecar_connection(&state).await {
            Some(conn) => conn,
            None => {
                return Err(
                    "The local backend is currently initializing. Please try again in a moment."
                        .to_owned(),
                );
            }
        },
    };

    let (base_url, session_secret) = (conn.base_url, conn.session_secret);

    let mut request = state
        .client
        .request(method, format!("{}{}", base_url, endpoint))
        .header("X-Session-Token", &session_secret)
        .header("Accept", "application/json");
    if let Some(body) = body {
        let bytes = serialize_request_body(&body)?;
        request = request
            .header("Content-Type", "application/json")
            .body(bytes);
    }

    let response = request.send().await.map_err(|_| {
        "The local backend is unavailable. Restart the application and try again.".to_owned()
    })?;
    let status = response.status();
    if response
        .content_length()
        .is_some_and(|size| size as usize > MAX_RESPONSE_BYTES)
    {
        return Err("The local API response exceeded the allowed size.".to_owned());
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|_| "The local API response could not be read.".to_owned())?;
    if bytes.len() > MAX_RESPONSE_BYTES {
        return Err("The local API response exceeded the allowed size.".to_owned());
    }
    let body = if status == StatusCode::NO_CONTENT || bytes.is_empty() {
        Value::Null
    } else {
        serde_json::from_slice(&bytes)
            .map_err(|_| "The local API returned an invalid response.".to_owned())?
    };

    Ok(ApiResponse {
        status: status.as_u16(),
        body,
    })
}

#[cfg(test)]
mod tests {
    use super::{
        allowed_api_method, allowed_endpoint, load_or_create_profile_id, serialize_request_body,
        startup_proof, MAX_REQUEST_BYTES,
    };
    use reqwest::Method;
    use serde_json::json;
    use std::fs;
    use uuid::Uuid;

    #[test]
    fn api_method_allowlist_supports_rest_verbs_only() {
        assert!(allowed_api_method(&Method::GET));
        assert!(allowed_api_method(&Method::POST));
        assert!(allowed_api_method(&Method::PUT));
        assert!(allowed_api_method(&Method::PATCH));
        assert!(allowed_api_method(&Method::DELETE));
        assert!(!allowed_api_method(&Method::TRACE));
        assert!(!allowed_api_method(&Method::CONNECT));
    }

    #[test]
    fn endpoint_allowlist_rejects_ambiguous_paths() {
        assert!(allowed_endpoint("/api/v1/health"));
        assert!(allowed_endpoint("/api/v1/ready"));
        assert!(allowed_endpoint(
            "/api/v1/emails?account_id=abc-123&limit=50"
        ));
        assert!(!allowed_endpoint("/api/v1/emailsXYZ"));
        assert!(!allowed_endpoint("/api/v1/%2faccounts"));
        assert!(!allowed_endpoint("/api/v1/emails#fragment"));
        assert!(allowed_endpoint("/api/v1/emails?q=hello%2fworld+status"));
        assert!(allowed_endpoint("/api/v1/emails?q=caf%C3%A9"));
        assert!(allowed_endpoint("/api/v1/emails?q=hello%20world"));
        assert!(!allowed_endpoint("/api/v1/emails?q=hello%0d%0a"));
        assert!(!allowed_endpoint("/api/v1/emails?q=bad%2"));
    }

    #[test]
    fn request_body_size_is_bounded_before_forwarding() {
        let too_large = json!({"payload": "x".repeat(MAX_REQUEST_BYTES) });
        assert!(serialize_request_body(&too_large).is_err());
        assert!(serialize_request_body(&json!({"ok": true})).is_ok());
    }

    #[test]
    fn startup_proof_is_bound_to_secret_and_nonce() {
        let proof = startup_proof("launch-secret", "random-nonce").unwrap();
        let mut verifier = hmac::Hmac::<sha2::Sha256>::new_from_slice(b"launch-secret").unwrap();
        use hmac::Mac;
        verifier.update(b"random-nonce");
        assert!(verifier.verify_slice(&proof).is_ok());
        let mut wrong_nonce = hmac::Hmac::<sha2::Sha256>::new_from_slice(b"launch-secret").unwrap();
        wrong_nonce.update(b"other-nonce");
        assert!(wrong_nonce.verify_slice(&proof).is_err());
    }

    #[test]
    fn desktop_profile_id_is_persisted_and_validated() {
        let path = std::env::temp_dir().join(format!("aura-profile-{}.id", Uuid::new_v4()));
        let first = load_or_create_profile_id(&path).unwrap();
        let second = load_or_create_profile_id(&path).unwrap();
        assert_eq!(first, second);
        assert_eq!(Uuid::parse_str(&first).unwrap().to_string(), first);
        fs::remove_file(path).unwrap();
    }
}

fn valid_query(query: &str) -> bool {
    let bytes = query.as_bytes();
    if bytes.is_empty() || query.contains("..") || query.contains('\\') || query.contains('#') {
        return false;
    }

    let mut index = 0;
    while index < bytes.len() {
        let byte = bytes[index];
        if byte == b'%' {
            if index + 2 >= bytes.len() {
                return false;
            }
            let Ok(encoded) = u8::from_str_radix(
                std::str::from_utf8(&bytes[index + 1..index + 3]).unwrap_or(""),
                16,
            ) else {
                return false;
            };
            if encoded < 0x20 || encoded == 0x7f {
                return false;
            }
            index += 3;
        } else if byte < 0x20 || byte == 0x7f {
            return false;
        } else if byte.is_ascii_alphanumeric() || b"-_.=&+@:,~*!()$/; ".contains(&byte) || byte >= 0x80 {
            // Allows standard URI query characters, spaces, and multi-byte UTF-8 sequences
            index += 1;
        } else {
            return false;
        }
    }
    true
}

#[tauri::command]
fn get_launch_mode() -> String {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|arg| arg == "--background") {
        return "background".to_string();
    }
    if args.iter().any(|a| a == "--dispatch-only" || a == "--startup" || a == "-d") {
        "dispatch_only".to_string()
    } else {
        "normal".to_string()
    }
}

#[tauri::command]
async fn switch_to_dispatch_mode(window: WebviewWindow) -> Result<(), String> {
    let _ = window.set_always_on_top(true);
    let _ = window.set_resizable(false);
    if let Ok(Some(monitor)) = window.current_monitor() {
        let size = monitor.size();
        let scale = monitor.scale_factor();
        let card_w = (400.0 * scale) as i32;
        let card_h = (540.0 * scale) as i32;
        let margin_x = (24.0 * scale) as i32;
        let margin_y = (60.0 * scale) as i32;
        let pos_x = (size.width as i32) - card_w - margin_x;
        let pos_y = (size.height as i32) - card_h - margin_y;
        let _ = window.set_size(Size::Physical(PhysicalSize {
            width: card_w as u32,
            height: card_h as u32,
        }));
        let _ = window.set_position(Position::Physical(PhysicalPosition { x: pos_x, y: pos_y }));
    } else {
        let _ = window.set_size(Size::Logical(LogicalSize {
            width: 400.0,
            height: 540.0,
        }));
    }
    let _ = window.set_focus();
    Ok(())
}

#[tauri::command]
async fn expand_to_full_workspace(window: WebviewWindow) -> Result<(), String> {
    let _ = window.set_always_on_top(false);
    let _ = window.set_resizable(true);
    let _ = window.maximize();
    let _ = window.set_focus();
    Ok(())
}

#[tauri::command]
async fn dismiss_dispatch(window: WebviewWindow) -> Result<(), String> {
    let _ = window.close();
    Ok(())
}

fn compute_notification_card_height(payload: &Value) -> f64 {
    let item_count = payload
        .get("items")
        .and_then(|v| v.as_array())
        .map(|items| items.len())
        .unwrap_or(1);
    let is_compact = payload
        .get("design")
        .and_then(|d| d.get("style"))
        .and_then(|s| s.as_str())
        == Some("compact");
    let row_height = if is_compact { 58.0 } else { 88.0 };
    let desired = 190.0 + (item_count.min(4) as f64) * row_height;
    desired.clamp(280.0, 560.0)
}

#[tauri::command]
fn get_pending_notification_payload(state: State<'_, AppState>) -> Option<Value> {
    state
        .notification_payload
        .lock()
        .ok()
        .and_then(|guard| guard.clone())
}

#[tauri::command]
async fn show_email_notification_card(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    payload: Value,
) -> Result<(), String> {
    if let Ok(mut guard) = state.notification_payload.lock() {
        *guard = Some(payload.clone());
    }

    let window = match app.get_webview_window("notification") {
        Some(existing) => existing,
        None => WebviewWindowBuilder::new(
            &app,
            "notification",
            WebviewUrl::App("index.html?view=notification".into()),
        )
        .title("Zeny Notification")
        .decorations(false)
        .shadow(true)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .inner_size(420.0, 420.0)
        .build()
        .map_err(|err| format!("Could not create notification window: {err}"))?,
    };

    let logical_w = 420.0;
    let logical_h = compute_notification_card_height(&payload);
    let monitor = app
        .get_webview_window("main")
        .and_then(|main_win| main_win.current_monitor().ok().flatten())
        .or_else(|| window.primary_monitor().ok().flatten());

    if let Some(monitor) = monitor {
        let scale = monitor.scale_factor();
        let area = monitor.work_area();
        let phys_w = (logical_w * scale) as i32;
        let phys_h = (logical_h * scale) as i32;
        let margin = (18.0 * scale) as i32;
        let pos_x = area.position.x + (area.size.width as i32) - phys_w - margin;
        let pos_y = area.position.y + (area.size.height as i32) - phys_h - margin;
        let _ = window.set_size(Size::Physical(PhysicalSize {
            width: phys_w.max(320) as u32,
            height: phys_h.max(240) as u32,
        }));
        let _ = window.set_position(Position::Physical(PhysicalPosition {
            x: pos_x.max(area.position.x),
            y: pos_y.max(area.position.y),
        }));
    } else {
        let _ = window.set_size(Size::Logical(LogicalSize {
            width: logical_w,
            height: logical_h,
        }));
    }

    let _ = app.emit_to("notification", "zeny-notification-payload", payload);
    let _ = window.show();
    Ok(())
}

#[tauri::command]
async fn hide_email_notification_card(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("notification") {
        let _ = win.hide();
    }
    Ok(())
}

#[tauri::command]
async fn refresh_email_notification_card_if_open(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    payload: Value,
) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("notification") {
        if window.is_visible().unwrap_or(false) {
            if let Ok(mut guard) = state.notification_payload.lock() {
                *guard = Some(payload.clone());
            }
            let logical_w = 420.0;
            let logical_h = compute_notification_card_height(&payload);
            if let Some(monitor) = window.current_monitor().ok().flatten() {
                let scale = monitor.scale_factor();
                let area = monitor.work_area();
                let phys_w = (logical_w * scale) as i32;
                let phys_h = (logical_h * scale) as i32;
                let margin = (18.0 * scale) as i32;
                let pos_x = area.position.x + (area.size.width as i32) - phys_w - margin;
                let pos_y = area.position.y + (area.size.height as i32) - phys_h - margin;
                let _ = window.set_size(Size::Physical(PhysicalSize {
                    width: phys_w.max(320) as u32,
                    height: phys_h.max(240) as u32,
                }));
                let _ = window.set_position(Position::Physical(PhysicalPosition {
                    x: pos_x.max(area.position.x),
                    y: pos_y.max(area.position.y),
                }));
            }
            let _ = app.emit_to("notification", "zeny-notification-payload", payload);
        }
    }
    Ok(())
}

#[tauri::command]
async fn open_email_from_notification(
    app: tauri::AppHandle,
    email_id: Option<String>,
    account_id: Option<String>,
) -> Result<(), String> {
    if let Some(notif_win) = app.get_webview_window("notification") {
        let _ = notif_win.hide();
    }
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.show();
        let _ = main_win.unminimize();
        let _ = main_win.set_focus();
    }
    if email_id.is_some() {
        let _ = app.emit_to(
            "main",
            "zeny-open-email",
            serde_json::json!({
                "email_id": email_id,
                "account_id": account_id,
            }),
        );
    }
    Ok(())
}

#[tauri::command]
fn get_startup_dispatch_status() -> bool {
    let output = std::process::Command::new("reg")
        .args(&[
            "query",
            "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
            "/v",
            "ZenyEmailNotifications",
        ])
        .output();
    if let Ok(out) = output {
        if out.status.success() {
            return true;
        }
    }
    for legacy_name in ["ZenyDailyBriefing", "ZenyMorningDispatch"] {
        let legacy_output = std::process::Command::new("reg")
            .args([
                "query",
                "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                "/v",
                legacy_name,
            ])
            .output();
        if legacy_output.is_ok_and(|result| result.status.success()) {
            return true;
        }
    }
    false
}

#[tauri::command]
fn set_startup_dispatch(enable: bool) -> Result<bool, String> {
    if enable {
        let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let exe_path = current_exe.to_string_lossy().to_string();
        if cfg!(debug_assertions) || exe_path.to_ascii_lowercase().contains("\\target\\debug\\") {
            return Err(
                "Start with Windows is only available in installed release builds (debug builds open a terminal window at sign-in)."
                    .to_string(),
            );
        }
        let reg_value = format!("\"{}\" --background", exe_path);
        let output = std::process::Command::new("reg")
            .args(&[
                "add",
                "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                "/v",
                "ZenyEmailNotifications",
                "/t",
                "REG_SZ",
                "/d",
                &reg_value,
                "/f",
            ])
            .output()
            .map_err(|e| e.to_string())?;
        if !output.status.success() {
            return Err("Windows could not enable email notifications at sign-in.".to_string());
        }
        for legacy_name in ["ZenyDailyBriefing", "ZenyMorningDispatch"] {
            let _ = std::process::Command::new("reg")
                .args(["delete", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", legacy_name, "/f"])
                .output();
        }
        Ok(true)
    } else {
        for key_name in ["ZenyEmailNotifications", "ZenyDailyBriefing", "ZenyMorningDispatch"] {
            let _ = std::process::Command::new("reg")
                .args(["delete", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", key_name, "/f"])
                .output();
        }
        Ok(false)
    }
}

fn migrate_legacy_startup_registration() {
    if !get_startup_dispatch_status() {
        return;
    }
    let current = std::process::Command::new("reg")
        .args([
            "query",
            "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
            "/v",
            "ZenyEmailNotifications",
        ])
        .output();
    if let Ok(result) = &current {
        if result.status.success() {
            let stdout = String::from_utf8_lossy(&result.stdout);
            if stdout.to_ascii_lowercase().contains("\\target\\debug\\") {
                let _ = set_startup_dispatch(false);
                return;
            }
            if stdout.contains("--background") {
                return;
            }
        }
    }
    let _ = set_startup_dispatch(true);
}

fn install_tray(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let open_item = MenuItem::with_id(app, "open", "Open Zeny", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "Exit Zeny", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open_item, &quit_item])?;
    let icon = app
        .default_window_icon()
        .cloned()
        .ok_or("The application tray icon is missing.")?;

    TrayIconBuilder::new()
        .icon(icon)
        .tooltip("Zeny email notifications are running")
        .menu(&menu)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

fn main() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            api_request,
            download_attachment,
            get_launch_mode,
            switch_to_dispatch_mode,
            expand_to_full_workspace,
            dismiss_dispatch,
            get_startup_dispatch_status,
            set_startup_dispatch,
            show_email_notification_card,
            hide_email_notification_card,
            refresh_email_notification_card_if_open,
            open_email_from_notification,
            get_pending_notification_payload,
        ])
        .setup(|app| {
            install_tray(app)?;
            migrate_legacy_startup_registration();
            let is_background_start = std::env::args().any(|arg| arg == "--background");
            let is_startup_dispatch = std::env::args().any(|a| a == "--dispatch-only" || a == "--startup" || a == "-d");
            if is_background_start {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.hide();
                }
            } else if is_startup_dispatch {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.set_always_on_top(true);
                    let _ = win.set_resizable(false);
                    if let Ok(Some(monitor)) = win.current_monitor() {
                        let size = monitor.size();
                        let scale = monitor.scale_factor();
                        let card_w = (400.0 * scale) as i32;
                        let card_h = (540.0 * scale) as i32;
                        let margin_x = (24.0 * scale) as i32;
                        let margin_y = (60.0 * scale) as i32;
                        let pos_x = (size.width as i32) - card_w - margin_x;
                        let pos_y = (size.height as i32) - card_h - margin_y;
                        let _ = win.set_size(Size::Physical(PhysicalSize {
                            width: card_w as u32,
                            height: card_h as u32,
                        }));
                        let _ = win.set_position(Position::Physical(PhysicalPosition { x: pos_x, y: pos_y }));
                    }
                }
            } else {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.maximize();
                }
            }
            let client = Client::builder()
                .connect_timeout(Duration::from_secs(2))
                .timeout(Duration::from_secs(300))
                .build()
                .map_err(|err| io_error(format!("Could not initialize the local API client: {err}")))?;

            let is_shutting_down = Arc::new(AtomicBool::new(false));
            let state = AppState {
                app_handle: app.handle().clone(),
                client,
                connection: RwLock::new(None),
                sidecar: Mutex::new(None),
                is_shutting_down: Arc::clone(&is_shutting_down),
                notification_payload: Mutex::new(None),
            };
            app.manage(state);

            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                init_sidecar_background(app_handle, is_shutting_down).await;
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        });

    builder
        .build(tauri::generate_context!())
        .expect("failed to build Tauri application")
        .run(|app, event| {
            if matches!(event, RunEvent::Exit) {
                if let Some(state) = app.try_state::<AppState>() {
                    state.is_shutting_down.store(true, Ordering::SeqCst);
                    if let Ok(mut child) = state.sidecar.lock() {
                        if let Some(child) = child.take() {
                            let _ = child.kill();
                        }
                    }
                }
            }
        });
}
