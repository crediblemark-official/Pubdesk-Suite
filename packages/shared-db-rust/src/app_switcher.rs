use std::io::{BufRead, BufReader, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::Duration;

struct AppEntry {
    id: &'static str,
    port: u16,
    bin_name: &'static str,
    dir_name: &'static str,
}

const APPS: &[AppEntry] = &[
    AppEntry {
        id: "admin",
        port: 47821,
        bin_name: "pubhub-admin",
        dir_name: "pub-admin",
    },
    AppEntry {
        id: "ops",
        port: 47822,
        bin_name: "pubhub-ops",
        dir_name: "pub-ops",
    },
    AppEntry {
        id: "billing",
        port: 47823,
        bin_name: "pubhub-billing",
        dir_name: "pub-billing",
    },
    AppEntry {
        id: "files",
        port: 47824,
        bin_name: "pubhub-files",
        dir_name: "pub-files",
    },
];

fn find_entry(app_id: &str) -> Option<&'static AppEntry> {
    APPS.iter().find(|entry| entry.id == app_id)
}

fn send_command(port: u16, cmd: &str, timeout: Duration) -> Option<String> {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let mut stream = TcpStream::connect_timeout(&addr, timeout).ok()?;
    let _ = stream.set_read_timeout(Some(timeout));
    let _ = stream.set_write_timeout(Some(timeout));

    stream.write_all(format!("{}\n", cmd).as_bytes()).ok()?;
    let _ = stream.flush();

    let mut reader = BufReader::new(stream);
    let mut line = String::new();
    reader.read_line(&mut line).ok()?;
    Some(line.trim().to_string())
}

fn bind_listener_on_port<F>(port: u16, on_focus: F) -> bool
where
    F: Fn() + Send + 'static,
{
    match TcpListener::bind(("127.0.0.1", port)) {
        Ok(listener) => {
            std::thread::spawn(move || {
                for stream in listener.incoming() {
                    let Ok(mut stream) = stream else {
                        continue;
                    };
                    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
                    let _ = stream.set_write_timeout(Some(Duration::from_millis(500)));

                    let mut line = String::new();
                    let read_ok = {
                        let mut reader = BufReader::new(&stream);
                        reader.read_line(&mut line).is_ok()
                    };

                    if !read_ok {
                        continue;
                    }

                    match line.trim() {
                        "FOCUS" => {
                            on_focus();
                            let _ = stream.write_all(b"OK\n");
                            let _ = stream.flush();
                        }
                        "PING" => {
                            let _ = stream.write_all(b"PONG\n");
                            let _ = stream.flush();
                        }
                        _ => {}
                    }
                }
            });
            true
        }
        Err(_) => {
            // If another instance of this app is listening, ask it to focus and exit this duplicate.
            if send_command(port, "FOCUS", Duration::from_millis(200)).as_deref() == Some("OK") {
                return false;
            }
            // Port may be occupied by an unrelated process; do not block app startup.
            true
        }
    }
}

/// Start single-instance TCP listener for `app_id`.
/// Returns `true` if this instance should continue running, or `false` if an
/// existing instance was focused and this duplicate process should exit.
pub fn init_single_instance_listener<F>(app_id: &str, on_focus: F) -> bool
where
    F: Fn() + Send + 'static,
{
    let Some(entry) = find_entry(app_id) else {
        return true;
    };
    bind_listener_on_port(entry.port, on_focus)
}

/// Probe all 4 PubDesk app ports and return IDs of currently running apps.
pub fn get_running_apps() -> Vec<String> {
    APPS.iter()
        .filter(|entry| {
            send_command(entry.port, "PING", Duration::from_millis(50)).as_deref() == Some("PONG")
        })
        .map(|entry| entry.id.to_string())
        .collect()
}

fn executable_filename(bin_name: &str) -> String {
    if cfg!(target_os = "windows") {
        format!("{}.exe", bin_name)
    } else {
        bin_name.to_string()
    }
}

fn find_app_executable(bin_name: &str, dir_name: &str) -> Option<PathBuf> {
    let exe_name = executable_filename(bin_name);
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(current_exe) = std::env::current_exe() {
        if let Some(current_dir) = current_exe.parent() {
            candidates.push(current_dir.join(&exe_name));
        }

        // Walk up ancestors (up to 6 levels) to support local monorepo dev/release target dirs.
        let mut ancestor_opt = current_exe.parent();
        for _ in 0..6 {
            let Some(ancestor) = ancestor_opt else {
                break;
            };
            let app_target = ancestor
                .join("apps")
                .join(dir_name)
                .join("src-tauri")
                .join("target");
            candidates.push(app_target.join("debug").join(&exe_name));
            candidates.push(app_target.join("release").join(&exe_name));
            ancestor_opt = ancestor.parent();
        }
    }

    #[cfg(target_os = "windows")]
    {
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            candidates.push(PathBuf::from(&local_app_data).join(bin_name).join(&exe_name));
        }
        if let Ok(program_files) = std::env::var("PROGRAMFILES") {
            candidates.push(PathBuf::from(&program_files).join(bin_name).join(&exe_name));
        }
        if let Ok(program_files_x86) = std::env::var("PROGRAMFILES(X86)") {
            candidates.push(
                PathBuf::from(&program_files_x86)
                    .join(bin_name)
                    .join(&exe_name),
            );
        }
    }

    #[cfg(target_os = "linux")]
    {
        candidates.push(PathBuf::from("/usr/bin").join(&exe_name));
        candidates.push(PathBuf::from("/usr/local/bin").join(&exe_name));
        if let Ok(home) = std::env::var("HOME") {
            candidates.push(
                PathBuf::from(home)
                    .join(".local")
                    .join("bin")
                    .join(&exe_name),
            );
        }
    }

    #[cfg(target_os = "macos")]
    {
        candidates.push(
            PathBuf::from("/Applications")
                .join(format!("{}.app", bin_name))
                .join("Contents")
                .join("MacOS")
                .join(bin_name),
        );
        if let Ok(home) = std::env::var("HOME") {
            candidates.push(
                PathBuf::from(home)
                    .join("Applications")
                    .join(format!("{}.app", bin_name))
                    .join("Contents")
                    .join("MacOS")
                    .join(bin_name),
            );
        }
    }

    candidates.into_iter().find(|path| path.is_file())
}

/// Focus an already-running PubDesk app or launch its executable if not running.
pub fn switch_or_launch_app(target_app_id: &str) -> Result<String, String> {
    let entry = find_entry(target_app_id)
        .ok_or_else(|| format!("Aplikasi tidak dikenal: {}", target_app_id))?;

    if send_command(entry.port, "FOCUS", Duration::from_millis(150)).as_deref() == Some("OK") {
        return Ok("focused".to_string());
    }

    if let Some(exe_path) = find_app_executable(entry.bin_name, entry.dir_name) {
        Command::new(&exe_path)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("Gagal menjalankan {}: {}", entry.bin_name, e))?;
        return Ok("launched".to_string());
    }

    // Fallback: attempt launching via PATH.
    if Command::new(entry.bin_name)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .is_ok()
    {
        return Ok("launched".to_string());
    }

    Err(format!(
        "Aplikasi {} tidak ditemukan. Pastikan sudah terpasang.",
        entry.bin_name
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;

    fn get_free_port() -> u16 {
        let listener = TcpListener::bind(("127.0.0.1", 0)).expect("bind ephemeral port");
        listener.local_addr().unwrap().port()
    }

    #[test]
    fn listener_handles_ping_and_focus_and_rejects_duplicate() {
        let port = get_free_port();
        let focused = Arc::new(AtomicBool::new(false));
        let focused_clone = Arc::clone(&focused);

        let started = bind_listener_on_port(port, move || {
            focused_clone.store(true, Ordering::SeqCst);
        });
        assert!(started);

        let pong = send_command(port, "PING", Duration::from_millis(200));
        assert_eq!(pong.as_deref(), Some("PONG"));
        assert!(!focused.load(Ordering::SeqCst));

        // Simulate a second instance trying to bind the same port.
        let second_should_continue = bind_listener_on_port(port, || {});
        assert!(!second_should_continue);
        assert!(focused.load(Ordering::SeqCst));
    }

    #[test]
    fn unknown_app_id_returns_true_for_listener_and_err_for_switch() {
        assert!(init_single_instance_listener("unknown", || {}));
        assert!(switch_or_launch_app("unknown").is_err());
    }

    #[test]
    fn get_running_apps_returns_valid_app_ids_only() {
        let running = get_running_apps();
        for id in running {
            assert!(find_entry(&id).is_some());
        }
    }
}
