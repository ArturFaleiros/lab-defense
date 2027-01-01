/**
 * 1.5 — Desafios técnicos por tipo de dano: só unidades do tipo, nenhuma unidade de farm,
 * recompensa por eliminação ×3 e pontos de colheita do tipo.
 */
import type { DamageType, UnitId } from '../types';
import { damageTypesOf, UNITS, UNIT_ORDER } from './units';
import type { StageDef } from './stages';

/** Dinheiro por eliminação nos desafios técnicos: base + 200%. */
export const TECH_KILL_MONEY = 3;

/** Unidade de farm: gera créditos (classe Economia), qualquer que seja o tipo de dano. */
export const isFarmUnit = (id: UnitId): boolean => UNITS[id].classes.includes('Economy');

export function unitsForType(type: DamageType): UnitId[] {
  return UNIT_ORDER.filter((id) => !isFarmUnit(id) && damageTypesOf(UNITS[id]).includes(type));
}

/** Motivo para a unidade não entrar no desafio (null = pode). Fora dos desafios, sempre null. */
export function challengeBlock(stage: StageDef, id: UnitId): string | null {
  if (!stage.tech) return null;
  if (isFarmUnit(id)) return `${UNITS[id].short}: unidades de farm são proibidas nos desafios técnicos.`;
  if (!damageTypesOf(UNITS[id]).includes(stage.tech)) return `${UNITS[id].short}: este desafio só aceita unidades do tipo indicado.`;
  return null;
}
