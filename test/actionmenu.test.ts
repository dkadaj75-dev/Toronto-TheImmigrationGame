// actionmenu.test.ts — short menus: groups, back, and what a relationship unlocks. Run: npx tsx test/actionmenu.test.ts
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { menuEntries, type ActionMenuConfig } from '../game/actionmenu';
import { RelationshipState, levelName, type SocialData } from '../game/social';
import { availableSocialInteractions, shortlist, socialActionDef } from '../game/social-interactions';
import type { ActionDef } from '../game/data';

let failures = 0;
const check = (name: string, ok: boolean, detail: unknown = '') => {
  if (ok) console.log(`  ok  ${name}`); else { failures++; console.error(`FAIL  ${name} ${String(detail)}`); }
};
const act = (id: string, menuGroup?: string) => ({ id, name: id, menuGroup }) as unknown as ActionDef;
const config: ActionMenuConfig = { groups: [{ id: 'nice', name: 'Nice' }, { id: 'mean', name: 'Mean' }], flatUpTo: 3, maxPerGroup: 2 };
const text = (entries: ReturnType<typeof menuEntries>) => entries.map((entry) => ('group' in entry ? `${entry.group.name}[${entry.actions.map((a) => a.id)}]` : entry.action.id)).join(' ');

console.log('actionmenu.test — rings');
{
  const few = [act('a', 'nice'), act('b', 'mean'), act('c')];
  check('a short list stays a plain list', text(menuEntries(few, config)) === 'a b c');
  const many = [act('a', 'nice'), act('b', 'mean'), act('c', 'nice'), act('leave'), act('odd', 'unknown')];
  check('a long one splits, a group of one is just that choice', text(menuEntries(many, config)) === 'Nice[a,c] b leave odd', text(menuEntries(many, config)));
  check('no groups authored: nothing changes', text(menuEntries(many)) === 'a b c leave odd');
}

console.log('actionmenu.test — what a relationship unlocks');
{
  const social = JSON.parse(readFileSync(new URL('../data/social.json', import.meta.url), 'utf8')) as SocialData;
  const offered = (score: number | null) => {
    const relationships = new RelationshipState(social);
    if (score !== null) relationships.set('x', score);
    return availableSocialInteractions('x', relationships, social);
  };
  const rings = (score: number | null) => menuEntries(offered(score).filter((entry) => !entry.special).map(socialActionDef), social.menu);
  const has = (score: number | null, id: string) => offered(score).some((entry) => entry.id === id);

  check('somebody new gets a handful of openers, nothing else', offered(null).filter((entry) => !entry.special).every((entry) => entry.meeting) && rings(null).length <= 5);
  check('introductions happen once', offered(2).every((entry) => entry.meeting !== 'first'));
  for (const score of [null, 1, 10, 35, 65, 90, -20, -60]) {
    const ring = rings(score);
    const widest = Math.max(...ring.map((entry) => ('group' in entry ? entry.actions.length : 1)));
    check(`at ${score ?? 'first sight'}: at most 5 choices, then at most 4`, ring.length <= 5 && widest <= 4 && ring.length > 0, `${ring.length} / ${widest}`);
  }
  check('favours need an acquaintance', !has(2, 'exchange_numbers') && has(10, 'exchange_numbers'));
  check('hugs need a friend', !has(20, 'hug') && has(35, 'hug'));
  check('kisses need more than a friend', !has(35, 'Kiss') && has(65, 'Kiss'));
  check('nobody proposes to an acquaintance', !has(35, 'propose') && has(90, 'propose'));
  check('people who dislike you can be apologised to', has(-20, 'apologize') && !has(10, 'apologize'));
  check('weather talk makes room for better topics', has(10, 'small_talk') && !has(40, 'small_talk'));
  const groups = new Set(social.menu!.groups.map((group) => group.id));
  const lost = social.interactions.filter((entry) => entry.group && !groups.has(entry.group)).map((entry) => entry.id);
  check('every group an interaction names exists', !lost.length, lost.join());
  check('levels have readable names', social.relationship.levels.every((level) => levelName(level.id, social).length > 2) && levelName('good_friend', social) === 'Good friend');
  const flat = { ...social, menu: undefined };
  check('without a menu config nothing is cut', shortlist(social.interactions, flat).length === social.interactions.length);
}

console.log('actionmenu.test — on screen');
{
  const { window } = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'http://localhost:5173/', pretendToBeVisual: true });
  Object.assign(globalThis, {
    window, document: window.document, HTMLElement: window.HTMLElement, HTMLButtonElement: window.HTMLButtonElement,
    Node: window.Node, Event: window.Event, location: window.location, getComputedStyle: window.getComputedStyle.bind(window),
  });
  const { Hud } = await import('../game/ui');
  const { SimStats } = await import('../game/stats');
  const hud = new Hud(new SimStats({ needs: [], skills: [], personality: [] }));
  const menu = document.getElementById('action-menu')!;
  const labels = () => [...menu.querySelectorAll('button')].map((button) => button.textContent);
  let picked = '';
  hud.showActionMenu({ name: 'Amara' }, [act('a', 'nice'), act('b', 'mean'), act('c', 'nice'), act('d')], (action) => { picked = action.id; }, { menu: config, detail: 'Friend · 34' });
  check('the first ring shows groups', labels().join() === 'Nice…,b,d,Cancel', labels().join());
  check('and how close you are', menu.querySelector('.am-detail')?.textContent === 'Friend · 34');
  menu.querySelectorAll('button')[0].click();
  check('a group opens its own ring', labels().join() === 'a,c,‹ Back', labels().join());
  menu.querySelectorAll('button')[2].click();
  check('back returns to the first ring', labels()[0] === 'Nice…' && menu.classList.contains('open'));
  menu.querySelectorAll('button')[0].click();
  menu.querySelectorAll('button')[1].click();
  check('picking inside a group works and closes the menu', picked === 'c' && !menu.classList.contains('open'), picked);

  // While the player reads the menu, she may well sit down by herself.
  const chip = document.getElementById('activity-chip')!;
  hud.showActivity('Read');
  hud.showActionMenu({ name: 'Stinky Fridge' }, [act('eat')], (action) => { picked = action.id; });
  check('the Stop chip waits behind an open menu', chip.classList.contains('open') && chip.classList.contains('behind-menu'));
  hud.showActivity('Sit');
  check('what she starts by herself does not close it', menu.classList.contains('open') && labels().join() === 'eat,Cancel', labels().join());
  menu.querySelectorAll('button')[1].click();
  check('and the chip is back when it closes', !menu.classList.contains('open') && !chip.classList.contains('behind-menu') && chip.textContent!.startsWith('Sit'));
}

if (failures) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log('\nall actionmenu tests passed');
