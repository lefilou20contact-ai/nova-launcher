//! Logique d'installation indépendante de Tauri (donc testable par `cargo test`).
//!
//! Rien ici ne lance de processus d'installation : seulement validation, téléchargement vérifié
//! et analyse de textes (sortie de dpkg, fichiers .desktop).

use sha2::{Digest, Sha256};
use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

/// Taille maximale acceptée pour un fichier d'installation (2 Gio).
pub const MAX_DOWNLOAD_BYTES: u64 = 2 * 1024 * 1024 * 1024;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Format {
    Deb,
    AppImage,
    Exe,
    Msi,
    Dmg,
}

impl Format {
    pub fn from_filename(name: &str) -> Option<Self> {
        let n = name.to_ascii_lowercase();
        if n.ends_with(".deb") {
            Some(Self::Deb)
        } else if n.ends_with(".appimage") {
            Some(Self::AppImage)
        } else if n.ends_with(".exe") {
            Some(Self::Exe)
        } else if n.ends_with(".msi") {
            Some(Self::Msi)
        } else if n.ends_with(".dmg") {
            Some(Self::Dmg)
        } else {
            None
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Deb => "deb",
            Self::AppImage => "appimage",
            Self::Exe => "exe",
            Self::Msi => "msi",
            Self::Dmg => "dmg",
        }
    }

    pub fn supported_on(self, os: &str) -> bool {
        match self {
            Self::Deb | Self::AppImage => os == "linux",
            Self::Exe | Self::Msi => os == "windows",
            Self::Dmg => os == "macos",
        }
    }
}

pub fn valid_app_id(id: &str) -> bool {
    let mut chars = id.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_lowercase() || c.is_ascii_digit())
        && id.len() <= 64
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

pub fn valid_package_name(name: &str) -> bool {
    let mut chars = name.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_lowercase() || c.is_ascii_digit())
        && name.len() >= 2
        && name.len() <= 100
        && chars
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '+' | '.' | '-'))
}

pub fn sanitize_filename(name: &str) -> Result<String, String> {
    let ok = !name.is_empty()
        && name.len() <= 200
        && !name.starts_with('.')
        && !name.contains("..")
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '+' | '-'));
    if ok {
        Ok(name.to_string())
    } else {
        Err("Nom de fichier refusé (caractères non autorisés).".into())
    }
}

/// L'URL doit être en HTTPS, sur github.com, et pointer vers une release du dépôt annoncé.
pub fn validate_asset_url(url: &str, repository: &str) -> Result<reqwest::Url, String> {
    let parsed =
        reqwest::Url::parse(url).map_err(|_| "URL de téléchargement invalide.".to_string())?;
    if parsed.scheme() != "https" || parsed.host_str() != Some("github.com") {
        return Err("Le téléchargement doit provenir de github.com en HTTPS.".into());
    }
    let expected = format!("/{}/releases/download/", repository).to_ascii_lowercase();
    if !parsed.path().to_ascii_lowercase().starts_with(&expected) {
        return Err("L’URL ne correspond pas à une release du dépôt déclaré.".into());
    }
    Ok(parsed)
}

/// Le dépôt doit figurer dans config/nova-sources.json (embarqué à la compilation).
pub fn allowed_repository(repository: &str, sources_json: &str) -> bool {
    let Ok(value) = serde_json::from_str::<serde_json::Value>(sources_json) else {
        return false;
    };
    let wanted = repository.to_ascii_lowercase();
    if let Some(sources) = value.get("sources").and_then(|s| s.as_array()) {
        return sources.iter().any(|s| {
            s.get("enabled").and_then(|e| e.as_bool()) != Some(false)
                && s.get("type").and_then(|t| t.as_str()) == Some("github-repo")
                && s.get("repository")
                    .and_then(|r| r.as_str())
                    .is_some_and(|r| r.to_ascii_lowercase() == wanted)
        });
    }
    value
        .get("repositories")
        .and_then(|r| r.as_array())
        .is_some_and(|list| {
            list.iter()
                .any(|r| r.as_str().is_some_and(|r| r.to_ascii_lowercase() == wanted))
        })
}

/// AppImage type 2 : en-tête ELF + marqueur « AI\x02 » aux octets 8 à 10.
pub fn looks_like_appimage(header: &[u8]) -> bool {
    header.len() >= 11
        && header[0..4] == [0x7f, b'E', b'L', b'F']
        && header[8..11] == [b'A', b'I', 0x02]
}

/// Valeur d'un champ de la sortie « Champ: valeur » de `dpkg-deb --field`.
pub fn control_field(output: &str, field: &str) -> Option<String> {
    let prefix = format!("{field}:");
    output
        .lines()
        .find_map(|l| l.strip_prefix(&prefix).map(|v| v.trim().to_string()))
        .filter(|v| !v.is_empty())
}

/// Exécutable principal d'un paquet d'après `dpkg -L` : un fichier directement dans /usr/bin (ou /usr/games).
pub fn first_executable(paths: &[String]) -> Option<String> {
    paths
        .iter()
        .find(|p| {
            ["/usr/bin/", "/usr/games/", "/usr/local/bin/"]
                .iter()
                .any(|dir| {
                    p.strip_prefix(dir)
                        .is_some_and(|rest| !rest.is_empty() && !rest.contains('/'))
                })
        })
        .cloned()
}

/// Commande d'un fichier .desktop (première ligne `Exec=` de la section [Desktop Entry]), sans codes %x.
pub fn desktop_exec(contents: &str) -> Option<String> {
    let mut in_entry = false;
    for line in contents.lines() {
        let line = line.trim();
        if line.starts_with('[') {
            in_entry = line == "[Desktop Entry]";
            continue;
        }
        if !in_entry {
            continue;
        }
        if let Some(exec) = line.strip_prefix("Exec=") {
            let exec = exec.trim();
            let cmd = if let Some(rest) = exec.strip_prefix('"') {
                rest.split('"').next().unwrap_or("")
            } else {
                exec.split_whitespace().next().unwrap_or("")
            };
            let safe = !cmd.is_empty()
                && !cmd.contains('%')
                && cmd
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | '.' | '_' | '+' | '-'));
            return if safe { Some(cmd.to_string()) } else { None };
        }
    }
    None
}

#[derive(Debug)]
pub struct Downloaded {
    pub bytes: u64,
    pub sha256: String,
}

fn part_path(dest: &Path) -> PathBuf {
    let mut p = dest.as_os_str().to_owned();
    p.push(".part");
    PathBuf::from(p)
}

/// Télécharge `url` vers `dest` (via un fichier .part), avec progression, annulation, limite de taille,
/// contrôle de taille attendue et de somme SHA-256 attendue. N'écrit `dest` que si tout est conforme.
pub fn download(
    url: &str,
    dest: &Path,
    expected_size: Option<u64>,
    expected_sha256: Option<&str>,
    cancelled: &dyn Fn() -> bool,
    on_progress: &mut dyn FnMut(u64, u64),
) -> Result<Downloaded, String> {
    let client = reqwest::blocking::Client::builder()
        .user_agent(concat!("NOVA-Launcher/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(3600))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 6 {
                attempt.error("trop de redirections")
            } else if attempt.url().scheme() != "https" {
                attempt.error("redirection non HTTPS refusée")
            } else {
                attempt.follow()
            }
        }))
        .build()
        .map_err(|e| e.to_string())?;

    let mut response = client
        .get(url)
        .send()
        .map_err(|e| format!("Téléchargement impossible : {e}"))?
        .error_for_status()
        .map_err(|e| format!("Le serveur a refusé le téléchargement : {e}"))?;

    let total = response.content_length().or(expected_size).unwrap_or(0);
    if total > MAX_DOWNLOAD_BYTES {
        return Err("Fichier supérieur à 2 Gio refusé.".into());
    }

    let part = part_path(dest);
    let result = (|| -> Result<Downloaded, String> {
        let mut file = fs::File::create(&part).map_err(|e| format!("Écriture impossible : {e}"))?;
        let mut hasher = Sha256::new();
        let mut buf = vec![0u8; 64 * 1024];
        let mut received: u64 = 0;
        let mut last_emit = Instant::now();

        loop {
            if cancelled() {
                return Err("Installation annulée par l’utilisateur.".into());
            }
            let n = response
                .read(&mut buf)
                .map_err(|e| format!("Connexion interrompue : {e}"))?;
            if n == 0 {
                break;
            }
            received += n as u64;
            if received > MAX_DOWNLOAD_BYTES {
                return Err("Fichier supérieur à 2 Gio refusé.".into());
            }
            hasher.update(&buf[..n]);
            file.write_all(&buf[..n])
                .map_err(|e| format!("Écriture impossible : {e}"))?;
            if last_emit.elapsed() >= Duration::from_millis(150) {
                on_progress(received, total);
                last_emit = Instant::now();
            }
        }
        file.flush().map_err(|e| e.to_string())?;
        on_progress(received, total.max(received));

        if let Some(expected) = expected_size.filter(|n| *n > 0) {
            if received != expected {
                return Err(format!(
                    "Téléchargement incomplet ou différent de la release ({received} octets reçus, {expected} attendus)."
                ));
            }
        }
        let actual = format!("{:x}", hasher.finalize());
        if let Some(expected) = expected_sha256 {
            if !actual.eq_ignore_ascii_case(expected) {
                return Err("Échec de la vérification SHA-256 : le fichier ne correspond pas à celui publié.".into());
            }
        }
        Ok(Downloaded {
            bytes: received,
            sha256: actual,
        })
    })();

    match result {
        Ok(done) => {
            fs::rename(&part, dest).map_err(|e| format!("Finalisation impossible : {e}"))?;
            Ok(done)
        }
        Err(e) => {
            let _ = fs::remove_file(&part);
            Err(e)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    fn serve(body: Vec<u8>, status: &'static str) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            if let Some(Ok(mut s)) = listener.incoming().next() {
                let mut buf = [0u8; 2048];
                let _ = s.read(&mut buf);
                let head = format!(
                    "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                let _ = s.write_all(head.as_bytes());
                let _ = s.write_all(&body);
            }
        });
        format!("http://127.0.0.1:{port}/file.bin")
    }

    fn tmp() -> PathBuf {
        let d = std::env::temp_dir().join(format!("nova-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn formats() {
        assert_eq!(
            Format::from_filename("Plume_0.3.3_amd64.deb"),
            Some(Format::Deb)
        );
        assert_eq!(
            Format::from_filename("Plume_0.3.3_amd64.AppImage"),
            Some(Format::AppImage)
        );
        assert_eq!(Format::from_filename("Plume_0.3.3_amd64.deb.sig"), None);
        assert!(Format::Deb.supported_on("linux") && !Format::Deb.supported_on("windows"));
        assert!(Format::Dmg.supported_on("macos") && !Format::Dmg.supported_on("linux"));
    }

    #[test]
    fn names_and_ids() {
        assert!(
            valid_app_id("plume-launcher")
                && !valid_app_id("Plume")
                && !valid_app_id("-x")
                && !valid_app_id("")
        );
        assert!(
            valid_package_name("plume-launcher")
                && !valid_package_name("a b")
                && !valid_package_name("x")
        );
        assert!(sanitize_filename("Plume_0.3.3_amd64.deb").is_ok());
        for bad in ["../x.deb", "a/b.deb", ".hidden", "", "a b.deb", "a;rm.deb"] {
            assert!(sanitize_filename(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn url_validation() {
        let repo = "lefilou20contact-ai/plume-launcher";
        let ok = "https://github.com/lefilou20contact-ai/plume-launcher/releases/download/v0.3.3/Plume_0.3.3_amd64.deb";
        assert!(validate_asset_url(ok, repo).is_ok());
        assert!(validate_asset_url(&ok.replace("https", "http"), repo).is_err());
        assert!(
            validate_asset_url("https://evil.example/x/releases/download/v1/a.deb", repo).is_err()
        );
        assert!(validate_asset_url(
            "https://github.com/autre/depot/releases/download/v1/a.deb",
            repo
        )
        .is_err());
        assert!(validate_asset_url(
            "https://github.com/lefilou20contact-ai/plume-launcher/raw/main/a.deb",
            repo
        )
        .is_err());
    }

    #[test]
    fn sources_allow_list() {
        let json = r#"{"sources":[{"type":"github-repo","repository":"Org/App","enabled":true},
                       {"type":"github-repo","repository":"org/off","enabled":false},
                       {"type":"autre","repository":"org/x"}]}"#;
        assert!(allowed_repository("org/app", json));
        assert!(!allowed_repository("org/off", json));
        assert!(!allowed_repository("org/x", json));
        assert!(!allowed_repository("org/app", "pas du json"));
        assert!(allowed_repository("a/b", r#"{"repositories":["A/B"]}"#));
    }

    #[test]
    fn bundled_config_is_valid_and_lists_plume() {
        let json = include_str!("../../config/nova-sources.json");
        assert!(allowed_repository(
            "lefilou20contact-ai/plume-launcher",
            json
        ));
    }

    #[test]
    fn appimage_magic() {
        let mut ok = vec![0x7f, b'E', b'L', b'F', 2, 1, 1, 0, b'A', b'I', 2, 0];
        assert!(looks_like_appimage(&ok));
        ok[10] = 1;
        assert!(!looks_like_appimage(&ok));
        assert!(!looks_like_appimage(b"<html>erreur</html>"));
        assert!(!looks_like_appimage(&[]));
    }

    #[test]
    fn dpkg_and_desktop_parsing() {
        assert_eq!(
            control_field("Package: plume\nVersion: 0.3.3\n", "Version").as_deref(),
            Some("0.3.3")
        );
        assert_eq!(control_field("Package: plume\n", "Version"), None);
        let list: Vec<String> = [
            "/usr",
            "/usr/bin",
            "/usr/bin/plume-launcher",
            "/usr/share/applications/p.desktop",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        assert_eq!(
            first_executable(&list).as_deref(),
            Some("/usr/bin/plume-launcher")
        );
        assert_eq!(first_executable(&list[..2]), None);
        let d = "[Desktop Entry]\nName=P\nExec=plume-launcher %U\n[Desktop Action x]\nExec=autre\n";
        assert_eq!(desktop_exec(d).as_deref(), Some("plume-launcher"));
        assert_eq!(
            desktop_exec("[Desktop Entry]\nExec=sh -c 'x'\n").as_deref(),
            Some("sh")
        );
        assert_eq!(desktop_exec("[Desktop Entry]\nExec=$(evil)\n"), None);
    }

    #[test]
    fn download_ok_with_hash_and_progress() {
        let body = vec![7u8; 200_000];
        let hash = format!("{:x}", Sha256::digest(&body));
        let url = serve(body, "200 OK");
        let dir = tmp();
        let dest = dir.join("f.bin");
        let mut last = 0;
        let r = download(
            &url,
            &dest,
            Some(200_000),
            Some(&hash),
            &|| false,
            &mut |got, _| last = got,
        )
        .unwrap();
        assert_eq!(r.bytes, 200_000);
        assert_eq!(r.sha256, hash);
        assert_eq!(last, 200_000);
        assert!(dest.is_file() && !part_path(&dest).exists());
    }

    #[test]
    fn download_rejects_bad_hash_size_status_and_cancel() {
        let dir = tmp();
        let dest = dir.join("f.bin");
        let url = serve(vec![1u8; 1000], "200 OK");
        let e = download(
            &url,
            &dest,
            None,
            Some(&"0".repeat(64)),
            &|| false,
            &mut |_, _| {},
        )
        .unwrap_err();
        assert!(e.contains("SHA-256"));
        assert!(!dest.exists() && !part_path(&dest).exists());

        let url = serve(vec![1u8; 1000], "200 OK");
        let e = download(&url, &dest, Some(999), None, &|| false, &mut |_, _| {}).unwrap_err();
        assert!(e.contains("incomplet"));
        assert!(!dest.exists());

        let url = serve(vec![], "404 Not Found");
        assert!(download(&url, &dest, None, None, &|| false, &mut |_, _| {}).is_err());

        let url = serve(vec![1u8; 1000], "200 OK");
        let e = download(&url, &dest, None, None, &|| true, &mut |_, _| {}).unwrap_err();
        assert!(e.contains("annulée"));
        assert!(!dest.exists() && !part_path(&dest).exists());
    }
}
