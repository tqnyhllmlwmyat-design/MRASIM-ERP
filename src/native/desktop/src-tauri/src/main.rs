use std::{
    error::Error,
    fs::{self, File},
    io::{self, BufRead, BufReader, Write},
    net::{SocketAddr, TcpStream},
    path::Path,
    process::{Child, Command, Stdio},
    sync::Mutex,
    thread,
    time::Duration,
};
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

const PORT: u16 = 43789;
const BINARY: &str = if cfg!(windows) { "frankenphp.exe" } else { "frankenphp" };

struct LocalServer(Mutex<Child>);

impl Drop for LocalServer {
    fn drop(&mut self) {
        if let Ok(child) = self.0.get_mut() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn server_command(bundle: &Path, storage: &Path) -> Command {
    let mut command = Command::new(bundle.join("runtime").join(BINARY));
    command
        .current_dir(bundle)
        .env("MRASIM_STORAGE", storage)
        .env("MRASIM_DB_DSN", format!("sqlite:{}", storage.join("mrasim.sqlite").display()))
        .env_remove("MRASIM_APP_KEY")
        .env_remove("MRASIM_DB_USER")
        .env_remove("MRASIM_DB_PASSWORD")
        .env_remove("MRASIM_DEMO")
        .env_remove("MRASIM_TRUST_PROXY")
        .env_remove("MRASIM_BASE_URL");
    command
}

fn check_instance(address: SocketAddr, nonce: &str) -> io::Result<bool> {
    let mut socket = TcpStream::connect_timeout(&address, Duration::from_millis(200))?;
    socket.set_read_timeout(Some(Duration::from_millis(500)))?;
    socket.set_write_timeout(Some(Duration::from_millis(500)))?;
    write!(socket, "GET /index.php HTTP/1.1\r\nHost: {address}\r\nConnection: close\r\n\r\n")?;
    let mut response = BufReader::new(socket);
    let mut line = String::new();
    response.read_line(&mut line)?;
    if !line.contains(" 200 ") { return Ok(false); }
    for _ in 0..40 {
        line.clear();
        if response.read_line(&mut line)? == 0 || line.trim().is_empty() { break; }
        if let Some((key, value)) = line.split_once(':') {
            if key.eq_ignore_ascii_case("x-mrasim-desktop-instance") { return Ok(value.trim() == nonce); }
        }
    }
    Ok(false)
}

fn start(app: &mut tauri::App) -> Result<(), Box<dyn Error>> {
    let bundle = app.path().resource_dir()?.join("mrasim");
    let demo = option_env!("MRASIM_DESKTOP_DEMO") == Some("1");
    let storage = app.path().app_local_data_dir()?.join(if demo { "demo-data" } else { "data" });
    fs::create_dir_all(&storage)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&storage, fs::Permissions::from_mode(0o700))?;
    }
    if !storage.join("mrasim.sqlite").exists() {
        if !demo {
            return Err(format!("Initialize the local MRASIM database at {} before launching.", storage.display()).into());
        }
        let installed = server_command(&bundle, &storage).args(["php-cli", "bin/install.php", "--demo"]).status()?;
        if !installed.success() { return Err("Could not initialize the local demo database.".into()); }
    }
    let log = File::create(storage.join("desktop-server.log"))?;
    let host = format!("127.0.0.1:{PORT}");
    let address: SocketAddr = host.parse()?;
    let nonce = uuid::Uuid::new_v4().to_string();
    let public = bundle.join("public").display().to_string().replace('\\', "/");
    let child = server_command(&bundle, &storage)
        .args(["run", "--config", "Caddyfile", "--adapter", "caddyfile"])
        .env("MRASIM_DESKTOP_HOST", &host)
        .env("MRASIM_DESKTOP_PUBLIC", public)
        .env("MRASIM_DESKTOP_NONCE", &nonce)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::from(log))
        .spawn()?;
    let local_server = LocalServer(Mutex::new(child));
    let mut ready = false;
    for _ in 0..50 {
        if check_instance(address, &nonce).unwrap_or(false) { ready = true; break; }
        let mut process = local_server.0.lock().map_err(|_| io::Error::other("Local server lock failed"))?;
        if process.try_wait()?.is_some() { break; }
        drop(process);
        thread::sleep(Duration::from_millis(100));
    }
    if !ready { return Err(format!("Could not start the local server. See {}.", storage.join("desktop-server.log").display()).into()); }
    let app_url = format!("http://{host}/").parse()?;
    WebviewWindowBuilder::new(app, "mrasim", WebviewUrl::External(app_url))
        .title("مراسيم | صالة اللؤلؤة")
        .inner_size(1280.0, 840.0)
        .min_inner_size(420.0, 600.0)
        .on_navigation(|url| url.scheme() == "http" && url.host_str() == Some("127.0.0.1") && url.port() == Some(PORT))
        .build()?;
    app.manage(local_server);
    Ok(())
}

fn main() {
    tauri::Builder::default().setup(start).run(tauri::generate_context!()).expect("MRASIM desktop failed to start");
}
