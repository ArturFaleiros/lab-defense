/**
 * 1.5 — sistema central de modificadores de atributos.
 *
 * Ordem única (documentada em docs/patch-1.5.md):
 *   base → níveis → evolução → característica
 *   → × (1 + Σ ancestralidade geral) → × (1 + Σ ancestralidade específica)
 *   → × (1 + Σ power-ups da partida) → dificuldade/modo (aplicados pela engine).
 * Dentro de uma fonte os percentuais SOMAM; entre fontes MULTIPLICAM.
 * Cadência: intervalo final = intervalo / (1 + bônus).
 */
import type { UnitDef, UnitStats } from './units';

export type BonusKey =
  | 'damage' | 'thermalDamage' | 'cadence' | 'range' | 'radius' | 'life' | 'speed'
  | 'abilityDmg' | 'effect' | 'buff' | 'stunDur' | 'slowDur' | 'ctrlDur' | 'effectDur'
  | 'dot' | 'ownDur' | 'propagation' | 'alternation' | 'clampDur';

export type StatBonus = Partial<Record<BonusKey, number>>;

export const BONUS_LABEL: Record<BonusKey, string> = {
  damage: 'dano',
  thermalDamage: 'dano térmico',
  cadence: 'velocidade de ataque',
  range: 'alcance',
  radius: 'raio de habilidades',
  life: 'vida (Reverse Defense)',
  speed: 'velocidade de deslocamento (Reverse Defense)',
  abilityDmg: 'dano de habilidade',
  effect: 'eficácia de habilidades compatíveis',
  buff: 'eficácia dos buffs concedidos',
  stunDur: 'duração de atordoamento',
  slowDur: 'duração de lentidão',
  ctrlDur: 'duração de efeitos de controle',
  effectDur: 'duração de efeitos',
  dot: 'dano contínuo',
  ownDur: 'duração de efeitos próprios',
  propagation: 'eficácia de propagação',
  alternation: 'eficácia de alternância',
  clampDur: 'duração de grampeamento',
};

/** Tetos que protegem o desempenho (somados os power-ups). */
export const POWER_CAPS: StatBonus = { cadence: 1.5, range: 0.8, radius: 0.8, speed: 1 };
export const RANGE_LIMIT = 420;

export function addBonus(into: StatBonus, add: StatBonus): StatBonus {
  for (const [k, v] of Object.entries(add) as [BonusKey, number][]) into[k] = (into[k] ?? 0) + v;
  return into;
}

/** Não recebem cadência: a frequência deles é geração de créditos, não ataque. */
const NO_CADENCE = new Set(['income', 'grid', 'rectifier', 'aura']);
const TAU_CADENCE = new Set(['beam', 'capacitor', 'super', 'zone']);

/** Aplica UMA fonte de bônus sobre os atributos (modifica `s`). Efeitos incompatíveis são no-op. */
export function applyBonus(def: UnitDef, s: UnitStats, b: StatBonus): void {
  const m = (k: BonusKey) => 1 + (b[k] ?? 0);
  const primaryThermal = def.damageType === 'termico';

  const damage = m('damage') * (primaryThermal ? m('thermalDamage') : 1);
  s.damage *= damage;
  // no supercondutor `burst` já multiplica o dano; nos demais é um valor absoluto
  if (def.behavior !== 'super') s.burst *= damage * m('abilityDmg');
  else s.burst *= m('abilityDmg');
  s.abilityPower *= m('abilityDmg') * m('effect');
  s.salvoMul *= m('abilityDmg');
  const dot = damage * m('dot') * (primaryThermal ? 1 : m('thermalDamage'));
  s.heatCoef *= dot * m('effect');
  s.ionCoef *= dot * m('effect');

  if (!NO_CADENCE.has(def.behavior)) {
    const c = m('cadence');
    s.interval /= c;
    s.recoverMul /= c;
    if (TAU_CADENCE.has(def.behavior)) s.tau /= c;
  }

  const range = m('range') * (def.behavior === 'zone' ? m('radius') : 1);
  if (s.range > 0) s.range = Math.min(Math.max(s.range, RANGE_LIMIT), s.range * range);
  else s.aura *= range;
  s.splash *= m('radius');
  s.meissner *= m('radius');

  const buff = m('buff') * m('effect');
  s.auraSpeed *= buff;
  s.auraDamage *= buff;
  s.auraRange *= buff;
  s.perLink *= buff;
  s.mark *= buff;

  s.slow = Math.min(Math.max(s.slow, 0.8), s.slow * m('effect'));
  s.knockback *= m('effect');
  s.armorBonus *= m('effect');
  s.satBonus *= m('effect') * m('alternation');
  s.gainStep *= m('alternation');
  s.fswStep *= m('alternation');
  s.salvoMul *= m('propagation');
  s.chainDecay = Math.min(Math.max(s.chainDecay, 0.95), s.chainDecay * m('propagation'));

  const dur = m('effectDur');
  s.stun *= m('stunDur') * m('ctrlDur') * dur;
  s.slowDur *= m('slowDur') * m('ctrlDur') * dur;
  s.markDur *= dur;
  s.dotDur *= dur;
  s.clamp *= dur * m('clampDur') * m('effect');
  s.abilityDur *= m('ownDur');

  s.life *= m('life');
  s.moveSpeed *= m('speed');
}
