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
    LogicalSize, Manager, PhysicalPosition, PhysicalSize, Position, RunEvent, Size, State,
    WebviewWindow,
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
        .env("LOCAL_API_PORT", port_text.clone());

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

#[tauri::command]
async fn download_attachment(
    state: State<'_, AppState>,
    endpoint: String,
) -> Result<Vec<u8>, String> {
    if !allowed_endpoint(&endpoint) {
        return Err("This API operation is not available from the desktop UI.".to_owned());
    }

    let conn = {
        let mut conn_opt = state.connection.read().ok().and_then(|c| c.clone());
        if conn_opt.is_none() {
            for _ in 0..20 {
                tokio_sleep(Duration::from_millis(500)).await;
                conn_opt = state.connection.read().ok().and_then(|c| c.clone());
                if conn_opt.is_some() {
                    break;
                }
            }
        }
        conn_opt
    };

    let Some(conn) = conn else {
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
    if !matches!(
        method,
        Method::GET | Method::POST | Method::PATCH | Method::DELETE
    ) {
        return Err("Unsupported API method.".to_owned());
    }

    let conn = {
        let mut conn_opt = state.connection.read().ok().and_then(|c| c.clone());
        if conn_opt.is_none() {
            if endpoint == "/api/v1/health" {
                return Ok(ApiResponse {
                    status: 503,
                    body: serde_json::json!({
                        "status": "starting",
                        "healthy": false,
                        "message": "Initializing local services..."
                    }),
                });
            }
            for _ in 0..20 {
                tokio_sleep(Duration::from_millis(500)).await;
                conn_opt = state.connection.read().ok().and_then(|c| c.clone());
                if conn_opt.is_some() {
                    break;
                }
            }
        }
        conn_opt
    };

    let Some(conn) = conn else {
        return Err("The local backend is currently initializing. Please try again in a moment.".to_owned());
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
        allowed_endpoint, load_or_create_profile_id, serialize_request_body, startup_proof,
        MAX_REQUEST_BYTES,
    };
    use serde_json::json;
    use std::fs;
    use uuid::Uuid;

    #[test]
    fn endpoint_allowlist_rejects_ambiguous_paths() {
        assert!(allowed_endpoint("/api/v1/health"));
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
    let _ = window.set_size(Size::Logical(LogicalSize {
        width: 1280.0,
        height: 800.0,
    }));
    let _ = window.center();
    let _ = window.set_focus();
    Ok(())
}

#[tauri::command]
async fn dismiss_dispatch(window: WebviewWindow) -> Result<(), String> {
    let _ = window.close();
    Ok(())
}

#[tauri::command]
fn get_startup_dispatch_status() -> bool {
    let output = std::process::Command::new("reg")
        .args(&[
            "query",
            "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
            "/v",
            "ZenyDailyBriefing",
        ])
        .output();
    if let Ok(out) = output {
        if out.status.success() {
            return true;
        }
    }
    let legacy_output = std::process::Command::new("reg")
        .args(&[
            "query",
            "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
            "/v",
            "ZenyMorningDispatch",
        ])
        .output();
    match legacy_output {
        Ok(out) => out.status.success(),
        Err(_) => false,
    }
}

#[tauri::command]
fn set_startup_dispatch(enable: bool) -> Result<bool, String> {
    if enable {
        let current_exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let exe_path = current_exe.to_string_lossy().to_string();
        let reg_value = format!("\"{}\" --dispatch-only", exe_path);
        let output = std::process::Command::new("reg")
            .args(&[
                "add",
                "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                "/v",
                "ZenyDailyBriefing",
                "/t",
                "REG_SZ",
                "/d",
                &reg_value,
                "/f",
            ])
            .output()
            .map_err(|e| e.to_string())?;
        if !output.status.success() {
            return Err("Failed to register startup dispatch in Windows registry.".to_string());
        }
        // Clean up legacy key if present
        let _ = std::process::Command::new("reg")
            .args(&[
                "delete",
                "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                "/v",
                "ZenyMorningDispatch",
                "/f",
            ])
            .output();
        Ok(true)
    } else {
        let _ = std::process::Command::new("reg")
            .args(&[
                "delete",
                "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                "/v",
                "ZenyDailyBriefing",
                "/f",
            ])
            .output();
        let _ = std::process::Command::new("reg")
            .args(&[
                "delete",
                "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                "/v",
                "ZenyMorningDispatch",
                "/f",
            ])
            .output();
        Ok(false)
    }
}

fn main() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![
            api_request,
            download_attachment,
            get_launch_mode,
            switch_to_dispatch_mode,
            expand_to_full_workspace,
            dismiss_dispatch,
            get_startup_dispatch_status,
            set_startup_dispatch,
        ])
        .setup(|app| {
            let is_startup_dispatch = std::env::args().any(|a| a == "--dispatch-only" || a == "--startup" || a == "-d");
            if is_startup_dispatch {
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
            };
            app.manage(state);

            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                init_sidecar_background(app_handle, is_shutting_down).await;
            });

            Ok(())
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
