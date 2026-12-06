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

function entry(file) {
  const sigPath = join(dir, `${file}.sig`);
  if (!existsSync(join(dir, file)) || !existsSync(sigPath)) {
    throw new Error(`Fichier ou signature manquant : ${file}(.sig)`);
  }
  return { signature: readFileSync(sigPath, 'utf8').trim(), url: url(file) };
}

const platforms = {};
try {
  const nsis = entry(`${prefix}windows-x64-setup.exe`);
  const msi = entry(`${prefix}windows-x64.msi`);
  platforms['windows-x86_64'] = nsis;
  platforms['windows-x86_64-nsis'] = nsis;
  platforms['windows-x86_64-msi'] = msi;
  platforms['darwin-aarch64'] = entry(`${prefix}macos-arm64.app.tar.gz`);
  platforms['darwin-x86_64'] = entry(`${prefix}macos-x64.app.tar.gz`);
} catch (e) {
  console.error(`::error title=latest.json incomplet::${e.message}`);
  process.exit(1);
}

const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString(),
  platforms,
};

writeFileSync(out, JSON.stringify(manifest, null, 2) + '\n');
console.log(`latest.json écrit : ${out} (${Object.keys(platforms).length} plateformes, v${version})`);
