import { Crown, Medal, Trophy } from 'lucide-react';
import { DIFFICULTIES } from '../data/difficulty';
import { MAPS } from '../data/maps';
import { fmtDuration, type RankRow } from '../progress/ranking';
import { session } from '../session';
import type { Difficulty, MapId } from '../types';
import { useRanking } from './useRanking';

export function RankMark({ rank }: { rank: number }) {
  if (rank === 1) return <Crown size={16} className="gd-rk__medal gd-rk__medal--1" aria-label="1º lugar" />;
  if (rank === 2) return <Medal size={16} className="gd-rk__medal gd-rk__medal--2" aria-label="2º lugar" />;
  if (rank === 3) return <Medal size={16} className="gd-rk__medal gd-rk__medal--3" aria-label="3º lugar" />;
  return <span className="gd-rk__pos mono">{rank}º</span>;
}

type Props = { stageId: string; difficulty: Difficulty } | { endlessMap: MapId };

/** Pódio (top 3) de uma fase ou de um mapa do modo infinito, com atalho para o ranking completo. */
export function Podium(props: Props) {
  const endless = 'endlessMap' in props;
  const params: Record<string, string | number> = endless ? { view: 'endless', map: props.endlessMap, limit: 3 } : { view: 'stage', stage: props.stageId, difficulty: props.difficulty, limit: 3 };
  const { data, loading, error } = useRanking(params);
  const value = (r: RankRow) => (endless ? `Wave ${r.waves}` : fmtDuration(r.time ?? 0));
  const sub = (r: RankRow) => (endless ? fmtDuration(r.time ?? 0) : null);
  const label = endless ? `Pódio — ${MAPS[props.endlessMap].name}` : `Pódio — ${DIFFICULTIES[props.difficulty].name}`;

  const more = () =>
    session.go(
      endless
        ? { id: 'ranking', tab: 'infinito', map: props.endlessMap }
        : { id: 'ranking', tab: 'fase', stage: props.stageId, difficulty: props.difficulty },
    );

  return (
    <section className="gd-podium" aria-label={label}>
      <div className="gd-podium__head">
        <span className="gd-sub gd-podium__title">
          <Trophy size={14} /> {label}
        </span>
        {data && data.total > 0 && <span className="gd-muted">{data.total} {data.total === 1 ? 'jogador' : 'jogadores'}</span>}
      </div>

      {loading && <p className="gd-muted gd-podium__state">Carregando o ranking…</p>}
      {error && <p className="gd-muted gd-podium__state">Ranking indisponível no momento.</p>}
      {data && data.entries.length === 0 && (
        <p className="gd-muted gd-podium__state">{endless ? 'Ninguém jogou este mapa ainda.' : 'Ninguém venceu esta fase nesta dificuldade ainda. Seja o primeiro!'}</p>
      )}
      {data && data.entries.length > 0 && (
        <ol className="gd-podium__list">
          {data.entries.map((r) => (
            <li key={r.rank} className={`gd-podium__item gd-podium__item--${r.rank}${r.me ? ' is-me' : ''}`}>
              <RankMark rank={r.rank} />
              <span className="gd-podium__nick" title={r.nick}>
                {r.nick}
                {r.me && <em> (você)</em>}
              </span>
              <strong className="mono">{value(r)}</strong>
              {sub(r) && <span className="gd-muted mono">{sub(r)}</span>}
            </li>
          ))}
        </ol>
      )}
      {data?.me && data.me.rank > 3 && (
        <p className="gd-podium__me">
          Sua posição: <strong>#{data.me.rank}</strong> · <span className="mono">{value(data.me)}</span>
        </p>
      )}
      <button type="button" className="gd-link" onClick={more}>
        Ver ranking completo
      </button>
    </section>
  );
}
