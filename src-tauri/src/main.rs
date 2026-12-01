#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::{fs, path::{Component, Path, PathBuf}, process::Command};
use tauri::{AppHandle, Manager};
use uuid::Uuid;

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Game {
  id: Uuid,
  title: String,
  executable_path: String,
  working_directory: Option<String>,
  admin_license_file: Option<String>,
  version: String,
  installed_at: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct NewGame {
  title: String,
  executable_path: String,
  working_directory: Option<String>,
  admin_license_file: Option<String>,
  version: String,
}

#[derive(Default, Deserialize, Serialize)]
struct AdminLicense {
  key: Option<String>,
}

fn library_path(app: &AppHandle) -> Result<PathBuf, String> {
  let directory = app.path().app_data_dir().map_err(|error| error.to_string())?;
  fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
  Ok(directory.join("library.json"))
}

fn admin_license_path(app: &AppHandle) -> Result<PathBuf, String> {
  let directory = app.path().app_data_dir().map_err(|error| error.to_string())?;
  fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
  Ok(directory.join("admin-license.json"))
}

fn load_games(app: &AppHandle) -> Result<Vec<Game>, String> {
  let path = library_path(app)?;
  if !path.exists() { return Ok(Vec::new()); }
  let content = fs::read_to_string(path).map_err(|error| error.to_string())?;
  serde_json::from_str(&content).map_err(|_| "La bibliothèque locale est illisible.".to_string())
}

fn save_games(app: &AppHandle, games: &[Game]) -> Result<(), String> {
  let path = library_path(app)?;
  let temporary_path = path.with_extension("json.tmp");
  let payload = serde_json::to_string_pretty(games).map_err(|error| error.to_string())?;
  fs::write(&temporary_path, payload).map_err(|error| error.to_string())?;
  fs::rename(temporary_path, path).map_err(|error| error.to_string())
}

fn load_admin_license(app: &AppHandle) -> Result<AdminLicense, String> {
  let path = admin_license_path(app)?;
  if !path.exists() { return Ok(AdminLicense::default()); }
  let content = fs::read_to_string(path).map_err(|error| error.to_string())?;
  serde_json::from_str(&content).map_err(|_| "La configuration de licence est illisible.".to_string())
}

fn save_admin_license(app: &AppHandle, license: &AdminLicense) -> Result<(), String> {
  let path = admin_license_path(app)?;
  let payload = serde_json::to_string(license).map_err(|error| error.to_string())?;
  fs::write(&path, payload).map_err(|error| error.to_string())?;
  #[cfg(unix)]
  {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(0o600)).map_err(|error| error.to_string())?;
  }
  Ok(())
}

fn required(value: String, field: &str) -> Result<String, String> {
  let clean = value.trim().to_owned();
  if clean.is_empty() { Err(format!("{field} est obligatoire.")) } else { Ok(clean) }
}

fn valid_relative_path(value: &str) -> bool {
  let path = Path::new(value);
  !path.is_absolute() && path.components().all(|component| matches!(component, Component::Normal(_) | Component::CurDir))
}

fn write_admin_license(app: &AppHandle, game: &Game) -> Result<(), String> {
  let Some(relative_file) = &game.admin_license_file else { return Ok(()); };
  if !valid_relative_path(relative_file) {
    return Err("Le fichier de licence doit être un chemin relatif dans le dossier du jeu.".to_string());
  }
  let key = load_admin_license(app)?.key.filter(|key| !key.is_empty())
    .ok_or_else(|| "Aucune clé administrateur n'est configurée dans NOVA.".to_string())?;
  let executable = Path::new(&game.executable_path);
  let base_directory = game.working_directory.as_deref().map(PathBuf::from)
    .or_else(|| executable.parent().map(PathBuf::from))
    .ok_or_else(|| "Impossible de déterminer le dossier du jeu.".to_string())?;
  let destination = base_directory.join(relative_file);
  if destination.symlink_metadata().map(|metadata| metadata.file_type().is_symlink()).unwrap_or(false) {
    return Err("Le fichier de licence ne peut pas être un lien symbolique.".to_string());
  }
  if let Some(parent) = destination.parent() { fs::create_dir_all(parent).map_err(|error| error.to_string())?; }
  fs::write(&destination, key.as_bytes()).map_err(|error| format!("Impossible d'écrire le fichier de licence : {error}"))?;
  #[cfg(unix)]
  {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(destination, fs::Permissions::from_mode(0o600)).map_err(|error| error.to_string())?;
  }
  Ok(())
}

#[tauri::command]
fn list_games(app: AppHandle) -> Result<Vec<Game>, String> { load_games(&app) }

#[tauri::command]
fn add_game(app: AppHandle, input: NewGame) -> Result<Game, String> {
  let title = required(input.title, "Le nom du jeu")?;
  let executable_path = required(input.executable_path, "Le chemin de lancement")?;
  if !Path::new(&executable_path).is_file() {
    return Err("Le fichier de lancement indiqué n'existe pas.".to_string());
  }
  let working_directory = input.working_directory.map(|value| value.trim().to_owned()).filter(|value| !value.is_empty());
  if let Some(directory) = &working_directory {
    if !Path::new(directory).is_dir() { return Err("Le dossier de travail indiqué n'existe pas.".to_string()); }
  }
  let admin_license_file = input.admin_license_file.map(|value| value.trim().to_owned()).filter(|value| !value.is_empty());
  if let Some(file) = &admin_license_file {
    if !valid_relative_path(file) { return Err("Le fichier de licence doit rester dans le dossier du jeu.".to_string()); }
  }
  let version = input.version.trim().to_owned();
  let game = Game {
    id: Uuid::new_v4(), title, executable_path, working_directory, admin_license_file,
    version: if version.is_empty() { "Non renseignée".to_owned() } else { version },
    installed_at: format!("{:?}", std::time::SystemTime::now()),
  };
  let mut games = load_games(&app)?;
  games.push(game.clone());
  save_games(&app, &games)?;
  Ok(game)
}

#[tauri::command]
fn admin_license_configured(app: AppHandle) -> Result<bool, String> {
  Ok(load_admin_license(&app)?.key.is_some_and(|key| !key.is_empty()))
}

#[tauri::command]
fn set_admin_license_key(app: AppHandle, key: String) -> Result<(), String> {
  let key = required(key, "La clé administrateur")?;
  save_admin_license(&app, &AdminLicense { key: Some(key) })
}

#[tauri::command]
fn clear_admin_license_key(app: AppHandle) -> Result<(), String> {
  save_admin_license(&app, &AdminLicense::default())
}

#[tauri::command]
fn remove_game(app: AppHandle, id: Uuid) -> Result<(), String> {
  let mut games = load_games(&app)?;
  let count_before = games.len();
  games.retain(|game| game.id != id);
  if games.len() == count_before { return Err("Jeu introuvable dans la bibliothèque.".to_string()); }
  save_games(&app, &games)
}

#[tauri::command]
fn launch_game(app: AppHandle, id: Uuid) -> Result<(), String> {
  let game = load_games(&app)?.into_iter().find(|game| game.id == id)
    .ok_or_else(|| "Jeu introuvable dans la bibliothèque.".to_string())?;
  let executable = Path::new(&game.executable_path);
  if !executable.is_file() { return Err("Le fichier de lancement n'existe plus.".to_string()); }
  write_admin_license(&app, &game)?;
  let mut command = Command::new(executable);
  if let Some(directory) = game.working_directory { command.current_dir(directory); }
  else if let Some(parent) = executable.parent() { command.current_dir(parent); }
  command.spawn().map_err(|error| format!("Impossible de lancer le jeu : {error}"))?;
  Ok(())
}

fn main() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![list_games, add_game, remove_game, launch_game, admin_license_configured, set_admin_license_key, clear_admin_license_key])
    .run(tauri::generate_context!())
    .expect("Impossible de démarrer NOVA Launcher");
}
