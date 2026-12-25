// Headless smoke test for tools/assets.html (jsdom; the 3D module script is inert here).
// Verifies: load + sidebar render with placed-count badges, selecting, editing fields,
// interaction toggles, seat flags (sparse), duplicate/new/delete with usage warning,
// exact PUT payload, search filtering.
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../tools/assets.html', import.meta.url), 'utf8');

const assets = {
  categories: ['seating', 'electronics', 'door', 'appliances', 'transient'],
  assets: [
    { id: 'couch', name: 'Couch', category: 'seating', mesh: '/models/couch.glb', buyPrice: 500, sellPrice: 375, environmentScore: 5, footprint: [2, 1], seats: 3, seatTarget: true, interactions: [] },
    { id: 'tv', name: 'TV', category: 'electronics', mesh: '/models/tv.glb', buyPrice: 800, sellPrice: 600, environmentScore: 8, footprint: [1, 1], interactions: ['watch_tv'] },
    { id: 'stove', name: 'Stove', category: 'appliances', mesh: '/models/stove.glb', buyPrice: 400, sellPrice: 300, environmentScore: 1, footprint: [1, 1], interactions: ['cook'], garbage: { capacity: 3, legacyNote: true } },
    { id: 'fire', name: 'Fire', category: 'transient', mesh: '/models/fire.glb', buyPrice: 0, sellPrice: 0, environmentScore: -10, footprint: [1, 1], interactions: ['extinguish'], clearedBy: ['extinguish'], buyable: false },
    { id: 'water_puddle', name: 'Water puddle', category: 'transient', mesh: '/models/water_puddle.glb', buyPrice: 0, sellPrice: 0, environmentScore: -5, footprint: [1, 1], interactions: [], buyable: false },
  ],
};
const interactions = { actions: [
  { id: 'watch_tv', name: 'Watch TV', needGains: {}, skillGains: {}, animation: 'sit', autonomyEligible: true },
  { id: 'nap', name: 'Nap', needGains: {}, skillGains: {}, animation: 'lie', autonomyEligible: true },
  { id: 'cook', name: 'Cook', needGains: {}, skillGains: { cooking: 0.05 }, animation: 'stand_use', autonomyEligible: true, primaryNeed: null },
  { id: 'extinguish', name: 'Extinguish', needGains: {}, skillGains: {}, animation: 'stand_use', autonomyEligible: false, primaryNeed: null },
  { id: 'mop', name: 'Mop up', needGains: {}, skillGains: {}, animation: 'stand_use', autonomyEligible: false, primaryNeed: null },
] };
const condo = { gridSize: 0.5, placedObjects: [{ asset: 'couch', pos: [1, 1], rotDeg: 0 }, { asset: 'couch', pos: [3, 1], rotDeg: 0 }] };
const stats = {
  needs: [
    { id: 'hunger', name: 'Hunger', color: '#e74c3c', default: 70, decayPerTick: 0.1, autonomy: true },
    { id: 'comfort', name: 'Comfort', color: '#3498db', default: 50, decayPerTick: 0.1, autonomy: true },
    { id: 'energy', name: 'Energy', color: '#2ecc71', default: 60, decayPerTick: 0.1, autonomy: true },
  ],
  skills: [{ id: 'cooking', name: 'Cooking', color: '#d35400', default: 0, max: 10 }],
};
const tuning = {
  character: {
    meshPath: '/models/character.glb', heightMeters: 1.55, crossFadeSeconds: 0.25,
    walkClipSpeedReference: 2, sitHeight: 0.25, lieHeight: 0.55,
    clipMap: { idle: 'Idle', sit: 'Sitting', lie: 'Sleeping', sit_idle: 'SittingIdle', stand_use: 'Using' },
  },
};
const events = { events: [{ id: 'sink_leak', effects: [] }] };

const puts = {};
const rawPuts = {};
const fetchMock = async (url, opts = {}) => {
  const path = String(url).replace('/api/data/', '');
  if (opts.method === 'PUT') {
    rawPuts[path] = opts.body;
    puts[path] = JSON.parse(opts.body);
    return { ok: true, status: 200, json: async () => ({}) };
  }
  const body = { 'assets.json': assets, 'interactions.json': interactions, 'maps/condo.json': condo, 'stats.json': stats, 'tuning.json': tuning, 'events.json': events }[path];
  return { ok: !!body, status: body ? 200 : 404, json: async () => structuredClone(body) };
};

const dom = new JSDOM(html, {
  url: 'http://localhost:5173/tools/assets.html',
  runScripts: 'dangerously',
  beforeParse(window) {
    window.fetch = fetchMock;
    window.confirm = () => true; // auto-accept deletes
    window.prompt = () => 'lamp'; // new-asset id
    window.alert = () => {};
  },
});
const { window } = dom;
const doc = window.document;
await new Promise((r) => setTimeout(r, 50));

window.AssetEditor.setActionChainEngine({
  describeActionFlow: (action) => [`Perform ${action.name}`, 'Create linked product'],
  actionConnectionIssues: (action) => action.id === 'nap'
    ? [{ level: 'warning', code: 'test_link', message: 'Test connection warning.' }]
    : [],
  actionGraphIssues: () => [{ level: 'error', code: 'test_asset_graph', assetId: 'tv', actionId: 'watch_tv', message: 'Test asset graph warning.' }],
});
assert(doc.querySelector('[data-card="categories"]')?.classList.contains('collapsed'), 'global category manager starts collapsed');
doc.querySelector('[data-asset-id="tv"]').click();
assert(doc.querySelector('[data-card="connections"]')?.textContent.includes('Create linked product'), 'asset connections render the shared action flow');
assert(doc.querySelector('[data-connection-issue="test_asset_graph"]')?.textContent.includes('Test asset graph warning'), 'asset connections render owner/category graph validation');
doc.querySelector('[data-asset-id="couch"]').click();

// --- preview live-refresh (B7-1): the module 3D script is inert in jsdom, so spy on the API it
// exposes. schedulePreview must always hand the CURRENT asset to the preview, and any field edit
// (via markDirty) must trigger a refresh so footprint/meshFit changes update the grounded preview.
const previewCalls = [];
window.AssetPreview = { show: (mesh, asset) => previewCalls.push({ mesh, asset }) };

// --- character pose preview: view-only checkbox defaults off; pure helpers stay jsdom-testable.
const characterCheckbox = doc.querySelector('input[data-path="preview.showCharacter"]');
assert(characterCheckbox && !characterCheckbox.checked, 'Show character defaults unchecked');
assert(!characterCheckbox.disabled, 'Show character is enabled when tuning.character exists');
assert(JSON.stringify(window.AssetEditor.availablePreviewPoses(assets.assets[0])) === JSON.stringify(['sit', 'lie', 'use']), 'sit/lie/use preview poses are always offered');
assert(window.AssetEditor.previewPoseSource('use', assets.assets[2]) === 'computed default', 'sparse use pose previews the computed default standing spot');
assert(window.AssetEditor.previewPoseSource('use', { ...assets.assets[2], usePose: { use: {} } }) === 'computed default', 'empty use pose object is still treated as computed default');
assert(window.AssetEditor.previewPoseSource('use', { ...assets.assets[2], usePose: { use: { y: 0 } } }) === 'authored', 'any authored usePose.use field switches the preview to authored');
assert(doc.getElementById('preview-wrap'), '3D preview renders in its dedicated sticky column');
assert(html.includes('position: sticky') && html.includes('grid-column: 2'), 'Asset Editor layout keeps the right-side preview visible while parameters scroll');
assert(html.includes('seatLocationEntries(def, pose)') && html.includes('use-facing-target'), '3D preview draws every sit/lie location plus the facing-target ghost cube');
const sitAnim = window.AssetEditor.resolvePoseAnimation(
  'sit', { ...assets.assets[0], interactions: ['custom_sit'] },
  [{ id: 'custom_sit', animation: 'sit_unmapped' }], tuning.character.clipMap,
);
assert(sitAnim.logicalState === 'sit' && sitAnim.clipName === 'Sitting', 'pose animation falls back to mapped core sit state when the action state is unmapped');
const useAnim = window.AssetEditor.resolvePoseAnimation('use', assets.assets[2], interactions.actions, tuning.character.clipMap);
assert(useAnim.logicalState === 'stand_use' && useAnim.clipName === 'Using', 'use pose resolves the asset action through clipMap');

const noCharacterDom = new JSDOM(html, {
  url: 'http://localhost:5173/tools/assets.html',
  runScripts: 'dangerously',
  beforeParse(noCharacterWindow) {
    noCharacterWindow.fetch = async (url, opts = {}) => {
      if (String(url).endsWith('/tuning.json')) return { ok: false, status: 404, json: async () => ({}) };
      return fetchMock(url, opts);
    };
    noCharacterWindow.confirm = () => true;
    noCharacterWindow.prompt = () => null;
    noCharacterWindow.alert = () => {};
  },
});
await new Promise((r) => setTimeout(r, 50));
const noCharacterCheckbox = noCharacterDom.window.document.querySelector('input[data-path="preview.showCharacter"]');
assert(noCharacterCheckbox?.disabled, 'Show character is disabled when tuning.character is unavailable');
assert(noCharacterDom.window.document.getElementById('preview-msg')?.textContent.includes('Character preview unavailable'), 'missing character tuning is explained in the preview message');
noCharacterDom.window.close();

assert(window.AssetEditor.previewGridSize() === 0.5, 'preview grid reads the map tile size');
const previewGrid = window.AssetEditor.previewGridSpec();
assert(previewGrid.size / previewGrid.divisions === condo.gridSize, 'one preview square equals one map tile');
window.AssetEditor.state.map = null;
assert(window.AssetEditor.previewGridSize() === 0.5, 'preview grid falls back to 0.5m when map data is unavailable');
window.AssetEditor.state.map = condo;

// --- sidebar rendered with usage badge
const items = doc.querySelectorAll('.asset-item');
assert(items.length === 5, `sidebar shows 5 assets (${items.length})`);
assert(doc.querySelector('[data-asset-id="couch"] .badge')?.textContent === '×2 placed', 'couch shows ×2 placed badge');
assert(doc.querySelector('[data-asset-id="tv"] .badge') === null, 'tv has no badge');

// --- New.txt #4: editor-only feature categories declutter cards without touching asset data.
const renderedCardTitles = () => [...doc.querySelectorAll('#editor > .card > h2')].map((heading) => heading.textContent);
const allDefaultFeatureCards = [
  'Light', 'Sound', 'Power (Hydro)', 'State visuals', 'Sit / lie / use pose',
  'Need multipliers', 'Accidents', 'Container', 'Combustibility',
];
assert(allDefaultFeatureCards.every((title) => renderedCardTitles().includes(title)), 'absent featureCategories renders every applicable feature card (legacy behaviour)');
const topCardTitles = renderedCardTitles();
assert(topCardTitles.indexOf('Feature categories') === topCardTitles.indexOf('Asset') + 1, 'Feature categories control renders immediately after the Asset card');
assert(doc.querySelectorAll('[data-card="feature-categories"] input[type="checkbox"]').length === 5, 'Feature categories control renders the five fixed categories');

const couchBeforeFeatureToggle = JSON.stringify(window.AssetEditor.state.assets.assets.find((asset) => asset.id === 'couch'));
let electronicsFeature = doc.querySelector('input[data-path="featureCategories:electronics"]');
electronicsFeature.checked = true;
electronicsFeature.dispatchEvent(new window.Event('change', { bubbles: true }));
const couchWithElectronics = window.AssetEditor.state.assets.assets.find((asset) => asset.id === 'couch');
assert(JSON.stringify(couchWithElectronics.featureCategories) === '["electronics"]', 'checking electronics writes the sparse featureCategories array');
const couchIgnoringFeatureCategories = structuredClone(couchWithElectronics);
delete couchIgnoringFeatureCategories.featureCategories;
assert(JSON.stringify(couchIgnoringFeatureCategories) === couchBeforeFeatureToggle, 'checking a feature category mutates no other asset data');
assert(['Light', 'Sound', 'Power (Hydro)', 'State visuals'].every((title) => renderedCardTitles().includes(title)), 'electronics shows Light, Sound, Power, and State visuals');
assert(!renderedCardTitles().includes('Container'), 'electronics hides an unconfigured Container card');

electronicsFeature = doc.querySelector('input[data-path="featureCategories:electronics"]');
electronicsFeature.checked = false;
electronicsFeature.dispatchEvent(new window.Event('change', { bubbles: true }));
const couchAfterFeaturePrune = window.AssetEditor.state.assets.assets.find((asset) => asset.id === 'couch');
assert(!('featureCategories' in couchAfterFeaturePrune), 'unchecking the last category prunes the empty featureCategories array');
assert(JSON.stringify(couchAfterFeaturePrune) === couchBeforeFeatureToggle, 'unchecking a feature category mutates no other asset data');

const garbageCapacityForVisibility = doc.querySelector('input[data-path="container.capacity"]');
garbageCapacityForVisibility.value = '9';
garbageCapacityForVisibility.dispatchEvent(new window.Event('input', { bubbles: true }));
const couchWithAuthoredGarbage = JSON.stringify(window.AssetEditor.state.assets.assets.find((asset) => asset.id === 'couch'));
electronicsFeature = doc.querySelector('input[data-path="featureCategories:electronics"]');
electronicsFeature.checked = true;
electronicsFeature.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(!doc.querySelector('input[data-path="featureCategories:garbage"]').checked, 'garbage category remains unchecked');
assert(renderedCardTitles().includes('Container'), 'a configured card stays visible while its feature category is unchecked');
const authoredCouchIgnoringFeatures = structuredClone(window.AssetEditor.state.assets.assets.find((asset) => asset.id === 'couch'));
delete authoredCouchIgnoringFeatures.featureCategories;
assert(JSON.stringify(authoredCouchIgnoringFeatures) === couchWithAuthoredGarbage, 'category filtering never mutates authored card data');

doc.getElementById('save').click();
await new Promise((r) => setTimeout(r, 50));
const featurePayload = JSON.parse(rawPuts['assets.json']);
assert(JSON.stringify(featurePayload.assets.find((asset) => asset.id === 'couch').featureCategories) === '["electronics"]', 'exact whole-file PUT payload carries featureCategories');
assert(rawPuts['assets.json'] === JSON.stringify(window.AssetEditor.state.assets, null, 2), 'feature-category save sends the exact whole assets.json body');

electronicsFeature = doc.querySelector('input[data-path="featureCategories:electronics"]');
electronicsFeature.checked = false;
electronicsFeature.dispatchEvent(new window.Event('change', { bubbles: true }));
const cleanupGarbageCapacity = doc.querySelector('input[data-path="container.capacity"]');
cleanupGarbageCapacity.value = '';
cleanupGarbageCapacity.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(JSON.stringify(window.AssetEditor.state.assets.assets.find((asset) => asset.id === 'couch')) === couchBeforeFeatureToggle, 'feature-category test cleanup restores the couch fixture exactly');

// Generalized container authoring is category-safe, sparse, and migrates the old capacity alias
// without deleting unknown legacy keys.
doc.querySelector('[data-asset-id="fire"]').click();
assert(doc.querySelector('input[data-path="containerSpace"]') && !doc.querySelector('input[data-path="container.capacity"]'), 'transients expose space used, not container capacity');
const transientSpace = doc.querySelector('input[data-path="containerSpace"]');
transientSpace.value = '2.5'; transientSpace.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(window.AssetEditor.state.assets.assets.find((asset) => asset.id === 'fire').containerSpace === 2.5, 'transient container space writes the sparse field');
transientSpace.value = ''; transientSpace.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(!('containerSpace' in window.AssetEditor.state.assets.assets.find((asset) => asset.id === 'fire')), 'clearing transient space prunes it');
doc.querySelector('[data-asset-id="stove"]').click();
const migratedCapacity = doc.querySelector('input[data-path="container.capacity"]');
assert(migratedCapacity?.value === '3', 'legacy garbage capacity remains visible through the generalized control');
migratedCapacity.value = '6'; migratedCapacity.dispatchEvent(new window.Event('input', { bubbles: true }));
const migratedStove = window.AssetEditor.state.assets.assets.find((asset) => asset.id === 'stove');
assert(migratedStove.container?.capacity === 6 && migratedStove.garbage?.legacyNote === true && !('capacity' in migratedStove.garbage), 'editing migrates capacity while preserving unknown legacy garbage data');
doc.querySelector('[data-asset-id="couch"]').click();

// --- categories card: counts, unique add, reference-following rename, guarded delete, stale option
const categoryRows = [...doc.querySelectorAll('[data-category-row]')];
assert(categoryRows.length === assets.categories.length, 'categories card renders every category row');
assert(doc.querySelector('[data-category-row="seating"] label')?.textContent === '1 asset', 'category row shows its current asset usage count');
doc.getElementById('add-category').click();
assert(doc.querySelector('input[data-path="categories.5"]')?.value === 'category_1', 'add category chooses the first unique category_1-style id');
const seatingRename = doc.querySelector('input[data-path="categories.0"]');
seatingRename.value = 'living_room';
seatingRename.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(window.AssetEditor.state.assets.assets.filter((asset) => asset.category === 'seating').length === 0, 'category rename updates every old asset reference');
assert(window.AssetEditor.state.assets.assets.find((asset) => asset.id === 'couch').category === 'living_room', 'category rename follows the couch reference');
let categoryDeleteConfirm = '';
window.confirm = (message) => { categoryDeleteConfirm = message; return true; };
doc.querySelector('button[data-category-delete="living_room"]').click();
assert(categoryDeleteConfirm.includes('1 asset'), 'deleting an in-use category confirms with the usage count');
assert(window.AssetEditor.state.assets.assets.find((asset) => asset.id === 'couch').category === 'living_room', 'in-use category delete leaves the asset category untouched');
const staleCategory = doc.querySelector('select[data-path="category"]');
assert(staleCategory.value === 'living_room', 'asset with a stale category keeps its selected value');
assert([...staleCategory.options].some((option) => option.value === 'living_room' && option.textContent === 'living_room (unknown)'), 'asset select includes the stale category as an unknown option');
window.confirm = () => true;

// --- couch selected by default; edit price
assert(doc.querySelector('input[data-path="buyPrice"]').value === '500', 'buy price rendered');
const price = doc.querySelector('input[data-path="buyPrice"]');
const nPreviewBefore = previewCalls.length;
price.value = '650';
price.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(!doc.getElementById('save').disabled, 'save enabled after edit');
assert(previewCalls.length > nPreviewBefore, 'a field edit live-refreshes the preview (markDirty → schedulePreview)');
assert(previewCalls.at(-1).asset?.id === 'couch', 'preview refresh passes the current asset');

// --- F2 repo priority: sparse number, higher values are seized later
const survivalImportance = doc.querySelector('input[data-path="survivalImportance"]');
assert(survivalImportance.value === '', 'survivalImportance blank when absent');
survivalImportance.value = '75';
survivalImportance.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- toggle an interaction on the couch
const napCb = doc.querySelector('input[data-path="interaction:nap"]');
napCb.checked = true;
napCb.dispatchEvent(new window.Event('change', { bubbles: true }));

// --- generalized states: CRUD, validation, exclusive default, sparse action lists, path normalization
assert(doc.querySelector('[data-card="states"] h2')?.textContent === 'States', 'States card renders');
doc.querySelector('[data-action="add-state"]').click();
assert(doc.querySelectorAll('[data-state-row]').length === 1, 'add state appends a row');
let stateId0 = doc.querySelector('input[data-path="states.0.id"]');
stateId0.value = 'closed';
stateId0.dispatchEvent(new window.Event('change', { bubbles: true }));
doc.querySelector('[data-action="add-state"]').click();
assert(doc.querySelectorAll('[data-state-row]').length === 2, 'a second state can be added');
let stateId1 = doc.querySelector('input[data-path="states.1.id"]');
let stateAlert = '';
window.alert = (message) => { stateAlert = message; };
stateId1.value = '';
stateId1.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(stateAlert.includes('cannot be blank') && stateId1.value === 'state_1', 'blank state id is rejected and reverted');
stateId1.value = 'closed';
stateId1.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(stateAlert.includes('already exists') && stateId1.value === 'state_1', 'duplicate state id is rejected and reverted');
stateId1.value = 'open_bed';
stateId1.dispatchEvent(new window.Event('change', { bubbles: true }));
window.alert = () => {};

let default0 = doc.querySelector('input[data-path="states.0.default"]');
let default1 = doc.querySelector('input[data-path="states.1.default"]');
default0.checked = true; default0.dispatchEvent(new window.Event('change', { bubbles: true }));
default1 = doc.querySelector('input[data-path="states.1.default"]');
default1.checked = true; default1.dispatchEvent(new window.Event('change', { bubbles: true }));
default0 = doc.querySelector('input[data-path="states.0.default"]');
assert(!default0.checked && doc.querySelector('input[data-path="states.1.default"]').checked, 'default flag is mutually exclusive across state rows');

// Give this asset two actions so state filtering can exercise subset, none, and all.
const watchCb = doc.querySelector('input[data-path="interaction:watch_tv"]');
watchCb.checked = true; watchCb.dispatchEvent(new window.Event('change', { bubbles: true }));
// The state card reflects the asset interaction list after a normal reselect/render.
doc.querySelector('[data-asset-id="couch"]').click();
let stateNap = doc.querySelector('input[data-path="states.0.interaction:nap"]');
let stateWatch = doc.querySelector('input[data-path="states.0.interaction:watch_tv"]');
assert(stateNap.checked && stateWatch.checked, 'absent per-state interactions renders all asset actions checked');
stateWatch.checked = false; stateWatch.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(JSON.stringify(window.AssetEditor.state.assets.assets[0].states[0].interactions) === '["nap"]', 'a proper subset writes the sparse interactions list');
stateNap.checked = false; stateNap.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(!('interactions' in window.AssetEditor.state.assets.assets[0].states[0]), 'none selected omits the interactions key');
stateNap.checked = true; stateNap.dispatchEvent(new window.Event('change', { bubbles: true }));
stateWatch.checked = true; stateWatch.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(!('interactions' in window.AssetEditor.state.assets.assets[0].states[0]), 'all selected omits the interactions key');
stateWatch.checked = false; stateWatch.dispatchEvent(new window.Event('change', { bubbles: true }));

const stateMesh = doc.querySelector('input[data-path="states.0.mesh"]');
stateMesh.value = 'C:\\Art\\public\\models\\murphy_closed.glb';
stateMesh.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(window.AssetEditor.state.assets.assets[0].states[0].mesh === 'models/murphy_closed.glb', 'state mesh path is normalized through normPublicPath');
doc.querySelector('button[data-action="remove-state"][data-state-index="0"]').click();
assert(doc.querySelectorAll('[data-state-row]').length === 1 && window.AssetEditor.state.assets.assets[0].states[0].id === 'open_bed', 'remove state deletes the targeted row');

let onEnterSel = doc.querySelector('select[data-path="states.0.onEnter"]');
assert(onEnterSel && onEnterSel.value === '', 'state on-enter event dropdown renders blank when absent');
onEnterSel.value = 'sink_leak'; onEnterSel.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(window.AssetEditor.state.assets.assets[0].states[0].onEnter === 'sink_leak', 'selecting a state on-enter event writes the sparse key');
onEnterSel.value = ''; onEnterSel.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(!('onEnter' in window.AssetEditor.state.assets.assets[0].states[0]), 'blank state on-enter selection deletes the sparse key');
window.AssetEditor.state.assets.assets[0].states[0].onEnter = 'legacy_event';
doc.querySelector('[data-asset-id="couch"]').click();
onEnterSel = doc.querySelector('select[data-path="states.0.onEnter"]');
assert(onEnterSel.value === 'legacy_event' && [...onEnterSel.options].some((o) => o.value === 'legacy_event' && o.textContent === 'legacy_event (unknown)'), 'state on-enter preserves an authored unknown event id');
onEnterSel.value = 'sink_leak'; onEnterSel.dispatchEvent(new window.Event('change', { bubbles: true }));

// Assert the literal whole-file body, not just selected state fields.
doc.getElementById('save').click();
await new Promise((r) => setTimeout(r, 50));
assert(rawPuts['assets.json'] === JSON.stringify(window.AssetEditor.state.assets, null, 2), 'save writes the exact whole assets.json body');
assert(puts['assets.json'].assets[0].states[0].onEnter === 'sink_leak', 'exact whole-file PUT payload carries state onEnter');
assert(!puts['events.json'], 'Asset Editor never PUTs read-only events.json');
doc.querySelector('button[data-action="remove-state"][data-state-index="0"]').click();
assert(!('states' in window.AssetEditor.state.assets.assets[0]), 'removing the last state deletes the whole states key');

// --- buyable defaults to checked (absent = true); unchecking writes buyable:false explicitly
const buyableCb = doc.querySelector('input[data-path="buyable"]');
assert(buyableCb.checked === true, 'buyable defaults checked when absent');
buyableCb.checked = false;
buyableCb.dispatchEvent(new window.Event('change', { bubbles: true }));

// --- blocksNav (ROADMAP_NEXT item 2): sparse, absent = true (checked); unchecking writes blocksNav:false
const blocksNavCb = doc.querySelector('input[data-path="blocksNav"]');
assert(blocksNavCb, 'blocks navigation checkbox rendered');
assert(blocksNavCb.checked === true, 'blocksNav defaults checked when absent (absent = blocks)');
blocksNavCb.checked = false;
blocksNavCb.dispatchEvent(new window.Event('change', { bubbles: true }));

// --- facingDeg: blank by default, sparse round-trip
const facingInput = doc.querySelector('input[data-path="facingDeg"]');
assert(facingInput.value === '', 'facingDeg blank when absent');
facingInput.value = '90';
facingInput.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- requiresQuestUnlock (§7.6): sparse, absent by default, unchecked → key deleted
const questGateCb = doc.querySelector('input[data-path="requiresQuestUnlock"]');
assert(questGateCb.checked === false, 'requiresQuestUnlock unchecked when absent');
questGateCb.checked = true;
questGateCb.dispatchEvent(new window.Event('change', { bubbles: true }));

// --- icon (§7.6): blank by default, sparse round-trip, thumbnail element present
const iconInput = doc.querySelector('input[data-path="icon"]');
assert(iconInput.value === '', 'icon blank when absent');
assert(doc.getElementById('icon-thumb'), 'icon thumbnail <img> element rendered');
iconInput.value = '/models/icons/sofa.png';
iconInput.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- sound (ROADMAP_NEXT item 7): blank by default, sparse round-trip
const soundInput = doc.querySelector('input[data-path="sound"]');
assert(soundInput, 'sound field rendered');
assert(soundInput.value === '', 'sound blank when absent');
soundInput.value = '/sounds/couch_creak.wav';
soundInput.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- B6-12 Light card: block-presence toggle + sparse fields/defaultOn
const lightEnabled = doc.querySelector('input[data-path="light.enabled"]');
assert(lightEnabled && !lightEnabled.checked, 'Light card rendered and disabled when block absent');
lightEnabled.checked = true;
lightEnabled.dispatchEvent(new window.Event('change', { bubbles: true }));
const lightColor = doc.querySelector('input[data-path="light.color"]');
lightColor.value = '#ffeeaa'; lightColor.dispatchEvent(new window.Event('input', { bubbles: true }));
const lightIntensity = doc.querySelector('input[data-path="light.intensity"]');
lightIntensity.value = '3.5'; lightIntensity.dispatchEvent(new window.Event('input', { bubbles: true }));
const lightEnvironment = doc.querySelector('input[data-path="light.environmentBonus"]');
assert(lightEnvironment && lightEnvironment.value === '', 'night Environment bonus is sparse and blank by default');
lightEnvironment.value = '0.08'; lightEnvironment.dispatchEvent(new window.Event('input', { bubbles: true }));
const lightDefault = doc.querySelector('input[data-path="light.defaultOn"]');
lightDefault.checked = true; lightDefault.dispatchEvent(new window.Event('change', { bubbles: true }));

// --- B6-13 Wall-mounted card: empty block is enabled; height remains sparse
const wallEnabled = doc.querySelector('input[data-path="wallMounted.enabled"]');
assert(wallEnabled && !wallEnabled.checked, 'Wall-mounted card rendered and disabled when block absent');
wallEnabled.checked = true; wallEnabled.dispatchEvent(new window.Event('change', { bubbles: true }));
const wallHeight = doc.querySelector('input[data-path="wallMounted.heightY"]');
wallHeight.value = '1.8'; wallHeight.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- State visuals card (2026-07-19, game/stateviz.ts): sparse screen overlay + state meshes.
// A pasted Windows path must normalize to a public/-relative path (designer pitfall precedent).
const overlayImg = doc.querySelector('input[data-path="screenOverlay.image"]');
assert(overlayImg && overlayImg.value === '', 'State visuals card rendered; overlay image blank when absent');
overlayImg.value = 'C:\\Users\\me\\proj\\public\\textures\\tv_screen.gif';
overlayImg.dispatchEvent(new window.Event('input', { bubbles: true }));
const overlayWidth = doc.querySelector('input[data-path="screenOverlay.widthMeters"]');
overlayWidth.value = '1.55'; overlayWidth.dispatchEvent(new window.Event('input', { bubbles: true }));
const overlayOffY = doc.querySelector('input[data-path="screenOverlay.offset.1"]');
overlayOffY.value = '0.5'; overlayOffY.dispatchEvent(new window.Event('input', { bubbles: true }));
const overlayWhen = doc.querySelector('select[data-path="screenOverlay.when"]');
assert(overlayWhen && overlayWhen.value === 'on', 'overlay when defaults to ON');
overlayWhen.value = 'off'; overlayWhen.dispatchEvent(new window.Event('change', { bubbles: true }));
overlayWhen.value = 'on'; overlayWhen.dispatchEvent(new window.Event('change', { bubbles: true })); // back to default → key pruned
const stateMeshOn = doc.querySelector('input[data-path="stateMeshes.on"]');
assert(stateMeshOn && stateMeshOn.value === '', 'stateMeshes.on blank when absent');
stateMeshOn.value = 'models/couch_on.glb';
stateMeshOn.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(doc.querySelector('input[data-path="preview.stateOn"]'), 'preview power-state toggle rendered (view-only)');

// --- usePose (§7.8, roadmap item 1): sparse per-pose sit/lie override, offset/y/facingDeg
const sitOffsetX = doc.querySelector('input[data-path="usePose.sit.offsetX"]');
assert(sitOffsetX, 'usePose.sit offset fields rendered');
assert(sitOffsetX.value === '', 'usePose.sit.offsetX blank when absent');
assert(doc.querySelector('input[data-path="usePose.sit.y"]').value === '', 'usePose.sit.y blank when absent');
assert(doc.querySelector('input[data-path="usePose.lie.y"]').value === '', 'usePose.lie fields rendered too (both poses always shown)');
sitOffsetX.value = '0.3';
sitOffsetX.dispatchEvent(new window.Event('input', { bubbles: true }));
const sitY = doc.querySelector('input[data-path="usePose.sit.y"]');
sitY.value = '0.42';
sitY.dispatchEvent(new window.Event('input', { bubbles: true }));
const sitFacing = doc.querySelector('input[data-path="usePose.sit.facingDeg"]');
sitFacing.value = '180';
sitFacing.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- usePose.use (ROADMAP_NEXT B2-3): same sparse convention, third pose card, never touched
// here on the couch — should stay absent through save (verified below).
assert(doc.querySelector('input[data-path="usePose.use.offsetX"]'), 'usePose.use offset fields rendered too (three pose cards: sit/lie/use)');
assert(doc.querySelector('input[data-path="usePose.use.y"]').value === '', 'usePose.use.y blank when absent');

// --- Newnew.txt: one general use-facing target, visualized by the module as a ghost cube.
let faceTargetEnabled = doc.querySelector('input[data-path="useFacingTarget.enabled"]');
assert(faceTargetEnabled && !faceTargetEnabled.checked, 'custom use-facing target starts sparse/off');
faceTargetEnabled.checked = true;
faceTargetEnabled.dispatchEvent(new window.Event('change', { bubbles: true }));
let faceTargetX = doc.querySelector('input[data-path="useFacingTarget.x"]');
let faceTargetZ = doc.querySelector('input[data-path="useFacingTarget.z"]');
assert(faceTargetX && faceTargetZ && !faceTargetX.disabled, 'enabling the facing target exposes editable x/z coordinates');
faceTargetX.value = '1.25'; faceTargetX.dispatchEvent(new window.Event('input', { bubbles: true }));
faceTargetZ.value = '-0.5'; faceTargetZ.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(JSON.stringify(window.AssetEditor.state.assets.assets[0].useFacingTarget) === JSON.stringify([1.25, -0.5]), 'facing target writes model-local x/z data');

// New.txt elevated sockets + right-pane helper visibility.
assert(doc.querySelectorAll('[data-preview-helpers] input[type="checkbox"]').length === 6, 'right preview exposes six independent visual-reference toggles');
assert([...doc.querySelectorAll('[data-preview-helpers] input')].every((x) => x.checked), 'all visual references default visible');
const placeOnSurface = doc.querySelector('input[data-path="placeableOnSurface"]');
assert(placeOnSurface && !placeOnSurface.checked, 'surface-placeable flag starts sparse/off');
placeOnSurface.checked = true; placeOnSurface.dispatchEvent(new window.Event('change', { bubbles: true }));
const addSurface = [...doc.querySelectorAll('button')].find((b) => b.textContent === '+ Add elevated socket');
assert(addSurface, 'elevated socket add button rendered'); addSurface.click();
assert(doc.querySelector('[data-surface-socket-row="0"]'), 'adding creates surface socket row zero');
const socketY = doc.querySelector('input[data-path="surfaceSockets.0.y"]');
socketY.value = '0.82'; socketY.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(window.AssetEditor.state.assets.assets[0].surfaceSockets[0].y === 0.82, 'surface socket height writes through');
assert(window.AssetEditor.state.assets.assets[0].placeableOnSurface === true, 'surface-placeable flag writes sparse true');

// Carry handle is an asset-local point and the module exposes a TransformControls drag seam.
let carryHandleEnabled = doc.querySelector('input[data-path="carryHandle.enabled"]');
assert(carryHandleEnabled && !carryHandleEnabled.checked, 'carry handle starts sparse/off');
carryHandleEnabled.checked = true; carryHandleEnabled.dispatchEvent(new window.Event('change', { bubbles: true }));
window.AssetEditor.setCharacterBoneNames(['mixamorig2:RightHand', 'mixamorig2:LeftHand']);
const carryBone = doc.querySelector('select[data-path="carryBone"]');
assert(carryBone && [...carryBone.options].some((option) => option.value === 'mixamorig2:LeftHand'), 'carry-bone dropdown is populated from the live character rig');
carryBone.value = 'mixamorig2:LeftHand'; carryBone.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(window.AssetEditor.state.assets.assets[0].carryBone === 'mixamorig2:LeftHand', 'carry-bone selection writes the asset-level attachment bone');
const carryHandleY = doc.querySelector('input[data-path="carryHandle.y"]');
assert(carryHandleY && !carryHandleY.disabled, 'enabling carry handle exposes editable x/y/z coordinates');
carryHandleY.value = '0.35'; carryHandleY.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(JSON.stringify(window.AssetEditor.state.assets.assets[0].carryHandle) === JSON.stringify([0, 0.35, 0]), 'carry handle numeric edit writes model-local xyz');
window.AssetEditor.setCarryHandleFromPreview([0.1236, 0.4564, -0.2], true);
assert(JSON.stringify(window.AssetEditor.state.assets.assets[0].carryHandle) === JSON.stringify([0.124, 0.456, -0.2]), '3D handle drag seam writes rounded model-local xyz');
assert(html.includes('TransformControls') && html.includes("marker.name = 'carry-handle'"), '3D preview renders and translates the carry handle helper');

// --- New.txt #5: multiple sit/lie seat locations (couch cushions, a two-person bed's sides).
// Renders under the same 'comfort' feature category as the single usePose card above.
assert(renderedCardTitles().includes('Seat locations (multiple)'), 'Seat locations card renders under comfort');
assert(!doc.querySelector('[data-seat-loc-row]'), 'no seat location rows on a fresh asset');
assert(doc.querySelector('select[data-path="preview.seatLocation"]')?.value === '', 'preview location select defaults to "(use single pose above)"');

let addSitBtn = [...doc.querySelectorAll('button')].find((b) => b.textContent === '+ Add sit location');
assert(addSitBtn, '"+ Add sit location" button present');
addSitBtn.click();
assert(doc.querySelectorAll('[data-seat-loc-row="sit.0"]').length === 1, 'add sit location creates a sit #0 row');
assert(window.AssetEditor.state.assets.assets[0].useLocations.sit.length === 1, 'useLocations.sit created with one entry');
assert(!('lie' in window.AssetEditor.state.assets.assets[0].useLocations), 'useLocations.lie not created by adding a sit location');

let sitLocOffX = doc.querySelector('input[data-path="useLocations.sit.0.offsetX"]');
assert(sitLocOffX && sitLocOffX.value === '', 'fresh seat location offsetX blank');
sitLocOffX.value = '0.4';
sitLocOffX.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(
  window.AssetEditor.state.assets.assets[0].useLocations.sit[0].offset[0] === 0.4 &&
  window.AssetEditor.state.assets.assets[0].useLocations.sit[0].offset[1] === 0,
  'editing seat location offsetX writes through; offsetZ defaults to 0',
);

// y / facingDeg round-trip, then blank PRUNES only that key — never the whole array entry
let sitLocY = doc.querySelector('input[data-path="useLocations.sit.0.y"]');
sitLocY.value = '0.3';
sitLocY.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(window.AssetEditor.state.assets.assets[0].useLocations.sit[0].y === 0.3, 'seat location y writes through');
sitLocY = doc.querySelector('input[data-path="useLocations.sit.0.y"]');
sitLocY.value = '';
sitLocY.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(!('y' in window.AssetEditor.state.assets.assets[0].useLocations.sit[0]), 'blanking seat location y prunes only that key');
assert(window.AssetEditor.state.assets.assets[0].useLocations.sit.length === 1, 'blanking y does not remove the entry itself');

let sitLocFacing = doc.querySelector('input[data-path="useLocations.sit.0.facingDeg"]');
sitLocFacing.value = '90';
sitLocFacing.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(window.AssetEditor.state.assets.assets[0].useLocations.sit[0].facingDeg === 90, 'seat location facingDeg writes through');
sitLocFacing = doc.querySelector('input[data-path="useLocations.sit.0.facingDeg"]');
sitLocFacing.value = '';
sitLocFacing.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(!('facingDeg' in window.AssetEditor.state.assets.assets[0].useLocations.sit[0]), 'blanking seat location facingDeg prunes only that key');

// second sit location + a lie location coexist
addSitBtn = [...doc.querySelectorAll('button')].find((b) => b.textContent === '+ Add sit location');
addSitBtn.click();
assert(doc.querySelectorAll('[data-seat-loc-row^="sit."]').length === 2, 'a second sit location can be added');
assert(window.AssetEditor.state.assets.assets[0].useLocations.sit.length === 2, 'useLocations.sit now has two entries');
const addLieBtn = [...doc.querySelectorAll('button')].find((b) => b.textContent === '+ Add lie location');
assert(addLieBtn, '"+ Add lie location" button present');
addLieBtn.click();
assert(doc.querySelectorAll('[data-seat-loc-row^="lie."]').length === 1, 'a lie location can be added alongside sit locations');
assert(window.AssetEditor.state.assets.assets[0].useLocations.lie.length === 1, 'useLocations.lie created with one entry');

// preview location select offers one option per authored location, in pose/index order
const seatPreviewOptionValues = [...doc.querySelector('select[data-path="preview.seatLocation"]').options].map((o) => o.value);
assert(
  JSON.stringify(seatPreviewOptionValues) === JSON.stringify(['', 'sit:0', 'sit:1', 'lie:0']),
  `preview location select lists sit #0, sit #1, lie #0 (${seatPreviewOptionValues})`,
);
const seatPreviewSelect = doc.querySelector('select[data-path="preview.seatLocation"]');
seatPreviewSelect.value = 'lie:0';
seatPreviewSelect.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(
  JSON.stringify(window.AssetEditor.state.previewSeatLocation) === JSON.stringify({ pose: 'lie', index: 0 }),
  'selecting a preview location stores { pose, index } on state.previewSeatLocation',
);
doc.querySelector('select[data-path="preview.seatLocation"]').value = '';
doc.querySelector('select[data-path="preview.seatLocation"]').dispatchEvent(new window.Event('change', { bubbles: true }));
assert(window.AssetEditor.state.previewSeatLocation === null, 'selecting the blank option clears state.previewSeatLocation');

// removing the LAST sit location deletes useLocations.sit but leaves useLocations.lie intact
doc.querySelector('button[data-action="remove-seat-loc"][data-pose="sit"][data-index="1"]').click();
assert(window.AssetEditor.state.assets.assets[0].useLocations.sit.length === 1, 'removing one of two sit rows leaves the other');
doc.querySelector('button[data-action="remove-seat-loc"][data-pose="sit"][data-index="0"]').click();
assert(!('sit' in window.AssetEditor.state.assets.assets[0].useLocations), 'removing the last sit row deletes useLocations.sit');
assert('lie' in window.AssetEditor.state.assets.assets[0].useLocations, 'useLocations.lie survives sit being fully removed');

// removing the last remaining location (lie) deletes useLocations entirely
doc.querySelector('button[data-action="remove-seat-loc"][data-pose="lie"][data-index="0"]').click();
assert(!('useLocations' in window.AssetEditor.state.assets.assets[0]), 'removing the last remaining location deletes useLocations entirely');

// rebuild a final authored state so the exact whole-file PUT can be verified below
[...doc.querySelectorAll('button')].find((b) => b.textContent === '+ Add sit location').click();
let sitFinalOffX = doc.querySelector('input[data-path="useLocations.sit.0.offsetX"]');
sitFinalOffX.value = '0.35';
sitFinalOffX.dispatchEvent(new window.Event('input', { bubbles: true }));
const sitFinalOffZ = doc.querySelector('input[data-path="useLocations.sit.0.offsetZ"]');
sitFinalOffZ.value = '-0.2';
sitFinalOffZ.dispatchEvent(new window.Event('input', { bubbles: true }));
[...doc.querySelectorAll('button')].find((b) => b.textContent === '+ Add lie location').click();
const lieFinalY = doc.querySelector('input[data-path="useLocations.lie.0.y"]');
lieFinalY.value = '0.6';
lieFinalY.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- meshFit: sparse uniform scale, yawOffsetDeg, yOffset
const scaleInput = doc.querySelector('input[data-path="meshFit.scale"]');
assert(scaleInput.value === '', 'meshFit.scale blank when absent');
scaleInput.value = '1.2';
scaleInput.dispatchEvent(new window.Event('input', { bubbles: true }));
const yawInput = doc.querySelector('input[data-path="meshFit.yawOffsetDeg"]');
yawInput.value = '45';
yawInput.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- meshFit 3-axis position offset (sparse superset): set X and Z, leave the legacy Y axis
// blank to prove the two new axes coexist with — and don't force — the pre-existing yOffset.
const xOffInput = doc.querySelector('input[data-path="meshFit.xOffset"]');
assert(xOffInput && xOffInput.value === '', 'meshFit.xOffset blank when absent');
assert(doc.querySelector('input[data-path="meshFit.yOffset"]'), 'meshFit.yOffset input still present');
assert(doc.querySelector('input[data-path="meshFit.zOffset"]'), 'meshFit.zOffset input present (3-axis)');
xOffInput.value = '0.25';
xOffInput.dispatchEvent(new window.Event('input', { bubbles: true }));
const zOffInput = doc.querySelector('input[data-path="meshFit.zOffset"]');
zOffInput.value = '-0.5';
zOffInput.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- need multipliers (add/remove rows + sparse map). Add two rows, edit their values, remove
// one, and confirm the surviving one round-trips while the removed key is gone.
assert(!doc.querySelector('input[data-path^="needMultipliers."]'), 'no multiplier rows on a fresh asset');
const addMultBtn = [...doc.querySelectorAll('button')].find((b) => b.textContent === '+ Add need multiplier');
assert(addMultBtn, 'Need multipliers card renders an add button');
addMultBtn.click(); // first row (first unused need = hunger)
[...doc.querySelectorAll('button')].find((b) => b.textContent === '+ Add need multiplier').click(); // second row (comfort)
// The two rows should default to distinct needs (add picks the first UNUSED need each time).
assert(doc.querySelector('select[data-path="needMultipliers.hunger.need"]'), 'first multiplier row keyed on hunger');
const comfortSel = doc.querySelector('select[data-path="needMultipliers.comfort.need"]');
assert(comfortSel, 'second multiplier row keyed on the next unused need (comfort)');
// Set a NEGATIVE multiplier on comfort (an awful chair drains comfort) and a positive on hunger.
const hungerMult = doc.querySelector('input[data-path="needMultipliers.hunger"]');
hungerMult.value = '1.5';
hungerMult.dispatchEvent(new window.Event('input', { bubbles: true }));
const comfortMult = doc.querySelector('input[data-path="needMultipliers.comfort"]');
comfortMult.value = '-0.5';
comfortMult.dispatchEvent(new window.Event('input', { bubbles: true }));
// Remove the hunger row — its key must vanish from the sparse map (sparse deletion).
[...doc.querySelectorAll('#editor .frow')].find((r) => r.querySelector('select[data-path="needMultipliers.hunger.need"]'))
  .querySelector('button').click();
assert(!doc.querySelector('select[data-path="needMultipliers.hunger.need"]'), 'removed multiplier row is gone from the form');
assert(doc.querySelector('select[data-path="needMultipliers.comfort.need"]'), 'the untouched comfort multiplier row survives the removal');

// --- clear the sparse seats field
const seats = doc.querySelector('input[data-path="seats"]');
seats.value = '';
seats.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- select TV, verify form re-renders
doc.querySelector('[data-asset-id="tv"]').click();
assert(doc.querySelector('input[data-path="buyPrice"]').value === '800', 'tv form rendered after select');
assert(doc.querySelector('input[data-path="interaction:watch_tv"]').checked, 'tv has watch_tv checked');

// --- per-axis meshFit.scale (overrides the uniform field) — read back via a re-render,
// since the model itself isn't exposed on `window` (top-level `const state` in a classic
// script is a lexical binding, not a window property)
let scaleX = doc.querySelector('input[data-path="meshFit.scaleX"]');
scaleX.value = '1.5';
scaleX.dispatchEvent(new window.Event('input', { bubbles: true }));
doc.querySelector('[data-asset-id="tv"]').click();
scaleX = doc.querySelector('input[data-path="meshFit.scaleX"]');
assert(scaleX.value === '1.5', 'per-axis scale writes an array (read back after re-render)');
assert(doc.querySelector('input[data-path="meshFit.scale"]').value === '', 'uniform scale field reads blank once scale is an array');

// --- delete TV (unused → plain confirm text)
assert(doc.getElementById('delete').textContent === 'Delete', 'unused asset gets plain delete label');
doc.getElementById('delete').click();
assert(doc.querySelectorAll('.asset-item').length === 4, 'tv removed from sidebar');

// --- couch delete button warns about usage
doc.querySelector('[data-asset-id="couch"]').click();
assert(doc.getElementById('delete').textContent.includes('×2'), 'used asset delete label warns');

// --- new asset via prompt
doc.getElementById('new').click();
assert(doc.querySelectorAll('.asset-item').length === 5, 'new asset appears');
assert(doc.querySelector('input[data-path="id"]').value === 'lamp', 'new asset selected with prompted id');

// --- meshFit sparse pruning on the fresh (untouched) lamp: set the uniform scale field,
// then clear it — since it was the only meshFit sub-field ever set, the whole sparse
// meshFit object should be pruned away, not left behind as an empty {}.
const lampScale = doc.querySelector('input[data-path="meshFit.scale"]');
lampScale.value = '2';
lampScale.dispatchEvent(new window.Event('input', { bubbles: true }));
lampScale.value = '';
lampScale.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- combustibility sparse pruning (ROADMAP_NEXT item 6), same convention as meshFit above:
// set chancePercent then clear it — the only sub-field ever touched, so the whole sparse
// combustibility object should be pruned away, not left behind as an empty {}.
const lampCombust = doc.querySelector('input[data-path="combustibility.chancePercent"]');
lampCombust.value = '30';
lampCombust.dispatchEvent(new window.Event('input', { bubbles: true }));
lampCombust.value = '';
lampCombust.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- door section (§7.1): only rendered when category === "door"; absent otherwise
assert(doc.querySelector('input[data-path="door.hingeX"]') === null, 'no door section while lamp is category seating');
const lampCat = doc.querySelector('select[data-path="category"]');
lampCat.value = 'door';
lampCat.dispatchEvent(new window.Event('change', { bubbles: true }));
doc.querySelector('[data-asset-id="lamp"]').click(); // category change doesn't itself re-render the editor — reselect
assert(doc.querySelector('input[data-path="door.hingeX"]') !== null, 'door section appears once category is door');
assert(doc.querySelector('input[data-path="door.hingeX"]').value === '', 'hingeX blank by default');
assert(doc.querySelector('input[data-path="door.openAngleDeg"]').value === '', 'openAngleDeg blank by default (tuning fallback)');
const hingeX = doc.querySelector('input[data-path="door.hingeX"]');
hingeX.value = '-0.5';
hingeX.dispatchEvent(new window.Event('input', { bubbles: true }));
const hingeZ = doc.querySelector('input[data-path="door.hingeZ"]');
hingeZ.value = '0';
hingeZ.dispatchEvent(new window.Event('input', { bubbles: true }));
const openAngle = doc.querySelector('input[data-path="door.openAngleDeg"]');
openAngle.value = '100';
openAngle.dispatchEvent(new window.Event('input', { bubbles: true }));
// openSeconds/closeSeconds/triggerDistance deliberately left blank — sparse, tuning fallback

// --- exterior checkbox (ROADMAP_NEXT item 9): sparse, absent = false/interior
const exteriorCb = doc.querySelector('input[data-path="door.exterior"]');
assert(exteriorCb, 'exterior checkbox rendered on the door card');
assert(exteriorCb.checked === false, 'exterior unchecked by default');
exteriorCb.checked = true;
exteriorCb.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(exteriorCb.checked === true, 'exterior checkbox togglable');

// --- D1 aperture fields (ROADMAP_APT D1): sparse explicit overrides of footprint/meshFit defaults
const apW = doc.querySelector('input[data-path="door.apertureWidth"]');
const apH = doc.querySelector('input[data-path="door.apertureHeight"]');
assert(apW && apH, 'aperture width/height fields rendered on the door card');
assert(apW.value === '' && apH.value === '', 'aperture fields blank by default (derived defaults)');
apW.value = '0.9';
apW.dispatchEvent(new window.Event('input', { bubbles: true }));
// apertureHeight deliberately left blank — must stay absent in the PUT payload (sparse)

// --- D2 frame/pane split fields (ROADMAP_APT D2): sparse text inputs, blank self-prunes
const paneNode = doc.querySelector('input[data-path="door.paneNode"]');
const paneMesh = doc.querySelector('input[data-path="door.paneMesh"]');
assert(paneNode && paneMesh, 'paneNode/paneMesh fields rendered on the door card');
assert(paneNode.value === '' && paneMesh.value === '', 'pane fields blank by default (whole asset swings)');
paneNode.value = 'Door_Pane';
paneNode.dispatchEvent(new window.Event('input', { bubbles: true }));
// paneMesh deliberately left blank — must stay absent in the PUT payload (sparse)

// --- accidents (§7.3): normal (non-accident) asset gets the risk-config section
doc.querySelector('[data-asset-id="stove"]').click();
assert(doc.querySelector('.card h2')?.textContent !== undefined, 'stove editor rendered');

// --- usePose.use round-trip on the stove (ROADMAP_NEXT B2-3): positive case, unlike couch above
// which only proved the sparse "never touched" absence.
const useOffsetZ = doc.querySelector('input[data-path="usePose.use.offsetZ"]');
useOffsetZ.value = '0';
useOffsetZ.dispatchEvent(new window.Event('input', { bubbles: true }));
const useY = doc.querySelector('input[data-path="usePose.use.y"]');
useY.value = '0.05';
useY.dispatchEvent(new window.Event('input', { bubbles: true }));
assert(doc.querySelector('select[data-path^="accidents."]') === null, 'no risk rows yet — stove has no accidents[] to start');
assert([...doc.querySelectorAll('input[data-path^="clearedBy:"]')].every((box) => !box.checked), 'furniture may be got rid of by its own actions, but nothing is ticked by default');
assert(doc.querySelector('input[data-path="sellable"]').checked, 'everything is sellable unless told otherwise');

const addRiskBtn = [...doc.querySelectorAll('button')].find((b) => b.textContent === '+ Add accident risk');
assert(addRiskBtn, '"+ Add accident risk" button present on a normal asset');
addRiskBtn.click();

// --- referential sanity: accidentId dropdown only lists accident-category assets
const accidentIdSel = doc.querySelector('select[data-path="accidents.0.accidentId"]');
assert(accidentIdSel, 'accident risk row rendered after adding');
const accidentIdValues = [...accidentIdSel.options].map((o) => o.value);
assert(accidentIdValues.length === 2 && accidentIdValues.includes('fire') && accidentIdValues.includes('water_puddle'), `accidentId options are exactly the accident-category assets (${accidentIdValues})`);
assert(!accidentIdValues.includes('couch') && !accidentIdValues.includes('tv') && !accidentIdValues.includes('stove'), 'accidentId options exclude non-accident assets');
assert(accidentIdSel.value === 'fire', 'new risk row defaults to the first accident-category asset');

const triggerSel = doc.querySelector('select[data-path="accidents.0.trigger"]');
assert(triggerSel.value === 'onUse' && triggerSel.options.length === 1, 'trigger is fixed to the single "onUse" option');

const baseChanceInput = doc.querySelector('input[data-path="accidents.0.baseChancePercent"]');
baseChanceInput.value = '2';
baseChanceInput.dispatchEvent(new window.Event('input', { bubbles: true }));

let emitsEventSel = doc.querySelector('select[data-path="accidents.0.emitsEvent"]');
assert(emitsEventSel && emitsEventSel.value === '', 'risk emits-event dropdown renders blank when absent');
emitsEventSel.value = 'sink_leak'; emitsEventSel.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(window.AssetEditor.state.assets.assets.find((a) => a.id === 'stove').accidents[0].emitsEvent === 'sink_leak', 'selecting a risk event writes emitsEvent');
emitsEventSel.value = ''; emitsEventSel.dispatchEvent(new window.Event('change', { bubbles: true }));
assert(!('emitsEvent' in window.AssetEditor.state.assets.assets.find((a) => a.id === 'stove').accidents[0]), 'blank risk event selection deletes emitsEvent');
window.AssetEditor.state.assets.assets.find((a) => a.id === 'stove').accidents[0].emitsEvent = 'legacy_event';
doc.querySelector('[data-asset-id="stove"]').click();
emitsEventSel = doc.querySelector('select[data-path="accidents.0.emitsEvent"]');
assert(emitsEventSel.value === 'legacy_event' && [...emitsEventSel.options].some((o) => o.value === 'legacy_event' && o.textContent === 'legacy_event (unknown)'), 'risk emits-event preserves an authored unknown event id');
emitsEventSel.value = 'sink_leak'; emitsEventSel.dispatchEvent(new window.Event('change', { bubbles: true }));
assert([...doc.querySelectorAll('[data-feature-category="plumbing"]')].some((card) => card.textContent.includes('A plumbing leak = an onUse accident that spawns water_puddle AND emits an event.')), 'Accidents card renders the plumbing leak hint');

// placement starts "on" — no adjacentRange fields until switched to "adjacent"
assert(doc.querySelector('input[data-path="accidents.0.adjacentRange.0"]') === null, 'adjacentRange hidden while placement is "on"');
const placementSel = doc.querySelector('select[data-path="accidents.0.placement"]');
assert(placementSel.value === 'on', 'placement defaults to "on"');
placementSel.value = 'adjacent';
placementSel.dispatchEvent(new window.Event('change', { bubbles: true }));

// placement change re-renders the editor (to reveal adjacentRange) — reselect the live inputs
doc.querySelector('[data-asset-id="stove"]').click();
assert(doc.querySelector('select[data-path="accidents.0.placement"]').value === 'adjacent', 'placement change persisted across the re-render');
const rangeMin = doc.querySelector('input[data-path="accidents.0.adjacentRange.0"]');
const rangeMax = doc.querySelector('input[data-path="accidents.0.adjacentRange.1"]');
assert(rangeMin && rangeMax, 'adjacentRange fields appear once placement is "adjacent"');
rangeMin.value = '1';
rangeMin.dispatchEvent(new window.Event('input', { bubbles: true }));
rangeMax.value = '2';
rangeMax.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- modifier sub-row: var dropdown fed from stats.json needs+skills, namespace-prefixed
const addModBtn = [...doc.querySelectorAll('button')].find((b) => b.textContent === '+ Add modifier');
addModBtn.click();
const modVarSel = doc.querySelector('select[data-path="accidents.0.modifiers.0.var"]');
assert(modVarSel, 'modifier row rendered after adding');
const modVarValues = [...modVarSel.options].map((o) => o.value);
assert(modVarValues.includes('needs.hunger') && modVarValues.includes('skills.cooking'), `modifier var options are namespace-prefixed needs/skills (${modVarValues})`);
modVarSel.value = 'skills.cooking';
modVarSel.dispatchEvent(new window.Event('change', { bubbles: true }));
const pctAt0Input = doc.querySelector('input[data-path="accidents.0.modifiers.0.pctAt0"]');
pctAt0Input.value = '15';
pctAt0Input.dispatchEvent(new window.Event('input', { bubbles: true }));
const pctAtMaxInput = doc.querySelector('input[data-path="accidents.0.modifiers.0.pctAtMax"]');
pctAtMaxInput.value = '-2';
pctAtMaxInput.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- combustibility (ROADMAP_NEXT item 6): sparse round-trip on a normal (non-transient) asset
assert(doc.querySelector('input[data-path="combustibility.chancePercent"]').value === '', 'combustibility.chancePercent blank when absent');
assert(doc.querySelector('input[data-path="combustibility.delaySeconds"]').value === '', 'combustibility.delaySeconds blank when absent');
const combustChance = doc.querySelector('input[data-path="combustibility.chancePercent"]');
combustChance.value = '40';
combustChance.dispatchEvent(new window.Event('input', { bubbles: true }));
const combustDelay = doc.querySelector('input[data-path="combustibility.delaySeconds"]');
combustDelay.value = '15';
combustDelay.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- accident-category asset: ONLY the clearedBy multi-select, never the risk section
doc.querySelector('[data-asset-id="fire"]').click();
assert(doc.querySelector('select[data-path^="accidents."]') === null, 'accident-category asset never shows the risk-config section');
assert(doc.querySelector('input[data-path="combustibility.chancePercent"]') === null, 'transient-category asset never shows the Combustibility card either');
assert(doc.querySelector('input[data-path="food.hungerGain"]'), 'transient-category asset shows the sparse Food card');
assert(doc.querySelector('input[data-path="food.hungerGain"]').value === '', 'non-food transient leaves hunger gain blank');
const foodGain = doc.querySelector('input[data-path="food.hungerGain"]');
foodGain.value = '18'; foodGain.dispatchEvent(new window.Event('input', { bubbles: true }));
const perishHours = doc.querySelector('input[data-path="food.perishHours"]');
perishHours.value = '3'; perishHours.dispatchEvent(new window.Event('input', { bubbles: true }));
const clearedCb = doc.querySelector('input[data-path="clearedBy:extinguish"]');
assert(clearedCb, 'clearedBy checklist scoped to fire\'s own interactions (extinguish)');
assert(clearedCb.checked === true, 'fire\'s existing clearedBy:["extinguish"] pre-checks the box');

// --- sprite card (§7.5): only shown when the mesh path is an image, not a GLB
doc.querySelector('[data-asset-id="fire"]').click();
assert(doc.querySelector('select[data-path="sprite.orientation"]') === null, 'no sprite card while fire mesh is a .glb');
const fireMeshInput = doc.querySelector('input[data-path="mesh"]');
fireMeshInput.value = '/models/fire.gif';
fireMeshInput.dispatchEvent(new window.Event('input', { bubbles: true }));
doc.querySelector('[data-asset-id="fire"]').click(); // reselect to re-render the guarded card
assert(doc.querySelector('select[data-path="sprite.orientation"]') !== null, 'sprite card appears once mesh is an image path');
assert(doc.querySelector('select[data-path="sprite.orientation"]').value === 'billboard', 'orientation defaults to billboard when absent');
assert(doc.querySelector('input[data-path="sprite.fps"]').value === '', 'fps blank by default');
const spriteOrient = doc.querySelector('select[data-path="sprite.orientation"]');
spriteOrient.value = 'flat';
spriteOrient.dispatchEvent(new window.Event('change', { bubbles: true }));
const spriteFps = doc.querySelector('input[data-path="sprite.fps"]');
spriteFps.value = '12';
spriteFps.dispatchEvent(new window.Event('input', { bubbles: true }));

// --- save: PUT carries all edits
doc.getElementById('save').click();
await new Promise((r) => setTimeout(r, 50));
const saved = puts['assets.json'];
assert(saved, 'PUT sent to assets.json');
assert(JSON.stringify(saved.categories) === JSON.stringify(['electronics', 'door', 'appliances', 'transient', 'category_1']), 'PUT carries the edited categories array');
const savedCouch = saved.assets.find((a) => a.id === 'couch');
assert(savedCouch.buyPrice === 650, 'PUT carries edited price');
assert(savedCouch.interactions.includes('nap'), 'PUT carries toggled interaction');
assert(!('seats' in savedCouch), 'blanked sparse seats key removed');
assert(savedCouch.seatTarget === true, 'untouched seatTarget preserved');
assert(!saved.assets.some((a) => a.id === 'tv'), 'PUT reflects deletion');
assert(saved.assets.some((a) => a.id === 'lamp'), 'PUT includes new asset');
assert(doc.getElementById('save').disabled, 'save disabled after saving');
assert(savedCouch.buyable === false, 'PUT carries explicit buyable:false');
assert(savedCouch.blocksNav === false, 'PUT carries explicit blocksNav:false');
assert(savedCouch.survivalImportance === 75, 'PUT carries sparse survivalImportance');
assert(savedCouch.facingDeg === 90, 'PUT carries edited facingDeg');
assert(savedCouch.carryBone === 'mixamorig2:LeftHand', 'PUT carries the selected asset-level carry bone');
assert(savedCouch.meshFit.scale === 1.2, 'PUT carries sparse meshFit.scale');
assert(savedCouch.meshFit.yawOffsetDeg === 45, 'PUT carries sparse meshFit.yawOffsetDeg');
assert(savedCouch.meshFit.xOffset === 0.25, 'PUT carries sparse meshFit.xOffset (3-axis)');
assert(savedCouch.meshFit.zOffset === -0.5, 'PUT carries sparse meshFit.zOffset (3-axis, negative)');
assert(!('yOffset' in savedCouch.meshFit), 'untouched meshFit.yOffset stays absent (sparse superset — new axes do not force it)');
assert(savedCouch.needMultipliers && savedCouch.needMultipliers.comfort === -0.5, 'PUT carries sparse needMultipliers (negative comfort)');
assert(!('hunger' in savedCouch.needMultipliers), 'removed need multiplier key is gone (sparse deletion)');
assert(savedCouch.usePose.sit.offset[0] === 0.3 && savedCouch.usePose.sit.offset[1] === 0, 'PUT carries usePose.sit.offset');
assert(savedCouch.usePose.sit.y === 0.42, 'PUT carries usePose.sit.y');
assert(savedCouch.usePose.sit.facingDeg === 180, 'PUT carries usePose.sit.facingDeg');
assert(savedCouch.useFacingTarget[0] === 1.25 && savedCouch.useFacingTarget[1] === -0.5, 'PUT carries the custom character use-facing target');
assert(!('lie' in savedCouch.usePose), 'untouched usePose.lie stays absent (sparse, per-pose)');
assert(!('use' in savedCouch.usePose), 'untouched usePose.use stays absent (sparse, per-pose, B2-3)');
assert(
  savedCouch.useLocations.sit.length === 1 &&
  savedCouch.useLocations.sit[0].offset[0] === 0.35 && savedCouch.useLocations.sit[0].offset[1] === -0.2,
  'PUT carries the authored useLocations.sit entry (New.txt #5)',
);
assert(
  savedCouch.useLocations.lie.length === 1 && savedCouch.useLocations.lie[0].y === 0.6,
  'PUT carries the authored useLocations.lie entry',
);
const savedStoveUsePose = saved.assets.find((a) => a.id === 'stove');
assert(savedStoveUsePose.usePose.use.offset[0] === 0 && savedStoveUsePose.usePose.use.offset[1] === 0, 'PUT carries usePose.use.offset (B2-3)');
assert(savedStoveUsePose.usePose.use.y === 0.05, 'PUT carries usePose.use.y (B2-3)');
assert(!('sit' in savedStoveUsePose.usePose), 'stove usePose.use set without ever touching sit (sparse, per-pose)');
assert(savedCouch.requiresQuestUnlock === true, 'PUT carries checked requiresQuestUnlock');
assert(savedCouch.icon === 'models/icons/sofa.png', 'PUT carries the edited icon path normalized to public/-relative (AUDIT bug 18)');
assert(savedCouch.sound === 'sounds/couch_creak.wav', 'PUT carries the edited sound path normalized to public/-relative (AUDIT bug 19)');
assert(savedCouch.light.color === '#ffeeaa' && savedCouch.light.intensity === 3.5 && savedCouch.light.environmentBonus === 0.08 && savedCouch.light.defaultOn === true, 'PUT carries sparse Light card fields including night Environment bonus');
assert(!('distance' in savedCouch.light) && !('yOffset' in savedCouch.light), 'untouched Light fields stay absent');
assert(savedCouch.wallMounted.heightY === 1.8, 'PUT carries wall-mounted height');
assert(savedCouch.screenOverlay.image === 'textures/tv_screen.gif', 'PUT normalizes a pasted Windows overlay path to public/-relative');
assert(savedCouch.screenOverlay.widthMeters === 1.55 && JSON.stringify(savedCouch.screenOverlay.offset) === '[0,0.5,0]', 'PUT carries sparse overlay size + partial offset');
assert(!('when' in savedCouch.screenOverlay) && !('heightMeters' in savedCouch.screenOverlay) && !('fps' in savedCouch.screenOverlay), 'default when=ON and untouched overlay fields stay absent');
assert(savedCouch.stateMeshes.on === 'models/couch_on.glb' && !('off' in savedCouch.stateMeshes), 'PUT carries sparse stateMeshes.on only');
const savedLamp = saved.assets.find((a) => a.id === 'lamp');
assert(!('buyable' in savedLamp), 'new asset has no buyable key (defaults true)');
assert(!('blocksNav' in savedLamp), 'new asset has no blocksNav key (defaults to blocking)');
assert(!('survivalImportance' in savedLamp), 'new asset has no survivalImportance key (defaults neutral)');
assert(!('facingDeg' in savedLamp), 'new asset has no facingDeg key (defaults 0)');
assert(!('meshFit' in savedLamp), 'new asset has no meshFit key (nothing set)');
assert(!('needMultipliers' in savedLamp), 'new asset has no needMultipliers key (empty map pruned)');
assert(!('usePose' in savedLamp), 'new asset has no usePose key (nothing set)');
assert(!('useLocations' in savedLamp), 'new asset has no useLocations key (nothing set, New.txt #5)');
assert(!('requiresQuestUnlock' in savedLamp), 'new asset has no requiresQuestUnlock key (defaults unlocked)');
assert(!('icon' in savedLamp), 'new asset has no icon key (falls back to initials tile)');
assert(!('sound' in savedLamp), 'new asset has no sound key (no loop by default)');
assert(!('light' in savedLamp), 'new asset has no light block unless enabled');
assert(!('wallMounted' in savedLamp), 'new asset is not wall-mounted unless enabled');
assert(!('combustibility' in savedLamp), 'new asset has no combustibility key (set-then-cleared, pruned to absent)');
assert(savedLamp.category === 'door', 'PUT carries lamp\'s category change to door');
assert(savedLamp.door.hingeOffset[0] === -0.5 && savedLamp.door.hingeOffset[1] === 0, 'PUT carries door.hingeOffset');
assert(savedLamp.door.openAngleDeg === 100, 'PUT carries door.openAngleDeg');
assert(!('openSeconds' in savedLamp.door), 'untouched door.openSeconds stays absent (sparse, tuning fallback)');
assert(!('closeSeconds' in savedLamp.door), 'untouched door.closeSeconds stays absent (sparse, tuning fallback)');
assert(!('triggerDistance' in savedLamp.door), 'untouched door.triggerDistance stays absent (sparse, tuning fallback)');
assert(savedLamp.door.exterior === true, 'PUT carries checked door.exterior (ROADMAP_NEXT item 9)');
assert(savedLamp.door.apertureWidth === 0.9, 'PUT carries explicit door.apertureWidth (D1)');
assert(!('apertureHeight' in savedLamp.door), 'untouched door.apertureHeight stays absent (sparse, derived default)');
assert(savedLamp.door.paneNode === 'Door_Pane', 'PUT carries door.paneNode (D2)');
assert(!('paneMesh' in savedLamp.door), 'untouched door.paneMesh stays absent (sparse)');

// --- accidents (§7.3): stove's risk config round-trips exactly
const savedStove = saved.assets.find((a) => a.id === 'stove');
assert(savedStove.accidents?.length === 1, 'PUT carries the added accident risk');
const savedRisk = savedStove.accidents[0];
assert(savedRisk.accidentId === 'fire', 'PUT carries risk.accidentId');
assert(savedRisk.trigger === 'onUse', 'PUT carries risk.trigger');
assert(savedRisk.baseChancePercent === 2, 'PUT carries risk.baseChancePercent');
assert(savedRisk.emitsEvent === 'sink_leak', 'PUT carries sparse risk.emitsEvent');
assert(savedRisk.placement === 'adjacent', 'PUT carries risk.placement after the switch');
assert(savedRisk.adjacentRange[0] === 1 && savedRisk.adjacentRange[1] === 2, 'PUT carries risk.adjacentRange');
assert(savedRisk.modifiers.length === 1, 'PUT carries the added modifier');
assert(savedRisk.modifiers[0].var === 'skills.cooking', 'PUT carries modifier.var');
assert(savedRisk.modifiers[0].pctAt0 === 15, 'PUT carries modifier.pctAt0');
assert(savedRisk.modifiers[0].pctAtMax === -2, 'PUT carries modifier.pctAtMax');
assert(savedStove.combustibility.chancePercent === 40, 'PUT carries combustibility.chancePercent');
assert(savedStove.combustibility.delaySeconds === 15, 'PUT carries combustibility.delaySeconds');

const savedFire = saved.assets.find((a) => a.id === 'fire');
assert(JSON.stringify(savedFire.clearedBy) === JSON.stringify(['extinguish']), 'PUT preserves fire\'s untouched clearedBy');
assert(savedFire.mesh === 'models/fire.gif', 'PUT carries fire mesh path normalized to public/-relative (AUDIT bug 20)');
assert(savedFire.sprite.orientation === 'flat', 'PUT carries sprite.orientation');
assert(savedFire.sprite.fps === 12, 'PUT carries sprite.fps');
assert(savedFire.food.hungerGain === 18 && savedFire.food.perishHours === 3, 'PUT carries transient food fields');
const savedWaterPuddle = saved.assets.find((a) => a.id === 'water_puddle');
assert(!('accidents' in savedWaterPuddle), 'accident-category asset never gets an accidents[] key');
assert(!('sprite' in savedWaterPuddle), 'untouched accident asset (still a .glb mesh) has no sprite key');

// --- search filters sidebar
const search = doc.getElementById('search');
search.value = 'lam';
search.dispatchEvent(new window.Event('input', { bubbles: true }));
const visible = doc.querySelectorAll('.asset-item');
assert(visible.length === 1 && visible[0].dataset.assetId === 'lamp', 'search narrows sidebar to lamp');

console.log('ALL ASSET-EDITOR TESTS PASSED');

function assert(cond, msg) {
  if (!cond) { console.error('FAIL:', msg); process.exit(1); }
}
