/** 1.5 — power-ups temporários de partida: catálogo, raridades e sorteio ponderado. */
import type { Rarity } from '../types';
import { addBonus, BONUS_LABEL, POWER_CAPS, type BonusKey, type StatBonus } from './bonus';

export const POWERUP_EVERY = 3;
export const POWERUP_OPTIONS = 3;

/** Soma exatamente 100. Um único sorteio ponderado por carta. */
export const POWERUP_ODDS: [Rarity, number][] = [
  ['comum', 41],
  ['incomum', 25],
  ['raro', 17],
  ['epico', 10],
  ['lendario', 4],
  ['mitico', 2],
  ['secreto', 1],
];

export interface PowerUpDef {
  id: string;
  name: string;
  rarity: Rarity;
  stat: BonusKey;
  value: number;
}

type Stat = 'damage' | 'cadence' | 'range' | 'life' | 'speed' | 'ability';
const COLS: Stat[] = ['damage', 'cadence', 'range', 'life', 'speed', 'ability'];

const TABLE: [Rarity, [string, number][]][] = [
  ['comum', [['Circuito Reforçado', 4], ['Frequência Estável', 3], ['Campo Expandido', 4], ['Núcleo Resistente', 5], ['Movimento Otimizado', 4], ['Energia Concentrada', 5]]],
  ['incomum', [['Sobrecarga Parcial', 7], ['Frequência Aprimorada', 6], ['Campo Magnificado', 7], ['Blindagem Auxiliar', 9], ['Fluxo Contínuo', 7], ['Energia Estabilizada', 9]]],
  ['raro', [['Amplificação Magnética', 12], ['Oscilação Rápida', 10], ['Expansão de Campo', 12], ['Revestimento Reforçado', 15], ['Propulsão Elétrica', 12], ['Condensador Avançado', 15]]],
  ['epico', [['Núcleo de Potência', 18], ['Frequência de Alta Precisão', 15], ['Campo de Alta Amplitude', 18], ['Estrutura Blindada', 22], ['Aceleração de Circuito', 18], ['Amplificação de Efeito', 20]]],
  ['lendario', [['Reator de Alta Potência', 25], ['Frequência Extrema', 22], ['Campo de Expansão Máxima', 25], ['Blindagem Lendária', 30], ['Impulso Contínuo', 25], ['Sincronização Perfeita', 25]]],
  ['mitico', [['Reator Mítico', 35], ['Frequência Absoluta', 30], ['Campo Dimensional', 35], ['Blindagem Dimensional', 40], ['Propulsão Quântica', 35], ['Sobrecarga de Habilidades', 35]]],
  ['secreto', [['Singularidade Elétrica', 50], ['Frequência Infinita', 45], ['Campo de Singularidade', 50], ['Núcleo Imortal', 60], ['Velocidade Transcendente', 50], ['Reator de Transcendência', 50]]],
];

/** Até o Raro a coluna de habilidade é "dano de habilidade"; do Épico em diante, "eficácia". */
export const POWERUPS: PowerUpDef[] = TABLE.flatMap(([rarity, list], r) =>
  list.map(([name, pct], i): PowerUpDef => {
    const col = COLS[i];
    const stat: BonusKey = col === 'ability' ? (r <= 2 ? 'abilityDmg' : 'effect') : col;
    return { id: `${rarity}-${col}`, name, rarity, stat, value: pct / 100 };
  }),
);

export const POWERUP_BY_ID: Record<string, PowerUpDef> = Object.fromEntries(POWERUPS.map((p) => [p.id, p]));

export const powerUpText = (p: PowerUpDef): string =>
  `+${Math.round(p.value * 100)}% de ${BONUS_LABEL[p.stat].replace(' (Reverse Defense)', '')} para todas as unidades elegíveis durante esta partida.`;

/** Torres não têm vida nem andam: essas cartas só entram no Reverse Defense. */
export function powerUpPool(reverse: boolean): PowerUpDef[] {
  return reverse ? POWERUPS : POWERUPS.filter((p) => p.stat !== 'life' && p.stat !== 'speed');
}

export function rollRarity(rand: () => number): Rarity {
  let r = rand() * 100;
  for (const [rarity, w] of POWERUP_ODDS) {
    r -= w;
    if (r < 0) return rarity;
  }
  return 'comum';
}

export function rollOffer(rand: () => number, pool: PowerUpDef[]): string[] {
  const out: string[] = [];
  for (let guard = 0; out.length < Math.min(POWERUP_OPTIONS, pool.length) && guard < 200; guard++) {
    const rarity = rollRarity(rand);
    const list = pool.filter((p) => p.rarity === rarity);
    if (!list.length) continue;
    const pick = list[Math.floor(rand() * list.length)];
    if (!out.includes(pick.id)) out.push(pick.id);
  }
  return out;
}

/** Estado dos power-ups de UMA partida (compartilhado pela campanha e pelo Reverse Defense). */
export class PowerUpState {
  /** oferta aguardando escolha (a simulação fica parada enquanto existir) */
  offer: string[] | null = null;
  readonly chosen: string[] = [];
  private owed = 0;

  constructor(
    private readonly rand: (() => number) | null,
    private readonly reverse = false,
  ) {}

  /** Chamar uma vez por onda concluída (n = 1, 2, …). */
  waveCleared(n: number): void {
    if (!this.rand || n % POWERUP_EVERY !== 0) return;
    this.owed++;
    this.deal();
  }

  private deal(): void {
    if (this.offer || this.owed <= 0 || !this.rand) return;
    this.owed--;
    this.offer = rollOffer(this.rand, powerUpPool(this.reverse));
  }

  choose(index: number): boolean {
    const id = this.offer?.[index];
    if (!id) return false;
    this.chosen.push(id);
    this.offer = null;
    this.deal();
    return true;
  }

  bonus(): StatBonus {
    const out: StatBonus = {};
    for (const id of this.chosen) addBonus(out, { [POWERUP_BY_ID[id].stat]: POWERUP_BY_ID[id].value });
    for (const [k, cap] of Object.entries(POWER_CAPS) as [BonusKey, number][]) if (out[k]) out[k] = Math.min(cap, out[k]!);
    return out;
  }
}
