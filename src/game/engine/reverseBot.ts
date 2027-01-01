import type { ReverseEngine } from './ReverseEngine';

/** Jogador automático do Reverse Defense (balanceamento e testes). */
export function runReverseBot(eng: ReverseEngine, maxSteps = 60 * 3600): ReverseEngine {
  let pick = 0;
  while (!eng.isOver && eng.steps < maxSteps) {
    if (eng.powerUps.offer) eng.choosePowerUp(0);
    if (eng.phase === 'prep') {
      // gasta o dinheiro em um esquadrão, alternando entre as duas unidades mais fortes
      const avail = eng
        .roster()
        .filter((r) => r.unlocked)
        .sort((a, b) => eng.costOf(b.entry.id) - eng.costOf(a.entry.id));
      for (let guard = 0; guard < 60; guard++) {
        const choice = [...avail.slice(pick % 2), ...avail].find((r) => eng.costOf(r.entry.id) <= eng.money);
        pick++;
        if (!choice || !eng.summon(choice.entry.id).ok) break;
      }
    }
    eng.update(1 / 60);
  }
  return eng;
}
