import { describe, expect, it } from 'vitest';
import { STAGE_BY_ID } from '../data/stages';
import { bestSpot } from './bot';
import { GameEngine, STEP } from './GameEngine';
import { attachRecorder, COMMANDS, matchRng, replayMatch } from './replay';
import { buildConfig } from './setup';

/** Ações da própria engine não podem entrar no log: o servidor as repetiria em dobro. */
describe('replay com automações ligadas', () => {
  const cfg = () => buildConfig(STAGE_BY_ID['1-1'], [{ id: 'resistor', tier: 0, trait: null }], false, 'normal', matchRng(5));

  it('melhoria e onda automáticas não são gravadas e o servidor chega ao mesmo resultado', () => {
    const live = new GameEngine(cfg());
    live.autoStart = true;
    const log = attachRecorder(live);
    const spot = bestSpot(live, 'resistor')!;
    expect(live.place('resistor', spot.x, spot.y).ok).toBe(true);
    live.setAutoUpgrade(live.units[0].uid, true);
    live.startWave();
    const state = (e: GameEngine) => ({ wave: e.wave, lives: e.lives, credits: e.credits, level: e.units[0].level, kills: e.stats.kills });
    for (let i = 1; i <= 60 * 90 && !live.isOver; i++) {
      live.update(STEP);
      if (i % 30 === 0) expect(state(replayMatch(cfg(), true, log, live.steps).engine)).toEqual(state(live));
    }
    expect(live.stats.autoUpgrades).toBeGreaterThan(0);
    expect(live.wave).toBeGreaterThan(0);
    expect(log.map((e) => COMMANDS[e[1]])).toEqual(['place', 'setAutoUpgrade', 'startWave']);
  });
});
