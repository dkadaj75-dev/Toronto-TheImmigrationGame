// crowdlife.ts — what people in public places do while nobody talks to them.
//
// Pure logic: a map's `lot.crowd.doing` lists activities ("sit with a coffee", "chat", "stare at the
// number"), and every person draws one, walks there, does it for a while and draws another. Bodies are
// moved through the small CrowdBody interface (game/crowd.ts implements it with the real ones).

export interface CrowdActivity {
  /** Action done on a thing that offers it ("sit", "run_treadmill"), the way the player would. */
  do?: string;
  /** Or: stand by this kind of thing (on it, if it is flat). Neither = right where they are. */
  at?: string;
  /** Movement to use instead of the action's own (a state of tuning.character.clipMap). */
  animation?: string;
  /** Thing in their hand (asset id). */
  holding?: string;
  /** With somebody else who is free: they meet and take turns. */
  chat?: boolean;
  /** Shortest and longest time, in seconds at normal speed (like an action's duration). */
  seconds?: [number, number];
  /** How often, compared with the others. 1 if absent. */
  weight?: number;
}

/** Someone who works here: always present, always at the same spot. */
export interface StaffPost {
  npc: string;
  pos: [number, number];
  facingDeg: number;
  /** What they do there: at their spot, or with a thing (`do`), like a librarian at her desk. */
  doing?: CrowdActivity[];
}

export interface ChatRules {
  /** How long one person speaks before the other answers. */
  secondsPerTurn: number;
  /** Pictures that appear in their speech bubbles. */
  topics: string[];
  bubbleSeconds: number;
  bubbleMeters: number;
}
export const CHAT_DEFAULTS: ChatRules = { secondsPerTurn: 2.8, topics: [], bubbleSeconds: 2.2, bubbleMeters: 0.46 };
export function chatRules(authored: Partial<ChatRules> | undefined): ChatRules { return { ...CHAT_DEFAULTS, ...authored }; }

/** When a map says nothing: company, or a phone. */
export const DEFAULT_ACTIVITIES: CrowdActivity[] = [
  { chat: true, seconds: [10, 24], weight: 2 },
  { do: 'sit', seconds: [12, 30], weight: 2 },
  { animation: 'phone_text', holding: 'smartphone', seconds: [6, 15] },
];
const DEFAULT_POST: CrowdActivity[] = [{ animation: 'idle', seconds: [5, 14], weight: 2 }, { animation: 'stand_use', seconds: [3, 7] }];
const DEFAULT_SECONDS: [number, number] = [8, 20];
/** A breath between two activities. */
const PAUSE: [number, number] = [0.2, 1.6];

export type Rng = () => number;

export function drawSeconds(range: [number, number] | undefined, rng: Rng): number {
  const [low, high] = range ?? DEFAULT_SECONDS;
  return Math.max(0, low + Math.max(0, high - low) * rng());
}

/** Weighted draw among the activities that `possible` accepts. */
export function drawActivity(list: readonly CrowdActivity[], rng: Rng, possible: (activity: CrowdActivity) => boolean = () => true): CrowdActivity | null {
  const open = list.filter((activity) => (activity.weight ?? 1) > 0 && possible(activity));
  let ticket = rng() * open.reduce((sum, activity) => sum + (activity.weight ?? 1), 0);
  for (const activity of open) {
    ticket -= activity.weight ?? 1;
    if (ticket < 0) return activity;
  }
  return open[open.length - 1] ?? null;
}

export interface CrowdBody {
  readonly id: string;
  /** Inside, and not busy with the player. */
  readonly available: boolean;
  readonly moving: boolean;
  /** Walks up to a free thing and uses it. False = there is none. `atOnce`: be there already. */
  use(activity: CrowdActivity, atOnce: boolean): boolean;
  /** Walks to a free spot by (or on) a thing. */
  standBy(activity: CrowdActivity, atOnce: boolean): boolean;
  /** Walks up to somebody, to talking distance. */
  approach(other: CrowdBody, atOnce: boolean): boolean;
  returnToPost(post: StaffPost, atOnce: boolean): void;
  /** Null animation = whatever the action itself uses. */
  perform(animation: string | null, holding: string | null): void;
  faceEachOther(other: CrowdBody): void;
  /** Speech bubble. */
  say(topic: string): void;
  /** Stop, stand up, empty hands. */
  rest(): void;
}

interface Doing {
  activity: CrowdActivity;
  phase: 'walking' | 'waiting' | 'doing';
  secondsLeft: number;
  partner?: string;
  /** Chat only: seconds until the other one speaks, and whether this person has the word. */
  turnLeft?: number;
  speaking?: boolean;
}

export interface CrowdRules { activities: () => readonly CrowdActivity[]; chat: () => ChatRules; post: (id: string) => StaffPost | null }

export class CrowdLife {
  private doing = new Map<string, Doing>();
  private pause = new Map<string, number>();
  private last = new Map<string, CrowdActivity>();

  constructor(private rules: CrowdRules, private rng: Rng = Math.random) {}

  activityOf(id: string): CrowdActivity | null { return this.doing.get(id)?.activity ?? null; }
  partnerOf(id: string): string | null { return this.doing.get(id)?.partner ?? null; }

  /** `settled`: was here before the player walked in, so already in the middle of something. */
  tick(seconds: number, bodies: readonly CrowdBody[], settled: (id: string) => boolean = () => false): void {
    const byId = new Map(bodies.map((body) => [body.id, body]));
    for (const id of [...this.doing.keys()]) if (!byId.get(id)?.available) this.drop(id, byId);
    for (const body of bodies) {
      if (!body.available) { this.pause.delete(body.id); continue; }
      const current = this.doing.get(body.id);
      if (current) this.advance(body, current, seconds, byId);
      else {
        const left = (this.pause.get(body.id) ?? 0) - seconds;
        const atOnce = settled(body.id);
        if (left > 0 && !atOnce) { this.pause.set(body.id, left); continue; }
        this.pause.delete(body.id);
        this.begin(body, bodies, atOnce);
      }
    }
  }

  /** Somebody else needs that chair: off they go. */
  interrupt(id: string, bodies: readonly CrowdBody[]): void { this.drop(id, new Map(bodies.map((body) => [body.id, body]))); }
  clear(): void { this.doing.clear(); this.pause.clear(); this.last.clear(); }

  private drop(id: string, byId: ReadonlyMap<string, CrowdBody>): void {
    const ending = this.doing.get(id);
    if (!ending) return;
    this.doing.delete(id);
    byId.get(id)?.rest();
    this.pause.set(id, drawSeconds(PAUSE, this.rng));
    if (ending.partner && this.doing.get(ending.partner)?.partner === id) this.drop(ending.partner, byId);
  }

  private begin(body: CrowdBody, bodies: readonly CrowdBody[], atOnce: boolean): void {
    const post = this.rules.post(body.id);
    if (post) {
      const work = post.doing?.length ? post.doing : DEFAULT_POST;
      let activity = drawActivity(work, this.rng);
      if (activity?.do && !body.use(activity, atOnce)) activity = drawActivity(work, this.rng, (other) => !other.do);
      if (!activity?.do) body.returnToPost(post, atOnce);
      this.start(body, activity ?? DEFAULT_POST[0]);
      return;
    }
    const authored = this.rules.activities();
    const all = authored.length ? authored : DEFAULT_ACTIVITIES;
    const tried = new Set<CrowdActivity>();
    const last = this.last.get(body.id);
    if (last && all.length > 1) tried.add(last); // not the same thing twice in a row
    for (;;) {
      const activity = drawActivity(all, this.rng, (candidate) => !tried.has(candidate));
      if (!activity) break;
      tried.add(activity);
      if (activity.chat ? this.beginChat(body, bodies, activity, atOnce) : activity.do ? body.use(activity, atOnce) : body.standBy(activity, atOnce)) {
        if (!activity.chat) this.start(body, activity);
        return;
      }
    }
    this.pause.set(body.id, drawSeconds(PAUSE, this.rng));
  }

  private start(body: CrowdBody, activity: CrowdActivity): void {
    this.last.set(body.id, activity);
    this.doing.set(body.id, { activity, phase: 'walking', secondsLeft: drawSeconds(activity.seconds, this.rng) });
  }

  private beginChat(body: CrowdBody, bodies: readonly CrowdBody[], activity: CrowdActivity, atOnce: boolean): boolean {
    const free = bodies.filter((other) => {
      if (other === body || !other.available || other.moving || this.rules.post(other.id)) return false;
      const theirs = this.doing.get(other.id);
      return !theirs || (theirs.phase === 'doing' && !theirs.activity.do && !theirs.partner);
    });
    const other = free[Math.floor(this.rng() * free.length)];
    if (!other || !body.approach(other, atOnce)) return false;
    other.rest();
    this.pause.delete(other.id);
    const secondsLeft = drawSeconds(activity.seconds, this.rng);
    this.last.set(body.id, activity);
    this.doing.set(body.id, { activity, phase: 'walking', secondsLeft, partner: other.id, speaking: false, turnLeft: 0 });
    this.doing.set(other.id, { activity, phase: 'waiting', secondsLeft, partner: body.id });
    return true;
  }

  private advance(body: CrowdBody, state: Doing, seconds: number, byId: ReadonlyMap<string, CrowdBody>): void {
    if (state.phase === 'waiting') return; // the other one is on the way, and leads
    if (state.phase === 'walking') {
      if (body.moving) return;
      state.phase = 'doing';
      if (!state.partner) body.perform(state.activity.animation ?? (state.activity.do ? null : 'idle'), state.activity.holding ?? null);
      else byId.get(state.partner)?.faceEachOther(body);
    }
    state.secondsLeft -= seconds;
    if (state.secondsLeft <= 0) { this.drop(body.id, byId); return; }
    if (state.partner) this.takeTurns(body, state, seconds, byId);
  }

  private takeTurns(body: CrowdBody, state: Doing, seconds: number, byId: ReadonlyMap<string, CrowdBody>): void {
    const other = byId.get(state.partner!);
    if (!other) return;
    state.turnLeft = (state.turnLeft ?? 0) - seconds;
    if (state.turnLeft > 0) return;
    const { secondsPerTurn, topics } = this.rules.chat();
    state.turnLeft = secondsPerTurn * (0.7 + this.rng() * 0.6);
    state.speaking = !state.speaking;
    const [speaker, listener] = state.speaking ? [body, other] : [other, body];
    speaker.perform(state.activity.animation ?? 'Talking', null);
    listener.perform('idle', null);
    if (topics.length) speaker.say(topics[Math.floor(this.rng() * topics.length)]);
  }
}
