import fs from 'node:fs';

const tag = process.argv[2] || '';
const match = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(tag);

if (!match) {
  console.error(`Tag invalide : ${tag}. Format attendu : v1.2.3`);
  process.exit(1);
}

const version = `${match[1]}.${match[2]}.${match[3]}`;

function readJson(path) {
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

function writeJson(path, value) {
  fs.writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

const packageJson = readJson('package.json');
packageJson.version = version;
writeJson('package.json', packageJson);

const packageLock = readJson('package-lock.json');
packageLock.version = version;
if (packageLock.packages?.['']) packageLock.packages[''].version = version;
writeJson('package-lock.json', packageLock);

const tauriConfig = readJson('src-tauri/tauri.conf.json');
tauriConfig.version = version;
writeJson('src-tauri/tauri.conf.json', tauriConfig);

const cargoToml = fs.readFileSync('src-tauri/Cargo.toml', 'utf8');
const updatedCargoToml = cargoToml.replace(
  /(\[package\][\s\S]*?\nversion\s*=\s*")[^"]+(")/,
  `$1${version}$2`
);
if (updatedCargoToml === cargoToml) {
  throw new Error('Impossible de mettre à jour la version de Cargo.toml.');
}
fs.writeFileSync('src-tauri/Cargo.toml', updatedCargoToml);

const cargoLockPath = 'src-tauri/Cargo.lock';
const cargoLock = fs.readFileSync(cargoLockPath, 'utf8');
const updatedCargoLock = cargoLock.replace(
  /(name = "nova-launcher"\nversion = ")[^"]+(")/,
  `$1${version}$2`
);
if (updatedCargoLock === cargoLock) {
  throw new Error('Entrée nova-launcher introuvable dans Cargo.lock.');
}
fs.writeFileSync(cargoLockPath, updatedCargoLock);

console.log(`Version du projet réglée sur ${version}.`);
