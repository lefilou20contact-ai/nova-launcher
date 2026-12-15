// Tests du catalogue (Node >= 22, aucun framework) :  node --test scripts/catalog.test.mjs
// Variable NOVA_LIVE=1 : ajoute un test réseau réel contre les sources de config/nova-sources.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  compareVersions, filterApps, formatFromName, listCategories, mergeApps, normalizeInstalledVersion,
  parseSourcesConfig, selectAssets, updateAvailable, validateManifest, wildcardMatches
} from '../src/lib/catalog/core.ts';
import { scanSource } from '../src/lib/catalog/github.ts';

const asset = (name) => ({ name, url: `https://github.com/o/r/releases/download/v1/${name}`, size: 1, format: formatFromName(name) });
const plume = {
  schemaVersion: 1, nova: { enabled: true, visibility: 'library', kind: 'application' }, id: 'plume-launcher', name: 'Plume Launcher',
  description: 'x', repository: 'o/plume-launcher',
  platforms: { linux: { architecture: 'x86_64', preferredAsset: 'Plume_*_amd64.deb', fallbackAsset: 'Plume_*_amd64.AppImage', installMode: 'external_download' } }
};
const assets = ['Plume_0.3.3_amd64.deb', 'Plume_0.3.3_amd64.AppImage', 'Plume_0.3.3_x64-setup.exe'].map(asset);
const linux = (o = {}) => ({ os: 'linux', arch: 'x86_64', canInstallDeb: true, canRunAppImage: true, native: true, ...o });
const mk = (id, extra = {}) => ({ id, sourceId: id, repository: `o/${id}`, name: id, description: '', kind: 'application', category: 'Jeux', tags: [], publisher: 'o', publisherFromOwner: true, visibility: 'library', platforms: {}, releases: [], status: 'ready', origin: 'live', fetchedAt: '', ...extra });

test('sources : format v2, ancien format, doublons et types inconnus', () => {
  const c = parseSourcesConfig({ sources: [
    { id: 'a', type: 'github-repo', repository: 'o/a', enabled: true },
    { id: 'a2', type: 'github-repo', repository: 'O/A', enabled: true },
    { type: 'ftp', repository: 'o/b', enabled: true },
    { type: 'github-repo', repository: 'pas valide', enabled: true },
    { type: 'github-repo', repository: 'o/off', enabled: false }
  ] });
  assert.deepEqual(c.sources.map((s) => s.repository), ['o/a']);
  assert.equal(c.warnings.length, 3);
  assert.deepEqual(parseSourcesConfig({ repositories: ['o/x', 'o/x'] }).sources.length, 1);
  assert.equal(parseSourcesConfig(null).sources.length, 0);
});

test('config réelle : Plume actif, Astra Echos absent', () => {
  const raw = readFileSync(new URL('../config/nova-sources.json', import.meta.url), 'utf8');
  assert.ok(!/astra/i.test(raw));
  const c = parseSourcesConfig(JSON.parse(raw));
  assert.deepEqual(c.warnings, []);
  assert.ok(c.sources.some((s) => s.repository === 'lefilou20contact-ai/plume-launcher'));
});

test('manifeste : accepte Plume, refuse dépôt différent / schéma / motif dangereux', () => {
  assert.equal(validateManifest(plume, 'o/plume-launcher').id, 'plume-launcher');
  assert.throws(() => validateManifest(plume, 'o/autre'));
  assert.throws(() => validateManifest({ ...plume, schemaVersion: 2 }, 'o/plume-launcher'));
  assert.throws(() => validateManifest({ ...plume, platforms: { linux: { preferredAsset: '../x' } } }, 'o/plume-launcher'));
  assert.throws(() => validateManifest({ ...plume, iconUrl: 'http://x/y.png' }, 'o/plume-launcher'));
});

test('assets : Linux .deb prioritaire, AppImage en secours', () => {
  const app = { platforms: validateManifest(plume, 'o/plume-launcher').platforms };
  assert.equal(selectAssets(app, assets, linux()).recommended.name, 'Plume_0.3.3_amd64.deb');
  const noDeb = selectAssets(app, assets, linux({ canInstallDeb: false }));
  assert.equal(noDeb.recommended.name, 'Plume_0.3.3_amd64.AppImage');
  assert.equal(noDeb.alternatives[0].name, 'Plume_0.3.3_amd64.deb');
  const none = selectAssets(app, assets, linux({ canInstallDeb: false, canRunAppImage: false }));
  assert.equal(none.compatible, true);
  assert.equal(none.installable, false);
});

test('assets : Windows/macOS/ARM non déclarés = incompatible, avec raison', () => {
  const app = { platforms: validateManifest(plume, 'o/plume-launcher').platforms };
  assert.equal(selectAssets(app, assets, linux({ os: 'windows' })).compatible, false);
  assert.equal(selectAssets(app, assets, linux({ os: 'macos' })).compatible, false);
  assert.match(selectAssets(app, assets, linux({ arch: 'aarch64' })).reason, /aarch64/);
  assert.equal(selectAssets(app, [asset('Plume_0.3.3_amd64.deb.sig')], linux()).compatible, false);
});

test('motifs et versions', () => {
  assert.ok(wildcardMatches('Plume_*_amd64.deb', 'Plume_0.3.3_amd64.deb'));
  assert.ok(!wildcardMatches('Plume_*_amd64.deb', 'Plume_0.3.3_amd64.deb.sig'));
  assert.equal(compareVersions('v0.3.3', '0.3.10'), -1);
  assert.equal(compareVersions('1.0.0', '1.0.0-beta'), 1);
  assert.equal(compareVersions('1.0', '1.0.0'), 0);
  assert.equal(normalizeInstalledVersion('1:0.3.3-1'), '0.3.3');
  assert.equal(normalizeInstalledVersion('0.3.3'), '0.3.3');
  assert.equal(updateAvailable('0.3.2', 'v0.3.3'), true);
  assert.equal(updateAvailable('0.3.3-1', 'v0.3.3'), false);
  assert.equal(updateAvailable('0.3.3', null), false);
});

test('doublons : même id ou même dépôt', () => {
  const r = mergeApps([mk('a'), mk('a', { repository: 'o/autre' }), mk('b', { repository: 'O/A' }), mk('c')]);
  assert.deepEqual(r.apps.map((a) => a.id), ['a', 'c']);
  assert.equal(r.duplicates.length, 2);
});

test('recherche insensible aux accents + catégories + vues', () => {
  const apps = [mk('plume', { name: 'Plume Launcher', description: 'Gère des instances Minecraft', tags: ['minecraft'] }), mk('outil', { name: 'Outil', category: 'Applications' })];
  const facts = (a) => ({ compatible: a.id === 'plume', installed: false, update: false });
  assert.equal(filterApps(apps, { query: 'GERE minecraft', category: '', view: 'all' }, facts).length, 1);
  assert.equal(filterApps(apps, { query: '', category: 'Applications', view: 'all' }, facts)[0].id, 'outil');
  assert.equal(filterApps(apps, { query: '', category: '', view: 'compatible' }, facts).length, 1);
  assert.equal(filterApps(apps, { query: '', category: '', view: 'installed' }, facts).length, 0);
  assert.deepEqual(listCategories(apps).map((c) => c.name), ['Applications', 'Jeux']);
});

// --- scanSource avec un faux fetch ------------------------------------------
const source = { id: 'plume-launcher', type: 'github-repo', repository: 'o/plume-launcher', enabled: true, category: 'Jeux' };
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const fake = (routes) => async (url) => { for (const [k, v] of Object.entries(routes)) if (url.includes(k)) return typeof v === 'function' ? v() : v; throw new TypeError('fetch failed'); };

test('scan : succès, filtre .sig/latest.json, digest sha256, préversions', async () => {
  const sha = 'a'.repeat(64);
  const app = await scanSource(source, { fetch: fake({
    'nova-app.json': () => json(plume),
    '/releases': () => json([
      { tag_name: 'v0.4.0-beta', prerelease: true, html_url: 'https://github.com/o/r/releases/tag/v0.4.0-beta', assets: [] },
      { tag_name: 'v0.3.3', html_url: 'https://github.com/o/r/releases/tag/v0.3.3', assets: [
        { name: 'Plume_0.3.3_amd64.deb', browser_download_url: 'https://github.com/x/Plume_0.3.3_amd64.deb', size: 5, digest: `sha256:${sha}` },
        { name: 'Plume_0.3.3_amd64.deb.sig', browser_download_url: 'https://github.com/x/a.sig', size: 1 },
        { name: 'latest.json', browser_download_url: 'https://github.com/x/latest.json', size: 1 },
        { name: 'evil.deb', browser_download_url: 'http://github.com/x/evil.deb', size: 1 }
      ] },
      { tag_name: 'v0.3.2', draft: true, assets: [] }
    ])
  }) });
  assert.equal(app.status, 'ready');
  assert.equal(app.category, 'Jeux');
  assert.equal(app.publisher, 'o');
  assert.equal(app.publisherFromOwner, true);
  assert.equal(app.releases.length, 2);
  assert.deepEqual(app.releases[1].assets.map((a) => a.name), ['Plume_0.3.3_amd64.deb']);
  assert.equal(app.releases[1].assets[0].sha256, sha);
});

test('scan : erreurs réseau, 404, limite de débit, manifeste invalide, aucune release', async () => {
  assert.equal((await scanSource(source, { fetch: fake({}) })).status, 'error');
  assert.equal((await scanSource(source, { fetch: fake({ 'nova-app.json': () => new Response('', { status: 404 }) }) })).status, 'invalid');
  const rate = await scanSource(source, { fetch: fake({ 'nova-app.json': () => json(plume), '/releases': () => new Response('{}', { status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1900000000' } }) }) });
  assert.equal(rate.status, 'error');
  assert.match(rate.message, /Limite de requêtes/);
  assert.equal(rate.name, 'Plume Launcher'); // les infos du manifeste sont conservées
  assert.equal((await scanSource(source, { fetch: fake({ 'nova-app.json': () => json({ ...plume, repository: 'o/autre' }) }) })).status, 'invalid');
  assert.equal((await scanSource(source, { fetch: fake({ 'nova-app.json': () => json(plume), '/releases': () => json([]) }) })).status, 'no-release');
  assert.equal((await scanSource(source, { fetch: fake({ 'nova-app.json': () => json({ ...plume, nova: { ...plume.nova, enabled: false } }) }) })).status, 'disabled');
});

test('scan : 403 sans en-têtes de débit lisibles = limite probable', async () => {
  const r = await scanSource(source, { fetch: fake({ 'nova-app.json': () => json(plume), '/releases': () => new Response('{}', { status: 403 }) }) });
  assert.equal(r.status, 'error');
  assert.match(r.message, /limite de requêtes/);
});

test('LIVE : sources réelles de config/nova-sources.json', { skip: !process.env.NOVA_LIVE }, async () => {
  const c = parseSourcesConfig(JSON.parse(readFileSync(new URL('../config/nova-sources.json', import.meta.url), 'utf8')));
  for (const s of c.sources) {
    const app = await scanSource(s, { token: process.env.GITHUB_TOKEN });
    console.log(s.repository, app.status, app.message ?? '', app.releases[0]?.tag, app.releases[0]?.assets.map((a) => a.name));
    assert.ok(['ready', 'no-release'].includes(app.status), `${s.repository}: ${app.status} ${app.message}`);
  }
});
