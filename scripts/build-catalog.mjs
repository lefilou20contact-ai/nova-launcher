// Génère website/catalog.json à partir de config/nova-sources.json, avec le MÊME code que l'application
// (src/lib/catalog/*). Les jeux ZIP déjà présents (clé "games") sont conservés tels quels.
//   node scripts/build-catalog.mjs            (variable GITHUB_TOKEN recommandée : limite de débit bien plus haute)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { mergeApps, parseSourcesConfig } from '../src/lib/catalog/core.ts';
import { scanSource } from '../src/lib/catalog/github.ts';

const root = new URL('../', import.meta.url);
const config = parseSourcesConfig(JSON.parse(readFileSync(new URL('config/nova-sources.json', root), 'utf8')));
const outUrl = new URL('website/catalog.json', root);
const previous = existsSync(outUrl) ? JSON.parse(readFileSync(outUrl, 'utf8')) : {};

for (const w of config.warnings) console.warn(`⚠ ${w}`);

const scanned = await Promise.all(config.sources.map((s) => scanSource(s, { token: process.env.GITHUB_TOKEN })));
let failed = 0;
const apps = [];
for (const app of scanned) {
  if (app.status === 'ready' || app.status === 'no-release') {
    console.log(`✔ ${app.repository} → ${app.status}${app.releases[0] ? ` (${app.releases[0].tag})` : ''}`);
    if (app.visibility === 'library') apps.push(app);
  } else if (app.status === 'disabled') {
    console.log(`– ${app.repository} désactivé par son manifeste`);
  } else {
    failed++;
    console.error(`✘ ${app.repository} → ${app.status}: ${app.message}`);
  }
}
if (failed > 0) {
  console.error(`\n${failed} source(s) en échec : catalog.json NON modifié (le catalogue publié précédent reste en ligne).`);
  process.exit(1);
}

const merged = mergeApps(apps);
merged.duplicates.forEach((d) => console.warn(`⚠ doublon ignoré : ${d}`));

const catalog = {
  schemaVersion: 2,
  generatedAt: new Date().toISOString(),
  games: Array.isArray(previous.games) ? previous.games : [],
  apps: merged.apps
};
writeFileSync(outUrl, JSON.stringify(catalog, null, 2) + '\n');
console.log(`\nwebsite/catalog.json écrit : ${catalog.apps.length} application(s), ${catalog.games.length} jeu(x) ZIP.`);
