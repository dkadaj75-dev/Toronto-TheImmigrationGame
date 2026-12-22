// debtflow.ts — what happens when the bills win: collection, repossession, and the end of the line.
// bills.ts decides when the repo company is due and what it takes; this file takes it.

import type { Runtime } from './runtime';
import type { Hud } from './ui';
import type { QuestRunner } from './quests';
import { decideRepoSeizure, type FinanceState } from './bills';
import { isSelectableForSell, type BuyModeController } from './buymode';

export interface DebtFlowDeps {
  hud: Hud;
  quests: QuestRunner;
  bills: FinanceState;
  buyMode: BuyModeController;
  onFundsChanged(): void;
  onFurnitureChanged(): void;
  onNoticeOpened(): void;
  onNoticeClosed(): void;
  /** Debt survived the seizure of everything sellable. */
  onBankrupt(): void;
}

export function createDebtFlow(rt: Runtime, deps: DebtFlowDeps) {
  const { hud, quests, bills, buyMode } = deps;
  let noticeOpen = false;

  const seizeFurniture = () => {
    const instances = new Map(buyMode.instances().map((instance) => [instance.key, instance]));
    const decision = decideRepoSeizure(quests.funds, [...instances.values()].flatMap((instance) => {
      const def = rt.asset(instance.asset);
      return def && isSelectableForSell(def)
        ? [{ key: instance.key, name: def.name, sellPrice: def.sellPrice, survivalImportance: def.survivalImportance }]
        : [];
    }));
    bills.applyRepoPenalty(rt.gameDay);
    for (const seized of decision.seized) {
      const instance = instances.get(seized.key);
      const def = instance && rt.asset(instance.asset);
      if (instance && def) buyMode.sellInstance(instance, def);
    }
    quests.funds = decision.remainingFunds;
    bills.observeFunds(rt.gameDay, quests.funds);
    if (decision.seized.length > 0) deps.onFurnitureChanged();
    return decision;
  };

  return {
    get noticeOpen() { return noticeOpen; },
    reset(): void { noticeOpen = false; },
    collectIfDue(): void {
      if (noticeOpen || !bills.isRepoDue(rt.gameDay)) return;
      if (bills.outstanding.length > 0) {
        const collection = bills.payAll(quests.funds, rt.gameDay, false);
        if (collection.ok) quests.funds = collection.remainingFunds;
      }
      bills.observeFunds(rt.gameDay, quests.funds);
      if (quests.funds >= 0) { deps.onFundsChanged(); return; }
      const decision = seizeFurniture();
      deps.onFundsChanged();
      deps.onNoticeOpened();
      noticeOpen = true;
      hud.closePhone();
      hud.overlays.repo(decision.seized, rt.data.tuning.economy.currencyName, () => {
        noticeOpen = false;
        deps.onNoticeClosed();
        if (decision.gameOver) deps.onBankrupt();
      });
    },
  };
}
