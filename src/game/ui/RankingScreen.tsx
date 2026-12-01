import { useState } from 'react';
import { RefreshCw, Trophy } from 'lucide-react';
import { Button, Segmented } from '../../components/ui';
import { DIFFICULTIES, DIFFICULTY_ORDER } from '../data/difficulty';
import { MAPS, MAP_ORDER } from '../data/maps';
import { CAMPAIGN, CHAPTERS, STAGES } from '../data/stages';
import { fmtDuration, type RankRow } from '../progress/ranking';
import { useSession } from '../session';
import type { Difficulty, MapId } from '../types';
import { RankMark } from './Podium';
import { useRanking } from './useRanking';

type Tab = 'geral' | 'fase' | 'infinito';

const stageName = (id: string) => STAGES.find((s) => s.id === id)?.name ?? id;

/** Tabela de ranking: topo, separador e a linha do próprio jogador quando fora do topo. */
function RankTable({ rows, me, head, cell }: { rows: RankRow[]; me: RankRow | null; head: string[]; cell: (r: RankRow) => React.ReactNode[] }) {
  const outside = me && !rows.some((r) => r.me) ? me : null;
  const line = (r: RankRow) => (
    <tr key={r.rank} className={`${r.me ? 'is-me' : ''} gd-rktable__r${r.rank <= 3 ? r.rank : ''}`}>
      <td className="gd-rktable__rank">
        <RankMark rank={r.rank} />
      </td>
      <td className="gd-rktable__nick" title={r.nick}>
        {r.nick}
        {r.me && <em> (você)</em>}
      </td>
      {cell(r).map((c, i) => (
        <td key={i} className="mono gd-rktable__num">
          {c}
        </td>
      ))}
    </tr>
  );
  return (
    <div className="gd-rktable__wrap">
      <table className="gd-rktable">
        <thead>
          <tr>
            <th aria-label="Posição">#</th>
            <th>Jogador</th>
            {head.map((h) => (
              <th key={h} className="gd-rktable__num">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(line)}
          {outside && (
            <>
              <tr className="gd-rktable__gap" aria-hidden="true">
                <td colSpan={2 + head.length}>⋯</td>
              </tr>
              {line(outside)}
            </>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function RankingScreen({ initial }: { initial?: { tab?: Tab; stage?: string; difficulty?: Difficulty; map?: MapId | 'all' } }) {
  const { nick } = useSession();
  const [tab, setTab] = useState<Tab>(initial?.tab ?? 'geral');
  const [difficulty, setDifficulty] = useState<Difficulty>(initial?.difficulty ?? 'normal');
  const [stage, setStage] = useState(initial?.stage ?? CAMPAIGN[0].id);
  const [map, setMap] = useState<MapId | 'all'>(initial?.map ?? 'all');

  const params: Record<string, string | number> =
    tab === 'geral'
      ? { view: 'overall', difficulty, limit: 50 }
      : tab === 'fase'
        ? { view: 'stage', stage, difficulty, limit: 50 }
        : { view: 'endless', map, limit: 50 };
  const { data, loading, error, reload } = useRanking(params);

  const diffPicker = (
    <Segmented<Difficulty>
      value={difficulty}
      onChange={setDifficulty}
      ariaLabel="Dificuldade"
      options={DIFFICULTY_ORDER.map((d) => ({ id: d, label: DIFFICULTIES[d].name }))}
    />
  );

  return (
    <div className="gd-page">
      <div className="gd-pagehead">
        <div>
          <div className="gd-kicker">Ranking</div>
          <h1 className="gd-h1">
            <Trophy size={22} className="gd-rk__title-icon" /> Melhores jogadores
          </h1>
          <p className="gd-text">
            Posições calculadas pelo servidor a partir de partidas verificadas. O tempo é o <strong>tempo de jogo</strong> (a pausa não conta e a velocidade 2×/3× não muda a marca).
          </p>
        </div>
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          ariaLabel="Tipo de ranking"
          options={[
            { id: 'geral', label: 'Geral' },
            { id: 'fase', label: 'Por fase' },
            { id: 'infinito', label: 'Infinito' },
          ]}
        />
      </div>

      <section className="gd-card gd-rk">
        <div className="gd-rk__filters">
          {tab !== 'infinito' && diffPicker}
          {tab === 'fase' && (
            <label className="gd-rk__field">
              <span>Fase</span>
              <select className="select" value={stage} onChange={(e) => setStage(e.target.value)} aria-label="Fase">
                {CHAPTERS.map((c) => {
                  const list = STAGES.filter((s) => s.chapter === c.n);
                  return list.length ? (
                    <optgroup key={c.n} label={`Cap. ${c.n} — ${c.title}`}>
                      {list.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.id} · {s.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : null;
                })}
              </select>
            </label>
          )}
          {tab === 'infinito' && (
            <label className="gd-rk__field">
              <span>Mapa</span>
              <select className="select" value={map} onChange={(e) => setMap(e.target.value as MapId | 'all')} aria-label="Mapa">
                <option value="all">Todos os mapas (melhor wave)</option>
                {MAP_ORDER.map((m) => (
                  <option key={m} value={m}>
                    {MAPS[m].name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button size="sm" icon={<RefreshCw />} onClick={reload} disabled={loading}>
            Atualizar
          </Button>
        </div>

        <p className="gd-note">
          {tab === 'geral' && `Ordem: mais fases da campanha vencidas (${DIFFICULTIES[difficulty].name}); em caso de empate, menor tempo médio das melhores marcas de cada fase.`}
          {tab === 'fase' && `${stageName(stage)} — ${DIFFICULTIES[difficulty].name}: menor tempo de jogo para vencer a fase.`}
          {tab === 'infinito' && 'Ordem: maior wave alcançada; em caso de empate, menor tempo. Partida abandonada vale a wave em que você parou.'}
        </p>

        {loading && <p className="gd-muted gd-rk__state">Carregando o ranking…</p>}
        {error && <p className="gd-login__error gd-rk__state" role="alert">{error}</p>}
        {data && data.entries.length === 0 && !loading && (
          <p className="gd-muted gd-rk__state">{tab === 'infinito' ? 'Ninguém jogou o modo infinito ainda.' : 'Ninguém venceu isso ainda. Seja o primeiro!'}</p>
        )}
        {data && data.entries.length > 0 && !loading && (
          <>
            {tab === 'geral' && (
              <RankTable
                rows={data.entries}
                me={data.me}
                head={['Fases', 'Tempo médio', 'Tempo total']}
                cell={(r) => [`${r.cleared}/${data.campaignStages ?? CAMPAIGN.length}`, fmtDuration(r.avgTime ?? 0), fmtDuration(r.totalTime ?? 0)]}
              />
            )}
            {tab === 'fase' && <RankTable rows={data.entries} me={data.me} head={['Tempo']} cell={(r) => [fmtDuration(r.time ?? 0)]} />}
            {tab === 'infinito' && (
              <RankTable
                rows={data.entries}
                me={data.me}
                head={['Wave', 'Mapa', 'Tempo']}
                cell={(r) => [r.waves ?? 0, MAPS[(r.map ?? '') as MapId]?.name ?? r.map ?? '—', fmtDuration(r.time ?? 0)]}
              />
            )}
            <p className="gd-muted gd-rk__foot">
              {data.total} {data.total === 1 ? 'jogador no ranking' : 'jogadores no ranking'}
              {data.me ? ` · ${nick}, você está em #${data.me.rank}` : ' · você ainda não aparece aqui'}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
