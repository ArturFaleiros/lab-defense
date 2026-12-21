import { DIFFICULTIES, modifiersFor } from '../data/difficulty';
import { ENEMIES } from '../data/enemies';
import { rollTypeResist } from '../data/balance';
import { MAPS } from '../data/maps';
import { TRAITS } from '../data/traits';
import { UNITS, UNIT_ORDER, type UnitDef } from '../data/units';
import type { Difficulty, EnemyId, LoadoutEntry, MapId, TraitId, UnitId } from '../types';
import { GameEngine, STEP, type CommandResult, type EnemyInst, type MatchConfig } from './GameEngine';
import { endlessStage } from './setup';
import { maxLevel, needsBranch } from './stats';

/**
 * Laboratório Especial — sala de treinamento sobre a MESMA engine das partidas.
 *
 * Nada aqui é persistido nem enviado ao servidor: não há gravador de replay, recompensas,
 * ondas, vitória ou derrota. Os multiplicadores são aplicados às instâncias dos inimigos e
 * nunca aos dados de `data/`. Ao sair, a engine inteira é descartada.
 */

/** Teto de inimigos vivos ao mesmo tempo (medido em `lab.test.ts`: passo da simulação). */
export const LAB_MAX_ENEMIES = 150;
export const LAB_DEFAULT_ENEMIES = 80;
/** Máximo na fila de invocação (evita acumular pedidos sem fim). */
export const LAB_MAX_QUEUE = 500;
/** Cópias da mesma unidade no laboratório. */
export const LAB_UNIT_LIMIT = 12;
export const LAB_CREDITS = 1_000_000;
export const HP_MUL_RANGE = { min: 0.1, max: 50 } as const;
export const SPEED_MUL_RANGE = { min: 0.1, max: 4 } as const;
/** intervalo entre invocações consecutivas (tempo de jogo) */
const SPAWN_GAP = 0.3;

export const clampNum = (v: number, min: number, max: number, fallback = 1): number =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

export interface LabScenario {
  map: MapId;
  difficulty: Difficulty;
  /** troca o sorteio dos modificadores (1, 2, 3…) */
  variant?: number;
}

export interface SpawnRequest {
  enemy: EnemyId;
  count: number;
  /** multiplicadores só deste pedido; ausentes = seguem o global */
  hpMul?: number;
  speedMul?: number;
}

interface Pending {
  enemy: EnemyId;
  hpMul?: number;
  speedMul?: number;
}

/** valores sem multiplicador de laboratório, para reaplicar ou restaurar */
interface Originals {
  hp: number;
  speed: number;
  ownHp?: number;
  ownSpeed?: number;
  applied: number;
}

export function labConfig({ map, difficulty, variant = 1 }: LabScenario): MatchConfig {
  const safeMap: MapId = map in MAPS ? map : 'placa';
  const safeDiff: Difficulty = difficulty in DIFFICULTIES ? difficulty : 'normal';
  const d = DIFFICULTIES[safeDiff];
  const stage = { ...endlessStage(safeMap), id: `LAB-${safeMap}-${variant}`, name: `Laboratório — ${MAPS[safeMap].name}`, startCredits: 5000, variant };
  return {
    stage,
    loadout: UNIT_ORDER.map((id) => ({ id, tier: 0, trait: null })),
    waveCount: 1,
    getWave: () => ({ groups: [] }),
    difficulty: safeDiff,
    enemyHp: d.hp,
    enemySpeed: d.speed,
    progressiveResist: safeDiff === 'impossivel',
    modifiers: modifiersFor(stage, safeDiff),
    typeResist: rollTypeResist(Math.random, safeDiff),
    blocked: [],
    showDamage: true,
  };
}

export class LabEngine extends GameEngine {
  infinite = true;
  maxAlive = LAB_DEFAULT_ENEMIES;
  globalHp = 1;
  globalSpeed = 1;
  pending: Pending[] = [];
  private gapT = 0;
  private pathNext = 0;
  private spawning: Pending | null = null;
  private originals = new WeakMap<EnemyInst, Originals>();
  private savedCredits: number;

  constructor(config: MatchConfig) {
    super(config);
    // o combate e a geração de créditos valem “durante a onda”: o laboratório vive numa onda sem fim
    this.phase = 'wave';
    this.wave = 0;
    this.savedCredits = this.credits;
    this.refill();
  }

  private refill(): void {
    if (this.infinite) this.credits = LAB_CREDITS;
    else if (this.credits < 0) this.credits = 0;
  }

  setInfinite(on: boolean): void {
    if (on === this.infinite) return;
    this.infinite = on;
    if (on) this.savedCredits = this.credits;
    else this.credits = this.savedCredits;
    this.refill();
    this.bump();
  }

  /* ---------- sem ondas, vitória ou derrota ---------- */

  override startWave(): CommandResult {
    return { ok: false, reason: 'O laboratório não tem ondas' };
  }

  protected override checkWave(): void {}

  protected override leak(e: EnemyInst): void {
    // o inimigo sai pelo núcleo e é contado, mas o núcleo do laboratório não perde vidas
    this.stats.leaks += e.def.leak;
  }

  override update(dt: number): void {
    this.drain(dt);
    super.update(dt);
    this.refill();
  }

  /* ---------- unidades ---------- */

  protected override limitFor(_def: UnitDef): number {
    return LAB_UNIT_LIMIT;
  }

  /**
   * Define evolução e característica das PRÓXIMAS unidades deste tipo. As já posicionadas
   * mantêm a própria configuração — é assim que se comparam duas lado a lado.
   */
  configure(id: UnitId, tier: number, trait: TraitId | null): CommandResult {
    const i = this.config.loadout.findIndex((l) => l.id === id);
    if (i < 0 || !UNITS[id]) return { ok: false, reason: 'Unidade inválida' };
    if (!Number.isInteger(tier) || tier < 0 || tier >= UNITS[id].tiers.length) return { ok: false, reason: 'Evolução inválida' };
    if (trait !== null && !(trait in TRAITS)) return { ok: false, reason: 'Característica inválida' };
    const entry: LoadoutEntry = { id, tier: tier as LoadoutEntry['tier'], trait };
    this.config.loadout[i] = entry;
    this.bump();
    return { ok: true };
  }

  override place(id: UnitId, x: number, y: number): CommandResult {
    const r = super.place(id, x, y);
    this.refill();
    return r;
  }

  override upgrade(uid: number, branch?: number): CommandResult {
    const r = super.upgrade(uid, branch);
    this.refill();
    return r;
  }

  /** Leva a unidade ao último nível (no ramo, usa o já escolhido ou o primeiro). */
  maxOut(uid: number): void {
    const u = this.unit(uid);
    if (!u) return;
    while (u.level < maxLevel(u.entry)) {
      if (!this.upgrade(uid, needsBranch(u.def, u.level) ? Math.max(0, u.branch) : undefined).ok) break;
    }
  }

  clearUnits(): void {
    this.units = [];
    this.bump();
  }

  /* ---------- inimigos ---------- */

  /** Enfileira inimigos; entram aos poucos e respeitam o limite simultâneo. */
  summon(req: SpawnRequest): CommandResult {
    if (!ENEMIES[req.enemy]) return { ok: false, reason: 'Inimigo inválido' };
    const count = Math.floor(clampNum(req.count, 0, LAB_MAX_QUEUE, 0));
    if (count < 1) return { ok: false, reason: 'Quantidade inválida' };
    const room = LAB_MAX_QUEUE - this.pending.length;
    if (room <= 0) return { ok: false, reason: `Fila cheia (${LAB_MAX_QUEUE})` };
    const hpMul = req.hpMul === undefined ? undefined : clampNum(req.hpMul, HP_MUL_RANGE.min, HP_MUL_RANGE.max);
    const speedMul = req.speedMul === undefined ? undefined : clampNum(req.speedMul, SPEED_MUL_RANGE.min, SPEED_MUL_RANGE.max);
    for (let i = 0; i < Math.min(count, room); i++) this.pending.push({ enemy: req.enemy, hpMul, speedMul });
    this.bump();
    return count > room ? { ok: true, reason: `Só ${room} couberam na fila` } : { ok: true };
  }

  private drain(dt: number): void {
    this.gapT -= dt;
    if (!this.pending.length || this.gapT > STEP / 2 || this.enemies.length >= this.maxAlive) return;
    const p = this.pending.shift()!;
    this.gapT = SPAWN_GAP;
    this.spawning = p;
    this.spawnEnemy(p.enemy, this.pathNext++ % this.paths.length, 0, 1);
    this.spawning = null;
  }

  /** Também cobre as crias de chefes e divisores: valem o limite e os multiplicadores globais. */
  override spawnEnemy(id: EnemyId, path: number, d: number, hpMul = 1): EnemyInst {
    const own = this.spawning;
    this.spawning = null;
    const e = super.spawnEnemy(id, path, d, hpMul);
    if (this.enemies.length > LAB_MAX_ENEMIES) {
      this.enemies.pop();
      e.alive = false;
      return e;
    }
    const o: Originals = { hp: e.maxHp, speed: e.speed, ownHp: own?.hpMul, ownSpeed: own?.speedMul, applied: 1 };
    this.originals.set(e, o);
    this.applyMultipliers(e);
    return e;
  }

  private applyMultipliers(e: EnemyInst): void {
    const o = this.originals.get(e);
    if (!o) return;
    const hp = o.ownHp ?? this.globalHp;
    const ratio = hp / o.applied;
    e.maxHp = o.hp * hp;
    e.hp *= ratio;
    e.shield *= ratio;
    e.speed = o.speed * (o.ownSpeed ?? this.globalSpeed);
    o.applied = hp;
  }

  /** Multiplicadores globais: valem para os próximos e para os vivos sem valor próprio. */
  setGlobalMultipliers(hp: number, speed: number): void {
    this.globalHp = clampNum(hp, HP_MUL_RANGE.min, HP_MUL_RANGE.max);
    this.globalSpeed = clampNum(speed, SPEED_MUL_RANGE.min, SPEED_MUL_RANGE.max);
    for (const e of this.enemies) this.applyMultipliers(e);
    this.bump();
  }

  /** Volta aos atributos originais, inclusive dos pedidos com valor próprio. */
  restoreMultipliers(): void {
    for (const p of this.pending) p.hpMul = p.speedMul = undefined;
    for (const e of this.enemies) {
      const o = this.originals.get(e);
      if (o) o.ownHp = o.ownSpeed = undefined;
    }
    this.setGlobalMultipliers(1, 1);
  }

  setMaxAlive(n: number): void {
    this.maxAlive = Math.floor(clampNum(n, 1, LAB_MAX_ENEMIES, LAB_DEFAULT_ENEMIES));
    this.bump();
  }

  /** Remove os ativos (de um tipo, ou todos junto com a fila). Sem recompensa nem efeitos de morte. */
  removeEnemies(id?: EnemyId): void {
    const keep = (x: EnemyId) => id !== undefined && x !== id;
    this.pending = this.pending.filter((p) => keep(p.enemy));
    for (const e of this.enemies) if (!keep(e.def.id)) e.alive = false;
    this.enemies = this.enemies.filter((e) => e.alive);
    if (id === undefined) this.fx = [];
    this.bump();
  }
}
