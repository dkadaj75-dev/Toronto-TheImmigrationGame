// The guided opening (PROJECT_CONTEXT.md §7.85): step order, reveal rules, quiet notifications, saves,
// and that the shipped steps can actually be done in the starting home.
import { readFileSync } from 'node:fs';
import { clearSpot, GuideRunner, guideText, type GuideData, type ScreenRect } from '../game/guide';
import type { EvalContext } from '../game/quests';
import type { AssetsData, InteractionsData, MapData, NotificationsData, TuningData } from '../game/data';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'ok' : 'FAIL'}: ${name}`); if (!ok) failed++; };
const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(`../data/${path}`, import.meta.url), 'utf8')) as T;
const ctx = (counters: Record<string, number> = {}, vars: EvalContext['vars'] = {}): EvalContext =>
  ({ needs: {}, skills: {}, funds: 0, time: { hour: 8, day: 1 }, vars, quests: {}, counters });

const fixture: GuideData = {
  welcome: { title: 'Hi', body: '', startLabel: 'Go', skipLabel: 'No' },
  steps: [
    { id: 'a', title: 'A', text: '{Tap} it', done: { var: 'counters.a', gte: 1 } },
    { id: 'b', title: 'B', text: 'b', done: { var: 'counters.b', gte: 1 } },
  ],
  reveal: [{ ui: 'needs', step: 'a' }, { ui: 'phone', step: 'b' }, { ui: 'quests' }],
  quiet: ['questStarted'],
};
{
  const guide = new GuideRunner(() => fixture);
  check('starts on the welcome card with everything hidden', guide.phase === 'welcome' && guide.hiddenUi().join() === 'needs,phone,quests');
  check('nothing is taught before the player says yes', guide.tick(ctx({ a: 1 })) === null && guide.step === null);
  guide.begin();
  check('first step is up, and shows only its own HUD part', guide.step?.id === 'a' && guide.number === 1 && guide.hiddenUi().join() === 'phone,quests');
  check('an unfinished step stays', guide.tick(ctx()) === null && guide.step?.id === 'a');
  check('one finished step at a time, even when both are already true', guide.tick(ctx({ a: 1, b: 1 }))?.id === 'a' && guide.step?.id === 'b');
  check('quiet while running', guide.isQuiet('questStarted') && !guide.isQuiet('billsArrived'));
  const saved = JSON.parse(JSON.stringify(guide.serialize()));
  const loaded = new GuideRunner(() => fixture); loaded.restore(saved);
  check('a save made mid-tour continues on the same step', loaded.phase === 'running' && loaded.step?.id === 'b');
  check('the last step ends the tour and shows everything', guide.tick(ctx({ b: 1 }))?.id === 'b' && guide.phase === 'over' && !guide.hiddenUi().length && !guide.isQuiet('questStarted'));
  loaded.restore({ over: true });
  check('a finished tour stays finished', loaded.phase === 'over' && loaded.step === null);
  loaded.restore({ over: false, step: 'gone' }); loaded.tick(ctx());
  check('a step the designer deleted ends the tour instead of trapping the player', loaded.phase === 'over');
}
{
  const guide = new GuideRunner(() => fixture); guide.skip();
  check('skipping shows everything at once', guide.phase === 'over' && !guide.hiddenUi().length);
  check('no guide file, no guide', new GuideRunner(() => undefined).phase === 'over');
  check('the text follows the device', guideText('{Tap} or {tap}, {zoom}', true) === 'Tap or tap, pinch' && guideText('{Tap} or {tap}, {zoom}', false) === 'Click or click, scroll');
}

// ---- the thing a step talks about must not lie under the card that talks about it
{
  const phone = { width: 667, height: 375 }, card: ScreenRect = [172, 54, 496, 124], needs: ScreenRect = [5, 5, 211, 204], clock: ScreenRect = [240, 330, 427, 370];
  const covered = (thing: ScreenRect, at: { x: number; y: number }, panels: ScreenRect[]) => {
    const w = (thing[2] - thing[0]) / 2, h = (thing[3] - thing[1]) / 2;
    return panels.some((p) => at.x + w > p[0] && at.x - w < p[2] && at.y + h > p[1] && at.y - h < p[3]) || at.x < w || at.y < h || at.x + w > phone.width || at.y + h > phone.height;
  };
  const fridge: ScreenRect = [440, 80, 500, 190], panels = [card, needs, clock];
  const at = clearSpot(fridge, panels, phone);
  check('a covered fridge gets a free place', !!at && !covered(fridge, at, panels));
  check('a thing in plain sight stays where it is', clearSpot([520, 150, 580, 260], panels, phone) === null);
  check('one that is off screen comes in', !covered(fridge, clearSpot([900, 100, 960, 210], panels, phone)!, panels));
  const huge = clearSpot([0, 0, 640, 360], panels, phone);
  check('something bigger than the free room still gets the best there is', !!huge && huge.x >= 0 && huge.x <= phone.width);
}

// ---- the shipped opening
const data = read<GuideData>('guide.json');
const assets = read<AssetsData>('assets.json').assets, actions = read<InteractionsData>('interactions.json').actions;
const tuning = read<TuningData>('tuning.json'), notifications = read<NotificationsData>('notifications.json');
const start = read<MapData>(`maps/${tuning.map?.active ?? 'condo'}.json`);
const placed = new Set([...start.placedObjects.map((object) => object.asset), ...(start.doors ?? []).map((door) => door.assetId ?? '')]);
const leaves = (condition: unknown): string[] => {
  const node = condition as { all?: unknown[]; any?: unknown[]; var?: string };
  return node.var ? [node.var] : [...(node.all ?? []), ...(node.any ?? [])].flatMap(leaves);
};
check('short: at most six steps', data.steps.length > 0 && data.steps.length <= 6);
check('step ids are unique', new Set(data.steps.map((step) => step.id)).size === data.steps.length);
for (const step of data.steps) {
  if (step.assets) check(`${step.id}: something to point at stands in the first home`, step.assets.some((id) => placed.has(id)));
  for (const path of leaves(step.done)) {
    const action = /^counters\.action\.(.+)$/.exec(path)?.[1];
    if (!action) continue;
    check(`${step.id}: "${action}" is a real action`, actions.some((entry) => entry.id === action));
    const offeredBy = assets.filter((asset) => asset.interactions.includes(action)).map((asset) => asset.id);
    const spawned = actions.filter((entry) => entry.spawnsAsset?.actionId === action && assets.some((asset) => placed.has(asset.id) && asset.interactions.includes(entry.id)));
    check(`${step.id}: it can be done at home`, offeredBy.some((id) => placed.has(id)) || spawned.length > 0);
  }
}
check('every reveal names a real step, or none', (data.reveal ?? []).every((entry) => !entry.step || data.steps.some((step) => step.id === entry.step)));
check('quiet ids are real notifications', (data.quiet ?? []).every((id) => id in notifications.events));
check('the welcome card is the only thing that stops the game at the start', ['questStarted', 'questCompleted', 'questReceived'].every((id) => notifications.events[id].tier !== 'modal'));
check('what a step teaches is not done by free will first', data.steps.every((step) => step.yourMove || !leaves(step.done).some((path) => path.startsWith('counters.action.'))));
{
  const runner = new GuideRunner(() => data);
  check('free will waits on the welcome card', runner.yourMove);
  runner.begin();
  check('and while the first step is explained', runner.yourMove === !!data.steps[0].yourMove);
  runner.skip();
  check('and is let loose afterwards', !runner.yourMove);
}
check('nobody burns down the kitchen while learning to use it', (tuning.fire?.safeDays ?? 0) >= 1);
if (failed) { console.error(`${failed} failed`); process.exit(1); }
console.log('guide.test: all passed');
