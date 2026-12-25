// tool-forms.test.mjs — the FieldKit cards (tools/fields.js) in every tool that uses them, run
// against the live data files: rendering must never change the data, and an edit must reach the PUT.
// Run: node test/tool-forms.test.mjs
import { JSDOM } from 'jsdom';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const shared = ['condition-builder', 'fields', 'pathnorm'].map((name) => read(`tools/${name}.js`));
let failures = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '  ok ' : 'FAIL '} ${name}${ok ? '' : ` ${detail}`}`); if (!ok) failures++; };

async function open(page, query = '') {
  const puts = {}, errors = [];
  const dom = new JSDOM(read(`tools/${page}.html`), {
    url: `http://localhost:5173/tools/${page}.html${query}`, runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(window) {
      window.confirm = () => true;
      window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (_, key) => key === 'measureText' ? () => ({ width: 1 }) : () => ({ addColorStop() {} }), set: () => true });
      window.addEventListener('error', (event) => errors.push(event.message));
      window.fetch = async (url, options = {}) => {
        const file = String(url).replace(/^\/api\/data\//, '').replace(/\?.*/, '');
        if (options.method === 'PUT') { puts[file] = JSON.parse(options.body); return { ok: true, status: 200, json: async () => ({}) }; }
        if (url === '/api/maps') return { ok: true, status: 200, json: async () => ({ maps: readdirSync(new URL('../data/maps', import.meta.url)).map((name) => name.replace('.json', '')) }) };
        const ok = existsSync(new URL(`../data/${file}`, import.meta.url)) && file.endsWith('.json');
        return { ok, status: ok ? 200 : 404, json: async () => ok ? JSON.parse(read(`data/${file}`)) : [], text: async () => '' };
      };
      for (const source of shared) window.eval(source);
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 150));
  const { window } = dom, doc = window.document;
  const find = (path) => doc.querySelector(`[data-path="${path}"]`);
  const set = (path, value) => {
    const input = find(path);
    if (!input) { check(`${page}: field ${path} exists`, false); return; }
    if (input.type === 'checkbox') input.checked = value; else input.value = value;
    input.dispatchEvent(new window.Event(input.tagName === 'SELECT' || input.type === 'checkbox' ? 'change' : 'input', { bubbles: true }));
  };
  const click = (selector) => { const node = doc.querySelector(selector); if (node) node.click(); else check(`${page}: ${selector} exists`, false); };
  return { window, doc, puts, errors, find, set, click };
}
const data = (file) => JSON.parse(read(`data/${file}`));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---- events
{
  const t = await open('events'); const tool = t.window.EventEditor;
  for (const event of tool.state.events.events) { tool.state.selected = event.id; tool.renderEditor(); }
  check('events: rendering every event leaves the file untouched', same(tool.state.events, data('events.json')));
  const known = new Set(tool.EFFECT_TYPES.map((effect) => effect.type));
  const used = data('events.json').events.flatMap((event) => [...event.effects, ...(event.choices ?? []).flatMap((c) => [...c.effects, ...(c.failEffects ?? [])])]);
  check('events: every effect type in the data can be edited', used.every((effect) => known.has(effect.type)), used.find((effect) => !known.has(effect.type))?.type);
  tool.state.selected = 'life_cousin_guy'; tool.renderEditor();
  t.set('event.choices.0.chancePercent', '40'); t.set('event.choices.0.effects.0.amount', '-450'); t.set('event.random.places', 'lot, home');
  t.click('[data-action="add:event.choices.1.effects"]'); t.set('event.choices.1.effects.2.type', 'grantContact'); t.set('event.choices.1.effects.2.npc', 'camilo');
  await tool.save();
  const saved = t.puts['events.json'].events.find((event) => event.id === 'life_cousin_guy');
  check('events: odds, effect amounts and places are saved', saved.choices[0].chancePercent === 40 && saved.choices[0].effects[0].amount === -450 && same(saved.random.places, ['lot', 'home']));
  check('events: a new effect inside an answer is saved', saved.choices[1].effects[2].type === 'grantContact' && saved.choices[1].effects[2].npc === 'camilo');
  check('events: no page errors', !t.errors.length, t.errors[0]);
}
// ---- progress
{
  const t = await open('progress'); const tool = t.window.ProgressEditor;
  for (const kind of ['achievements', 'endings']) for (const entry of tool.state.progress[kind]) tool.select(kind, entry.id);
  check('progress: rendering everything leaves the file untouched', same(tool.state.progress, data('progress.json')));
  check('progress: the winning ending names the event that shows it', tool.firedBy('citizen').length > 0);
  tool.select('endings', 'deported');
  check('progress: endings the game needs cannot be deleted', t.doc.querySelector('#delete').disabled);
  t.click('#newAchievement'); await tool.save();
  check('progress: an achievement without a condition is refused', !t.puts['progress.json'] && /needs at least one/.test(t.doc.querySelector('#status').textContent));
  t.doc.querySelector('#delete').click(); tool.select('achievements', 'employed'); t.set('achievements.name', 'Hairnet!'); await tool.save();
  check('progress: edits are saved whole', t.puts['progress.json'].achievements[0].name === 'Hairnet!' && t.puts['progress.json'].achievements.length === data('progress.json').achievements.length);
  check('progress: no page errors', !t.errors.length, t.errors[0]);
}
// ---- first steps
{
  const t = await open('guide'); const tool = t.window.GuideEditor;
  for (const id of ['welcome', 'screen', 'pace', ...tool.state.guide.steps.map((step) => step.id)]) tool.select(id);
  check('guide: rendering everything leaves both files untouched', same(tool.state.guide, data('guide.json')) && same(tool.state.tuning, data('tuning.json')));
  tool.select('eat'); t.set('step.title', 'Eat!'); tool.select('screen'); t.set('reveal.buy-button', 'eat'); tool.select('pace'); t.set('side.gapHours', '9');
  await tool.save();
  check('guide: a step, a HUD part and the pace are saved in their files', t.puts['guide.json']?.steps[1].title === 'Eat!'
    && t.puts['guide.json'].reveal.some((entry) => entry.ui === 'buy-button' && entry.step === 'eat') && t.puts['tuning.json']?.quests.side.gapHours === 9);
  tool.select('eat'); t.click('#delete');
  check('guide: deleting a step never leaves a HUD part waiting for it', tool.state.guide.reveal.every((entry) => !entry.step || tool.state.guide.steps.some((step) => step.id === entry.step)));
  t.click('#newStep'); await tool.save();
  check('guide: a step without a condition is refused', /needs at least one/.test(t.doc.querySelector('#status').textContent));
  check('guide: no page errors', !t.errors.length, t.errors[0]);
}
// ---- social
{
  const t = await open('social'); const tool = t.window.SocialTool;
  check('social: rendering leaves both files untouched', same(tool.state.npcs, data('npcs.json')) && same(tool.state.social, data('social.json')));
  t.set('npc.amara.bio', 'New bio'); t.set('npc.Mahmoud.look.colors.top', '#123456'); t.set('social.chat.topics', 'icons/talk/rent.svg\nicons/talk/skull.svg');
  const index = tool.state.social.interactions.findIndex((entry) => entry.id === 'buy_round'); t.set(`interactions.${index}.cost`, '20');
  await tool.save();
  const saved = (id) => t.puts['npcs.json'].npcs.find((npc) => npc.id === id);
  check('social: speech bubble pictures are saved', t.puts['social.json'].chat.topics.join() === 'icons/talk/rent.svg,icons/talk/skull.svg');
  check('social: bio, clothes and price are saved', saved('amara').bio === 'New bio' && saved('Mahmoud').look.colors.top === '#123456' && t.puts['social.json'].interactions[index].cost === 20);
}
// ---- quests, career
{
  const t = await open('quests'); const before = data('quests.json');
  t.set('quest.hint', 'Do the thing'); t.doc.querySelector('#save').click(); await new Promise((r) => setTimeout(r, 20));
  check('quests: only the hint changed', same({ ...before.quests[0], hint: 'Do the thing' }, t.puts['quests.json'].quests[0]));
  const c = await open('career'); c.set('visa.fee', '75'); c.doc.querySelector('#save').click(); await new Promise((r) => setTimeout(r, 20));
  check('career: application fee is saved', c.puts['visas.json']?.visas.some((visa) => visa.fee === 75));
}
// ---- map lot card, asset moving parts
{
  const t = await open('map', '?map=la_rumba');
  const select = t.doc.querySelector('#map-select'); select.value = 'la_rumba'; select.dispatchEvent(new t.window.Event('change')); await new Promise((r) => setTimeout(r, 80));
  check('map: the lot card shows the live opening hours', t.find('map.lot.openHours.from')?.value === String(data('maps/la_rumba.json').lot.openHours.from), t.find('map.lot.openHours.from')?.value);
  t.set('map.lot.fare', '5'); t.set('map.lot.crowd.doing.0.weight', '7'); t.set('map.lot.staff.0.pos.0', '3.5');
  t.doc.querySelector('#save').click(); await new Promise((r) => setTimeout(r, 40));
  const saved = t.puts['maps/la_rumba.json']?.lot, before = data('maps/la_rumba.json').lot;
  check('map: the fare is saved', saved?.fare === 5);
  check('map: what people do and where staff stand is saved, the rest stays', saved?.crowd.doing[0].weight === 7 && saved.staff[0].pos[0] === 3.5 && saved.staff[0].pos[1] === before.staff[0].pos[1]
    && same(saved.crowd.doing.slice(1), before.crowd.doing.slice(1)));
  check('map: no page errors', !t.errors.length, t.errors[0]);
  const a = await open('assets'); a.click('[data-asset-id="fridge"]');
  a.set('asset.movingParts.0.angleDeg', '-60');
  a.click('[data-asset-id="stove"]');
  const spots = data('assets.json').assets.find((asset) => asset.id === 'stove').workSpots;
  check('assets: the burners are listed', a.find('asset.workSpots')?.value.split('\n').length === spots.length, a.find('asset.workSpots')?.value);
  a.set('asset.workSpots', '-0.1, 1.02, -0.2\n0.1 1.02\n0.1, 1.02, 0.2');
  a.click('[data-action="add:asset.puffs"]'); a.set('asset.puffs.0.push.1', '0.5'); a.set('asset.puffs.0.actions', 'cook');
  a.doc.querySelector('#save').click(); await new Promise((r) => setTimeout(r, 40));
  check('assets: the door angle is saved', a.puts['assets.json']?.assets.find((asset) => asset.id === 'fridge')?.movingParts[0].angleDeg === -60);
  const stove = a.puts['assets.json']?.assets.find((asset) => asset.id === 'stove');
  check('assets: burners are saved, half a line is not', same(stove?.workSpots, [[-0.1, 1.02, -0.2], [0.1, 1.02, 0.2]]), JSON.stringify(stove?.workSpots));
  check('assets: steam is saved', stove?.puffs?.[0].push[1] === 0.5 && same(stove.puffs[0].actions, ['cook']), JSON.stringify(stove?.puffs));
  check('assets: no page errors', !a.errors.length, a.errors[0]);
}
if (failures) { console.error(`${failures} FAILURE(S)`); process.exit(1); }
console.log('All tool-forms checks passed.');
process.exit(0);
