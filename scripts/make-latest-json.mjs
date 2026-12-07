#!/usr/bin/env node
// Génère latest.json, le manifeste statique du système de mise à jour Tauri.
//
// Usage :
//   node scripts/make-latest-json.mjs --dir <assets> --tag v1.2.3 \
//        --repo <owner/nom> --out <latest.json> [--notes "texte"]
//
// <assets> contient les fichiers normalisés par collect-artifacts.sh
// (installateurs + .sig). La signature est le CONTENU du fichier .sig.
//
// Plateformes générées (Linux est volontairement absent : l'updater Tauri 2 ne
// sait pas mettre à jour un .deb, seulement un AppImage, qui est exclu ici) :
//   windows-x86_64-nsis / windows-x86_64-msi / windows-x86_64 (= NSIS)
//   darwin-aarch64 / darwin-x86_64   (archive .app.tar.gz)

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function arg(name, required = true) {
  const i = process.argv.indexOf(`--${name}`);
  const v = i === -1 ? undefined : process.argv[i + 1];
  if (required && !v) {
    console.error(`::error::Argument manquant : --${name}`);
    process.exit(2);
  }
  return v;
}

const dir = arg('dir');
const tag = arg('tag');
const repo = arg('repo');
const out = arg('out');
const notes = arg('notes', false) ?? `NOVA Launcher ${tag}`;

if (!/^v\d+\.\d+\.\d+$/.test(tag)) {
  console.error(`::error::Tag invalide : ${tag}`);
  process.exit(2);
}
const version = tag.slice(1);
const prefix = `nova-launcher_${version}_`;
const url = (file) => `https://github.com/${repo}/releases/download/${tag}/${file}`;

function signedEntry(file) {
  const sigPath = join(dir, `${file}.sig`);
  if (!existsSync(join(dir, file)) || !existsSync(sigPath)) {
    return null;
  }
  return { signature: readFileSync(sigPath, 'utf8').trim(), url: url(file) };
}

const platforms = {};
const signedFiles = [
  ['windows-x86_64', `${prefix}windows-x64-setup.exe`],
  ['windows-x86_64-nsis', `${prefix}windows-x64-setup.exe`],
  ['windows-x86_64-msi', `${prefix}windows-x64.msi`],
  ['darwin-aarch64', `${prefix}macos-arm64.app.tar.gz`],
  ['darwin-x86_64', `${prefix}macos-x64.app.tar.gz`],
];

for (const [platform, file] of signedFiles) {
  const signed = signedEntry(file);
  if (signed) platforms[platform] = signed;
}

const debFile = `${prefix}linux-amd64.deb`;
const debPath = join(dir, debFile);
if (!existsSync(debPath)) {
  console.error(`::error::Paquet Linux manquant : ${debFile}`);
  process.exit(1);
}

// Le bloc `platforms` sert au format updater Tauri sur Windows/macOS.
// `deb_url` et `release_url` sont également consommés par le panneau
// de mise à jour intégré à NOVA pour sa distribution Linux en .deb.
const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  deb_url: url(debFile),
  release_url: `https://github.com/${repo}/releases/tag/${tag}`,
  platforms,
};

writeFileSync(out, JSON.stringify(manifest, null, 2) + '\n');
console.log(`latest.json écrit : ${out} (${Object.keys(platforms).length} plateformes, v${version})`);
