/**
 * Ranking de jogadores. Tudo é calculado a partir de partidas VERIFICADAS pelo servidor
 * (re-simulação dos comandos): o tempo é o tempo de jogo simulado — não conta pausa e não
 * muda com a velocidade 2×/3× — e a wave é a que a re-simulação alcançou. O navegador nunca
 * envia tempo nem wave para o ranking.
 *
 * - por fase: menor tempo para vencer (por dificuldade);
 * - geral: fases da campanha vencidas (mais é melhor) e, a partir disso, o tempo médio
 *   das melhores marcas de cada fase vencida (menos é melhor);
 * - infinito: maior wave alcançada (vitórias não existem aqui; partida abandonada vale a
 *   wave em que a pessoa parou), desempate pelo menor tempo.
 *
 * Só aparecem nick, posição e marca. Jogadores banidos ficam de fora.
 */
import type { Queryer } from './db';
import { HttpError } from './http';
import { DIFFICULTY_ORDER } from '../src/game/data/difficulty';
import { MAP_ORDER } from '../src/game/data/maps';
import { CAMPAIGN, STAGE_BY_ID } from '../src/game/data/stages';
import { ENDLESS_PREFIX } from '../src/game/engine/setup';
import type { RankRow, RankingResponse } from '../src/game/progress/ranking';
import type { Difficulty, MapId } from '../src/game/types';

export type { RankRow, RankingResponse };

export type RankingQuery =
  | { view: 'stage'; stage: string; difficulty: Difficulty; limit: number }
  | { view: 'overall'; difficulty: Difficulty; limit: number }
  | { view: 'endless'; map: MapId | 'all'; limit: number };

const MAX_LIMIT = 50;

export function parseRankingQuery(params: URLSearchParams): RankingQuery {
  const view = params.get('view');
  const limitRaw = Number(params.get('limit') ?? 10);
  const limit = Number.isInteger(limitRaw) ? Math.min(Math.max(limitRaw, 1), MAX_LIMIT) : 10;
  const diffRaw = params.get('difficulty') ?? 'normal';
  const difficulty = DIFFICULTY_ORDER.find((d) => d === diffRaw);
  if (view === 'stage') {
    const stage = params.get('stage') ?? '';
    if (!difficulty || !STAGE_BY_ID[stage] || stage.startsWith(ENDLESS_PREFIX)) throw new HttpError(400, 'ranking', 'Ranking inválido.');
    return { view, stage, difficulty, limit };
  }
  if (view === 'overall') {
    if (!difficulty) throw new HttpError(400, 'ranking', 'Ranking inválido.');
    return { view, difficulty, limit };
  }
  if (view === 'endless') {
    const mapRaw = params.get('map') ?? 'all';
    const map = mapRaw === 'all' ? 'all' : MAP_ORDER.find((m) => m === mapRaw);
    if (!map) throw new HttpError(400, 'ranking', 'Ranking inválido.');
    return { view, map, limit };
  }
  throw new HttpError(400, 'ranking', 'Ranking inválido.');
}

/** Tempo de jogo de uma partida: o gravado pelo servidor ou, nas antigas, os passos simulados ÷ 60. */
const TIME = `coalesce((m.result->>'time')::float8, m.sim_steps / 60.0)`;

interface Raw {
  pos: number;
  nick: string;
  me: boolean;
  total: number;
  time?: number;
  cleared?: number;
  avg_time?: number;
  total_time?: number;
  waves?: number;
  map?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function loadRanking(q: Queryer, query: RankingQuery, playerId: string): Promise<RankingResponse> {
  let rows: Raw[];
  if (query.view === 'stage') {
    ({ rows } = await q.query<Raw>(
      `with best as (
         select distinct on (m.player_id) m.player_id, ${TIME} as t, m.finished_at
           from labdefense.matches m
          where m.stage_id = $1::text and coalesce(m.difficulty, 'normal') = $2::text
            and m.status = 'verified' and (m.result->>'won')::boolean
          order by m.player_id, t, m.finished_at
       ), ranked as (
         select p.id as player_id, p.nick, b.t as time,
                row_number() over (order by b.t, b.finished_at)::int as pos, count(*) over ()::int as total
           from best b join labdefense.players p on p.id = b.player_id and not p.banned
       )
       select pos, nick, time::float8 as time, total, player_id = $3::uuid as me
         from ranked where pos <= $4::int or player_id = $3::uuid order by pos`,
      [query.stage, query.difficulty, playerId, query.limit],
    ));
  } else if (query.view === 'overall') {
    ({ rows } = await q.query<Raw>(
      `with best as (
         select distinct on (m.player_id, m.stage_id) m.player_id, ${TIME} as t
           from labdefense.matches m
          where m.stage_id = any($1::text[]) and coalesce(m.difficulty, 'normal') = $2::text
            and m.status = 'verified' and (m.result->>'won')::boolean
          order by m.player_id, m.stage_id, t
       ), agg as (
         select player_id, count(*)::int as cleared, avg(t)::float8 as avg_time, sum(t)::float8 as total_time
           from best group by player_id
       ), ranked as (
         select p.id as player_id, p.nick, a.cleared, a.avg_time, a.total_time,
                row_number() over (order by a.cleared desc, a.avg_time, p.created_at)::int as pos, count(*) over ()::int as total
           from agg a join labdefense.players p on p.id = a.player_id and not p.banned
       )
       select pos, nick, cleared, avg_time, total_time, total, player_id = $3::uuid as me
         from ranked where pos <= $4::int or player_id = $3::uuid order by pos`,
      [CAMPAIGN.map((s) => s.id), query.difficulty, playerId, query.limit],
    ));
  } else {
    ({ rows } = await q.query<Raw>(
      `with best as (
         select distinct on (m.player_id) m.player_id, m.stage_id, (m.result->>'waves')::int as waves, ${TIME} as t, m.finished_at
           from labdefense.matches m
          where starts_with(m.stage_id, $1::text) and ($2::text is null or m.stage_id = $2::text)
            and m.status in ('verified', 'abandoned') and coalesce((m.result->>'waves')::int, 0) > 0
          order by m.player_id, waves desc, t, m.finished_at
       ), ranked as (
         select p.id as player_id, p.nick, b.waves, b.t as time, b.stage_id,
                row_number() over (order by b.waves desc, b.t, b.finished_at)::int as pos, count(*) over ()::int as total
           from best b join labdefense.players p on p.id = b.player_id and not p.banned
       )
       select pos, nick, waves, time::float8 as time, substr(stage_id, length($1::text) + 1) as map, total, player_id = $3::uuid as me
         from ranked where pos <= $4::int or player_id = $3::uuid order by pos`,
      [ENDLESS_PREFIX, query.map === 'all' ? null : `${ENDLESS_PREFIX}${query.map}`, playerId, query.limit],
    ));
  }

  const toRow = (r: Raw): RankRow => ({
    rank: Number(r.pos),
    nick: r.nick,
    me: !!r.me,
    ...(r.time !== undefined && r.time !== null ? { time: round2(Number(r.time)) } : {}),
    ...(r.cleared !== undefined && r.cleared !== null ? { cleared: Number(r.cleared), avgTime: round2(Number(r.avg_time)), totalTime: round2(Number(r.total_time)) } : {}),
    ...(r.waves !== undefined && r.waves !== null ? { waves: Number(r.waves), map: r.map } : {}),
  });
  const entries = rows.map(toRow);
  return {
    view: query.view,
    total: rows.length ? Number(rows[0].total) : 0,
    entries: entries.filter((e) => e.rank <= query.limit),
    me: entries.find((e) => e.me) ?? null,
    ...(query.view === 'overall' ? { campaignStages: CAMPAIGN.length } : {}),
  };
}
