/**
 * 1.5 — Reverse Defense ("Invasão do Núcleo"): o jogador invade, as torres defendem.
 * Modo independente: nada aqui altera o tower defense tradicional.
 */
import type { DamageType, Difficulty, MapId, Rarity, UnitId } from '../types';
import { MODIFIERS, type ModifierId, type ModifierTag } from './difficulty';

/* ---------------- Unidades invasoras ---------------- */

/**
 * Atributos que só existem na invasão (torres não têm vida nem andam). `life` e `speed`
 * são multiplicados pelos bônus de ancestralidade/power-ups; dano, cadência, alcance e área
 * vêm dos atributos reais da unidade. Só unidades ofensivas entram no modo.
 */
export const INVADERS: Partial<Record<UnitId, { life: number; speed: number }>> = {
  rele: { life: 170, speed: 78 },
  bobina: { life: 240, speed: 52 },
  diodo: { life: 150, speed: 92 },
  indutor: { life: 210, speed: 56 },
  capacitor: { life: 230, speed: 48 },
  rl: { life: 260, speed: 46 },
  resistor: { life: 320, speed: 42 },
  mosfet: { life: 190, speed: 74 },
  igbt: { life: 300, speed: 46 },
  tesla: { life: 340, speed: 50 },
  oscilador: { life: 220, speed: 66 },
};

export const RARITY_COST: Record<Rarity, number> = { comum: 1, incomum: 1.05, raro: 1.1, epico: 1.15, lendario: 1.2, mitico: 1.3, secreto: 1.4 };
/** cada repetição da mesma unidade na onda encarece a próxima */
export const REPEAT_COST = 0.05;
export const MAX_INVADERS = 30;
export const SPAWN_GAP = 0.6;

/* ---------------- Defesas do oponente ---------------- */

export type DefenseKind = 'sentinela' | 'dispersora' | 'retardo' | 'atordoadora' | 'guardia';
export type Priority = 'first' | 'strongest' | 'weakest';

export interface DefenseDef {
  id: DefenseKind;
  name: string;
  damageType: DamageType;
  hp: number;
  range: number;
  damage: number;
  interval: number;
  priority: Priority;
  splash?: number;
  slow?: number;
  stun?: number;
  effect: string;
}

export const DEFENSES: Record<DefenseKind, DefenseDef> = {
  sentinela: { id: 'sentinela', name: 'Sentinela', damageType: 'comutacao', hp: 90, range: 135, damage: 16, interval: 0.8, priority: 'first', effect: 'Tiro rápido em um alvo (o mais avançado).' },
  dispersora: { id: 'dispersora', name: 'Dispersora', damageType: 'descarga', hp: 110, range: 120, damage: 13, interval: 1.4, priority: 'first', splash: 55, effect: 'Dano em área.' },
  retardo: { id: 'retardo', name: 'Campo de Retardo', damageType: 'magnetico', hp: 100, range: 110, damage: 6, interval: 0.9, priority: 'first', slow: 0.35, effect: 'Reduz a velocidade dos invasores em 35%.' },
  atordoadora: { id: 'atordoadora', name: 'Atordoadora', damageType: 'grampeamento', hp: 120, range: 110, damage: 12, interval: 2.6, priority: 'strongest', stun: 0.7, effect: 'Paralisa o alvo mais forte por 0,7 s.' },
  guardia: { id: 'guardia', name: 'Guardiã do Núcleo', damageType: 'termico', hp: 170, range: 150, damage: 38, interval: 1.6, priority: 'weakest', effect: 'Golpe pesado: elimina primeiro os mais feridos.' },
};

/* ---------------- Escalonamento por dificuldade ---------------- */

export const REVERSE_RULES: Record<Difficulty, { initial: number; every: number; max: number; money: number; income: number; incomeStep: number; damage: number }> = {
  normal: { initial: 2, every: 4, max: 5, money: 650, income: 260, incomeStep: 30, damage: 1 },
  dificil: { initial: 3, every: 3, max: 8, money: 800, income: 340, incomeStep: 45, damage: 1.5 },
  impossivel: { initial: 4, every: 2, max: 12, money: 1000, income: 420, incomeStep: 50, damage: 2.4 },
};

/** Defesas ativas na onda `wave` (1, 2, …). */
export function defenseCount(diff: Difficulty, wave: number): number {
  const r = REVERSE_RULES[diff];
  return Math.min(r.max, r.initial + Math.floor(Math.max(0, wave - 1) / r.every));
}

/* ---------------- Fases ---------------- */

export interface ReverseStage {
  id: string;
  name: string;
  desc: string;
  map: MapId;
  coreHp: number;
  /** ordem de ativação: fração do caminho, lado (±1) e tipo */
  defenses: { at: number; side: 1 | -1; kind: DefenseKind }[];
  /** unidades pré-selecionadas e a onda em que são liberadas */
  roster: { unit: UnitId; wave: number }[];
  reward: { ec: number; xp: number };
}

/** Início: pressão inicial; meio: controle e dano contínuo; fim: proteção do núcleo. */
const LAYOUT = (kinds: DefenseKind[]): ReverseStage['defenses'] => {
  const at = [0.24, 0.5, 0.38, 0.66, 0.86, 0.14, 0.76, 0.58, 0.93, 0.31, 0.44, 0.71];
  return at.map((a, i) => ({ at: a, side: i % 2 ? -1 : 1, kind: kinds[i % kinds.length] }));
};

export const REVERSE_STAGES: ReverseStage[] = [
  {
    id: 'R-1',
    name: 'Invasão da Placa',
    desc: 'Trilha em S na placa de comando.',
    map: 'placa',
    coreHp: 2100,
    defenses: LAYOUT(['sentinela', 'dispersora', 'sentinela', 'retardo', 'guardia', 'sentinela', 'atordoadora', 'dispersora', 'guardia', 'retardo', 'sentinela', 'atordoadora']),
    roster: [
      { unit: 'rele', wave: 1 },
      { unit: 'bobina', wave: 1 },
      { unit: 'diodo', wave: 3 },
      { unit: 'indutor', wave: 5 },
      { unit: 'capacitor', wave: 7 },
    ],
    reward: { ec: 150, xp: 160 },
  },
  {
    id: 'R-2',
    name: 'Invasão da Bancada',
    desc: 'Espiral longa: mais tempo sob fogo, mais chances de atacar as torres.',
    map: 'bancada',
    coreHp: 2500,
    defenses: LAYOUT(['sentinela', 'retardo', 'dispersora', 'atordoadora', 'guardia', 'dispersora', 'sentinela', 'retardo', 'guardia', 'atordoadora', 'dispersora', 'sentinela']),
    roster: [
      { unit: 'rele', wave: 1 },
      { unit: 'bobina', wave: 1 },
      { unit: 'indutor', wave: 3 },
      { unit: 'resistor', wave: 5 },
      { unit: 'mosfet', wave: 7 },
      { unit: 'rl', wave: 9 },
    ],
    reward: { ec: 190, xp: 200 },
  },
  {
    id: 'R-3',
    name: 'Invasão do Núcleo',
    desc: 'Duas rotas convergem para o núcleo central; os invasores alternam entre elas.',
    map: 'nucleo',
    coreHp: 2600,
    defenses: LAYOUT(['sentinela', 'dispersora', 'atordoadora', 'retardo', 'guardia', 'sentinela', 'guardia', 'dispersora', 'guardia', 'retardo', 'atordoadora', 'sentinela']),
    roster: [
      { unit: 'bobina', wave: 1 },
      { unit: 'diodo', wave: 1 },
      { unit: 'capacitor', wave: 3 },
      { unit: 'igbt', wave: 5 },
      { unit: 'oscilador', wave: 7 },
      { unit: 'tesla', wave: 10 },
    ],
    reward: { ec: 240, xp: 260 },
  },
];

export const REVERSE_BY_ID: Record<string, ReverseStage> = Object.fromEntries(REVERSE_STAGES.map((s) => [s.id, s]));

/* ---------------- Interpretação dos modificadores ---------------- */

/**
 * Os modificadores de Difícil/Impossível são os MESMOS do tower defense (catálogo, períodos e
 * duração); aqui apenas o alvo de cada eixo é reinterpretado para a invasão.
 */
export const REVERSE_EFFECT: Record<ModifierTag, string> = {
  damage: 'dano dos invasores −20%',
  rate: 'cadência dos invasores −25%',
  range: 'alcance ofensivo dos invasores −20%',
  enemySpeed: 'velocidade dos invasores −15%',
  resist: 'defesas recebem −20% de dano',
  control: 'paralisia e lentidão das defesas duram +30%',
  economy: 'renda por onda −20%',
};

export function modifierActive(id: ModifierId, time: number): boolean {
  const m = MODIFIERS[id];
  if (!m.period || !m.duration) return true;
  const t = time - (m.offset ?? 0);
  return t >= 0 && t % m.period < m.duration;
}
