// actionmenu.ts — how many choices one tap offers at once.
//
// Like the pie menus this game grew up with: a short ring of choices, where "Funny…" opens a second
// ring instead of everything appearing together. Pure; ui.ts draws the result.

import type { ActionDef } from './data';

export interface ActionMenuGroup { id: string; name: string }

export interface ActionMenuConfig {
  /** Rings in the order they are shown; an action joins one through its `menuGroup`. */
  groups: ActionMenuGroup[];
  /** Up to this many choices are simply listed, without groups. */
  flatUpTo: number;
  /** Most choices inside one group. */
  maxPerGroup: number;
}

export type ActionMenuEntry = { action: ActionDef } | { group: ActionMenuGroup; actions: ActionDef[] };

/** Ungrouped choices stay in the first ring; a group with a single choice is just that choice. */
export function menuEntries(actions: readonly ActionDef[], config?: ActionMenuConfig | null): ActionMenuEntry[] {
  if (!config || actions.length <= config.flatUpTo) return actions.map((action) => ({ action }));
  const known = new Set(config.groups.map((group) => group.id));
  const entries: ActionMenuEntry[] = [];
  for (const group of config.groups) {
    const members = actions.filter((action) => action.menuGroup === group.id);
    if (members.length === 1) entries.push({ action: members[0] });
    else if (members.length) entries.push({ group, actions: members });
  }
  return [...entries, ...actions.filter((action) => !action.menuGroup || !known.has(action.menuGroup)).map((action) => ({ action }))];
}
