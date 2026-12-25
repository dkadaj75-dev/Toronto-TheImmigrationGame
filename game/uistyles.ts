// uistyles.ts — the HUD stylesheet (injected once by ui.ts). Colours/sizes come from theme variables
// written by theme.ts; the fallbacks after each comma are the un-themed defaults.

export const HUD_CSS = `
#hud { position: fixed; inset: 0; pointer-events: none;
  font-family: var(--theme-font-family, system-ui, sans-serif); font-size: var(--theme-font-size, 16px); z-index: 10; }
#hud * { box-sizing: border-box; }
:where(#hud) :where(button, input, select) { font-family: inherit; }
#hud, #hud * { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.hud-panel { position: absolute; left: calc(8px + env(safe-area-inset-left, 0px));
  background: var(--theme-panel-bg, rgba(20,26,40,.82)); border-radius: var(--theme-panel-radius, 10px);
  box-shadow: var(--theme-panel-shadow, none); font-family: var(--theme-panel-font-family, system-ui, sans-serif);
  padding: 8px 10px; width: 206px; pointer-events: auto; color: var(--theme-panel-fg, #dfe6f2); backdrop-filter: blur(4px); }
#needs-panel { top: calc(8px + env(safe-area-inset-top, 0px)); }
#skills-panel { top: calc(8px + env(safe-area-inset-top, 0px)); left: auto; right: calc(8px + env(safe-area-inset-right, 0px)); }
/* The one thing to do next: name always visible, tap for the how-to. */
#goal-chip { position: absolute; max-width: min(300px, calc(100vw - 150px)); pointer-events: auto; cursor: pointer; text-align: left; border: 0;
  background: var(--theme-panel-bg, rgba(20,26,40,.82)); color: var(--theme-panel-fg, #dfe6f2); border-radius: 14px; padding: 8px 12px;
  font: inherit; font-size: 12px; line-height: 1.35; border-left: 4px solid #ffd76a; touch-action: manipulation; }
#goal-chip[hidden], #goal-chip.buy-mode-hidden, #hud:has(.theme-accordion:not(.collapsed) #quest-panel) #goal-chip { display: none; }
#goal-chip strong { display: block; font-size: 13px; }
#goal-chip strong::after { content: ' ▸'; opacity: .6; }
#goal-chip.open strong::after { content: ' ▾'; }
#goal-chip span { display: none; margin-top: 4px; opacity: .85; }
#goal-chip.open span { display: block; }
.hud-panel h3 { margin: 0 0 6px; font-size: 11px; letter-spacing: .08em; text-transform: uppercase;
  color: #93a3c0; cursor: pointer; user-select: none; }
.hud-panel h3::after { content: ' ▾'; }
.hud-panel.collapsed h3::after { content: ' ▸'; }
.hud-panel.collapsed .bars, .hud-panel.collapsed .happiness-state { display: none; }
.happiness-state { display:flex; align-items:center; gap:7px; min-height:28px; margin:0 0 6px; color:var(--theme-accent, #f0b9e7);
  font-family:var(--theme-panel-font-family, system-ui, sans-serif); font-weight:650; font-size:11px; }
.happiness-state[hidden], .happiness-state img[hidden], .happiness-state span[hidden] { display:none; }
.happiness-state img { width:26px; height:26px; object-fit:contain; flex:0 0 auto; }
.bar-row { display: grid; grid-template-columns: 74px 1fr; gap: 6px; align-items: center; margin: 3px 0; }
.bar-row label { font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bar-track { position: relative; height: var(--theme-bar-height, 14px); border-radius: var(--theme-bar-radius, 4px); background: var(--theme-bar-bg, rgba(255,255,255,.12)); overflow: hidden; }
.bar-fill { height: 100%; border-radius: var(--theme-bar-radius, 4px); transition: width .3s; }
.bar-fill.low { animation: hud-blink 1s infinite; }
/* ITEM 4: the live level shown INSIDE the bar (e.g. "54/100" for a need, "3/10" for a skill).
   Overlaid, right-aligned, theme-aware panel text with a dark halo so it stays readable over any
   fill color. pointer-events:none so it never blocks bar interaction. */
.bar-value { position: absolute; top: 0; right: 5px; height: 100%; display: flex; align-items: center;
  font-size: 9px; line-height: 1; font-variant-numeric: tabular-nums; pointer-events: none;
  color: var(--theme-panel-fg, #eaf0fb); text-shadow: 0 0 2px rgba(0,0,0,.9), 0 0 1px rgba(0,0,0,.9); }
@keyframes hud-blink { 50% { filter: brightness(1.7); } }

#time-bar { position: absolute; top: calc(8px + env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%);
  background: var(--theme-panel-bg, rgba(20,26,40,.82)); border-radius: var(--theme-button-radius, 999px); padding: 5px 8px; pointer-events: auto;
  display: flex; align-items: center; gap: 4px; color: var(--theme-panel-fg, #dfe6f2); backdrop-filter: blur(4px); }
#time-bar .clock { font-size: 14px; font-variant-numeric: tabular-nums; padding: 0 6px; min-width: 46px; text-align: center; }
#time-bar.paused .clock { color: var(--theme-warn, #e0b05f); }
#time-bar.interruption-paused .clock { color: var(--theme-warn, #e0b05f); }
#time-bar button { border: 0; border-radius: 999px; width: 30px; height: 30px; font-size: 12px;
  background: transparent; color: #93a3c0; cursor: pointer; touch-action: manipulation; }
#time-bar button.active { background: var(--theme-button-accent, rgba(90,120,190,.4)); color: var(--theme-panel-fg, #eaf0fb); }
#time-bar.work-override button { opacity: .45; cursor: default; }

.hover-name { position: fixed; left: 0; top: 0; z-index: 13; pointer-events: none; white-space: nowrap; padding: 3px 9px; border-radius: 999px;
  background: var(--theme-panel-bg, rgba(20,26,40,.82)); color: var(--theme-panel-fg, #dfe6f2); font: 600 12px var(--theme-font-family, system-ui, sans-serif); }
.hover-name[hidden] { display: none; }
#action-menu { position: fixed; inset: 0; display: none; pointer-events: none; color: var(--theme-action-menu-fg, #dfe6f2); z-index: 14; }
#action-menu.open { display: block; }
#action-menu .am-title, #action-menu button { position: absolute; transform: translate(-50%, -50%); }
#action-menu .am-title { display: grid; place-items: center; padding: 5px 9px; border-radius: 999px;
  background: rgba(20,26,40,.88); box-shadow: 0 3px 14px rgba(0,0,0,.35); backdrop-filter: blur(6px);
  font-size: 11px; color: #b8c4da; text-align: center; overflow: hidden; }
#action-menu .am-detail { font-size: 10px; color: #8fa3c8; margin-top: 1px; text-transform: capitalize; }
#action-menu button { pointer-events: auto; border: var(--theme-action-menu-outline-width, 1px) solid var(--theme-action-menu-outline, rgba(130,158,210,.35));
  border-radius: var(--theme-action-menu-radius, 999px); padding: var(--theme-action-menu-padding-y, 7px) var(--theme-action-menu-padding-x, 10px); margin: var(--theme-action-menu-margin, 0px);
  font-family: var(--theme-action-menu-font-family, system-ui, sans-serif); font-size: var(--theme-action-menu-font-size, 13px);
  line-height: 1.15; font-weight: 650; background: var(--theme-action-menu-bg, rgba(43,57,86,.96));
  color: var(--theme-action-menu-fg, #eaf0fb); cursor: pointer;
  box-shadow: var(--theme-action-menu-shadow, 0 4px 16px rgba(0,0,0,.4)); backdrop-filter: blur(6px); touch-action: manipulation; }
/* opens a second ring: in the colours of the theme's ordinary buttons */
#action-menu button.am-group { background: var(--theme-button-bg, rgba(64,52,104,.96)); color: var(--theme-button-fg, #eaf0fb); }
#action-menu button:active { background: var(--theme-action-menu-accent, rgba(90,120,190,.55)); }
#action-menu button:disabled { opacity: .42; cursor: not-allowed; background: rgba(45,55,75,.5); }
#action-menu button.am-cancel { background: rgba(55,45,58,.96); color: #c5b6c8; }

#activity-chip { position: absolute; left: 50%; bottom: calc(14px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%);
  background: rgba(20,26,40,.92); border-radius: 999px; padding: 8px 14px; color: #dfe6f2;
  font-size: 13px; display: none; align-items: center; gap: 10px; pointer-events: auto; }
#activity-chip.open { display: flex; }
#activity-chip.behind-menu { visibility: hidden; }
#activity-chip button { border: 0; background: rgba(220,90,90,.35); color: #fbdada; border-radius: var(--theme-button-radius, 999px);
  padding: 4px 10px; font-size: 12px; cursor: pointer; touch-action: manipulation; }

#work-chip { position: absolute; left: 50%; bottom: calc(14px + env(safe-area-inset-bottom, 0px));
  transform: translateX(-50%); display: none; align-items: center; border-radius: 999px;
  padding: 9px 16px; background: rgba(41,91,139,.94); color: #f0f7ff; font-size: 13px;
  font-weight: 700; letter-spacing: .02em; box-shadow: 0 3px 14px rgba(0,0,0,.35); }
#work-chip.open { display: flex; }

#quest-panel { bottom: calc(40px + env(safe-area-inset-bottom, 0px)); max-height: 38vh; overflow-y: auto; }
#quest-panel .quest-section-title { font-size: 10px; letter-spacing: .06em; text-transform: uppercase;
  color: #93a3c0; margin: 8px 0 4px; }
#quest-panel .quest-section-title:first-child { margin-top: 0; }
.quest-item { margin: 4px 0; }
.quest-item .qname { display: block; width: 100%; border: 0; padding: 0; background: none; color: inherit; font: inherit; text-align: left; font-size: 13px; font-weight: 600; cursor: pointer; }
.quest-item button.qname::after { content: ' ▸'; opacity: .5; }
.quest-item.open button.qname::after { content: ' ▾'; }
.quest-item .qdesc { display: none; font-size: 11px; color: #b7c1d6; margin-top: 3px; white-space: pre-line; }
.quest-item.open .qdesc { display: block; }
.quest-item .qhint { font-size: 11px; margin-top: 2px; padding-left: 8px; border-left: 2px solid var(--theme-accent, #f0b9e7); opacity: .85; }
.quest-item .qprogress { height: 4px; margin-top: 4px; border-radius: 2px; background: rgba(255,255,255,.14); overflow: hidden; }
.quest-item .qprogress span { display: block; height: 100%; background: var(--theme-accent, #f0b9e7); }
.quest-item.done { opacity: .6; font-size: 11px; }
.quest-empty { font-size: 10px; color: #6d7996; font-style: italic; }

#notification-stack { position: absolute; top: calc(68px + env(safe-area-inset-top, 0px)); right: calc(8px + env(safe-area-inset-right, 0px));
  width: min(340px, calc(100vw - 16px)); max-height: 46vh; overflow: hidden; display: flex; flex-direction: column; gap: 8px; pointer-events: none; z-index: 16; }
#notification-stack > * { flex: none; }
#notification-stack.behind-phone { visibility: hidden; } /* the phone is see-through, and has its own banner */
.notification-card { display: grid; grid-template-columns: 44px minmax(0,1fr) 44px; gap: 8px; align-items: start;
  padding: 10px; pointer-events: auto; background: var(--theme-notification-card-bg, rgba(20,26,40,.92));
  color: var(--theme-notification-card-fg, #eaf0fb); border: var(--theme-notification-card-outline-width, 1px) solid var(--theme-notification-card-outline, rgba(130,158,210,.45));
  border-left: 4px solid var(--theme-notification-card-accent, #5a9fd6); border-radius: var(--theme-notification-card-radius, 10px);
  box-shadow: var(--theme-notification-card-shadow, 0 2px 10px rgba(0,0,0,.35)); font-family: var(--theme-notification-card-font-family, system-ui, sans-serif);
  font-size: var(--theme-notification-card-font-size, 12px); }
.notification-card.passive { pointer-events: none; opacity: .82; grid-template-columns: 36px minmax(0,1fr); }
.notification-card.passive.enter { animation: notification-passive-in .2s ease-out; }
@keyframes notification-passive-in { from { opacity: 0; transform: translateY(-5px); } }
.notification-icon { width: 36px; height: 36px; object-fit: contain; align-self: center; }
.notification-copy { min-width: 0; line-height: 1.3; }
.notification-title { font-weight: 800; }
.notification-body { margin-top: 3px; opacity: .82; white-space: pre-wrap; }
.notification-age { margin-top: 5px; font-size: .82em; opacity: .58; }
.notification-dismiss, .notification-action, .notification-ok { min-width: 44px; min-height: 44px; border: 0; cursor: pointer; touch-action: manipulation;
  border-radius: var(--theme-button-radius, 999px); background: var(--theme-button-bg, rgba(90,120,190,.55)); color: var(--theme-button-fg, #eaf0fb); font: inherit; }
.notification-dismiss { font-size: 20px; }
.notification-action { grid-column: 2 / 4; justify-self: start; padding: 8px 16px; }
#notification-modal { position: fixed; inset: 0; z-index: 24; display: none; place-items: center; padding: 20px; overflow-y: auto; pointer-events: none; background: rgba(8,10,16,.72); }
#notification-modal.open { display: grid; pointer-events: auto; }
.notification-modal-card { width: min(430px, 100%); display: grid; justify-items: center; gap: 12px; padding: 22px; text-align: center;
  background: var(--theme-notification-modal-bg, rgba(20,26,40,.96)); color: var(--theme-notification-modal-fg, #eaf0fb);
  border: var(--theme-notification-modal-outline-width, 1px) solid var(--theme-notification-modal-outline, rgba(130,158,210,.55));
  border-radius: var(--theme-notification-modal-radius, 16px); box-shadow: var(--theme-notification-modal-shadow, 0 10px 40px rgba(0,0,0,.55));
  font-family: var(--theme-notification-modal-font-family, system-ui, sans-serif); font-size: var(--theme-notification-modal-font-size, 14px); }
.notification-modal-card .notification-icon { width: 56px; height: 56px; }
.notification-ok { min-width: 120px; padding: 10px 22px; }

#system-menu-button { position: absolute; top: calc(8px + env(safe-area-inset-top, 0px)); right: calc(8px + env(safe-area-inset-right, 0px));
  width: 44px; height: 44px; border: var(--theme-button-outline-width, 1px) solid var(--theme-button-outline, rgba(130,158,210,.55));
  border-radius: var(--theme-button-radius, 999px); background: var(--theme-button-bg, rgba(20,26,40,.9)); color: var(--theme-button-fg, #eaf0fb);
  font-size: 20px; pointer-events: auto; cursor: pointer; touch-action: manipulation; }
#fullscreen-button { position: absolute; top: calc(8px + env(safe-area-inset-top, 0px)); right: calc(60px + env(safe-area-inset-right, 0px));
  width: 44px; height: 44px; border: var(--theme-button-outline-width, 1px) solid var(--theme-button-outline, rgba(130,158,210,.55));
  border-radius: var(--theme-button-radius, 999px); background: var(--theme-button-bg, rgba(20,26,40,.9)); color: var(--theme-button-fg, #eaf0fb);
  font-size: 20px; pointer-events: auto; cursor: pointer; touch-action: manipulation; }
#fullscreen-button[aria-pressed="true"] { border-color: var(--theme-button-active-outline, #9ecbff); }
#system-menu-overlay { position: fixed; inset: 0; z-index: 23; display: none; place-items: center; padding: 20px; pointer-events: none; background: rgba(8,10,16,.76); }
#system-menu-overlay.open { display: grid; pointer-events: auto; }
.system-menu-panel { width: min(380px, 100%); max-height: calc(100dvh - 40px); overflow-y: auto; display: grid; gap: 10px; padding: 22px;
  background: var(--theme-notification-modal-bg, rgba(20,26,40,.96)); color: var(--theme-notification-modal-fg, #eaf0fb);
  border: var(--theme-notification-modal-outline-width, 1px) solid var(--theme-notification-modal-outline, rgba(130,158,210,.55)); border-radius: var(--theme-notification-modal-radius, 16px);
  box-shadow: var(--theme-notification-modal-shadow, 0 10px 40px rgba(0,0,0,.55)); }
.system-menu-panel h2 { margin: 0 0 6px; text-align: center; }
.system-menu-panel > button, .system-menu-panel .title-menu-button { min-height: 44px; border: 0; border-radius: var(--theme-button-radius, 999px);
  background: var(--theme-button-bg, rgba(90,120,190,.55)); color: var(--theme-button-fg, #eaf0fb); font: inherit; cursor: pointer; }
.system-quit-confirm { display: grid; gap: 10px; text-align: center; }
.system-quit-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }

#floating-feedback { position: absolute; left: 0; top: 0; pointer-events: none; z-index: 12; }
.floating-feedback-item { position: absolute; transform: translate(-50%, -100%); white-space: nowrap;
  font-size: 16px; font-weight: 800; color: #f2f5ff; text-shadow: 0 1px 3px #000, 0 0 5px #000;
  will-change: transform, opacity; }
.floating-feedback-item.money-up { color: #74dc83; }
.floating-feedback-item.money-down { color: #ff7777; }

/* Mobile-polish audit (PROJECT_CONTEXT.md §8): at narrow portrait widths (~375-414px) the
   top-center #time-bar (~210px wide) collides with the top-left/top-right needs/skills
   panels (168px each) — three top:8px elements can't fit side by side under ~546px of
   combined width. Fix: both side panels default to collapsed (header-only, like skills
   already did) below the breakpoint, shrunk a bit further, and #time-bar/#notification-stack
   drop below the now-short collapsed header row instead of sharing it. Panels remain
   tap-to-expand; a designer/player who expands one on a narrow screen may see it extend
   under the time bar, which is an accepted tradeoff of an explicit user action rather than
   the default collided-on-load state this fix targets. */
@media (max-width: 500px) {
  .hud-panel { width: 156px; padding: 6px 8px; }
  .hud-panel h3 { font-size: 10px; }
  .bar-row { grid-template-columns: 62px 1fr; gap: 4px; margin: 2px 0; }
  .bar-row label { font-size: 9.5px; }
  /* Positional overrides only apply while the element still has its default theme layout
     (.theme-positioned is added by applyTheme when the user customizes anchor/offset). */
  #time-bar:not(.theme-positioned) { top: calc(46px + env(safe-area-inset-top, 0px)) !important; }
  #time-bar { padding: 4px 6px; gap: 3px; }
  #time-bar button { width: 26px; height: 26px; }
  #time-bar .clock { min-width: 38px; font-size: 12px; padding: 0 4px; }
  #notification-stack:not(.theme-positioned) { top: calc(96px + env(safe-area-inset-top, 0px)) !important; left: env(safe-area-inset-left, 0px) !important; right: env(safe-area-inset-right, 0px) !important;
    width: auto !important; transform: none !important; }
  #notification-stack { padding: 0 8px; }
}

/* --- Buy/Sell mode (PROJECT_CONTEXT.md §7.6) ---------------------------------------------
   Layout budget on the bottom-right (§8 constraints): tools/nav.js's corner gear sits at
   right:8px, bottom:40px (~36px tall). #funds-chip and #buy-button stack ABOVE that;
   #action-menu/#activity-chip stay bottom-center so there's no conflict there either. */
#funds-chip { position: absolute; right: calc(8px + env(safe-area-inset-right, 0px));
  bottom: calc(128px + env(safe-area-inset-bottom, 0px)); background: var(--theme-panel-bg, rgba(20,26,40,.82));
  border-radius: 999px; padding: 6px 12px; font-size: 14px; font-weight: 700; font-variant-numeric: tabular-nums;
  color: #e0c26f; pointer-events: none; }
#buy-button { position: absolute; right: calc(8px + env(safe-area-inset-right, 0px));
  bottom: calc(84px + env(safe-area-inset-bottom, 0px)); border: 0; border-radius: var(--theme-button-radius, 999px);
  padding: 10px 16px; font-family: var(--theme-button-font-family, system-ui, sans-serif); font-size: 13px;
  background: var(--theme-button-bg, rgba(90,120,190,.55)); color: var(--theme-button-fg, #eaf0fb);
  cursor: pointer; pointer-events: auto; touch-action: manipulation; }
#wall-cut-button { position: absolute; right: calc(92px + env(safe-area-inset-right, 0px));
  bottom: calc(84px + env(safe-area-inset-bottom, 0px)); border: var(--theme-outline-width, 1px) solid var(--theme-outline, rgba(130,158,210,.45));
  border-radius: var(--theme-button-radius, 999px); padding: 9px 12px; font-family: var(--theme-button-font-family, system-ui, sans-serif); font-size: 13px; background: rgba(20,26,40,.88);
  color: #b8c4da; cursor: pointer; pointer-events: auto; touch-action: manipulation; }
#wall-cut-button.active { background: rgba(90,120,190,.7); color: #fff; }
#funds-chip.hidden, #buy-button.hidden, #buy-button.work-hidden, #wall-cut-button.hidden { display: none; }
.hud-panel.buy-mode-hidden { display: none; }

/* --- Visa chip + game-over overlay (PROJECT_CONTEXT.md §7.20 B3-6) ---------------------------
   Chip sits directly above #funds-chip (same right-edge stack, same pill language) — "persistent
   small chip near funds chip" per the brief. Amber at <=3 days left OR while in grace; red once
   actually in grace (a stronger warning than the plain low-days amber). */
#visa-chip { position: absolute; right: calc(8px + env(safe-area-inset-right, 0px));
  bottom: calc(168px + env(safe-area-inset-bottom, 0px)); background: var(--theme-panel-bg, rgba(20,26,40,.82));
  border-radius: 999px; padding: 6px 12px; font-size: 12px; color: #9fb0cc; pointer-events: none;
  white-space: nowrap; }
#visa-chip.warn { color: var(--theme-warn, #e0b05f); }
#visa-chip.grace { color: var(--theme-error, #e57a7a); }
#visa-chip.hidden { display: none; }

#phone-button { position: absolute; right: calc(8px + env(safe-area-inset-right, 0px));
  bottom: calc(208px + env(safe-area-inset-bottom, 0px)); width: 48px; height: 48px; padding: 5px;
  border: var(--theme-outline-width, 1px) solid var(--theme-button-outline, rgba(130,158,210,.55)); border-radius: 14px;
  background: rgba(20,26,40,.9); box-shadow: var(--theme-shadow, 0 3px 14px rgba(0,0,0,.35));
  cursor: pointer; pointer-events: auto; touch-action: manipulation; }
#phone-button img { display: block; width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
#phone-button.hidden { display: none; }
.phone-badge { position: absolute; top: -5px; right: -5px; min-width: 20px; height: 20px; padding: 0 5px;
  display: none; align-items: center; justify-content: center; border-radius: 999px; background: #d9364f;
  color: #fff; border: 2px solid #111827; font-size: 11px; font-weight: 800; line-height: 1; }
.phone-badge.show { display: flex; }

/* Full-screen cards (overlays.ts). Later markup sits above earlier: transit < dilemma < repo < ending < confirm. */
#overlay-layer { position: fixed; inset: 0; z-index: 20; pointer-events: none; }
.overlay { position: absolute; inset: 0; display: none; flex-direction: column; align-items: center; justify-content: center; justify-content: safe center;
  gap: 16px; padding: 24px; overflow-y: auto; background: rgba(8,10,16,.88); color: #eaf0fb; text-align: center; pointer-events: none; }
.overlay.open { display: flex; pointer-events: auto; animation: overlay-in .22s ease-out; }
@keyframes overlay-in { from { opacity: 0; } }
.overlay h2 { margin: 0; font-size: 22px; letter-spacing: .02em; }
.overlay p { margin: 0; font-size: 15px; line-height: 1.5; max-width: 460px; color: #c3cde3; white-space: pre-line; }
.overlay button { border: 0; border-radius: var(--theme-button-radius, 999px); padding: 12px 24px; min-height: 44px; font: inherit; font-size: 14px; font-weight: 650;
  background: var(--theme-button-bg, rgba(90,120,190,.85)); color: var(--theme-button-fg, #eaf0fb); cursor: pointer; touch-action: manipulation; }
.overlay button.secondary { background: rgba(255,255,255,.12); color: #dfe6f2; }
.overlay button:disabled { opacity: .45; cursor: default; }
.overlay button:focus-visible { outline: 3px solid #ffd76a; outline-offset: 2px; }
.dilemma-card, .ending-card, .confirm-card { width: min(440px, 100%); display: grid; justify-items: center; gap: 14px; padding: 26px 22px;
  border-radius: 22px; background: var(--theme-notification-modal-bg, rgba(26,33,50,.98)); color: var(--theme-notification-modal-fg, #eaf0fb);
  border: 1px solid var(--theme-notification-modal-outline, rgba(130,158,210,.45)); box-shadow: 0 18px 60px rgba(0,0,0,.55); }
.dilemma-card p, .ending-card p, .confirm-card p { color: inherit; opacity: .88; }
.dilemma-icon img { display: block; width: 84px; height: 84px; object-fit: contain; }
.dilemma-choices { width: 100%; display: grid; gap: 9px; margin-top: 4px; }
.dilemma-choices button { width: 100%; border-radius: 14px; }
.dilemma-choices small { display: block; margin-top: 3px; font-weight: 500; opacity: .75; }
.confirm-actions, .ending-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }
#repo-overlay h2 { color: var(--theme-warn, #e0b05f); }
#repo-list { margin: 0; padding-left: 22px; max-height: 42vh; overflow: auto; text-align: left; }
#ending-overlay.win { background: radial-gradient(circle at 50% 30%, rgba(196,40,48,.55), rgba(8,10,16,.94) 70%); }
#ending-overlay.win h2 { color: #ffd76a; font-size: 28px; }
#ending-overlay.lose h2 { color: var(--theme-error, #ef8585); font-size: 26px; }
#ending-image { max-width: 220px; max-height: 180px; object-fit: contain; }
#ending-stats { display: grid; grid-template-columns: auto auto; gap: 4px 18px; margin: 0; font-size: 13px; }
#ending-stats dt { text-align: right; opacity: .72; }
#ending-stats dd { margin: 0; text-align: left; font-weight: 700; }
#transit-overlay { background: #15171f; }
.transit-card { display: grid; justify-items: center; gap: 14px; }
.transit-route { position: relative; width: min(320px, 78vw); height: 6px; border-radius: 3px; background: #f3c300; margin-bottom: 14px; }
.transit-route::before, .transit-route::after { content: ''; position: absolute; top: -5px; width: 10px; height: 10px; border: 3px solid #fff; border-radius: 50%; background: #15171f; }
.transit-route::before { left: -4px; } .transit-route::after { right: -4px; }
.transit-train { position: absolute; top: -11px; left: 0; width: 44px; height: 26px; border-radius: 7px; background: #da251d;
  box-shadow: inset 0 -7px 0 #fff, inset 0 -9px 0 #da251d; animation: transit-ride 2.4s cubic-bezier(.45,0,.55,1) infinite alternate; }
@keyframes transit-ride { to { left: calc(100% - 44px); } }
@media (prefers-reduced-motion: reduce) { .transit-train, .overlay.open { animation: none; } }

/* --- Smartphone overlay (PROJECT_CONTEXT.md §7.20 V2) -------------------------------------- */
#phone-overlay { position: fixed; inset: 0; z-index: 18; display: none; align-items: center;
  justify-content: center; padding: max(8px, env(safe-area-inset-top, 0px)) max(8px, env(safe-area-inset-right, 0px))
  max(8px, env(safe-area-inset-bottom, 0px)) max(8px, env(safe-area-inset-left, 0px));
  background: color-mix(in srgb, var(--theme-panel-bg, rgba(20,26,40,.82)) 55%, transparent); pointer-events: none; }
#phone-overlay.open { display: flex; pointer-events: auto; }
.phone-shell { position: relative; width: min(390px, 100%); height: min(780px, calc(100dvh - 16px)); overflow: hidden;
  display: flex; flex-direction: column; border-radius: var(--theme-phone-shell-radius, calc(var(--theme-panel-radius, 10px) + var(--theme-panel-radius, 10px) + var(--theme-panel-radius, 10px)));
  background: var(--theme-phone-shell-bg, var(--theme-panel-bg, rgba(20,26,40,.82)));
  border: var(--theme-phone-shell-outline-width, 2px) solid var(--theme-phone-shell-outline, var(--theme-panel-outline, rgba(130,158,210,.45)));
  box-shadow: var(--theme-phone-shell-shadow, var(--theme-panel-shadow, var(--theme-shadow, 0 3px 14px rgba(0,0,0,.35))));
  color: var(--theme-phone-shell-fg, var(--theme-panel-fg, #dfe6f2)); font-family: var(--theme-phone-shell-font-family, var(--theme-panel-font-family, var(--theme-font-family))); }
/* What happens while one is on the phone, as phones say it: for a moment, and never in the way of a tap. */
.phone-banner { position: absolute; top: 8px; left: 8px; right: 8px; z-index: 3; display: grid; grid-template-columns: 34px minmax(0,1fr); gap: 10px; align-items: center;
  padding: 9px 12px; pointer-events: none; border-radius: 18px; background: var(--theme-notification-card-bg, rgba(20,26,40,.96)); color: var(--theme-notification-card-fg, #eaf0fb);
  border: 1px solid var(--theme-notification-card-outline, rgba(130,158,210,.45)); box-shadow: 0 6px 22px rgba(0,0,0,.45); font-size: 13px; line-height: 1.3; animation: phone-banner-in .28s ease-out; }
.phone-banner[hidden] { display: none; }
.phone-banner img { width: 34px; height: 34px; object-fit: contain; }
.phone-banner strong { display: block; }
@keyframes phone-banner-in { from { opacity: 0; transform: translateY(-14px); } }
.phone-status-bar { min-height: 34px; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center;
  padding: 5px 12px 2px 16px; font-size: 11px; font-variant-numeric: tabular-nums; }
.phone-status-bar::after { content: ''; width: 54px; height: 5px; border-radius: var(--theme-button-radius, 999px);
  background: var(--theme-panel-fg, #dfe6f2); opacity: .24; grid-column: 2; grid-row: 1; }
.phone-status { grid-column: 1; grid-row: 1; font-weight: 750; }
.phone-close { grid-column: 3; grid-row: 1; justify-self: end; width: 32px; height: 32px; border: 0;
  border-radius: var(--theme-button-radius, 999px); background: var(--theme-button-bg, rgba(90,120,190,.55));
  color: var(--theme-button-fg, #eaf0fb); font: inherit; font-size: 18px; cursor: pointer; touch-action: manipulation; }
.phone-header { display: flex; align-items: center; gap: 10px; padding: 10px 16px 12px; border-bottom: var(--theme-panel-outline-width, 1px) solid var(--theme-panel-outline, rgba(130,158,210,.45)); }
.phone-header .phone-title { font-size: 20px; font-weight: 800; flex: 1; }
.phone-header .phone-context { max-width: 48%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  border-radius: var(--theme-button-radius, 999px); padding: 5px 9px; background: var(--theme-panel-accent, var(--theme-accent));
  color: var(--theme-panel-fg, #dfe6f2); font-size: 10px; }
.phone-tabs { order: 3; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 3px; padding: 7px 9px 9px;
  border-top: var(--theme-panel-outline-width, 1px) solid var(--theme-panel-outline, rgba(130,158,210,.45));
  background: var(--theme-panel-bg, rgba(20,26,40,.82)); }
.phone-tabs button { min-width: 0; min-height: var(--theme-phone-tab-height, 48px); border: 0; border-radius: var(--theme-phone-tab-radius, var(--theme-button-radius, 999px)); padding: var(--theme-phone-tab-padding-y, 7px) var(--theme-phone-tab-padding-x, 3px);
  overflow: hidden; text-overflow: ellipsis; background: var(--theme-phone-tab-bg, transparent); color: var(--theme-phone-tab-fg, var(--theme-panel-fg, #dfe6f2));
  opacity: .66; font: inherit; font-family: var(--theme-phone-tab-font-family, inherit); font-size: var(--theme-phone-tab-font-size, 10px); cursor: pointer; touch-action: manipulation; }
.phone-tabs button.active { background: var(--theme-phone-tab-accent, var(--theme-button-bg, rgba(90,120,190,.55))); color: var(--theme-button-fg, #eaf0fb); opacity: 1; }
.phone-tabs button::before { display: block; font-size: 17px; line-height: 1.15; }
[data-phone-tab="jobs"]::before { content: '💼'; } [data-phone-tab="visas"]::before { content: '🛂'; }
[data-phone-tab="travel"]::before { content: '🚇'; } [data-phone-tab="contacts"]::before { content: '👥'; }
[data-phone-tab="goals"]::before { content: '🍁'; } [data-phone-tab="bills"]::before { content: '🧾'; }
[data-phone-tab="credit"]::before { content: '📉'; } [data-phone-tab="rentals"]::before { content: '🏘️'; }
[data-phone-tab="save"]::before { content: '💾'; }
.phone-goals-total { text-align: center; font-size: 22px; font-weight: 800; margin: 12px 0; }
.phone-card.earned { border-color: #ffd76a; }
.phone-home-indicator { order: 4; align-self: center; width: 34%; height: 5px; margin: 0 0 7px;
  border-radius: var(--theme-button-radius, 999px); background: var(--theme-panel-fg, #dfe6f2); opacity: .35; }
#phone-body { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 14px 16px; overscroll-behavior: contain; }
.phone-search { width: 100%; min-height: 46px; border: 0; border-radius: var(--theme-button-radius, 999px); padding: 12px 14px; margin-bottom: 10px;
  background: var(--theme-button-bg, rgba(90,120,190,.55)); color: var(--theme-button-fg, #eaf0fb); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; touch-action: manipulation; }
.phone-card { background: var(--theme-card-bg, color-mix(in srgb, var(--theme-panel-bg, rgba(20,26,40,.82)) 82%, var(--theme-panel-fg, #dfe6f2)));
  border: var(--theme-card-outline-width, var(--theme-panel-outline-width, 1px)) solid var(--theme-card-outline, var(--theme-panel-outline, rgba(130,158,210,.45)));
  border-radius: var(--theme-card-radius, var(--theme-panel-radius, 10px)); box-shadow: var(--theme-card-shadow, none); color: var(--theme-card-fg, var(--theme-panel-fg)); font-family: var(--theme-card-font-family, inherit); padding: 12px;
  margin: 9px 0; }
.phone-card-head { display: flex; align-items: flex-start; gap: 10px; }
.phone-card-icon { width: 38px; height: 38px; margin: -4px 0; object-fit: contain; flex: none; }
.phone-goals-total ~ .phone-card:not(.earned) .phone-card-icon { filter: grayscale(1) brightness(.6); }
.phone-card-name { flex: 1; font-size: 14px; font-weight: 700; }
.phone-card-pay { color: var(--theme-warn, #e0b05f); font-size: 13px; white-space: nowrap; }
.phone-meta { color: var(--theme-panel-fg, #dfe6f2); opacity: .72; font-size: 11px; margin: 5px 0 8px; }
.phone-requirement { font-size: 11px; line-height: 1.35; margin: 3px 0; color: var(--theme-error, #e57a7a); }
.phone-requirement.met { color: #9fd08c; }
.phone-card button.apply { width: 100%; min-height: 44px; margin-top: 10px; border: 0; border-radius: var(--theme-button-radius, 999px); padding: 10px;
  background: var(--theme-button-bg, rgba(90,120,190,.55)); color: var(--theme-button-fg, #eaf0fb); font: inherit; font-size: 13px; cursor: pointer; touch-action: manipulation; }
.phone-card button.apply:disabled { opacity: .4; cursor: default; }
.save-slot-name { flex: 1; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.save-slot-name:disabled { cursor: default; opacity: 1; }
.save-slot-state { font-size: 11px; opacity: .72; text-transform: uppercase; }
.save-slot-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 10px; margin-top: 8px; }
.save-slot-actions { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; margin-top: 10px; }
.save-slot-actions button, .save-import-row button, .save-import-row select, .save-import-row label { min-height: 44px; border: 0; border-radius: var(--theme-button-radius, 999px); padding: 8px; background: var(--theme-button-bg, rgba(90,120,190,.55)); color: var(--theme-button-fg, #eaf0fb); font: inherit; }
.save-slot-actions button:disabled { opacity: .35; }
.save-import-row { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; align-items: center; }
.save-import-row label { display: grid; place-items: center; cursor: pointer; }
.save-import-row input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.save-confirm { position: sticky; bottom: 0; z-index: 2; display: grid; gap: 8px; padding: 12px; margin-top: 10px; border: var(--theme-outline-width, 1px) solid var(--theme-outline, rgba(130,158,210,.45)); border-radius: var(--theme-panel-radius, 12px); background: var(--theme-panel-bg, #20283a); box-shadow: var(--theme-shadow, 0 6px 24px rgba(0,0,0,.45)); }
.save-confirm-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.save-confirm button { min-height: 44px; border: 0; border-radius: var(--theme-button-radius, 999px); background: var(--theme-button-bg, rgba(90,120,190,.55)); color: var(--theme-button-fg, #eaf0fb); }
.phone-pending { display: inline-block; border-radius: var(--theme-button-radius, 999px); padding: 4px 8px;
  background: color-mix(in srgb, var(--theme-warn, #e0b05f) 20%, transparent); color: var(--theme-warn, #e0b05f); font-size: 10px; white-space: nowrap; }
.phone-empty { color: var(--theme-panel-fg, #dfe6f2); opacity: .58; font-size: 12px; text-align: center; padding: 28px 10px; }
.phone-bills-summary { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; padding: 10px 12px;
  border-radius: var(--theme-panel-radius, 10px); background: var(--theme-panel-accent, var(--theme-accent)); color: var(--theme-panel-fg, #dfe6f2); font-size: 13px; font-weight: 700; }
.phone-bills-summary span { flex: 1; }
.phone-bills-summary button, .phone-bill-pay { border: 0; border-radius: 9px; padding: 8px 11px;
  min-height: 40px; background: var(--theme-button-bg, rgba(90,120,190,.55)); color: var(--theme-button-fg, #eaf0fb); font: inherit; font-weight: 700; cursor: pointer; }

@media (max-width: 500px) {
  .phone-shell { width: min(390px, 100%); height: min(760px, calc(100dvh - 16px)); }
  .phone-header { padding-top: 8px; }
}
.phone-credit-score { font-size: 42px; font-weight: 750; text-align: center; color: var(--theme-panel-fg, #dfe6f2); margin: 10px 0 4px; }
.phone-credit-trend { list-style: none; padding: 0; margin: 14px 0 0; display: grid; gap: 8px; }
.phone-credit-trend li { display: grid; grid-template-columns: 32px 1fr auto; gap: 8px; font-size: 12px; color: var(--theme-panel-fg, #dfe6f2); }
.phone-credit-trend .positive { color: var(--theme-toast-accent, var(--theme-accent)); } .phone-credit-trend .negative { color: var(--theme-error, #e57a7a); }
.phone-rental-img { display: block; width: 100%; height: 128px; object-fit: cover; border-radius: var(--theme-panel-radius, 10px);
  margin: 8px 0 4px; background: var(--theme-panel-bg, rgba(20,26,40,.82)); }
.phone-rental-meta { display: flex; align-items: center; gap: 8px; }
.phone-rental-area { font-variant-numeric: tabular-nums; }

#buy-bar { position: absolute; left: 0; right: 0; bottom: 0; pointer-events: none;
  display: none; flex-direction: column; }
#buy-bar.open { display: flex; }
#buy-bar .buy-inner { pointer-events: auto; background: rgba(15,20,32,.95); backdrop-filter: blur(8px);
  padding: 10px calc(10px + env(safe-area-inset-right, 0px)) calc(10px + env(safe-area-inset-bottom, 0px)) calc(10px + env(safe-area-inset-left, 0px));
  border-top: 1px solid #2c3a58; max-height: 46vh; display: flex; flex-direction: column; gap: 8px; }
.buy-header { display: flex; align-items: center; gap: 8px; }
.buy-header #buy-funds { font-size: 15px; font-weight: 600; color: #e0c26f; white-space: nowrap; }
.buy-header .grow { flex: 1; }
#buy-search { flex: 1; max-width: 220px; background: #1c2436; border: 1px solid #2c3a58; color: #dfe6f2;
  border-radius: 8px; padding: 7px 10px; font-size: 13px; }
#buy-exit { border: 0; border-radius: 999px; background: rgba(220,90,90,.35); color: #fbdada;
  padding: 7px 12px; font-size: 12px; cursor: pointer; touch-action: manipulation; }
.buy-tabs { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; }
.buy-tabs button { flex: none; border: 0; border-radius: 999px; padding: 6px 12px; font-size: 12px;
  background: #1c2436; color: #93a3c0; cursor: pointer; touch-action: manipulation; white-space: nowrap; }
.buy-tabs button.active { background: rgba(90,120,190,.5); color: #eaf0fb; }
.buy-cards { display: flex; gap: 8px; overflow-x: auto; padding: 2px; }
/* touch-action pan-x (2026-07-25 tap-and-slide): horizontal swipes keep native card-row
   scrolling; vertical slides stay ours as pointer events so a card can be dragged up into the
   3D world (drag-to-place). "manipulation" would let the browser claim vertical pans too. */
.buy-card { flex: none; width: 92px; border: 0; border-radius: 10px; background: #1a2133;
  color: #dfe6f2; padding: 8px; cursor: pointer; text-align: left; touch-action: pan-x; }
.buy-card:disabled { opacity: .4; cursor: default; }
.buy-card .thumb { width: 100%; height: 56px; border-radius: 6px; object-fit: cover; display: block; margin-bottom: 6px; }
.buy-card .thumb-fallback { width: 100%; height: 56px; border-radius: 6px; margin-bottom: 6px;
  display: grid; place-items: center; font-size: 16px; font-weight: 700; color: rgba(0,0,0,.55); }
.buy-card .name { font-size: 11px; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.buy-card .price { font-size: 11px; color: #e0c26f; display: block; }
.buy-card .effect { font-size: 10px; color: #9fd08c; display: block; min-height: 13px; }
.buy-card .effect.bad { color: #e59a8a; }
.buy-empty { font-size: 12px; color: #6d7996; font-style: italic; padding: 8px; }

/* above the catalogue, whatever its height */
#buy-ghost-controls, #buy-selection-chips { position: absolute; left: 50%; bottom: calc(14px + env(safe-area-inset-bottom, 0px));
  margin-bottom: var(--buy-bar-height, 0px); max-width: calc(100vw - 16px); box-sizing: border-box; flex-wrap: wrap; justify-content: center;
  transform: translateX(-50%); background: rgba(20,26,40,.92); border-radius: 26px; padding: 8px 10px;
  display: none; align-items: center; gap: 8px; pointer-events: auto; width: max-content; }
#buy-ghost-controls.open, #buy-selection-chips.open { display: flex; }
#buy-ghost-controls button, #buy-selection-chips button { border: 0; border-radius: 999px; padding: 8px 14px;
  font-size: 13px; background: rgba(90,120,190,.28); color: #eaf0fb; cursor: pointer; touch-action: manipulation; }
#buy-ghost-controls button.gc-confirm, #buy-selection-chips button.sc-sell { background: rgba(90,190,110,.35); }
#buy-ghost-controls button.gc-cancel, #buy-selection-chips button.sc-cancel { background: transparent; color: #93a3c0; }
#buy-ghost-controls button.active { background: rgba(90,120,190,.7); color: #fff; }
#buy-selection-chips button:disabled { opacity: .4; cursor: default; }
#buy-selection-chips .sel-name { font-size: 12px; color: #93a3c0; padding: 0 4px; white-space: nowrap; }
@media (max-width: 480px) {
  #buy-ghost-controls, #buy-selection-chips { gap: 5px; }
  #buy-ghost-controls button, #buy-selection-chips button { padding: 8px 11px; }
  #buy-selection-chips .sel-name { flex: 1 0 100%; text-align: center; }
}

.theme-accordion { pointer-events: auto; display: grid; gap: 6px; min-width: 136px; z-index: 1; }
#hud.buy-mode .theme-accordion { display: none; }
.theme-accordion-toggle { border: var(--theme-accordion-header-outline-width, var(--theme-button-outline-width, 0px)) solid var(--theme-accordion-header-outline, var(--theme-button-outline, transparent));
  border-radius: var(--theme-accordion-header-radius, var(--theme-button-radius, 999px)); padding: var(--theme-accordion-header-padding-y, 7px) var(--theme-accordion-header-padding-x, 11px);
  background: var(--theme-accordion-header-bg, var(--theme-button-bg, rgba(90,120,190,.55))); color: var(--theme-accordion-header-fg, var(--theme-button-fg, #eaf0fb)); box-shadow: var(--theme-accordion-header-shadow, none);
  font-family: var(--theme-accordion-header-font-family, var(--theme-button-font-family, system-ui, sans-serif)); font-size: var(--theme-accordion-header-font-size, inherit); cursor: pointer; touch-action: manipulation; display:flex; align-items:center; justify-content:center; gap:6px; }
.theme-accordion-icon { width: 24px; height: 24px; object-fit: contain; pointer-events:none; }
.theme-accordion-body > .hud-panel > h3 { display:none; }
.theme-accordion-body { display: grid; gap: 8px; }
.theme-accordion.collapsed .theme-accordion-body { display: none; }

@media (max-width: 500px) {
  #funds-chip:not(.theme-positioned) { bottom: calc(118px + env(safe-area-inset-bottom, 0px)) !important; }
  #visa-chip:not(.theme-positioned) { bottom: calc(154px + env(safe-area-inset-bottom, 0px)) !important; }
  #buy-button:not(.theme-positioned) { bottom: calc(78px + env(safe-area-inset-bottom, 0px)) !important; }
  #phone-button:not(.theme-positioned) { bottom: calc(190px + env(safe-area-inset-bottom, 0px)) !important; }
  #funds-chip { font-size: 11px; padding: 5px 10px; }
  #visa-chip { font-size: 11px; padding: 5px 10px; }
  #buy-button { font-size: 12px; padding: 8px 12px; }
  .buy-card { width: 78px; }
}
.phone-contact-head { align-items: center; }
.phone-contact-portrait { position: relative; flex: 0 0 48px; width: 48px; height: 48px;
  border-radius: var(--theme-button-radius, 999px); overflow: hidden; background: var(--theme-panel-accent, var(--theme-accent)); display: grid; place-items: center;
  color: var(--theme-panel-fg, #dfe6f2); font-weight: 800; }
.phone-contact-bio { margin: 2px 0 8px; font-size: 12px; line-height: 1.4; opacity: .75; }
.phone-contact-portrait img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.phone-contact-level { color: var(--theme-panel-fg, #dfe6f2); opacity: .72; font-size: 11px; margin-top: 3px; }
.phone-contact-score { height: 7px; border-radius: var(--theme-button-radius, 999px); overflow: hidden; background: var(--theme-panel-bg, rgba(20,26,40,.82)); margin: 9px 0; }
.phone-contact-score > span { display: block; height: 100%; background: var(--theme-accent, rgba(90,120,190,.55)); }
.phone-contact-actions { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.phone-contact-actions button { min-height: 42px; border: 0; border-radius: var(--theme-button-radius, 999px); padding: 9px 5px; background: var(--theme-button-bg, rgba(90,120,190,.55));
  color: var(--theme-button-fg, #eaf0fb); font: inherit; font-size: 11px; cursor: pointer; }
.phone-contact-actions button:disabled { opacity: .42; cursor: default; }
.phone-contact-reason { min-height: 14px; margin: 7px 0 0; color: var(--theme-warn, #e0b05f); font-size: 10px; }

/* --- Short screens: a phone held sideways (PROJECT_CONTEXT.md §7.96) -------------------------
   Width to spare and no height: what is stacked on other screens stands side by side here. The theme's
   offsets are made for tall screens and would pile everything up in the middle of the room. */
@media (max-height: 480px) and (min-width: 560px) {
  #activity-chip, #work-chip { left: calc(50% + 34px) !important; right: auto !important; top: auto !important; transform: none !important;
    bottom: calc(57px + env(safe-area-inset-bottom, 0px)) !important; white-space: nowrap; padding: 5px 6px 5px 12px; font-size: 12px; }
  #work-chip { padding: 9px 14px; }
  /* the needs and the quest log scroll, and leave the visa, the money and the next goal in sight */
  .theme-accordion-body { max-height: calc(100dvh - 136px); overflow-y: auto; overscroll-behavior: contain; }
  /* messages: one at a time, on the left: the kitchen is on the right, and the tour's card in the middle */
  #notification-stack { left: calc(6px + env(safe-area-inset-left, 0px)) !important; right: auto !important; top: calc(50px + env(safe-area-inset-top, 0px)) !important; bottom: auto !important; transform: none !important;
    width: 210px; max-height: calc(100dvh - 196px); }
  #hud.buy-mode #notification-stack { top: calc(5px + env(safe-area-inset-top, 0px)) !important; }
  #notification-stack > :nth-child(n+2) { display: none; }
  .notification-card, .notification-card.passive { position: relative; grid-template-columns: 26px minmax(0, 1fr); padding: 7px 9px; font-size: 11.5px; }
  .notification-icon { width: 26px; height: 26px; }
  .notification-dismiss { position: absolute; top: 0; right: 0; background: none; color: inherit; }
  .notification-card:not(.passive) .notification-title { padding-right: 32px; }
  .notification-action { grid-column: 1 / -1; padding: 6px 14px; }
  .notification-body { max-height: 3.9em; overflow: hidden; }
  .notification-modal-card { padding: 14px 20px; gap: 8px; }

  /* the phone is held sideways too: tabs on the left, page on the right */
  .phone-shell { display: grid; width: min(660px, 100%); grid-template-columns: 168px minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .phone-status-bar { grid-area: 1 / 1; display: block; padding: 12px 10px 2px 18px; font-size: 13px; }
  .phone-status-bar::after, .phone-home-indicator { display: none; }
  .phone-close { position: absolute; top: 7px; right: 12px; z-index: 2; }
  .phone-header { grid-area: 1 / 2; padding: 8px 56px 8px 14px; }
  .phone-header .phone-title { font-size: 17px; }
  .phone-tabs { grid-area: 2 / 1; grid-template-columns: repeat(2, minmax(0, 1fr)); align-content: start; overflow-y: auto; padding: 6px 8px;
    border-top: 0; border-right: var(--theme-panel-outline-width, 1px) solid var(--theme-panel-outline, rgba(130,158,210,.45)); }
  .phone-tabs button { min-height: 44px; padding-top: 4px; padding-bottom: 4px; }
  #phone-body { grid-area: 2 / 2; padding-top: 8px; }
  .phone-banner { left: 176px; }

  /* the catalogue: one row of controls, one row of things, and the room stays in sight */
  #buy-bar .buy-inner { display: grid; grid-template-columns: auto minmax(0, 1fr) 118px auto; align-items: center; gap: 6px 10px; padding-top: 6px; padding-bottom: calc(6px + env(safe-area-inset-bottom, 0px)); max-height: none; }
  .buy-header { display: contents; }
  .buy-header .grow { display: none; }
  .buy-tabs { grid-area: 1 / 2; }
  .buy-tabs button { padding: 6px 9px; }
  #buy-search { grid-area: 1 / 3; min-width: 0; width: 100%; box-sizing: border-box; }
  #buy-exit { grid-area: 1 / 4; }
  .buy-cards { grid-area: 2 / 1 / 3 / -1; }
  .buy-card { padding: 6px; }
  .buy-card .thumb, .buy-card .thumb-fallback { height: 38px; margin-bottom: 3px; }

  /* a decision: the story on the left, the choices on the right */
  .overlay { padding: 10px 16px; }
  .dilemma-card, .ending-card, .confirm-card { gap: 8px; padding: 14px 18px; }
  .dilemma-card { width: min(640px, 100%); grid-template-columns: 1fr 1fr; column-gap: 20px; }
  .dilemma-card > * { grid-column: 1; }
  .dilemma-card .dilemma-choices { grid-column: 2; grid-row: 1 / span 3; align-self: center; }
  .dilemma-card p { font-size: 14px; line-height: 1.4; }
  .dilemma-icon img { width: 52px; height: 52px; }
  .dilemma-choices button { padding: 8px 14px; }
  #ending-image { max-height: 90px; }
}
`;
