//! Installation, suivi et lancement des applications du catalogue NOVA.
//!
//! Règle d'or : une application n'est enregistrée comme installée que si la vérification
//! correspondante a réussi (AppImage : fichier valide et exécutable ; .deb : `dpkg-query` confirme
//! l'état « ii »). Les installateurs Windows/macOS ne sont qu'ouverts : NOVA ne les suit pas.

use crate::install_core::{
    allowed_repository, control_field, desktop_exec, download, first_executable,
    looks_like_appimage, sanitize_filename, valid_app_id, valid_package_name, validate_asset_url,
    Format,
};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::Mutex,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager};

/// Sources autorisées : le fichier embarqué à la compilation (même fichier que celui lu par l'interface).
const SOURCES_JSON: &str = include_str!("../../config/nova-sources.json");

static ACTIVE: Mutex<Vec<String>> = Mutex::new(Vec::new());
static CANCELLED: Mutex<Vec<String>> = Mutex::new(Vec::new());

struct ActiveGuard(String);

impl ActiveGuard {
    fn acquire(id: &str) -> Result<Self, String> {
        let mut active = ACTIVE
            .lock()
            .map_err(|_| "État interne verrouillé.".to_string())?;
        if active.iter().any(|a| a == id) {
            return Err("Une installation de cette application est déjà en cours.".into());
        }
        active.push(id.to_string());
        if let Ok(mut c) = CANCELLED.lock() {
            c.retain(|x| x != id);
        }
        Ok(Self(id.to_string()))
    }
}

impl Drop for ActiveGuard {
    fn drop(&mut self) {
        if let Ok(mut a) = ACTIVE.lock() {
            a.retain(|x| x != &self.0);
        }
        if let Ok(mut c) = CANCELLED.lock() {
            c.retain(|x| x != &self.0);
        }
    }
}

fn is_cancelled(id: &str) -> bool {
    CANCELLED
        .lock()
        .map(|c| c.iter().any(|x| x == id))
        .unwrap_or(false)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformInfo {
    os: String,
    arch: String,
    can_install_deb: bool,
    can_run_app_image: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallRequest {
    app_id: String,
    name: String,
    version: String,
    repository: String,
    asset_name: String,
    asset_url: String,
    asset_size: Option<u64>,
    sha256: Option<String>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Record {
    id: String,
    name: String,
    version: String,
    repository: String,
    format: String,
    installed_at: u64,
    asset_name: String,
    integrity_verified: bool,
    #[serde(default)]
    sha256: Option<String>,
    #[serde(default)]
    package: Option<String>,
    #[serde(default)]
    launch_path: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledApp {
    id: String,
    name: String,
    version: String,
    repository: String,
    format: String,
    installed_at: u64,
    asset_name: String,
    present: bool,
    launchable: bool,
    integrity_verified: bool,
    note: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallOutcome {
    status: &'static str,
    message: String,
    app: Option<InstalledApp>,
}

// ----------------------------------------------------------------------------------------- utilitaires

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let p = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    Ok(p)
}

fn registry_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("installed-apps.json"))
}

fn load_records(app: &AppHandle) -> Result<Vec<Record>, String> {
    let p = registry_file(app)?;
    if !p.exists() {
        return Ok(vec![]);
    }
    serde_json::from_slice(&fs::read(p).map_err(|e| e.to_string())?)
        .map_err(|e| format!("Registre des applications installées illisible : {e}"))
}

fn save_records(app: &AppHandle, records: &[Record]) -> Result<(), String> {
    let p = registry_file(app)?;
    let tmp = p.with_extension("tmp");
    fs::write(
        &tmp,
        serde_json::to_vec_pretty(records).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    fs::rename(tmp, p).map_err(|e| e.to_string())
}

fn upsert_record(app: &AppHandle, record: Record) -> Result<(), String> {
    let mut all = load_records(app)?;
    all.retain(|r| r.id != record.id);
    all.push(record);
    save_records(app, &all)
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn which(program: &str) -> bool {
    if let Some(paths) = std::env::var_os("PATH") {
        if std::env::split_paths(&paths).any(|dir| dir.join(program).is_file()) {
            return true;
        }
    }
    ["/usr/bin", "/bin", "/usr/sbin", "/sbin"]
        .iter()
        .any(|dir| Path::new(dir).join(program).is_file())
}

fn can_install_deb() -> bool {
    cfg!(target_os = "linux")
        && ["pkexec", "apt-get", "dpkg", "dpkg-deb", "dpkg-query"]
            .iter()
            .all(|p| which(p))
}

fn fuse_present() -> bool {
    [
        "/usr/lib/x86_64-linux-gnu/libfuse.so.2",
        "/lib/x86_64-linux-gnu/libfuse.so.2",
        "/usr/lib/aarch64-linux-gnu/libfuse.so.2",
        "/usr/lib64/libfuse.so.2",
        "/usr/lib/libfuse.so.2",
    ]
    .iter()
    .any(|p| Path::new(p).exists())
}

fn emit(app: &AppHandle, id: &str, phase: &str, received: u64, total: u64, message: &str) {
    let _ = app.emit(
        "nova-install-progress",
        serde_json::json!({ "appId": id, "phase": phase, "received": received, "total": total, "message": message }),
    );
}

fn tail(text: &str, max: usize) -> String {
    let t = text.trim();
    let start = t.char_indices().rev().nth(max).map(|(i, _)| i).unwrap_or(0);
    t[start..].trim().to_string()
}

/// Version du paquet .deb installé (None si non installé) d'après `dpkg-query`.
fn deb_installed_version(package: &str) -> Option<String> {
    let out = Command::new("dpkg-query")
        .args(["-W", "-f=${db:Status-Abbrev}|${Version}", package])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout).to_string();
    let (status, version) = text.split_once('|')?;
    (status.trim() == "ii").then(|| version.trim().to_string())
}

/// Commande de lancement d'un paquet .deb installé : exécutable de /usr/bin, sinon Exec= d'un .desktop.
fn discover_deb_launch(package: &str) -> Option<String> {
    let out = Command::new("dpkg").args(["-L", package]).output().ok()?;
    let paths: Vec<String> = String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(|l| l.to_string())
        .collect();
    if let Some(exe) = first_executable(&paths) {
        if Path::new(&exe).is_file() {
            return Some(exe);
        }
    }
    paths
        .iter()
        .filter(|p| p.starts_with("/usr/share/applications/") && p.ends_with(".desktop"))
        .find_map(|p| fs::read_to_string(p).ok().and_then(|c| desktop_exec(&c)))
}

fn open_path(path: &Path) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    let mut command = {
        let mut c = Command::new("rundll32");
        c.arg("url.dll,FileProtocolHandler").arg(path);
        c
    };
    #[cfg(target_os = "macos")]
    let mut command = {
        let mut c = Command::new("open");
        c.arg(path);
        c
    };
    #[cfg(all(unix, not(target_os = "macos")))]
    let mut command = {
        let mut c = Command::new("xdg-open");
        c.arg(path);
        c
    };
    command
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Impossible d’ouvrir l’installateur : {e}"))
}

// ----------------------------------------------------------------------------------------- commandes

#[tauri::command]
pub fn get_platform_info() -> PlatformInfo {
    PlatformInfo {
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        can_install_deb: can_install_deb(),
        can_run_app_image: cfg!(target_os = "linux"),
    }
}

#[tauri::command]
pub fn cancel_install(app_id: String) -> Result<(), String> {
    let active = ACTIVE
        .lock()
        .map_err(|_| "État interne verrouillé.".to_string())?;
    if !active.iter().any(|a| a == &app_id) {
        return Err("Aucune installation en cours pour cette application.".into());
    }
    drop(active);
    CANCELLED
        .lock()
        .map_err(|_| "État interne verrouillé.".to_string())?
        .push(app_id);
    Ok(())
}

#[tauri::command]
pub async fn install_app(
    app: AppHandle,
    request: InstallRequest,
) -> Result<InstallOutcome, String> {
    let id = request.app_id.clone();
    let handle = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || install_blocking(&handle, request))
        .await
        .map_err(|e| format!("Tâche d’installation interrompue : {e}"))?;
    if let Err(message) = &result {
        let phase = if message.contains("annulé") {
            "cancelled"
        } else {
            "error"
        };
        emit(&app, &id, phase, 0, 0, message);
    }
    result
}

fn install_blocking(app: &AppHandle, req: InstallRequest) -> Result<InstallOutcome, String> {
    if !valid_app_id(&req.app_id) {
        return Err("Identifiant d’application invalide.".into());
    }
    if !allowed_repository(&req.repository, SOURCES_JSON) {
        return Err("Dépôt non autorisé : il ne figure pas dans config/nova-sources.json.".into());
    }
    let _guard = ActiveGuard::acquire(&req.app_id)?;

    let os = std::env::consts::OS;
    let format = Format::from_filename(&req.asset_name)
        .ok_or("Ce format de fichier n’est pas pris en charge par l’installation automatique.")?;
    if !format.supported_on(os) {
        return Err("Ce fichier n’est pas destiné à votre système.".into());
    }
    if format == Format::Deb && !can_install_deb() {
        return Err("Installation .deb impossible ici (pkexec, apt-get et dpkg requis). Utilisez l’AppImage.".into());
    }
    let file_name = sanitize_filename(&req.asset_name)?;
    let url = validate_asset_url(&req.asset_url, &req.repository)?;
    let expected_sha = req
        .sha256
        .as_deref()
        .filter(|s| s.len() == 64 && s.chars().all(|c| c.is_ascii_hexdigit()));

    let dl_dir = data_dir(app)?.join("downloads").join(&req.app_id);
    let _ = fs::remove_dir_all(&dl_dir);
    fs::create_dir_all(&dl_dir).map_err(|e| e.to_string())?;
    let dest = dl_dir.join(&file_name);

    emit(
        app,
        &req.app_id,
        "downloading",
        0,
        req.asset_size.unwrap_or(0),
        "Téléchargement…",
    );
    let id_for_cancel = req.app_id.clone();
    let id_for_progress = req.app_id.clone();
    let downloaded = download(
        url.as_str(),
        &dest,
        req.asset_size,
        expected_sha,
        &move || is_cancelled(&id_for_cancel),
        &mut |got, total| {
            emit(
                app,
                &id_for_progress,
                "downloading",
                got,
                total,
                "Téléchargement…",
            )
        },
    )
    .inspect_err(|_| {
        let _ = fs::remove_dir_all(&dl_dir);
    })?;

    let integrity_verified = expected_sha.is_some();
    emit(
        app,
        &req.app_id,
        "verifying",
        downloaded.bytes,
        downloaded.bytes,
        if integrity_verified {
            "Somme SHA-256 vérifiée."
        } else {
            "Somme SHA-256 non publiée par GitHub : intégrité non vérifiable."
        },
    );

    let outcome = match format {
        Format::AppImage => install_appimage(
            app,
            &req,
            &file_name,
            &dest,
            integrity_verified,
            &downloaded.sha256,
        ),
        Format::Deb => install_deb(app, &req, &dest, integrity_verified, &downloaded.sha256),
        Format::Exe | Format::Msi | Format::Dmg => {
            open_path(&dest)?;
            let message = format!(
                "Installateur de {} téléchargé et ouvert. Terminez l’installation dans sa fenêtre : NOVA ne suit pas cette installation.",
                req.name
            );
            emit(
                app,
                &req.app_id,
                "handed-off",
                downloaded.bytes,
                downloaded.bytes,
                &message,
            );
            return Ok(InstallOutcome {
                status: "handed-off",
                message,
                app: None,
            });
        }
    };

    // Dans tous les cas (succès ou échec), le fichier téléchargé n'est plus nécessaire.
    let _ = fs::remove_dir_all(&dl_dir);
    outcome
}

fn view_of(
    record: &Record,
    present: bool,
    version: Option<String>,
    note: Option<String>,
) -> InstalledApp {
    InstalledApp {
        id: record.id.clone(),
        name: record.name.clone(),
        version: version.unwrap_or_else(|| record.version.clone()),
        repository: record.repository.clone(),
        format: record.format.clone(),
        installed_at: record.installed_at,
        asset_name: record.asset_name.clone(),
        present,
        launchable: present && record.launch_path.is_some(),
        integrity_verified: record.integrity_verified,
        note,
    }
}

fn install_appimage(
    app: &AppHandle,
    req: &InstallRequest,
    file_name: &str,
    dest: &Path,
    integrity_verified: bool,
    sha256: &str,
) -> Result<InstallOutcome, String> {
    let mut head = [0u8; 16];
    fs::File::open(dest)
        .and_then(|mut f| f.read_exact(&mut head))
        .map_err(|e| format!("Lecture du fichier téléchargé impossible : {e}"))?;
    if !looks_like_appimage(&head) {
        return Err("Le fichier téléchargé n’est pas une AppImage valide.".into());
    }

    let app_dir = data_dir(app)?.join("apps").join(&req.app_id);
    fs::create_dir_all(&app_dir).map_err(|e| e.to_string())?;
    let target = app_dir.join(file_name);
    if fs::rename(dest, &target).is_err() {
        fs::copy(dest, &target).map_err(|e| format!("Installation impossible : {e}"))?;
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&target, fs::Permissions::from_mode(0o755))
            .map_err(|e| format!("Impossible de rendre l’AppImage exécutable : {e}"))?;
    }

    // Anciennes versions : supprimées seulement maintenant que la nouvelle est en place.
    if let Ok(entries) = fs::read_dir(&app_dir) {
        for entry in entries.flatten() {
            if entry.path() != target {
                let _ = fs::remove_file(entry.path());
            }
        }
    }

    let record = Record {
        id: req.app_id.clone(),
        name: req.name.clone(),
        version: req.version.clone(),
        repository: req.repository.clone(),
        format: Format::AppImage.as_str().into(),
        installed_at: now_secs(),
        asset_name: req.asset_name.clone(),
        integrity_verified,
        sha256: Some(sha256.to_string()),
        package: None,
        launch_path: Some(target.to_string_lossy().into()),
    };
    upsert_record(app, record.clone())?;
    let message = format!("{} {} installé (AppImage).", req.name, req.version);
    emit(app, &req.app_id, "done", 0, 0, &message);
    Ok(InstallOutcome {
        status: "installed",
        message,
        app: Some(view_of(&record, true, None, None)),
    })
}

fn install_deb(
    app: &AppHandle,
    req: &InstallRequest,
    dest: &Path,
    integrity_verified: bool,
    sha256: &str,
) -> Result<InstallOutcome, String> {
    let info = Command::new("dpkg-deb")
        .arg("--field")
        .arg(dest)
        .args(["Package", "Version"])
        .output()
        .map_err(|e| format!("dpkg-deb introuvable : {e}"))?;
    if !info.status.success() {
        return Err("Le fichier téléchargé n’est pas un paquet .deb valide.".into());
    }
    let fields = String::from_utf8_lossy(&info.stdout).to_string();
    let package =
        control_field(&fields, "Package").ok_or("Nom de paquet introuvable dans le .deb.")?;
    if !valid_package_name(&package) {
        return Err("Nom de paquet refusé.".into());
    }

    emit(
        app,
        &req.app_id,
        "installing",
        0,
        0,
        "Installation : une fenêtre d’authentification système va s’ouvrir…",
    );
    let out = Command::new("pkexec")
        .args([
            "env",
            "DEBIAN_FRONTEND=noninteractive",
            "apt-get",
            "install",
            "-y",
        ])
        .arg(dest)
        .output()
        .map_err(|e| format!("pkexec introuvable : {e}"))?;
    if !out.status.success() {
        return Err(match out.status.code() {
            Some(126) => "Authentification annulée : rien n’a été installé.".to_string(),
            Some(127) => "Authentification refusée ou aucun agent d’authentification (polkit) actif : rien n’a été installé.".to_string(),
            _ => format!(
                "apt-get a échoué : {}",
                tail(&format!("{}\n{}", String::from_utf8_lossy(&out.stderr), String::from_utf8_lossy(&out.stdout)), 600)
            ),
        });
    }

    // Ne jamais croire apt sur parole : on relit l'état réel du paquet.
    let version = deb_installed_version(&package).ok_or(
        "apt-get a terminé, mais le paquet n’apparaît pas comme installé. Rien n’est enregistré.",
    )?;
    let launch = discover_deb_launch(&package);

    let record = Record {
        id: req.app_id.clone(),
        name: req.name.clone(),
        version: version.clone(),
        repository: req.repository.clone(),
        format: Format::Deb.as_str().into(),
        installed_at: now_secs(),
        asset_name: req.asset_name.clone(),
        integrity_verified,
        sha256: Some(sha256.to_string()),
        package: Some(package),
        launch_path: launch.clone(),
    };
    upsert_record(app, record.clone())?;
    let note = launch.is_none().then(|| {
        "Installé, mais commande de lancement introuvable : utilisez le menu des applications."
            .to_string()
    });
    let message = format!("{} {} installé (paquet .deb).", req.name, version);
    emit(app, &req.app_id, "done", 0, 0, &message);
    Ok(InstallOutcome {
        status: "installed",
        message,
        app: Some(view_of(&record, true, Some(version), note)),
    })
}

#[tauri::command]
pub fn list_installed_apps(app: AppHandle) -> Result<Vec<InstalledApp>, String> {
    Ok(load_records(&app)?
        .iter()
        .map(|r| {
            if r.format == "deb" {
                match r.package.as_deref().and_then(deb_installed_version) {
                    Some(v) => view_of(r, true, Some(v), None),
                    None => view_of(
                        r,
                        false,
                        None,
                        Some("Le paquet n’est plus installé sur ce système.".into()),
                    ),
                }
            } else {
                let present = r
                    .launch_path
                    .as_deref()
                    .is_some_and(|p| Path::new(p).is_file());
                let note =
                    (!present).then(|| "Le fichier de l’application est introuvable.".to_string());
                view_of(r, present, None, note)
            }
        })
        .collect())
}

#[tauri::command]
pub fn launch_installed_app(app: AppHandle, id: String) -> Result<String, String> {
    let record = load_records(&app)?
        .into_iter()
        .find(|r| r.id == id)
        .ok_or("Application non installée via NOVA.")?;

    let program: String = if record.format == "deb" {
        let package = record.package.as_deref().ok_or("Paquet inconnu.")?;
        deb_installed_version(package).ok_or("Le paquet n’est plus installé.")?;
        record
            .launch_path
            .clone()
            .filter(|p| Path::new(p).exists() || !p.contains('/'))
            .or_else(|| discover_deb_launch(package))
            .ok_or("Commande de lancement introuvable : utilisez le menu des applications.")?
    } else {
        let path = record
            .launch_path
            .clone()
            .ok_or("Chemin de lancement inconnu.")?;
        if !Path::new(&path).is_file() {
            return Err("Fichier de l’application introuvable : réinstallez-la.".into());
        }
        path
    };

    let logs = data_dir(&app)?.join("logs");
    fs::create_dir_all(&logs).map_err(|e| e.to_string())?;
    let log_path = logs.join(format!("{}.log", record.id));
    let log = fs::File::create(&log_path).map_err(|e| e.to_string())?;
    let log_err = log.try_clone().map_err(|e| e.to_string())?;

    let mut command = Command::new(&program);
    command
        .stdin(Stdio::null())
        .stdout(Stdio::from(log))
        .stderr(Stdio::from(log_err));
    if let Some(dir) = Path::new(&program).parent().filter(|d| d.is_dir()) {
        command.current_dir(dir);
    }
    // Si NOVA tourne lui-même en AppImage, on évite de transmettre son environnement d'exécution.
    if std::env::var_os("APPIMAGE").is_some() {
        for var in [
            "APPDIR",
            "APPIMAGE",
            "ARGV0",
            "OWD",
            "LD_LIBRARY_PATH",
            "GIO_EXTRA_MODULES",
            "GSETTINGS_SCHEMA_DIR",
        ] {
            command.env_remove(var);
        }
    }
    if record.format == "appimage" && !fuse_present() {
        command.env("APPIMAGE_EXTRACT_AND_RUN", "1"); // sans FUSE 2, l'AppImage s'extrait puis s'exécute
    }

    let mut child = command
        .spawn()
        .map_err(|e| format!("Lancement impossible : {e}"))?;
    // Détecte un échec immédiat (bibliothèque manquante, FUSE absent…) au lieu d'annoncer un faux succès.
    for _ in 0..15 {
        std::thread::sleep(Duration::from_millis(100));
        if let Ok(Some(status)) = child.try_wait() {
            if !status.success() {
                let log_text = fs::read_to_string(&log_path).unwrap_or_default();
                let detail = tail(&log_text, 500);
                return Err(format!(
                    "{} s’est arrêté aussitôt ({status}).{}",
                    record.name,
                    if detail.is_empty() {
                        String::new()
                    } else {
                        format!(" Détails : {detail}")
                    }
                ));
            }
            break;
        }
    }
    std::thread::spawn(move || {
        let _ = child.wait(); // évite un processus zombie quand l'application se ferme
    });
    Ok(format!("{} lancé.", record.name))
}
