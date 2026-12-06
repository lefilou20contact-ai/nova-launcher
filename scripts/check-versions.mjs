#!/usr/bin/env node
// Vérifie la cohérence des versions du projet NOVA Launcher.
//
// Sources contrôlées :
//   - package.json
//   - package-lock.json (racine + paquet "")
//   - src-tauri/Cargo.toml
//   - src-tauri/Cargo.lock (entrée du paquet de l'application)
//   - src-tauri/tauri.conf.json
// Contrôle aussi que la crate `tauri` et les paquets npm @tauri-apps/api et
// @tauri-apps/cli partagent le même couple majeur.mineur (le CLI Tauri refuse
// sinon de compiler).
//
// Usage :
//   node scripts/check-versions.mjs              # cohérence interne
//   node scripts/check-versions.mjs --tag v1.2.3 # + égalité avec le tag Git
//
// Aucune dépendance. Code de sortie 1 en cas d'écart.

import { readFileSync, appendFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');
const readJson = (p) => JSON.parse(read(p));

const SEMVER = /^\d+\.\d+\.\d+$/;
const errors = [];
const rows = [];

function record(source, value) {
  rows.push([source, value ?? '(introuvable)']);
  if (value == null) errors.push(`${source} : version introuvable.`);
}

// --- Cargo.toml : section [package] uniquement ------------------------------
function cargoPackage(toml) {
  const m = toml.match(/^\[package\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m);
  if (!m) return {};
  const body = m[1];
  return {
    name: body.match(/^\s*name\s*=\s*"([^"]+)"/m)?.[1],
    version: body.match(/^\s*version\s*=\s*"([^"]+)"/m)?.[1],
  };
}

// --- Cargo.lock : version d'un paquet donné ---------------------------------
function lockVersion(lock, name) {
  const re = new RegExp(
    `^\\[\\[package\\]\\]\\s*\\nname = "${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s*\\nversion = "([^"]+)"`,
    'm',
  );
  return lock.match(re)?.[1];
}

const pkg = readJson('package.json');
const pkgLock = readJson('package-lock.json');
const tauriConf = readJson('src-tauri/tauri.conf.json');
const cargo = cargoPackage(read('src-tauri/Cargo.toml'));
const cargoLock = read('src-tauri/Cargo.lock');

record('package.json', pkg.version);
record('package-lock.json (racine)', pkgLock.version);
record('package-lock.json (paquet "")', pkgLock.packages?.['']?.version);
record('src-tauri/Cargo.toml', cargo.version);
record(
  `src-tauri/Cargo.lock (${cargo.name ?? '?'})`,
  cargo.name ? lockVersion(cargoLock, cargo.name) : undefined,
);
record('src-tauri/tauri.conf.json', tauriConf.version);

const values = rows.map(([, v]) => v).filter((v) => v !== '(introuvable)');
const reference = pkg.version;

if (reference && !SEMVER.test(reference)) {
  errors.push(
    `La version "${reference}" doit être au format X.Y.Z (sans suffixe) : ` +
      `le format MSI de Windows n'accepte pas les pré-versions alphabétiques.`,
  );
}
for (const [source, value] of rows) {
  if (value !== '(introuvable)' && value !== reference) {
    errors.push(`${source} vaut ${value} mais package.json vaut ${reference}.`);
  }
}
if (new Set(values).size > 1 && errors.length === 0) {
  errors.push('Les versions diffèrent entre les fichiers.');
}

// --- Tag Git optionnel ---------------------------------------------------------
const tagIdx = process.argv.indexOf('--tag');
if (tagIdx !== -1) {
  const tag = process.argv[tagIdx + 1] ?? '';
  const tagVersion = tag.replace(/^v/, '');
  rows.push(['tag Git', tag || '(vide)']);
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) {
    errors.push(`Le tag "${tag}" est invalide : utiliser vX.Y.Z (exemple : v0.2.1).`);
  } else if (tagVersion !== reference) {
    errors.push(
      `Le tag ${tag} ne correspond pas à la version du projet (${reference}). ` +
        `Mettre à jour package.json, package-lock.json, Cargo.toml, Cargo.lock ` +
        `et tauri.conf.json avant de créer le tag.`,
    );
  }
}

// --- Cohérence des versions Tauri (crate Rust / paquets npm) --------------------
const majorMinor = (v) => v?.split('.').slice(0, 2).join('.');
const tauriCrate = lockVersion(cargoLock, 'tauri');
const npmApi = pkgLock.packages?.['node_modules/@tauri-apps/api']?.version;
const npmCli = pkgLock.packages?.['node_modules/@tauri-apps/cli']?.version;
const tauriRows = [
  ['crate tauri (Cargo.lock)', tauriCrate],
  ['@tauri-apps/api (package-lock.json)', npmApi],
  ['@tauri-apps/cli (package-lock.json)', npmCli],
];
for (const [source, value] of tauriRows) {
  if (!value) errors.push(`${source} : version introuvable.`);
}
if (tauriCrate && npmApi && majorMinor(tauriCrate) !== majorMinor(npmApi)) {
  errors.push(
    `Crate tauri ${tauriCrate} et @tauri-apps/api ${npmApi} n'ont pas le même ` +
      `majeur.mineur : le CLI Tauri refusera de compiler.`,
  );
}
if (tauriCrate && npmCli && majorMinor(tauriCrate) !== majorMinor(npmCli)) {
  errors.push(
    `Crate tauri ${tauriCrate} et @tauri-apps/cli ${npmCli} n'ont pas le même ` +
      `majeur.mineur.`,
  );
}

// --- Rapport ------------------------------------------------------------------------
const table = (title, data) =>
  [`### ${title}`, '', '| Source | Version |', '|---|---|', ...data.map(([s, v]) => `| ${s} | \`${v ?? '?'}\` |`), ''].join('\n');

console.log('Versions du projet :');
for (const [s, v] of [...rows, ...tauriRows]) console.log(`  ${s.padEnd(40)} ${v ?? '?'}`);

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      '## Cohérence des versions',
      '',
      errors.length ? '❌ Écarts détectés.' : '✅ Toutes les versions sont cohérentes.',
      '',
      table('Version applicative', rows),
      table('Versions Tauri', tauriRows),
      ...(errors.length ? ['### Erreurs', '', ...errors.map((e) => `- ${e}`), ''] : []),
    ].join('\n') + '\n',
  );
}

if (errors.length) {
  console.error('');
  for (const e of errors) {
    console.error(`::error title=Versions incohérentes::${e}`);
    console.error(`✖ ${e}`);
  }
  process.exit(1);
}
console.log('\n✔ Versions cohérentes.');
