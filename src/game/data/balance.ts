import type { DamageType, Difficulty, EnemyId } from '../types';
import { DAMAGE_TYPE_ORDER } from './damageTypes';

/**
 * 1.4.1 — constantes e fórmulas de balanceamento. O cadastro dos inimigos guarda os
 * valores-base ORIGINAIS; os multiplicadores abaixo são aplicados uma única vez, no momento
 * em que o inimigo surge (engine), e pela interface ao exibir os valores.
 */
export const ENEMY_HP_MUL = 2;
/** exceção: Singularidade Eletromagnética no Impossível (substitui o ×2, não soma) */
export const SINGULARITY_IMPOSSIBLE_HP_MUL = 1.5;
/** recompensa por eliminação (−25%) */
export const KILL_REWARD_MUL = 0.75;
/** modificador de resistência por categoria (Difícil e Impossível) */
export const TYPE_RESIST_RANGE = { min: 0.15, max: 0.3 };
/** teto da resistência percentual somada (própria + modificador) */
export const RESIST_CAP = 0.9;
/** dano-base das unidades secretas (+30%) */
export const SECRET_DAMAGE_MUL = 1.3;

export function enemyHpMul(id: EnemyId, difficulty: Difficulty | null | undefined): number {
  return id === 'singularidade' && difficulty === 'impossivel' ? SINGULARITY_IMPOSSIBLE_HP_MUL : ENEMY_HP_MUL;
}

/** Vida-base exibida na base técnica (antes da dificuldade e da fase). */
export const patchedHp = (hp: number): number => hp * ENEMY_HP_MUL;

/** Recompensa por eliminação: 75% da original, arredondada para baixo. */
export const killReward = (original: number): number => Math.floor(Math.round(original) * KILL_REWARD_MUL);

export interface TypeResist {
  id: 'resistencia_categoria';
  type: DamageType;
  /** 0,15 … 0,30 */
  pct: number;
  difficulty: Difficulty;
  matchId: string | null;
  active: boolean;
}

/** Um único sorteio por partida, compartilhado por todos os inimigos. */
export function rollTypeResist(rand: () => number, difficulty: Difficulty): TypeResist | null {
  if (difficulty === 'normal') return null;
  const type = DAMAGE_TYPE_ORDER[Math.min(DAMAGE_TYPE_ORDER.length - 1, Math.floor(rand() * DAMAGE_TYPE_ORDER.length))];
  const lo = Math.round(TYPE_RESIST_RANGE.min * 100);
  const hi = Math.round(TYPE_RESIST_RANGE.max * 100);
  const pct = Math.min(hi, lo + Math.floor(rand() * (hi - lo + 1))) / 100;
  return { id: 'resistencia_categoria', type, pct, difficulty, matchId: null, active: true };
}

/**
 * Acúmulo ADITIVO: `own` é o multiplicador próprio do inimigo (0,8 = resiste 20%). Com 25% do
 * modificador o resultado é 0,55. A resistência total nunca passa de 90% por este acúmulo.
 */
export function stackResist(own: number, pct: number): number {
  return Math.max(Math.min(own, 1 - RESIST_CAP), own - pct);
}
