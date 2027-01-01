/**
 * 1.5 — simulação determinística do Reverse Defense. Usa os mesmos atributos das unidades
 * (`computeStats`), o mesmo gravador de comandos e o mesmo sistema de power-ups do modo
 * tradicional, e é re-executada pelo servidor para validar as recompensas.
 */
import { addBonus, type StatBonus } from '../data/bonus';
import { DIFFICULTIES, MODIFIERS, modifiersFor, type ModifierId, type ModifierTag } from '../data/difficulty';
import { MAPS, MAP_H, MAP_W } from '../data/maps';
import { PowerUpState } from '../data/powerups';
import {
  defenseCount,
  DEFENSES,
  INVADERS,
  MAX_INVADERS,
  modifierActive,
  RARITY_COST,
  REPEAT_COST,
  REVERSE_RULES,
  SPAWN_GAP,
  type DefenseDef,
  type ReverseStage,
} from '../data/reverse';
import { STAGE_BY_ID } from '../data/stages';
import { UNITS } from '../data/units';
import type { Difficulty, LoadoutEntry, UnitId } from '../types';
import { Store, type Tickable } from '../../simulations/engine';
import { PathGeo, segDist } from './geometry';
import { computeStats, dpsEstimate, placeCost } from './stats';

export interface InvaderStats {
  maxHp: number;
  speed: number;
  damage: number;
  interval: number;
  range: number;
  splash: number;
  stun: number;
  slow: number;
  slowDur: number;
  burst: number;
  burstEvery: number;
  coreDamage: number;
  dps: number;
}

/** Converte os atributos reais da unidade nos atributos de invasão. */
export function invaderStats(entry: LoadoutEntry, power?: StatBonus): InvaderStats {
  const def = UNITS[entry.id];
  const s = computeStats(entry, 0, -1, power);
  const base = INVADERS[entry.id]!;
  const dps = Math.max(8, dpsEstimate(entry, s));
  const interval = Math.min(3, Math.max(0.2, s.interval || 0.8));
  const ability = def.ability;
  return {
    maxHp: base.life * s.life * (1 + entry.tier * 0.2),
    speed: base.speed * s.moveSpeed,
    damage: dps * interval,
    interval,
    range: Math.min(190, Math.max(70, (s.range || 90) * 0.9)),
    splash: s.splash,
    stun: Math.min(1.2, s.stun),
    slow: Math.min(0.5, s.slow),
    slowDur: s.slowDur || 2,
    burst: ability ? dps * 2 * s.abilityPower : 0,
    burstEvery: ability ? ability.cooldown : 0,
    coreDamage: Math.round(20 + dps * 2),
    dps,
  };
}

export interface Invader {
  uid: number;
  id: UnitId;
  x: number;
  y: number;
  angle: number;
  path: number;
  dist: number;
  hp: number;
  stats: InvaderStats;
  cd: number;
  burstCd: number;
  stunUntil: number;
  stunImmuneUntil: number;
  slowUntil: number;
  slowPct: number;
}

export interface Defense {
  uid: number;
  def: DefenseDef;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  cd: number;
  stunUntil: number;
  stunImmuneUntil: number;
  slowUntil: number;
  slowPct: number;
}

export interface ReverseShot {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  hostile: boolean;
  until: number;
}

export interface ReverseHit {
  x: number;
  y: number;
  text: string;
  until: number;
}

export interface ReverseConfig {
  stage: ReverseStage;
  entries: LoadoutEntry[];
  difficulty: Difficulty;
  powerUpRand?: () => number;
}

/** Posições predefinidas: ao lado do caminho, na fração indicada, sem cobrir a trilha. */
export function defensePositions(stage: ReverseStage): { x: number; y: number }[] {
  const paths = MAPS[stage.map].paths.map((p) => new PathGeo(p));
  const out: { x: number; y: number }[] = [];
  const p = { x: 0, y: 0, angle: 0 };
  const clear = (x: number, y: number) =>
    x > 24 && x < MAP_W - 24 && y > 24 && y < MAP_H - 24 && paths.every((g) => g.pts.every((a, i) => !i || segDist(x, y, g.pts[i - 1].x, g.pts[i - 1].y, a.x, a.y) > 34)) && out.every((o) => Math.hypot(o.x - x, o.y - y) > 40);
  stage.defenses.forEach((d, i) => {
    const path = paths[i % paths.length];
    let found: { x: number; y: number } | null = null;
    for (let shift = 0; shift < 40 && !found; shift++) {
      path.at(path.length * d.at + (shift % 2 ? -1 : 1) * Math.ceil(shift / 2) * 14, p);
      for (const side of [d.side, -d.side]) {
        for (const off of [52, 66, 44, 82]) {
          const x = p.x - Math.sin(p.angle) * off * side;
          const y = p.y + Math.cos(p.angle) * off * side;
          if (!found && clear(x, y)) found = { x: Math.round(x), y: Math.round(y) };
        }
      }
    }
    out.push(found ?? { x: Math.round(p.x), y: Math.round(p.y) });
  });
  return out;
}

export type ReversePhase = 'prep' | 'assault' | 'won' | 'lost';

export class ReverseEngine extends Store<number> implements Tickable {
  readonly config: ReverseConfig;
  readonly paths: PathGeo[];
  readonly modifiers: ModifierId[];
  readonly powerUps: PowerUpState;
  readonly totalWaves: number;
  readonly coreMax: number;
  readonly core: { x: number; y: number };
  private readonly positions: { x: number; y: number }[];

  steps = 0;
  time = 0;
  autoStart = false;
  phase: ReversePhase = 'prep';
  /** onda atual (1, 2, …) */
  wave = 1;
  money: number;
  coreHp: number;
  invaders: Invader[] = [];
  defenses: Defense[] = [];
  shots: ReverseShot[] = [];
  hits: ReverseHit[] = [];
  coreHitAt = -10;
  endedAt = -1;
  lossReason = '';
  kills = 0;

  private queue: UnitId[] = [];
  private spawnCd = 0;
  private nextUid = 1;
  private nextPath = 0;
  private summonedThisWave = 0;
  private repeats: Partial<Record<UnitId, number>> = {};
  private power: StatBonus = {};

  constructor(config: ReverseConfig) {
    super();
    this.snap = 0;
    this.config = config;
    const map = MAPS[config.stage.map];
    this.paths = map.paths.map((p) => new PathGeo(p));
    this.core = map.core;
    const diff = config.difficulty;
    this.totalWaves = DIFFICULTIES[diff].waves;
    // §1: os multiplicadores de vida das dificuldades são aplicados à oposição (defesas e núcleo)
    this.coreMax = Math.round(config.stage.coreHp * DIFFICULTIES[diff].hp);
    this.coreHp = this.coreMax;
    this.money = REVERSE_RULES[diff].money;
    const like = STAGE_BY_ID['1-1'];
    this.modifiers = modifiersFor({ ...like, map: config.stage.map, modifiers: undefined, tech: undefined }, diff);
    this.powerUps = new PowerUpState(config.powerUpRand ?? null, true);
    this.positions = defensePositions(config.stage);
    this.deploy();
  }

  get isOver(): boolean {
    return this.phase === 'won' || this.phase === 'lost';
  }

  private bumpUi(): void {
    this.snap++;
    this.emit();
  }

  /** controles da interface (não fazem parte da simulação) */
  speed = 1;
  paused = false;
  private accumulator = 0;

  tick(realDt: number): void {
    if (this.paused || this.isOver || this.powerUps.offer) return;
    this.accumulator += Math.min(realDt, 0.05) * this.speed;
    while (this.accumulator >= 1 / 60 && !this.isOver && !this.powerUps.offer) {
      this.accumulator -= 1 / 60;
      this.update(1 / 60);
    }
  }

  /** Monta as defesas da onda atual: as destruídas na onda anterior são reconstruídas. */
  private deploy(): void {
    const diff = this.config.difficulty;
    const count = Math.min(defenseCount(diff, this.wave), this.config.stage.defenses.length);
    const hpMul = DIFFICULTIES[diff].hp;
    this.defenses = this.config.stage.defenses.slice(0, count).map((slot, i) => {
      const def = DEFENSES[slot.kind];
      const hp = Math.round(def.hp * hpMul);
      return { uid: this.nextUid++, def, ...this.positions[i], hp, maxHp: hp, cd: 0.5, stunUntil: 0, stunImmuneUntil: 0, slowUntil: 0, slowPct: 0 };
    });
  }

  nextDefenseCount(): number {
    return defenseCount(this.config.difficulty, this.wave + 1);
  }

  /** Fator de um eixo de modificador ativo agora (1 = sem efeito). */
  private mod(tag: ModifierTag, factor: number): number {
    return this.modifiers.some((id) => MODIFIERS[id].tags.includes(tag) && modifierActive(id, this.time)) ? factor : 1;
  }

  roster(): { entry: LoadoutEntry; wave: number; unlocked: boolean }[] {
    return this.config.stage.roster.map((r) => ({
      entry: this.config.entries.find((e) => e.id === r.unit) ?? { id: r.unit, tier: 0, trait: null },
      wave: r.wave,
      unlocked: this.wave >= r.wave,
    }));
  }

  statsOf(entry: LoadoutEntry): InvaderStats {
    return invaderStats(entry, this.power);
  }

  get powerUpBonus(): StatBonus {
    return addBonus({}, this.power);
  }

  /** Custo nesta partida (não altera o custo da unidade no inventário). */
  costOf(id: UnitId): number {
    const entry = this.roster().find((r) => r.entry.id === id)?.entry ?? { id, tier: 0, trait: null };
    const raw = placeCost(entry) * 0.6 * RARITY_COST[UNITS[id].rarity] * (1 + REPEAT_COST * (this.repeats[id] ?? 0));
    return Math.max(25, Math.round(raw / 5) * 5);
  }

  private get cheapest(): number {
    return Math.min(...this.roster().filter((r) => r.unlocked).map((r) => this.costOf(r.entry.id)));
  }

  summon(id: UnitId): { ok: boolean; reason?: string } {
    if (this.isOver || this.powerUps.offer) return { ok: false, reason: 'Invasão pausada' };
    const slot = this.roster().find((r) => r.entry.id === id);
    if (!slot || !slot.unlocked) return { ok: false, reason: 'Unidade ainda não liberada' };
    if (this.invaders.length + this.queue.length >= MAX_INVADERS) return { ok: false, reason: `Limite de ${MAX_INVADERS} invasores` };
    const cost = this.costOf(id);
    if (this.money < cost) return { ok: false, reason: 'Créditos insuficientes' };
    this.money -= cost;
    this.repeats[id] = (this.repeats[id] ?? 0) + 1;
    this.summonedThisWave++;
    this.queue.push(id);
    this.phase = 'assault';
    this.bumpUi();
    return { ok: true };
  }

  choosePowerUp(index: number): { ok: boolean } {
    if (this.isOver || !this.powerUps.choose(index)) return { ok: false };
    this.power = this.powerUps.bonus();
    // recalcula quem já está no caminho, preservando a fração de vida
    for (const u of this.invaders) {
      const entry = this.roster().find((r) => r.entry.id === u.id)!.entry;
      const next = this.statsOf(entry);
      u.hp = (u.hp / u.stats.maxHp) * next.maxHp;
      u.stats = next;
    }
    this.bumpUi();
    return { ok: true };
  }

  forfeit(): void {
    if (this.isOver) return;
    this.end('lost', 'Invasão abandonada.');
  }

  private end(phase: 'won' | 'lost', reason = ''): void {
    this.phase = phase;
    this.lossReason = reason;
    this.endedAt = this.time;
    this.bumpUi();
  }

  private launch(id: UnitId): void {
    const entry = this.roster().find((r) => r.entry.id === id)!.entry;
    const stats = this.statsOf(entry);
    const path = this.nextPath++ % this.paths.length;
    const p = { x: 0, y: 0, angle: 0 };
    this.paths[path].at(0, p);
    this.invaders.push({ uid: this.nextUid++, id, x: p.x, y: p.y, angle: p.angle, path, dist: 0, hp: stats.maxHp, stats, cd: 0.3, burstCd: Math.min(6, stats.burstEvery), stunUntil: 0, stunImmuneUntil: 0, slowUntil: 0, slowPct: 0 });
  }

  private damageDefense(d: Defense, amount: number): void {
    d.hp -= amount * this.mod('resist', 0.8);
    if (d.hp <= 0) {
      this.hits.push({ x: d.x, y: d.y, text: 'destruída', until: this.time + 1 });
      // objetivo cumprido rende créditos
      this.money += Math.round(40 + d.def.hp * 0.4);
    }
  }

  update(dt: number): void {
    if (this.powerUps.offer) return;
    this.steps++;
    if (this.isOver) return;
    this.time += dt;
    const now = this.time;

    this.spawnCd -= dt;
    if (this.queue.length && this.spawnCd <= 0) {
      this.launch(this.queue.shift()!);
      this.spawnCd = SPAWN_GAP;
    }

    const speedMul = this.mod('enemySpeed', 0.85);
    const dmgMul = this.mod('damage', 0.8);
    const rateMul = this.mod('rate', 0.75);
    const rangeMul = this.mod('range', 0.8);

    for (const u of this.invaders) {
      if (now < u.stunUntil) continue;
      const slow = now < u.slowUntil ? 1 - u.slowPct : 1;
      u.dist += u.stats.speed * speedMul * slow * dt;
      const path = this.paths[u.path];
      path.at(u.dist, u);
      if (u.dist >= path.length) {
        // só causa dano ao núcleo quem chega à área de contato
        const dmg = Math.round(u.stats.coreDamage * dmgMul);
        this.coreHp = Math.max(0, this.coreHp - dmg);
        this.coreHitAt = now;
        this.money += Math.round(Math.min(dmg, 400) * 0.25);
        this.hits.push({ x: this.core.x, y: this.core.y - 30, text: `−${dmg}`, until: now + 1 });
        u.hp = 0;
        u.dist = path.length + 1;
        continue;
      }

      const range = u.stats.range * rangeMul;
      let target: Defense | null = null;
      let best = Infinity;
      for (const d of this.defenses) {
        const dist = Math.hypot(d.x - u.x, d.y - u.y);
        if (d.hp > 0 && dist <= range && dist < best) {
          best = dist;
          target = d;
        }
      }
      u.cd -= dt * rateMul;
      u.burstCd -= dt;
      if (!target) continue;
      if (u.cd <= 0) {
        u.cd = u.stats.interval;
        this.damageDefense(target, u.stats.damage * dmgMul);
        if (u.stats.splash > 0) for (const d of this.defenses) if (d !== target && d.hp > 0 && Math.hypot(d.x - target.x, d.y - target.y) <= u.stats.splash) this.damageDefense(d, u.stats.damage * dmgMul * 0.5);
        if (u.stats.stun > 0 && now >= target.stunImmuneUntil) {
          target.stunUntil = now + u.stats.stun;
          target.stunImmuneUntil = now + u.stats.stun + 3;
        }
        if (u.stats.slow > 0) {
          target.slowUntil = now + u.stats.slowDur;
          target.slowPct = u.stats.slow;
        }
        this.shots.push({ x1: u.x, y1: u.y, x2: target.x, y2: target.y, hostile: false, until: now + 0.12 });
      }
      if (u.stats.burst > 0 && u.burstCd <= 0) {
        u.burstCd = u.stats.burstEvery;
        for (const d of this.defenses) if (d.hp > 0 && Math.hypot(d.x - u.x, d.y - u.y) <= range) this.damageDefense(d, u.stats.burst * dmgMul);
        this.hits.push({ x: u.x, y: u.y - 20, text: 'habilidade', until: now + 0.6 });
      }
    }

    const control = this.mod('control', 1.3);
    for (const d of this.defenses) {
      if (d.hp <= 0 || now < d.stunUntil) continue;
      // a velocidade da dificuldade acelera as defesas (a oposição deste modo)
      d.cd -= dt * DIFFICULTIES[this.config.difficulty].speed * (now < d.slowUntil ? 1 - d.slowPct : 1);
      if (d.cd > 0) continue;
      let target: Invader | null = null;
      let score = -Infinity;
      for (const u of this.invaders) {
        if (u.hp <= 0 || Math.hypot(d.x - u.x, d.y - u.y) > d.def.range) continue;
        const s = d.def.priority === 'first' ? u.dist : d.def.priority === 'strongest' ? u.hp : -u.hp;
        if (s > score) {
          score = s;
          target = u;
        }
      }
      if (!target) continue;
      d.cd = d.def.interval;
      const victims = d.def.splash ? this.invaders.filter((u) => u.hp > 0 && Math.hypot(u.x - target.x, u.y - target.y) <= d.def.splash!) : [target];
      for (const u of victims) {
        u.hp -= d.def.damage * REVERSE_RULES[this.config.difficulty].damage;
        if (d.def.slow) {
          u.slowUntil = now + 1.2 * control;
          u.slowPct = d.def.slow;
        }
        if (u.hp <= 0) this.kills++;
      }
      if (d.def.stun && now >= target.stunImmuneUntil) {
        target.stunUntil = now + d.def.stun * control;
        target.stunImmuneUntil = now + d.def.stun * control + 2;
      }
      this.shots.push({ x1: d.x, y1: d.y, x2: target.x, y2: target.y, hostile: true, until: now + 0.12 });
    }

    this.invaders = this.invaders.filter((u) => u.hp > 0);
    this.defenses = this.defenses.filter((d) => d.hp > 0);
    this.shots = this.shots.filter((s) => s.until > now);
    this.hits = this.hits.filter((h) => h.until > now);
    this.checkState();
    if (this.steps % 6 === 0) this.bumpUi();
  }

  private checkState(): void {
    if (this.coreHp <= 0) {
      this.end('won');
      return;
    }
    if (this.invaders.length || this.queue.length) return;
    if (this.phase === 'assault' && this.summonedThisWave > 0) this.finishWave();
    else if (this.money < this.cheapest) this.end('lost', 'Sem créditos para invocar novas unidades.');
  }

  private finishWave(): void {
    if (this.wave >= this.totalWaves) {
      this.end('lost', 'As ondas de invasão acabaram antes de o núcleo cair.');
      return;
    }
    const r = REVERSE_RULES[this.config.difficulty];
    this.money += Math.round((r.income + r.incomeStep * this.wave) * this.mod('economy', 0.8));
    this.powerUps.waveCleared(this.wave);
    this.wave++;
    this.summonedThisWave = 0;
    this.repeats = {};
    this.phase = 'prep';
    this.deploy();
    this.bumpUi();
    if (this.money < this.cheapest) this.end('lost', 'Sem créditos para invocar novas unidades.');
  }
}
