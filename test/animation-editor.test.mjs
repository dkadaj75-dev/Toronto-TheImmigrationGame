// animation-editor.test.mjs — Animation Mapper editor logic under jsdom.
// Run: node test/animation-editor.test.mjs   (needs `npm i -D jsdom` once)
// The tool's plain inline script runs; the three.js module script is inert in jsdom.

import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, '../tools/animations.html'), 'utf8');
const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'http://localhost:5173/tools/animations.html', pretendToBeVisual: true });
const { window } = dom;
const { document } = window;
await new Promise((r) => window.addEventListener('load', r));
window.eval(readFileSync(join(here, '../tools/fields.js'), 'utf8'));
const AnimTool = window.AnimTool;

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) console.log(`  ok  ${name}`);
  else { failures++; console.error(`FAIL  ${name} ${detail}`); }
}

// ------------------------------------------------------------------ fixtures
const tuning = {
  simulation: { needsDecayTickSeconds: 1, activityGainTickSeconds: 2 },
  autonomy: { seekBelowThreshold: 30, stopAtThreshold: 95, postPlayerCommandCooldownSeconds: 10 },
  time: { secondsPerGameDay: 60, nightStartHour: 22, nightEndHour: 6 },
  economy: { startingFunds: 20000, currencyName: '§' },
  movement: { walkSpeed: 2, arrivalRadius: 0.35 },
  camera: { minZoom: 4, maxZoom: 18, minPitchDeg: 30, maxPitchDeg: 70, panBoundsPadding: 2 },
  // no character block on purpose — the tool must create defaults
};
const interactions = {
  actions: [
    { id: 'watch_tv', name: 'Watch TV', animation: 'sit', needGains: {}, skillGains: {}, autonomyEligible: true, primaryNeed: 'fun' },
    { id: 'sleep', name: 'Sleep', animation: 'lie', needGains: {}, skillGains: {}, autonomyEligible: true, primaryNeed: 'energy' },
    { id: 'read_book', name: 'Read Book', animation: 'read', needGains: {}, skillGains: {}, autonomyEligible: false, primaryNeed: null },
    { id: 'cook_meal', name: 'Cook Meal', animation: 'cook', needGains: {}, skillGains: {}, autonomyEligible: true, primaryNeed: 'hunger' },
    { id: 'no_anim', name: 'No Anim Action', animation: '', needGains: {}, skillGains: {}, autonomyEligible: false, primaryNeed: null },
  ],
};

AnimTool.init({ tuning: JSON.parse(JSON.stringify(tuning)), interactions });

console.log('animation-editor.test — defaults & state list');
{
  const c = AnimTool.character();
  check('missing character block gets defaults', !!c && c.meshPath === '/models/character.glb' && Array.isArray(c.animationPaths));
  const ids = AnimTool.states().map((s) => s.id);
  check('core states first', ids.slice(0, 4).join(',') === 'idle,walk,sit,lie', ids.join(','));
  check('action animations appear (read, cook)', ids.includes('read') && ids.includes('cook'));
  check('empty animation fields ignored', !ids.includes(''));
  const read = AnimTool.states().find((s) => s.id === 'read');
  check('action origin badge with action name', read.origin === 'action' && read.detail.includes('Read Book'), read.detail);
  const rows = document.querySelectorAll('#states-body tr');
  check('one row per state', rows.length === ids.length, `${rows.length} vs ${ids.length}`);
  check('unmapped states flagged warn', document.querySelector('tr[data-state="read"]').classList.contains('warn'));
  check('starts clean', AnimTool.dirty === false);
}

console.log('animation-editor.test — clip assignment via the DOM');
{
  AnimTool.setClips(['Idle', 'Walking_A', 'Sit_Floor_Idle', 'Cooking', 'Reading']);
  const walkSel = document.querySelector('tr[data-state="walk"] select');
  check('dropdown lists all clips + none', walkSel.options.length === 6, `${walkSel.options.length}`);
  walkSel.value = 'Walking_A';
  walkSel.dispatchEvent(new window.Event('change', { bubbles: true }));
  check('assignment writes clipMap', AnimTool.character().clipMap.walk === 'Walking_A');
  check('assignment sets dirty', AnimTool.dirty === true);

  const readSel = document.querySelector('tr[data-state="read"] select');
  readSel.value = 'Reading';
  readSel.dispatchEvent(new window.Event('change', { bubbles: true }));
  check('warn cleared once mapped', !document.querySelector('tr[data-state="read"]').classList.contains('warn'));

  const readSel2 = document.querySelector('tr[data-state="read"] select');
  readSel2.value = '';
  readSel2.dispatchEvent(new window.Event('change', { bubbles: true }));
  check('blank removes the key (sparse)', !('read' in AnimTool.character().clipMap));
}

console.log('animation-editor.test — custom states');
{
  document.querySelector('#new-state').value = 'scream';
  document.querySelector('#add-state').click();
  check('custom state row appears', !!document.querySelector('tr[data-state="scream"]'));
  check('duplicate rejected', AnimTool.addState('walk') === false);
  check('blank rejected', AnimTool.addState('  ') === false);
  const sel = document.querySelector('tr[data-state="scream"] select');
  sel.value = 'Idle';
  sel.dispatchEvent(new window.Event('change', { bubbles: true }));
  check('custom state mappable', AnimTool.character().clipMap.scream === 'Idle');
  document.querySelector('tr[data-state="scream"] button.danger').click();
  check('custom state removable (row + mapping)', !document.querySelector('tr[data-state="scream"]') && !('scream' in AnimTool.character().clipMap));
}

console.log('animation-editor.test — animation sources');
{
  document.querySelector('#new-source').value = 'models/anims/walk.glb';
  document.querySelector('#add-source').click();
  check('source added with leading slash normalized', AnimTool.character().animationPaths.includes('/models/anims/walk.glb'));
  check('duplicate source rejected', AnimTool.addSource('/models/anims/walk.glb') === false);
  // Windows filesystem paths (the designer pastes them from Explorer) — normalized to the URL
  // after /public/ when possible, rejected with a message when not (never saved raw: raw paths
  // 404 silently and the clips just never appear in the dropdowns).
  check('windows path under public normalized', AnimTool.addSource('D:\\WebCreation\\condo-life-web\\public\\models\\anims\\Run.fbx') === true
    && AnimTool.character().animationPaths.includes('/models/anims/Run.fbx'));
  check('windows path with stray leading slash normalized', AnimTool.addSource('/D:\\proj\\public\\models\\anims\\Jump.fbx') === true
    && AnimTool.character().animationPaths.includes('/models/anims/Jump.fbx'));
  check('windows path outside public rejected', AnimTool.addSource('C:\\somewhere\\else\\Walk.fbx') === false);
  while (document.querySelector('#sources-list button.danger')) document.querySelector('#sources-list button.danger').click();
  check('source removable', AnimTool.character().animationPaths.length === 0);
}

console.log('animation-editor.test — overhead marker (§7.7)');
{
  check('no marker block → mesh field blank', document.querySelector('#f-marker-mesh').value === '');
  check('no marker block → numeric fields blank (placeholder shows the default)', document.querySelector('input[data-marker-field="scale"]').value === '');
  check('placeholder shows the game-side default', document.querySelector('input[data-marker-field="scale"]').placeholder === '0.3');
  check('character() has no marker key yet', AnimTool.character().marker === undefined);

  const meshInput = document.querySelector('#f-marker-mesh');
  meshInput.value = 'models/plumbob.glb';
  meshInput.dispatchEvent(new window.Event('change', { bubbles: true }));
  check('mesh path normalized with a leading slash', AnimTool.character().marker.mesh === '/models/plumbob.glb');
  check('mesh field reflects the normalized value', meshInput.value === '/models/plumbob.glb');

  const scaleInput = document.querySelector('input[data-marker-field="scale"]');
  scaleInput.value = '0.5';
  scaleInput.dispatchEvent(new window.Event('change', { bubbles: true }));
  check('scale write is sparse (only the touched key)', AnimTool.character().marker.scale === 0.5 && !('yOffset' in AnimTool.character().marker));

  const bobInput = document.querySelector('input[data-marker-field="bobAmplitude"]');
  bobInput.value = '0.1';
  bobInput.dispatchEvent(new window.Event('change', { bubbles: true }));
  check('a second field adds alongside the first (still sparse — no untouched keys)',
    AnimTool.character().marker.bobAmplitude === 0.1
    && Object.keys(AnimTool.character().marker).sort().join(',') === 'bobAmplitude,mesh,scale');

  scaleInput.value = '';
  scaleInput.dispatchEvent(new window.Event('change', { bubbles: true }));
  check('blanking a field clears just that key', !('scale' in AnimTool.character().marker) && AnimTool.character().marker.bobAmplitude === 0.1);

  meshInput.value = '';
  meshInput.dispatchEvent(new window.Event('change', { bubbles: true }));
  bobInput.value = '';
  bobInput.dispatchEvent(new window.Event('change', { bubbles: true }));
  check('clearing every key prunes the whole marker object', AnimTool.character().marker === undefined);

  const badInput = document.querySelector('input[data-marker-field="spinDegPerSec"]');
  badInput.value = 'not-a-number';
  badInput.dispatchEvent(new window.Event('change', { bubbles: true }));
  check('non-numeric input rejected, no key written', AnimTool.character().marker === undefined);

  // leave one field set for the save-payload assertion below
  scaleInput.value = '0.6';
  scaleInput.dispatchEvent(new window.Event('change', { bubbles: true }));
}

console.log('animation-editor.test — numeric settings');
{
  const input = document.querySelector('input[data-field="heightMeters"]');
  input.value = '1.7';
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
  check('numeric field writes tuning', AnimTool.character().heightMeters === 1.7);
}

console.log('animation-editor.test — save PUTs the whole tuning file');
{
  let captured = null;
  window.fetch = (url, opts) => {
    captured = { url, ...opts };
    return Promise.resolve({ ok: true, status: 200 });
  };
  document.querySelector('#save').click();
  await new Promise((r) => setTimeout(r, 0));
  check('PUT to /api/data/tuning.json', captured?.url === '/api/data/tuning.json' && captured?.method === 'PUT', captured?.url);
  const body = JSON.parse(captured.body);
  check('payload preserves untouched groups', body.autonomy.stopAtThreshold === 95 && body.economy.startingFunds === 20000);
  check('payload carries the edits', body.character.clipMap.walk === 'Walking_A' && body.character.heightMeters === 1.7);
  check('payload carries the sparse marker edit (only the touched key)', body.character.marker.scale === 0.6 && Object.keys(body.character.marker).join(',') === 'scale');
  check('dirty cleared after save', AnimTool.dirty === false);
  check('status reads saved', document.querySelector('#status').textContent === 'saved');
}

console.log('animation-editor.test — hands and posture');
{
  AnimTool.init({ tuning: { ...JSON.parse(JSON.stringify(tuning)), character: { meshPath: '/m.glb', clipMap: { cook: 'Idle' }, gestures: { cook: { seconds: 1.2, right: [[0, 0.1, 0.2, 0], [0.5, 'mouth']] } } } }, interactions });
  const field = (path) => document.querySelector(`#gesture-form [data-path="${path}"]`);
  check('opens on the first state with hands', document.getElementById('gesture-state').value === 'cook');
  check('keys are shown one per line', field('cook.right').value === '0 0.1 0.2 0\n0.5 mouth', field('cook.right').value);
  field('cook.right').value = '0 0.1 0.25 0\nnonsense\n0.6 ear';
  field('cook.right').dispatchEvent(new window.Event('input'));
  check('edits become numbers and unreadable lines are ignored',
    JSON.stringify(AnimTool.character().gestures.cook.right) === '[[0,0.1,0.25,0],[0.6,"ear"]]', JSON.stringify(AnimTool.character().gestures.cook.right));
  check('editing marks the tool dirty', AnimTool.dirty === true);
  const pick = document.getElementById('gesture-state');
  pick.value = 'read'; pick.dispatchEvent(new window.Event('change'));
  document.querySelector('#gesture-form [data-action="add:read"]').click();
  check('a state can get hands', AnimTool.character().gestures.read?.seconds === 1.5);
  document.querySelector('#gesture-form [data-action="remove:read"]').click();
  check('and lose them again', !('read' in AnimTool.character().gestures) && 'cook' in AnimTool.character().gestures);
}

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall animation-editor tests passed');
