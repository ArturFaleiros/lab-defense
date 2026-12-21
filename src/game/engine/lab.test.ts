import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../data/enemies';
import { MAP_H, MAP_W } from '../data/maps';
import { UNIT_ORDER } from '../data/units';
import type { EnemyId, UnitId } from '../types';
import { STEP } from './GameEngine';
import { LAB_MAX_ENEMIES, LabEngine, labConfig } from './lab';
import { computeStats, maxLevel } from './stats';

const run = (e: LabEngine, seconds: number) => {
  for (let i = 0; i < seconds / STEP; i++) e.update(STEP);
};
const placeAnywhere = (e: LabEngine, id: UnitId): boolean => {
  for (let y = 40; y < MAP_H; y += 36) for (let x = 40; x < MAP_W; x += 36) if (e.canPlace(id, x, y).ok) return e.place(id, x, y).ok;
  return false;
};

describe('Laboratório Especial', () => {
  it('coloca todas as unidades em todas as evoluções e passivas, e leva ao nível máximo', () => {
    for (const tier of [0, 1, 2]) {
      const e = new LabEngine(labConfig({ map: 'placa', difficulty: 'normal' }));
      for (const id of UNIT_ORDER) {
        expect(e.configure(id, tier, 'resposta').ok).toBe(true);
        expect(placeAnywhere(e, id), `${id} t${tier}`).toBe(true);
        const u = e.units[e.units.length - 1];
        e.maxOut(u.uid);
        expect(u.level).toBe(maxLevel(u.entry));
        expect(e.breakdown(u).effective.damage).toBeGreaterThanOrEqual(0);
      }
      e.summon({ enemy: 'curto', count: 30 });
      run(e, 20);
      expect(e.credits).toBeGreaterThan(0);
      expect(e.isOver).toBe(false);
    }
  });

  it('não tem derrota, respeita limites e valida entradas', () => {
    const e = new LabEngine(labConfig({ map: 'bancada', difficulty: 'dificil' }));
    expect(e.configure('rele', 7, null).ok).toBe(false);
    expect(e.summon({ enemy: 'nada' as EnemyId, count: 3 }).ok).toBe(false);
    expect(e.summon({ enemy: 'curto', count: Number.NaN }).ok).toBe(false);
    e.setMaxAlive(9999);
    expect(e.maxAlive).toBe(LAB_MAX_ENEMIES);
    e.setMaxAlive(5);
    e.summon({ enemy: 'curto', count: 40, speedMul: 4 });
    run(e, 3);
    expect(e.enemies.length).toBeLessThanOrEqual(5);
    run(e, 200);
    expect(e.lives).toBe(e.maxLives);
    expect(e.stats.leaks).toBeGreaterThan(0);
    expect(e.isOver).toBe(false);
  });

  it('aplica e restaura multiplicadores sem tocar nos dados originais', () => {
    const base = { hp: ENEMIES.curto.hp, speed: ENEMIES.curto.speed };
    const e = new LabEngine(labConfig({ map: 'placa', difficulty: 'normal' }));
    e.summon({ enemy: 'curto', count: 1 });
    e.update(STEP);
    const x = e.enemies[0];
    const { maxHp, speed } = x;
    e.setGlobalMultipliers(3, 2);
    expect(x.maxHp).toBeCloseTo(maxHp * 3);
    expect(x.speed).toBeCloseTo(speed * 2);
    e.restoreMultipliers();
    expect(x.maxHp).toBeCloseTo(maxHp);
    expect(x.speed).toBeCloseTo(speed);
    expect({ hp: ENEMIES.curto.hp, speed: ENEMIES.curto.speed }).toEqual(base);
    e.removeEnemies();
    expect(e.enemies).toHaveLength(0);
    expect(e.pending).toHaveLength(0);
  });

  it('dinheiro infinito desligado volta ao saldo anterior e nunca fica negativo', () => {
    const e = new LabEngine(labConfig({ map: 'placa', difficulty: 'normal' }));
    e.setInfinite(false);
    expect(e.credits).toBe(5000);
    for (let i = 0; i < 12; i++) placeAnywhere(e, 'rele');
    e.units.forEach((u) => e.maxOut(u.uid));
    expect(e.credits).toBeGreaterThanOrEqual(0);
  });

  it('invoca cada inimigo e chefe, com as habilidades, sem quebrar', () => {
    for (const difficulty of ['normal', 'impossivel'] as const) {
      const e = new LabEngine(labConfig({ map: 'nucleo', difficulty }));
      for (const id of UNIT_ORDER.slice(0, 8)) placeAnywhere(e, id);
      for (const id of Object.keys(ENEMIES) as EnemyId[]) e.summon({ enemy: id, count: 1 });
      run(e, 90);
      expect(e.isOver).toBe(false);
    }
  });

  it('desempenho com o teto de inimigos', () => {
    const e = new LabEngine(labConfig({ map: 'placa', difficulty: 'impossivel' }));
    for (const id of UNIT_ORDER) {
      e.configure(id, 2, null);
      placeAnywhere(e, id);
    }
    e.units.forEach((u) => e.maxOut(u.uid));
    e.setMaxAlive(LAB_MAX_ENEMIES);
    e.setGlobalMultipliers(50, 0.1);
    e.summon({ enemy: 'curto', count: LAB_MAX_ENEMIES });
    run(e, 60);
    const alive = e.enemies.length;
    const t0 = performance.now();
    for (let i = 0; i < 600; i++) e.update(STEP);
    const perStep = (performance.now() - t0) / 600;
    console.log(`lab: ${alive} inimigos, ${e.units.length} unidades, ${perStep.toFixed(3)} ms por passo`);
    expect(perStep).toBeLessThan(STEP * 1000 * 0.25);
  });

  it('1.4: balanceamento pedido aplicado nos atributos efetivos', () => {
    const s = (id: UnitId, tier: 0 | 1 | 2, level = 0) => computeStats({ id, tier, trait: null }, level, 0);
    expect(s('rele', 1).damage / s('rele', 0).damage).toBeCloseTo(1.5);
    expect(s('oscilador', 0).damage).toBe(84);
    expect(s('supercondutor', 0).damage).toBe(877.5); // 1.4.1: secretas +30%
    expect(s('supercondutor', 2).damage / s('supercondutor', 0).damage).toBeCloseTo(1.7);
    expect(s('plasma', 2).damage / s('plasma', 0).damage).toBeCloseTo(1.6);
    expect(maxLevel({ id: 'supercondutor', tier: 2, trait: null })).toBe(maxLevel({ id: 'supercondutor', tier: 1, trait: null }) + 3);
    expect(maxLevel({ id: 'plasma', tier: 2, trait: null })).toBe(maxLevel({ id: 'plasma', tier: 1, trait: null }) + 3);
  });

  it('1.4: Resposta rápida reduz o intervalo uma única vez, inclusive no combate', () => {
    const ids: UnitId[] = ['ci555', 'mosfet', 'igbt', 'cristal', 'ampop', 'plasma'];
    for (const id of ids) {
      for (const tier of [0, 1, 2] as const) {
        const plain = computeStats({ id, tier, trait: null }, 0, 0);
        const fast = computeStats({ id, tier, trait: 'resposta' }, 0, 0);
        expect(fast.interval / plain.interval, `${id} t${tier}`).toBeCloseTo(0.88);
      }
      const e = new LabEngine(labConfig({ map: 'placa', difficulty: 'normal' }));
      e.configure(id, 0, null);
      placeAnywhere(e, id);
      const a = e.breakdown(e.units[0]);
      e.clearUnits();
      e.configure(id, 0, 'resposta');
      placeAnywhere(e, id);
      const b = e.breakdown(e.units[0]);
      expect(b.finalInterval / a.finalInterval, id).toBeCloseTo(0.88);
      if (a.dps > 0) expect(b.dps / a.dps, id).toBeGreaterThan(1.01);
    }
  });
});
