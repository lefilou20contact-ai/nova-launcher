
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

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
    description: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NewGame {
    title: String,
    executable_path: String,
    working_directory: Option<String>,
    version: String,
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
    platform: Option<String>,
}

#[derive(Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Settings {
    catalog_url: String,
    install_root: String,
}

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
        description: None,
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

    let exe = Path::new(&game.executable_path);

    if !exe.is_file() {
        return Err(
            "Exécutable introuvable. Le jeu a peut-être été déplacé.".into()
        );
    }

    let mut command = Command::new(exe);

    if let Some(working_dir) = game.working_directory {
        command.current_dir(working_dir);
    } else if let Some(parent) = exe.parent() {
        command.current_dir(parent);
    }

    command
        .spawn()
        .map_err(|e| format!("Lancement impossible : {e}"))?;

    Ok(())
}

fn check_https(url: &str) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("Seules les URL HTTPS sont acceptées.".into());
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

    if target.exists() {
        fs::remove_dir_all(&target)
            .map_err(|e| {
                format!("Nettoyage de l’ancienne version impossible : {e}")
            })?;
    }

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

    fs::create_dir_all(&target).map_err(|e| e.to_string())?;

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

        let output = target.join(relative_path);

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
    let executable = target.join(executable_relative);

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

    let game = Game {
        id: Uuid::new_v4(),
        title: item.title,
        executable_path: executable.to_string_lossy().into(),
        working_directory: Some(target.to_string_lossy().into()),
        version: item.version,
        installed_at: format!("{:?}", std::time::SystemTime::now()),
        source_url: Some(item.download_url),
        install_dir: Some(target.to_string_lossy().into()),
        cover_url: item.cover_url,
        description: Some(item.description),
    };

    let mut all = load_games(&app)?;

    all.retain(|g| {
        g.install_dir.as_deref() != game.install_dir.as_deref()
    });

    all.push(game.clone());
    save_games(&app, &all)?;

    Ok(game)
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
            fetch_catalog,
            install_game
        ])
        .run(tauri::generate_context!())
        .expect("Impossible de démarrer NOVA Launcher");
}
