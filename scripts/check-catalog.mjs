// Vérifie la cohérence config/nova-sources.json ⇄ website/catalog.json.
//   node scripts/check-catalog.mjs            → structure et cohérence (hors ligne)
//   node scripts/check-catalog.mjs --strict   → exige en plus que chaque source activée apparaisse dans catalog.json
import { readFileSync } from 'node:fs';
import { parseSourcesConfig, sanitizeApp } from '../src/lib/catalog/core.ts';

const root = new URL('../', import.meta.url);
const strict = process.argv.includes('--strict');
const problems = [];
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));

const config = parseSourcesConfig(read('config/nova-sources.json'));
problems.push(...config.warnings.map((w) => `config: ${w}`));
if (config.sources.length === 0) problems.push('config: aucune source active.');
if (!config.snapshotUrl) problems.push('config: snapshotUrl manquant.');
if (!config.sources.some((s) => s.repository === 'lefilou20contact-ai/plume-launcher')) problems.push('config: Plume Launcher absent.');

const cat = read('website/catalog.json');
if (cat.schemaVersion !== 2) problems.push('catalog.json: schemaVersion doit valoir 2.');
if (!Array.isArray(cat.games)) problems.push('catalog.json: "games" doit être un tableau (lu par la commande fetch_catalog).');
if (!Array.isArray(cat.apps)) problems.push('catalog.json: "apps" doit être un tableau.');

const ids = new Set();
for (const raw of Array.isArray(cat.apps) ? cat.apps : []) {
  const app = sanitizeApp(raw, 'snapshot');
  if (!app) { problems.push(`catalog.json: entrée invalide (${raw?.id ?? '?'}).`); continue; }
  if (ids.has(app.id)) problems.push(`catalog.json: doublon ${app.id}.`);
  ids.add(app.id);
  const src = config.sources.find((s) => s.id === app.sourceId);
  if (!src) problems.push(`catalog.json: ${app.id} ne correspond à aucune source activée.`);
  else if (src.repository.toLowerCase() !== app.repository.toLowerCase()) problems.push(`catalog.json: ${app.id} pointe vers ${app.repository}, la config déclare ${src.repository}.`);
}
if (strict) {
  for (const s of config.sources) {
    if (!cat.apps.some((a) => a.sourceId === s.id)) problems.push(`catalog.json: la source ${s.repository} est absente du catalogue publié.`);
  }
}

if (problems.length) {
  console.error(problems.map((p) => `✘ ${p}`).join('\n'));
  process.exit(1);
}
console.log(`✔ Catalogue cohérent : ${config.sources.length} source(s), ${cat.apps.length} application(s) publiée(s)${strict ? ' (mode strict)' : ''}.`);
