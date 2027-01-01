/** 1.5 — Árvore de Ancestralidade: 95 nós em seis árvores, cada nó custa 1 ponto da categoria. */
import type { DamageType, UnitId } from '../types';
import { addBonus, type StatBonus } from './bonus';
import { DAMAGE_TYPES } from './damageTypes';
import { damageTypesOf, UNITS } from './units';

export type TreeId = 'geral' | DamageType;

export const TREE_ORDER: TreeId[] = ['geral', 'magnetico', 'comutacao', 'descarga', 'grampeamento', 'termico'];

export const TREES: Record<TreeId, { name: string; point: string; color: string; branches: [string, string, string] }> = {
  geral: { name: 'Geral', point: 'Colheita Geral', color: '#a3b2c4', branches: ['Potência elétrica', 'Frequência e controle', 'Especialização'] },
  magnetico: { name: DAMAGE_TYPES.magnetico.name, point: 'Colheita Magnética', color: '#3d9bff', branches: ['Campo magnético', 'Frequência magnética', 'Especialização magnética'] },
  comutacao: { name: DAMAGE_TYPES.comutacao.name, point: 'Colheita de Comutação', color: '#ff9f2e', branches: ['Eficiência de comutação', 'Alternância avançada', 'Especialização de circuito'] },
  descarga: { name: DAMAGE_TYPES.descarga.name, point: 'Colheita de Descarga', color: '#b26bff', branches: ['Potência de descarga', 'Propagação', 'Descarga avançada'] },
  grampeamento: { name: DAMAGE_TYPES.grampeamento.name, point: 'Colheita de Grampeamento', color: '#39e07a', branches: ['Controle de grampeamento', 'Eficiência de controle', 'Domínio de controle'] },
  termico: { name: DAMAGE_TYPES.termico.name, point: 'Colheita Térmica', color: '#ff5a36', branches: ['Intensidade térmica', 'Propagação térmica', 'Sobrecarga térmica'] },
};

export interface AncestryNode {
  id: string;
  tree: TreeId;
  /** galho 0–2 (posição visual) */
  branch: 0 | 1 | 2;
  name: string;
  bonus: StatBonus;
  requires: string[];
}

type Row = [id: string, branch: 0 | 1 | 2, name: string, bonus: StatBonus, requires?: string];

const build = (tree: TreeId, rows: Row[]): AncestryNode[] =>
  rows.map(([id, branch, name, bonus, req]) => ({ id, tree, branch, name, bonus, requires: req ? req.split(' ') : [] }));

/*
 * Pré-requisitos: os declarados no patch são usados como estão; os demais encadeiam o nó ao
 * anterior do mesmo galho. As raízes dos galhos I e II são livres; o galho III (especialização)
 * exige o segundo nó dos galhos I e II, para não permitir pular a progressão.
 */
export const ANCESTRY_NODES: AncestryNode[] = [
  ...build('geral', [
    ['G01', 0, 'Amplificação I', { damage: 0.03 }],
    ['G02', 0, 'Amplificação II', { damage: 0.04 }, 'G01'],
    ['G03', 0, 'Amplificação III', { damage: 0.05 }, 'G02'],
    ['G04', 0, 'Núcleo Expandido', { life: 0.05 }, 'G01'],
    ['G05', 0, 'Eficiência de Energia', { abilityDmg: 0.05 }, 'G03'],
    ['G06', 0, 'Precisão de Circuito', { range: 0.05 }, 'G02'],
    ['G07', 1, 'Cadência I', { cadence: 0.03 }],
    ['G08', 1, 'Cadência II', { cadence: 0.04 }, 'G07'],
    ['G09', 1, 'Cadência III', { cadence: 0.05 }, 'G08'],
    ['G10', 1, 'Controle de Frequência', { stunDur: 0.08 }, 'G07'],
    ['G11', 1, 'Campo de Lentidão', { slowDur: 0.08 }, 'G10'],
    ['G12', 1, 'Estabilidade de Campo', { range: 0.05 }, 'G09'],
    ['G13', 1, 'Expansão de Área', { radius: 0.06 }, 'G12'],
    ['G14', 2, 'Potencialização I', { buff: 0.05 }, 'G02 G08'],
    ['G15', 2, 'Potencialização II', { buff: 0.07 }, 'G14'],
    ['G16', 2, 'Eficiência de Controle', { ctrlDur: 0.08 }, 'G11'],
    ['G17', 2, 'Precisão Avançada', { range: 0.07 }, 'G13'],
    ['G18', 2, 'Sobrecarga Controlada', { damage: 0.07 }, 'G05'],
    ['G19', 2, 'Sincronização Universal', { cadence: 0.05 }, 'G15'],
    ['G20', 2, 'Ancestralidade Suprema', { damage: 0.05, range: 0.05, life: 0.05 }, 'G16 G17 G19'],
  ]),
  ...build('magnetico', [
    ['M01', 0, 'Polarização I', { damage: 0.04 }],
    ['M02', 0, 'Polarização II', { damage: 0.05 }, 'M01'],
    ['M03', 0, 'Intensidade de Campo', { range: 0.06 }, 'M02'],
    ['M04', 0, 'Atração Aprimorada', { effectDur: 0.08 }, 'M03'],
    ['M05', 0, 'Campo Expandido', { radius: 0.07 }, 'M04'],
    ['M06', 1, 'Oscilação Magnética', { cadence: 0.04 }],
    ['M07', 1, 'Ressonância Azul', { damage: 0.06 }, 'M06'],
    ['M08', 1, 'Estabilidade Polar', { life: 0.08 }, 'M07'],
    ['M09', 1, 'Controle de Polaridade', { effect: 0.08 }, 'M08'],
    ['M10', 1, 'Frequência Magnética Avançada', { cadence: 0.05 }, 'M09'],
    ['M11', 2, 'Campo Persistente', { effectDur: 0.1 }, 'M02 M07'],
    ['M12', 2, 'Condensação Magnética', { damage: 0.08 }, 'M11'],
    ['M13', 2, 'Amplificação de Polaridade', { effect: 0.1 }, 'M12'],
    ['M14', 2, 'Campo de Alta Intensidade', { range: 0.08, radius: 0.06 }, 'M12'],
    ['M15', 2, 'Singularidade Magnética', { damage: 0.1, cadence: 0.08 }, 'M13 M14'],
  ]),
  ...build('comutacao', [
    ['C01', 0, 'Circuito Alternado I', { damage: 0.04 }],
    ['C02', 0, 'Circuito Alternado II', { damage: 0.05 }, 'C01'],
    ['C03', 0, 'Frequência de Comutação', { cadence: 0.05 }, 'C02'],
    ['C04', 0, 'Estabilidade de Circuito', { life: 0.08 }, 'C03'],
    ['C05', 0, 'Amplitude de Comutação', { range: 0.06 }, 'C04'],
    ['C06', 1, 'Ciclo Otimizado', { alternation: 0.08 }],
    ['C07', 1, 'Sobrecarga Alternada', { damage: 0.07 }, 'C06'],
    ['C08', 1, 'Intervalo Reduzido', { cadence: 0.05 }, 'C07'],
    ['C09', 1, 'Eficiência de Transição', { ownDur: 0.08 }, 'C08'],
    ['C10', 1, 'Expansão de Frequência', { radius: 0.07 }, 'C09'],
    ['C11', 2, 'Sincronização de Fases', { effect: 0.1 }, 'C02 C07'],
    ['C12', 2, 'Condutor Reforçado', { damage: 0.08 }, 'C11'],
    ['C13', 2, 'Ressonância de Circuito', { range: 0.08, cadence: 0.05 }, 'C12'],
    ['C14', 2, 'Potência Alternada', { abilityDmg: 0.12 }, 'C12'],
    ['C15', 2, 'Comutação Suprema', { damage: 0.12, effect: 0.1 }, 'C13 C14'],
  ]),
  ...build('descarga', [
    ['D01', 0, 'Tensão I', { damage: 0.04 }],
    ['D02', 0, 'Tensão II', { damage: 0.05 }, 'D01'],
    ['D03', 0, 'Energia Acumulada', { abilityDmg: 0.06 }, 'D02'],
    ['D04', 0, 'Campo de Descarga', { range: 0.06 }, 'D03'],
    ['D05', 0, 'Condensador Roxo', { life: 0.08 }, 'D04'],
    ['D06', 1, 'Expansão de Descarga', { radius: 0.07 }],
    ['D07', 1, 'Frequência de Descarga', { cadence: 0.05 }, 'D06'],
    ['D08', 1, 'Propagação Aprimorada', { propagation: 0.08 }, 'D07'],
    ['D09', 1, 'Sobrecarga de Tensão', { damage: 0.08 }, 'D08'],
    ['D10', 1, 'Persistência Elétrica', { effectDur: 0.08 }, 'D09'],
    ['D11', 2, 'Descarga Concentrada', { abilityDmg: 0.1 }, 'D02 D07'],
    ['D12', 2, 'Campo Ionizado', { radius: 0.1 }, 'D11'],
    ['D13', 2, 'Tensão Máxima', { cadence: 0.08 }, 'D12'],
    ['D14', 2, 'Amplificação de Impacto', { effect: 0.1 }, 'D12'],
    ['D15', 2, 'Tempestade de Descarga', { damage: 0.12, radius: 0.1 }, 'D13 D14'],
  ]),
  ...build('grampeamento', [
    ['GR01', 0, 'Fixação I', { damage: 0.04 }],
    ['GR02', 0, 'Fixação II', { damage: 0.05 }, 'GR01'],
    ['GR03', 0, 'Pressão de Contato', { clampDur: 0.08 }, 'GR02'],
    ['GR04', 0, 'Campo de Fixação', { range: 0.06 }, 'GR03'],
    ['GR05', 0, 'Estrutura Reforçada', { life: 0.08 }, 'GR04'],
    ['GR06', 1, 'Fixação Aprimorada', { effect: 0.08 }],
    ['GR07', 1, 'Frequência de Contato', { cadence: 0.05 }, 'GR06'],
    ['GR08', 1, 'Persistência de Fixação', { effectDur: 0.1 }, 'GR07'],
    ['GR09', 1, 'Expansão de Contato', { radius: 0.07 }, 'GR08'],
    ['GR10', 1, 'Pressão Contínua', { damage: 0.08 }, 'GR09'],
    ['GR11', 2, 'Controle Avançado', { clampDur: 0.12 }, 'GR02 GR07'],
    ['GR12', 2, 'Sincronização de Fixação', { cadence: 0.08 }, 'GR11'],
    ['GR13', 2, 'Campo de Contenção', { range: 0.1 }, 'GR12'],
    ['GR14', 2, 'Imobilização Eficiente', { effect: 0.1 }, 'GR12'],
    ['GR15', 2, 'Domínio de Grampeamento', { clampDur: 0.15, damage: 0.08 }, 'GR13 GR14'],
  ]),
  ...build('termico', [
    ['T01', 0, 'Temperatura I', { damage: 0.04 }],
    ['T02', 0, 'Temperatura II', { damage: 0.05 }, 'T01'],
    ['T03', 0, 'Calor Concentrado', { abilityDmg: 0.06 }, 'T02'],
    ['T04', 0, 'Expansão Térmica', { range: 0.06 }, 'T03'],
    ['T05', 0, 'Isolamento Reforçado', { life: 0.08 }, 'T04'],
    ['T06', 1, 'Zona Aquecida', { radius: 0.07 }],
    ['T07', 1, 'Frequência Térmica', { cadence: 0.05 }, 'T06'],
    ['T08', 1, 'Persistência de Calor', { effectDur: 0.1 }, 'T07'],
    ['T09', 1, 'Intensidade de Queima', { dot: 0.08 }, 'T08'],
    ['T10', 1, 'Pressão Calórica', { damage: 0.08 }, 'T09'],
    ['T11', 2, 'Calor Extremo', { thermalDamage: 0.1 }, 'T02 T07'],
    ['T12', 2, 'Propagação de Temperatura', { effect: 0.1 }, 'T11'],
    ['T13', 2, 'Núcleo Incandescente', { cadence: 0.08 }, 'T12'],
    ['T14', 2, 'Campo de Alta Temperatura', { radius: 0.1 }, 'T12'],
    ['T15', 2, 'Colapso Térmico', { thermalDamage: 0.12, effectDur: 0.12 }, 'T13 T14'],
  ]),
];

export const NODE_BY_ID: Record<string, AncestryNode> = Object.fromEntries(ANCESTRY_NODES.map((n) => [n.id, n]));

export type HarvestPoints = Record<TreeId, number>;

export interface Ancestry {
  points: HarvestPoints;
  unlocked: string[];
  /** partidas cuja recompensa de colheita já foi creditada (idempotência) */
  claimed: string[];
}

export const emptyPoints = (): HarvestPoints => ({ geral: 0, magnetico: 0, comutacao: 0, descarga: 0, grampeamento: 0, termico: 0 });
export const emptyAncestry = (): Ancestry => ({ points: emptyPoints(), unlocked: [], claimed: [] });

/** Completa e valida dados salvos (perfis anteriores à 1.5 começam zerados). */
export function sanitizeAncestry(raw: unknown): Ancestry {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Ancestry>;
  const points = emptyPoints();
  for (const t of TREE_ORDER) {
    const v = r.points?.[t];
    if (typeof v === 'number' && Number.isFinite(v)) points[t] = Math.max(0, Math.floor(v));
  }
  const unlocked = Array.isArray(r.unlocked) ? [...new Set(r.unlocked.filter((id): id is string => typeof id === 'string' && id in NODE_BY_ID))] : [];
  const claimed = Array.isArray(r.claimed) ? r.claimed.filter((x): x is string => typeof x === 'string').slice(-500) : [];
  return { points, unlocked, claimed };
}

/** Motivo para o nó não poder ser comprado agora (null = pode). */
export function nodeBlock(a: Ancestry, id: string): string | null {
  const n = NODE_BY_ID[id];
  if (!n) return 'Melhoria inexistente';
  if (a.unlocked.includes(id)) return 'Já desbloqueada';
  const missing = n.requires.filter((r) => !a.unlocked.includes(r));
  if (missing.length) return `Requer ${missing.map((r) => NODE_BY_ID[r].name).join(', ')}`;
  if (a.points[n.tree] < 1) return `Sem pontos de ${TREES[n.tree].point}`;
  return null;
}

export function unlockNode(a: Ancestry, id: string): Ancestry | null {
  if (nodeBlock(a, id)) return null;
  const n = NODE_BY_ID[id];
  return { ...a, points: { ...a.points, [n.tree]: a.points[n.tree] - 1 }, unlocked: [...a.unlocked, id] };
}

export function treeBonus(unlocked: readonly string[], tree: TreeId): StatBonus {
  const out: StatBonus = {};
  for (const id of unlocked) if (NODE_BY_ID[id]?.tree === tree) addBonus(out, NODE_BY_ID[id].bonus);
  return out;
}

/** Fontes de ancestralidade de uma unidade: a geral e a de cada tipo de dano que ela causa. */
export function ancestrySources(unlocked: readonly string[], unit: UnitId): { tree: TreeId; bonus: StatBonus }[] {
  const trees: TreeId[] = ['geral', ...damageTypesOf(UNITS[unit])];
  return trees.map((tree) => ({ tree, bonus: treeBonus(unlocked, tree) })).filter((s) => Object.keys(s.bonus).length > 0);
}
