import { describe, expect, it } from 'vitest';
import { enemyHpMul, killReward, rollTypeResist, stackResist, TYPE_RESIST_RANGE } from '../data/balance';
import { DAMAGE_TYPES } from '../data/damageTypes';
import { ENEMIES } from '../data/enemies';
import { STAGE_BY_ID, CAMPAIGN } from '../data/stages';
import { damageTypesOf, UNITS, UNIT_ORDER } from '../data/units';
import { sanitize, defaultProfile } from '../progress/profile';
import type { Difficulty, UnitId } from '../types';
import { GameEngine, STEP } from './GameEngine';
import { LabEngine, labConfig } from './lab';
import { matchRng, replayMatch, attachRecorder } from './replay';
import { buildConfig } from './setup';
import { computeStats } from './stats';

const engine = (difficulty: Difficulty = 'normal', ids: UnitId[] = ['rele'], seed = 7) =>
  new GameEngine(buildConfig(STAGE_BY_ID['1-1'], ids.map((id) => ({ id, tier: 0, trait: null })), false, difficulty, matchRng(seed)));

describe('patch 1.4.1', () => {
  it('vida-base ×2 uma única vez; Singularidade no Impossível ×1,5', () => {
    for (const d of ['normal', 'dificil', 'impossivel'] as Difficulty[]) {
      const eng = engine(d);
      const base = (eng.config.enemyHp ?? 1) * eng.waveHpMul();
      expect(eng.spawnEnemy('curto', 0, 0).maxHp / (ENEMIES.curto.hp * base)).toBeCloseTo(2);
      const boss = eng.spawnEnemy('singularidade', 0, 0).maxHp / (ENEMIES.singularidade.hp * (eng.config.enemyHp ?? 1) * Math.pow(eng.waveHpMul(), 0.75));
      expect(boss).toBeCloseTo(d === 'impossivel' ? 1.5 : 2);
    }
    expect(enemyHpMul('colapso', 'impossivel')).toBe(2);
    expect(ENEMIES.curto.hp).toBe(52); // cadastro intocado
  });

  it('recompensa por eliminação é 75% arredondada para baixo; o resto não muda', () => {
    expect(killReward(100)).toBe(75);
    expect(killReward(250)).toBe(187);
    const eng = engine();
    expect(eng.spawnEnemy('curto', 0, 0).reward).toBeLessThan(ENEMIES.curto.reward);
    expect(eng.credits).toBe(STAGE_BY_ID['1-1'].startCredits);
  });

  it('resistência por categoria: só Difícil/Impossível, no intervalo, somada com teto de 90%', () => {
    expect(rollTypeResist(Math.random, 'normal')).toBeNull();
    for (let i = 0; i < 300; i++) {
      const r = rollTypeResist(Math.random, 'dificil')!;
      expect(r.pct).toBeGreaterThanOrEqual(TYPE_RESIST_RANGE.min);
      expect(r.pct).toBeLessThanOrEqual(TYPE_RESIST_RANGE.max);
      expect(r.type in DAMAGE_TYPES).toBe(true);
    }
    expect(stackResist(0.8, 0.25)).toBeCloseTo(0.55);
    expect(stackResist(0.2, 0.3)).toBeCloseTo(0.1);
    expect(engine('dificil', ['rele'], 3).typeResist).toEqual(engine('dificil', ['rele'], 3).typeResist);
  });

  it('o modificador afeta só o tipo sorteado, inclusive no chefe', () => {
    const eng = engine('dificil');
    const tr = eng.typeResist!;
    const other = tr.type === 'comutacao' ? 'descarga' : 'comutacao';
    const dmg = (type: typeof tr.type) => {
      const e = eng.spawnEnemy('cascata', 0, 0);
      e.armor = 0;
      const hp = e.hp;
      eng.hit(e, 100, type, null);
      return hp - e.hp;
    };
    expect(dmg(tr.type) / dmg(other)).toBeCloseTo(1 - tr.pct);
  });

  it('secretas: +30% só no dano, também depois das melhorias', () => {
    for (const id of ['supercondutor', 'plasma'] as UnitId[]) {
      const def = UNITS[id];
      expect(computeStats({ id, tier: 0, trait: null }, 0, -1).damage).toBeCloseTo(def.base.damage * 1.3);
      expect(computeStats({ id, tier: 0, trait: null }, def.levels.length, 0).range).toBeLessThanOrEqual(Math.max(def.base.range, ...def.levels.map((l) => l.patch.range ?? 0)));
      expect(computeStats({ id, tier: 0, trait: null }, 0, -1).interval).toBe(def.base.interval);
    }
  });

  it('toda unidade tem os tipos de dano coerentes', () => {
    for (const id of UNIT_ORDER) for (const t of damageTypesOf(UNITS[id])) expect(t in DAMAGE_TYPES).toBe(true);
    expect(damageTypesOf(UNITS.forno)).toEqual(['magnetico', 'termico']);
  });

  it('as unidades novas causam dano, recebem passiva e aparecem no detalhamento', () => {
    for (const id of ['oscilo', 'forno'] as UnitId[]) {
      const lab = new LabEngine(labConfig({ map: 'placa', difficulty: 'normal' }));
      lab.configure(id, 0, 'resposta');
      let placed = false;
      for (let x = 60; x < 900 && !placed; x += 20) for (let y = 40; y < 500 && !placed; y += 20) if (lab.canPlace(id, x, y).ok && lab.paths[0].coverage(x, y, 100, 10) > 3) placed = lab.place(id, x, y).ok;
      const u = lab.units[0];
      expect(u.stats.interval).toBeCloseTo(UNITS[id].base.interval * 0.88);
      expect(lab.breakdown(u).finalInterval).toBeCloseTo(u.stats.interval);
      const e = lab.spawnEnemy('sobrecarga', 0, 0);
      e.hp = e.maxHp = 1e9;
      for (let i = 0; i < 60 * 40; i++) lab.update(STEP);
      expect([id, u.dealt > 0]).toEqual([id, true]);
    }
  });

  it('os três inimigos novos ativam suas mecânicas', () => {
    const eng = engine();
    const cap = eng.spawnEnemy('sobrecapacitor', 0, 0);
    const pol = eng.spawnEnemy('polaridade', 0, 0);
    const trafo = eng.spawnEnemy('altatensao', 0, 0);
    expect(eng.polarityOf(pol)).toContain('comutacao');
    let surged = false;
    let guarded = false;
    eng.startWave();
    for (let i = 0; i < 60 * 9; i++) {
      eng.update(STEP);
      surged ||= cap.shield > 0;
      guarded ||= eng.guardMul(trafo) < 1;
    }
    expect(surged).toBe(true);
    expect(guarded).toBe(true);
  });

  it('F2 vem depois da 11-3 e o replay do servidor reproduz o sorteio', () => {
    const ids = CAMPAIGN.map((s) => s.id);
    expect(ids[ids.indexOf('11-3') + 1]).toBe('F-2');
    expect(STAGE_BY_ID['F-2'].requires).toBe('11-3');
    const cfg = () => buildConfig(STAGE_BY_ID['F-2'], [{ id: 'rele', tier: 0, trait: null }], false, 'impossivel', matchRng(99));
    const live = new GameEngine(cfg());
    const log = attachRecorder(live);
    live.startWave();
    for (let i = 0; i < 600; i++) live.update(STEP);
    const again = replayMatch(cfg(), false, log, live.steps).engine;
    expect(again.typeResist).toEqual(live.typeResist);
    expect(again.lives).toBe(live.lives);
  });

  it('quem já venceu a fase recebe a unidade nova', () => {
    const p = defaultProfile();
    p.stages['5-1'] = { cleared: true, stars: 1, objectives: [false, false], quizDone: false, plays: 1, wins: 1, bestLeaks: 0, bestTime: 1, diff: {} };
    expect(sanitize(p).units).toContain('oscilo');
  });
});
