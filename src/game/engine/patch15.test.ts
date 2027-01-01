import { describe, expect, it } from 'vitest';
import { ancestrySources, ANCESTRY_NODES, emptyAncestry, nodeBlock, TREE_ORDER, unlockNode } from '../data/ancestry';
import { challengeBlock } from '../data/challenges';
import { DIFFICULTIES } from '../data/difficulty';
import { POWERUP_ODDS, POWERUPS, PowerUpState, powerUpPool, rollOffer, rollRarity } from '../data/powerups';
import { defenseCount, REVERSE_RULES, REVERSE_STAGES } from '../data/reverse';
import { STAGE_BY_ID, STAGES } from '../data/stages';
import { UNITS, UNIT_ORDER } from '../data/units';
import { defaultProfile, grantHarvest, loadoutEntries, sanitize } from '../progress/profile';
import type { Difficulty, Tier } from '../types';
import { runBot } from './bot';
import { GameEngine } from './GameEngine';
import { attachRecorder, matchRng, powerUpRng, replayOn, validateLog } from './replay';
import { runReverseBot } from './reverseBot';
import { ReverseEngine } from './ReverseEngine';
import { buildConfig } from './setup';
import { computeStats } from './stats';

const ALL = ANCESTRY_NODES.map((n) => n.id);

describe('1.5 power-ups', () => {
  it('sete raridades somando 100%, 42 cartas', () => {
    expect(POWERUP_ODDS.reduce((s, [, w]) => s + w, 0)).toBe(100);
    expect(POWERUP_ODDS.length).toBe(7);
    expect(POWERUPS.length).toBe(42);
  });
  it('sorteio ponderado respeita as probabilidades', () => {
    const rand = matchRng(7);
    const n = 200_000;
    const count: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const r = rollRarity(rand);
      count[r] = (count[r] ?? 0) + 1;
    }
    for (const [r, w] of POWERUP_ODDS) expect(Math.abs((count[r] / n) * 100 - w)).toBeLessThan(0.6);
  });
  it('três cartas diferentes; sem vida/velocidade nas torres', () => {
    const rand = matchRng(1);
    for (let i = 0; i < 500; i++) {
      const o = rollOffer(rand, powerUpPool(false));
      expect(new Set(o).size).toBe(3);
      expect(o.some((id) => /-(life|speed)$/.test(id))).toBe(false);
    }
  });
  it('oferta a cada três ondas, uma escolha por recompensa', () => {
    const s = new PowerUpState(matchRng(2));
    s.waveCleared(1);
    s.waveCleared(2);
    expect(s.offer).toBeNull();
    s.waveCleared(3);
    expect(s.offer).toHaveLength(3);
    expect(s.choose(0)).toBe(true);
    expect(s.choose(0)).toBe(false);
    expect(s.chosen).toHaveLength(1);
  });
  it('pausa a partida, aplica nas unidades posicionadas e é reproduzido pelo replay', () => {
    const cfg = () => buildConfig(STAGE_BY_ID['1-1'], [{ id: 'bobina', tier: 1, trait: null }], false, 'normal', matchRng(5), powerUpRng(5));
    const eng = new GameEngine(cfg());
    const log = attachRecorder(eng);
    runBot(eng, { order: ['bobina', 'bobina', 'bobina', 'bobina'], upgrades: true, maxUnits: 8 });
    expect(eng.powerUps.chosen.length).toBeGreaterThanOrEqual(3);
    expect(validateLog(log)).toBeNull();
    const r = replayOn(new GameEngine(cfg()), false, log, eng.steps + 3).engine;
    expect([r.phase, r.stats.kills, r.powerUps.chosen]).toEqual([eng.phase, eng.stats.kills, eng.powerUps.chosen]);
  });
  it('nova partida começa sem power-ups', () => {
    expect(new GameEngine(buildConfig(STAGE_BY_ID['1-1'], [], false, 'normal', matchRng(1), powerUpRng(1))).powerUps.chosen).toEqual([]);
  });
});

describe('1.5 ancestralidade', () => {
  it('95 nós: 20 gerais e 15 por tipo; requisitos válidos', () => {
    expect(ANCESTRY_NODES.length).toBe(95);
    for (const t of TREE_ORDER) expect(ANCESTRY_NODES.filter((n) => n.tree === t).length).toBe(t === 'geral' ? 20 : 15);
    for (const n of ANCESTRY_NODES) for (const r of n.requires) expect(ANCESTRY_NODES.find((x) => x.id === r)?.tree).toBe(n.tree);
  });
  it('compra: consome um ponto, exige requisito, não repete nem fica negativa', () => {
    let a = emptyAncestry();
    expect(unlockNode(a, 'G01')).toBeNull();
    a.points.geral = 2;
    expect(unlockNode(a, 'G02')).toBeNull();
    a = unlockNode(a, 'G01')!;
    expect(a.points.geral).toBe(1);
    expect(unlockNode(a, 'G01')).toBeNull();
    a = unlockNode(a, 'G02')!;
    expect(a.points.geral).toBe(0);
    expect(nodeBlock(a, 'G03')).toMatch(/Sem pontos/);
  });
  it('a árvore inteira é alcançável', () => {
    let a = emptyAncestry();
    for (const t of TREE_ORDER) a.points[t] = 20;
    for (let pass = 0; pass < 20; pass++) for (const id of ALL) a = unlockNode(a, id) ?? a;
    expect(a.unlocked.length).toBe(95);
  });
  it('bônus geral em todas; específico só no tipo; multiplicam entre si', () => {
    const base = computeStats({ id: 'bobina', tier: 0, trait: null }, 0, -1);
    const gen = computeStats({ id: 'bobina', tier: 0, trait: null, ancestry: ancestrySources(['G01'], 'bobina') }, 0, -1);
    expect(gen.damage).toBeCloseTo(base.damage * 1.03);
    const both = computeStats({ id: 'bobina', tier: 0, trait: null, ancestry: ancestrySources(['G01', 'M01'], 'bobina') }, 0, -1, { damage: 0.15 });
    expect(both.damage).toBeCloseTo(base.damage * 1.03 * 1.04 * 1.15);
    expect(ancestrySources(['M01'], 'rele')).toEqual([]);
  });
  it('cadência: intervalo = base / (1 + bônus)', () => {
    const s = computeStats({ id: 'rele', tier: 0, trait: null }, 0, -1, { cadence: 0.25 });
    expect(s.interval).toBeCloseTo(UNITS.rele.base.interval / 1.25);
  });
  it('a evolução e os atributos-base não são alterados', () => {
    const before = JSON.stringify(UNITS);
    for (const id of UNIT_ORDER) computeStats({ id, tier: 2, trait: null, ancestry: ancestrySources(ALL, id) }, 1, 0);
    expect(JSON.stringify(UNITS)).toBe(before);
  });
});

describe('1.5 migração e colheita', () => {
  it('perfil antigo ganha os campos sem perder progresso', () => {
    const old = { ...defaultProfile(), ec: 500, xp: 900 } as Record<string, unknown>;
    delete old.ancestry;
    delete old.reverse;
    const p = sanitize(old);
    expect([p.ec, p.xp, p.ancestry.unlocked, p.reverse]).toEqual([500, 900, [], {}]);
    expect(sanitize(p)).toEqual(p);
  });
  it('campanha: nada no Normal, 1 no Difícil, 3 no Impossível; idempotente', () => {
    const p = defaultProfile();
    const give = (d: Difficulty, id = d) => grantHarvest(p, id, STAGE_BY_ID['1-1'], d, matchRng(3));
    expect(give('normal').gained).toHaveLength(0);
    expect(give('dificil').gained).toHaveLength(1);
    expect(give('impossivel').gained).toHaveLength(3);
    const once = give('impossivel', 'm1' as never);
    expect(grantHarvest(once.profile, 'm1', STAGE_BY_ID['1-1'], 'impossivel', matchRng(3)).gained).toHaveLength(0);
  });
  it('desafios técnicos: 1 / 2 / 4 pontos da categoria', () => {
    for (const s of STAGES.filter((x) => x.tech)) {
      for (const [d, n] of [['normal', 1], ['dificil', 2], ['impossivel', 4]] as const) {
        expect(grantHarvest(defaultProfile(), d, s, d, matchRng(1)).gained).toEqual(Array(n).fill(s.tech));
      }
    }
  });
  it('a ancestralidade entra na equipe da partida', () => {
    const p = defaultProfile();
    p.ancestry.unlocked = ['G01'];
    expect(loadoutEntries(p, ['bobina'])[0].ancestry).toHaveLength(1);
  });
});

describe('1.5 desafios técnicos', () => {
  const tech = STAGES.filter((s) => s.tech);
  it('cinco desafios, sem farm e só do tipo', () => {
    expect(tech.length).toBe(5);
    for (const s of tech) {
      expect(s.allowed!.length).toBeGreaterThan(0);
      expect(challengeBlock(s, 'fonte')).toMatch(/farm/);
      for (const id of s.allowed!) expect(challengeBlock(s, id)).toBeNull();
    }
  });
  it('recusa durante a partida e paga o triplo uma única vez', () => {
    const s = STAGE_BY_ID['T-magnetico'];
    const eng = new GameEngine(buildConfig(s, [{ id: 'rele', tier: 0, trait: null }], false));
    expect(eng.place('rele', 150, 150).ok).toBe(false);
    const plain = new GameEngine(buildConfig(STAGE_BY_ID['1-1'], [], false));
    const a = eng.spawnEnemy('curto', 0, 0);
    const b = plain.spawnEnemy('curto', 0, 0);
    expect(a.reward).toBe(b.reward * 3);
  });
  it.each(tech.map((s) => s.id))('%s é vencível nas três dificuldades com unidades evoluídas', (id) => {
    const s = STAGE_BY_ID[id];
    const order = [...s.allowed!].filter((u) => !['transistor', 'ampop', 'cristal', 'ci555'].includes(u)).slice(0, 5);
    for (const d of ['normal', 'dificil', 'impossivel'] as Difficulty[]) {
      const eng = new GameEngine(buildConfig(s, order.map((u) => ({ id: u, tier: 2, trait: null, ancestry: ancestrySources(ALL, u) })), false, d));
      runBot(eng, { order: Array(8).fill(order).flat(), upgrades: true, maxUnits: 28, abilities: true }, 6000);
      expect([id, d, eng.phase]).toEqual([id, d, 'won']);
    }
  }, 120_000);
});

describe('1.5 Reverse Defense', () => {
  const make = (stage = REVERSE_STAGES[0], difficulty: Difficulty = 'normal', tier: Tier = 0, full = false) =>
    new ReverseEngine({ stage, difficulty, powerUpRand: powerUpRng(9), entries: stage.roster.map((r) => ({ id: r.unit, tier, trait: null, ancestry: full ? ancestrySources(ALL, r.unit) : undefined })) });

  it('defesas iniciais e crescimento por dificuldade, com teto', () => {
    expect([defenseCount('normal', 1), defenseCount('normal', 5)]).toEqual([2, 3]);
    expect([defenseCount('dificil', 1), defenseCount('dificil', 4)]).toEqual([3, 4]);
    expect([defenseCount('impossivel', 1), defenseCount('impossivel', 3), defenseCount('impossivel', 99)]).toEqual([4, 5, REVERSE_RULES.impossivel.max]);
    for (const d of ['normal', 'dificil', 'impossivel'] as const) expect(make(undefined, d).defenses.length).toBe(REVERSE_RULES[d].initial);
  });
  it('núcleo usa o multiplicador de vida da dificuldade', () => {
    for (const d of ['normal', 'dificil', 'impossivel'] as const) expect(make(undefined, d).coreMax).toBe(Math.round(REVERSE_STAGES[0].coreHp * DIFFICULTIES[d].hp));
  });
  it('não invoca sem créditos nem unidade bloqueada; sem recursos é derrota', () => {
    const e = make();
    expect(e.summon('capacitor').ok).toBe(false);
    e.money = 0;
    expect(e.summon('rele').ok).toBe(false);
    e.update(1 / 60);
    expect(e.phase).toBe('lost');
  });
  it('o núcleo só sofre dano quando a unidade chega', () => {
    const e = make();
    e.defenses = [];
    e.summon('rele');
    for (let i = 0; i < 120; i++) e.update(1 / 60);
    expect(e.coreHp).toBe(e.coreMax);
    for (let i = 0; i < 60 * 60 && e.coreHp === e.coreMax; i++) e.update(1 / 60);
    expect(e.coreHp).toBeLessThan(e.coreMax);
  });
  it.each(REVERSE_STAGES.map((s) => s.id))('%s: vencível nas três dificuldades', (id) => {
    const stage = REVERSE_STAGES.find((s) => s.id === id)!;
    expect(runReverseBot(make(stage, 'normal', 0)).phase).toBe('won');
    expect(runReverseBot(make(stage, 'dificil', 2)).phase).toBe('won');
    expect(runReverseBot(make(stage, 'impossivel', 2, true)).phase).toBe('won');
  });
  it('replay determinístico', () => {
    const e = make();
    const log = attachRecorder(e);
    runReverseBot(e);
    expect(validateLog(log)).toBeNull();
    const r = replayOn(make(), false, log, e.steps + 3).engine;
    expect([r.phase, r.coreHp, r.wave, r.steps]).toEqual([e.phase, e.coreHp, e.wave, e.steps]);
  });
});

