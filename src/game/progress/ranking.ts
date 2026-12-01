/** Tipos do ranking (compartilhados entre o servidor e o jogo) e formatação de tempo. */

export type RankingView = 'stage' | 'overall' | 'endless';

export interface RankRow {
  rank: number;
  nick: string;
  /** esta linha é o próprio jogador */
  me: boolean;
  /** fase: tempo de jogo em segundos */
  time?: number;
  /** geral: fases vencidas, tempo médio e tempo total (s) */
  cleared?: number;
  avgTime?: number;
  totalTime?: number;
  /** infinito: wave alcançada, mapa e tempo de jogo até ali */
  waves?: number;
  map?: string;
}

export interface RankingResponse {
  view: RankingView;
  /** quantos jogadores aparecem neste ranking */
  total: number;
  entries: RankRow[];
  /** posição do próprio jogador (mesmo fora do topo) */
  me: RankRow | null;
  /** geral: total de fases da campanha */
  campaignStages?: number;
}

/** 125,5 s → "2:05,5"; a partir de 1 h → "1:02:05". */
export function fmtDuration(sec: number): string {
  const t = Math.max(0, sec);
  const total = Math.floor(t);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${s}`;
  return `${m}:${s},${Math.floor((t - total) * 10)}`;
}
