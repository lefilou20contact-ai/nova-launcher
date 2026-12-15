
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod install_core;
mod installer;
mod gamepad;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Cursor,
    path::{Component, Path, PathBuf},
    process::Command,
};
use tauri::{AppHandle, Manager};
use uuid::Uuid;
use zip::ZipArchive;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Game {
    id: Uuid,
    title: String,
    executable_path: String,
    working_directory: Option<String>,
    version: String,
    installed_at: String,
    source_url: Option<String>,
    install_dir: Option<String>,
    cover_url: Option<String>,
    icon_url: Option<String>,
    description: Option<String>,
    #[serde(default)]
    controller_mode: Option<String>,
    #[serde(default)]
    steam_app_id: Option<String>,
    #[serde(default)]
    controller_layout: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NewGame {
    title: String,
    executable_path: String,
    working_directory: Option<String>,
    version: String,
    icon_url: Option<String>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct CatalogItem {
    id: String,
    title: String,
    version: String,
    description: String,
    download_url: String,
    sha256: Option<String>,
    executable: String,
    cover_url: Option<String>,
    icon_url: Option<String>,
    platform: Option<String>,
}

#[derive(Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Settings {
    catalog_url: String,
    install_root: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
struct LatestRelease {
    version: String,
    deb_url: String,
    release_url: String,
    #[serde(default)]
    notes: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateInfo {
    current_version: String,
    latest_version: String,
    update_available: bool,
    deb_url: String,
    release_url: String,
    notes: String,
}

const LATEST_RELEASE_URL: &str =
    "https://lefilou20contact-ai.github.io/nova-launcher/latest.json";

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let p = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    Ok(p)
}

fn library_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("library.json"))
}

fn settings_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("settings.json"))
}

fn load_games(app: &AppHandle) -> Result<Vec<Game>, String> {
    let p = library_file(app)?;

    if !p.exists() {
        return Ok(vec![]);
    }

    serde_json::from_slice(
        &fs::read(p).map_err(|e| e.to_string())?
    )
    .map_err(|e| e.to_string())
}

fn save_games(app: &AppHandle, games: &[Game]) -> Result<(), String> {
    let p = library_file(app)?;
    let tmp = p.with_extension("tmp");

    fs::write(
        &tmp,
        serde_json::to_vec_pretty(games).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;

    fs::rename(tmp, p).map_err(|e| e.to_string())
}

fn load_settings(app: &AppHandle) -> Result<Settings, String> {
    let p = settings_file(app)?;

    if !p.exists() {
        return Ok(Settings::default());
    }

    serde_json::from_slice(
        &fs::read(p).map_err(|e| e.to_string())?
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_settings(app: AppHandle) -> Result<Settings, String> {
    load_settings(&app)
}

#[tauri::command]
fn save_settings(app: AppHandle, settings: Settings) -> Result<(), String> {
    if !settings.catalog_url.is_empty()
        && !settings.catalog_url.starts_with("https://")
    {
        return Err("L’URL du catalogue doit utiliser HTTPS.".into());
    }

    let p = settings_file(&app)?;

    fs::write(
        p,
        serde_json::to_vec_pretty(&settings).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn list_games(app: AppHandle) -> Result<Vec<Game>, String> {
    load_games(&app)
}

#[tauri::command]
fn add_game(app: AppHandle, input: NewGame) -> Result<Game, String> {
    if let Some(icon_url) = input.icon_url.as_deref() {
        check_https(icon_url)?;
    }

    let title = input.title.trim();
    let exe = PathBuf::from(input.executable_path.trim());

    if title.is_empty() || !exe.is_file() {
        return Err("Indique un nom et un exécutable existant.".into());
    }

    let cwd = input
        .working_directory
        .filter(|s| !s.trim().is_empty());

    if let Some(ref dir) = cwd {
        if !Path::new(dir).is_dir() {
            return Err("Le dossier de travail n’existe pas.".into());
        }
    }

    let game = Game {
        id: Uuid::new_v4(),
        title: title.into(),
        executable_path: exe.to_string_lossy().into(),
        working_directory: cwd,
        version: if input.version.trim().is_empty() {
            "Non renseignée".into()
        } else {
            input.version
        },
        installed_at: format!("{:?}", std::time::SystemTime::now()),
        source_url: None,
        install_dir: None,
        cover_url: None,
        icon_url: input.icon_url,
        description: None,
        controller_mode: None,
        steam_app_id: None,
        controller_layout: None,
    };

    let mut all = load_games(&app)?;
    all.push(game.clone());
    save_games(&app, &all)?;

    Ok(game)
}

#[tauri::command]
fn remove_game(app: AppHandle, id: Uuid) -> Result<(), String> {
    let mut all = load_games(&app)?;
    let old_len = all.len();

    all.retain(|g| g.id != id);

    if old_len == all.len() {
        return Err("Jeu introuvable.".into());
    }

    save_games(&app, &all)
}

#[tauri::command]
fn launch_game(app: AppHandle, id: Uuid) -> Result<(), String> {
    let game = load_games(&app)?
        .into_iter()
        .find(|g| g.id == id)
        .ok_or("Jeu introuvable.")?;

    if game.controller_mode.as_deref() == Some("steam-input") {
        let app_id = game.steam_app_id.as_deref()
            .filter(|value| !value.is_empty())
            .ok_or("AppID Steam manquant pour ce jeu.")?;

        if !app_id.chars().all(|c| c.is_ascii_digit()) {
            return Err("AppID Steam invalide.".into());
        }

        return Command::new("steam")
            .arg("-applaunch")
            .arg(app_id)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Impossible de lancer Steam Input : {e}. Vérifie que Steam est installé."));
    }

    let exe = Path::new(&game.executable_path);
    if !exe.is_file() {
        return Err("Exécutable introuvable. Le jeu a peut-être été déplacé.".into());
    }

    let mut command = Command::new(exe);
    if let Some(working_dir) = game.working_directory {
        command.current_dir(working_dir);
    } else if let Some(parent) = exe.parent() {
        command.current_dir(parent);
    }

    let child = command.spawn().map_err(|e| format!("Lancement impossible : {e}"))?;
    if game.controller_mode.as_deref() == Some("keyboard-map") {
        let layout = game.controller_layout.as_deref().unwrap_or("zqsd").to_string();
        std::thread::spawn(move || gamepad::run_keyboard_mapping(child, layout));
    }
    Ok(())
}

#[tauri::command]
fn save_game_controller_settings(
    app: AppHandle,
    id: Uuid,
    mode: String,
    steam_app_id: Option<String>,
    controller_layout: Option<String>,
) -> Result<(), String> {
    if mode != "default" && mode != "steam-input" && mode != "keyboard-map" {
        return Err("Mode de manette non reconnu.".into());
    }
    let layout = controller_layout.as_deref().unwrap_or("zqsd");
    if !["zqsd", "wasd", "arrows"].contains(&layout) {
        return Err("Disposition de touches invalide.".into());
    }

    if mode == "steam-input" {
        let app_id = steam_app_id.as_deref().unwrap_or("").trim();
        if app_id.is_empty() || !app_id.chars().all(|c| c.is_ascii_digit()) {
            return Err("Un AppID Steam numérique est requis.".into());
        }
    }

    let mut games = load_games(&app)?;
    let game = games.iter_mut().find(|game| game.id == id)
        .ok_or("Jeu introuvable.")?;

    game.controller_mode = Some(mode.clone());
    game.steam_app_id = if mode == "steam-input" {
        steam_app_id.map(|value| value.trim().to_string())
    } else {
        None
    };
    game.controller_layout = if mode == "keyboard-map" {
        Some(layout.to_string())
    } else {
        None
    };

    save_games(&app, &games)
}

fn check_https(url: &str) -> Result<(), String> {
    let parsed = reqwest::Url::parse(url)
        .map_err(|_| "URL invalide.".to_string())?;
    if parsed.scheme() != "https" || parsed.host_str().is_none() {
        return Err("Seules les URL HTTPS valides sont acceptées.".into());
    }
    Ok(())
}

#[tauri::command]
fn fetch_catalog(url: String) -> Result<Vec<CatalogItem>, String> {
    check_https(&url)?;

    let response = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(25))
        .build()
        .map_err(|e| e.to_string())?
        .get(url)
        .send()
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?;

    let value: serde_json::Value = response
        .json()
        .map_err(|e| format!("Catalogue JSON invalide : {e}"))?;

    let games = value
        .get("games")
        .cloned()
        .ok_or("Le catalogue doit contenir un tableau 'games'.")?;

    serde_json::from_value(games).map_err(|e| e.to_string())
}

fn safe_rel(path: &str) -> Result<PathBuf, String> {
    let path = Path::new(path);

    if path.is_absolute()
        || path.components().any(|component| {
            !matches!(
                component,
                Component::Normal(_) | Component::CurDir
            )
        })
    {
        return Err(
            "Chemin de fichier dangereux détecté dans l’archive.".into()
        );
    }

    Ok(path.to_path_buf())
}

#[tauri::command]
fn install_game(app: AppHandle, item: CatalogItem) -> Result<Game, String> {
    check_https(&item.download_url)?;
    if let Some(icon_url) = item.icon_url.as_deref() {
        check_https(icon_url)?;
    }
    if let Some(cover_url) = item.cover_url.as_deref() {
        check_https(cover_url)?;
    }

    if item.id.trim().is_empty() || item.title.trim().is_empty() {
        return Err("Entrée de catalogue incomplète.".into());
    }

    let settings = load_settings(&app)?;

    let root = if settings.install_root.trim().is_empty() {
        data_dir(&app)?.join("games")
    } else {
        PathBuf::from(settings.install_root)
    };

    fs::create_dir_all(&root).map_err(|e| e.to_string())?;

    let safe_id: String = item
        .id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();

    let target = root.join(&safe_id);
    let staging = root.join(format!(".{safe_id}.installing-{}", Uuid::new_v4()));

    let bytes = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(300))
        .build()
        .map_err(|e| e.to_string())?
        .get(&item.download_url)
        .send()
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .bytes()
        .map_err(|e| e.to_string())?;

    if bytes.len() > 1024 * 1024 * 1024 {
        return Err("Archive supérieure à 1 Gio refusée.".into());
    }

    if let Some(expected) = &item.sha256 {
        let actual = format!("{:x}", Sha256::digest(&bytes));

        if !actual.eq_ignore_ascii_case(expected) {
            return Err(
                "Échec de vérification SHA-256 : archive différente du manifeste."
                    .into()
            );
        }
    }

    fs::create_dir_all(&staging).map_err(|e| e.to_string())?;

    let mut archive = ZipArchive::new(Cursor::new(bytes))
        .map_err(|e| format!("Archive ZIP invalide : {e}"))?;

    let mut total: u64 = 0;

    for i in 0..archive.len() {
        let mut file = archive
            .by_index(i)
            .map_err(|e| e.to_string())?;

        // Correction de compatibilité avec zip 9 :
        // name() renvoie maintenant un Result<Cow<str>, ZipError>.
        let name = file
            .name()
            .map_err(|e| e.to_string())?;

        let relative_path = safe_rel(name.as_ref())?;

        if relative_path.as_os_str().is_empty() {
            continue;
        }

        total = total.saturating_add(file.size());

        if total > 2 * 1024 * 1024 * 1024 {
            return Err(
                "Archive décompressée trop volumineuse (limite 2 Gio).".into()
            );
        }

        let output = staging.join(relative_path);

        if file.is_dir() {
            fs::create_dir_all(&output)
                .map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = output.parent() {
                fs::create_dir_all(parent)
                    .map_err(|e| e.to_string())?;
            }

            let mut output_file = fs::File::create(&output)
                .map_err(|e| e.to_string())?;

            std::io::copy(&mut file, &mut output_file)
                .map_err(|e| e.to_string())?;
        }
    }

    let executable_relative = safe_rel(&item.executable)?;
    let executable = staging.join(&executable_relative);

    if !executable.is_file() {
        return Err(
            "L’exécutable indiqué dans le catalogue est absent de l’archive."
                .into()
        );
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;

        let mut permissions = fs::metadata(&executable)
            .map_err(|e| e.to_string())?
            .permissions();

        permissions.set_mode(permissions.mode() | 0o755);

        fs::set_permissions(&executable, permissions)
            .map_err(|e| e.to_string())?;
    }

    let backup = root.join(format!(".{safe_id}.backup-{}", Uuid::new_v4()));
    let had_previous = target.exists();

    if had_previous {
        fs::rename(&target, &backup)
            .map_err(|e| format!("Impossible de mettre l’ancienne version de côté : {e}"))?;
    }

    if let Err(error) = fs::rename(&staging, &target) {
        if had_previous {
            let _ = fs::rename(&backup, &target);
        }
        let _ = fs::remove_dir_all(&staging);
        return Err(format!("Installation finale impossible : {error}"));
    }

    if had_previous {
        let _ = fs::remove_dir_all(&backup);
    }

    let game = Game {
        id: Uuid::new_v4(),
        title: item.title,
        executable_path: target.join(executable_relative).to_string_lossy().into(),
        working_directory: Some(target.to_string_lossy().into()),
        version: item.version,
        installed_at: format!("{:?}", std::time::SystemTime::now()),
        source_url: Some(item.download_url),
        install_dir: Some(target.to_string_lossy().into()),
        cover_url: item.cover_url,
        icon_url: item.icon_url,
        description: Some(item.description),
        controller_mode: None,
        steam_app_id: None,
        controller_layout: None,
    };

    let mut all = load_games(&app)?;

    all.retain(|g| {
        g.install_dir.as_deref() != game.install_dir.as_deref()
    });

    all.push(game.clone());
    save_games(&app, &all)?;

    Ok(game)
}

fn version_tuple(value: &str) -> Option<(u64, u64, u64)> {
    let clean = value.trim().trim_start_matches('v');
    let mut parts = clean.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    let patch = parts.next()?.split('-').next()?.parse().ok()?;
    Some((major, minor, patch))
}

#[tauri::command]
fn check_nova_update() -> Result<UpdateInfo, String> {
    let release: LatestRelease = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?
        .get(LATEST_RELEASE_URL)
        .send()
        .map_err(|e| format!("Impossible de contacter GitHub Pages : {e}"))?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .map_err(|e| format!("Fichier latest.json invalide : {e}"))?;

    let deb = reqwest::Url::parse(&release.deb_url)
        .map_err(|_| "URL du paquet DEB invalide.".to_string())?;
    let release_page = reqwest::Url::parse(&release.release_url)
        .map_err(|_| "URL de la release invalide.".to_string())?;

    if deb.scheme() != "https" || deb.host_str() != Some("github.com")
        || release_page.scheme() != "https" || release_page.host_str() != Some("github.com")
    {
        return Err("Les liens de mise à jour doivent pointer vers GitHub en HTTPS.".into());
    }

    let current = env!("CARGO_PKG_VERSION").to_string();
    let update_available = match (version_tuple(&release.version), version_tuple(&current)) {
        (Some(latest), Some(installed)) => latest > installed,
        _ => return Err("Format de version invalide dans latest.json.".into()),
    };

    Ok(UpdateInfo {
        current_version: current,
        latest_version: release.version,
        update_available,
        deb_url: release.deb_url,
        release_url: release.release_url,
        notes: release.notes,
    })
}

fn open_url_in_browser(url: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    let mut command = {
        let mut command = Command::new("rundll32");
        command.args(["url.dll,FileProtocolHandler", url]);
        command
    };

    #[cfg(target_os = "macos")]
    let mut command = {
        let mut command = Command::new("open");
        command.arg(url);
        command
    };

    #[cfg(all(unix, not(target_os = "macos")))]
    let mut command = {
        let mut command = Command::new("xdg-open");
        command.arg(url);
        command
    };

    command
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("Impossible d’ouvrir le navigateur : {error}"))
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    let parsed = reqwest::Url::parse(&url)
        .map_err(|_| "URL externe invalide.".to_string())?;

    if parsed.scheme() != "https" || parsed.host_str() != Some("github.com") {
        return Err("Seuls les liens GitHub en HTTPS sont autorisés.".into());
    }

    open_url_in_browser(parsed.as_str())
}

#[tauri::command]
fn open_nova_update_download(url: String) -> Result<(), String> {
    let parsed = reqwest::Url::parse(&url)
        .map_err(|_| "URL de téléchargement invalide.".to_string())?;

    if parsed.scheme() != "https" || parsed.host_str() != Some("github.com") {
        return Err("Le téléchargement doit provenir de GitHub en HTTPS.".into());
    }

    open_url_in_browser(parsed.as_str())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            list_games,
            add_game,
            remove_game,
            launch_game,
            save_game_controller_settings,
            fetch_catalog,
            install_game,
            check_nova_update,
            open_nova_update_download,
            open_external_url,
            installer::get_platform_info,
            installer::install_app,
            installer::cancel_install,
            installer::list_installed_apps,
            installer::launch_installed_app
        ])
        .run(tauri::generate_context!())
        .expect("Impossible de démarrer NOVA Launcher");
}
