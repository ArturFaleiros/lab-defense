import { useEffect, lazy, Suspense } from 'react';
import { ArrowLeft, Award, BookOpen, Boxes, Gamepad2, GitBranch, Home, Map as MapIcon, Settings, Swords, Trophy } from 'lucide-react';
import { GameLogo } from './GameLogo';
import { AccessCodeNotice, NickScreen } from './NickScreen';
import { levelInfo } from '../progress/profile';
import { session, useSession, type Screen } from '../session';
import { fmt, Meter } from './common';
import { MenuScreen } from './MenuScreen';
import { CampaignScreen } from './CampaignScreen';
import { ModesScreen } from './ModesScreen';
import { AncestryScreen } from './AncestryScreen';
import { ReverseScreen } from './ReverseScreen';
import { LoadoutScreen } from './LoadoutScreen';
import { MatchScreen } from './MatchScreen';
import { ResultScreen } from './ResultScreen';
import { UnitsScreen } from './UnitsScreen';
import { AchievementsScreen } from './AchievementsScreen';
import { KnowledgeScreen } from './KnowledgeScreen';
import { SettingsScreen } from './SettingsScreen';
import { RankingScreen } from './RankingScreen';

const NAV: { id: Screen['id']; label: string; icon: React.ReactNode }[] = [
  { id: 'menu', label: 'Início', icon: <Home /> },
  { id: 'campaign', label: 'Campanha', icon: <MapIcon /> },
  { id: 'modes', label: 'Modos', icon: <Swords /> },
  { id: 'units', label: 'Unidades', icon: <Boxes /> },
  { id: 'ancestry', label: 'Ancestralidade', icon: <GitBranch /> },
  { id: 'achievements', label: 'Conquistas', icon: <Award /> },
  { id: 'ranking', label: 'Ranking', icon: <Trophy /> },
  { id: 'knowledge', label: 'Base técnica', icon: <BookOpen /> },
  { id: 'settings', label: 'Ajustes', icon: <Settings /> },
];

// carregado só quando o jogador abre o laboratório
const LabScreen = lazy(() => import('./LabScreen'));

/** Jogo completo: cabeçalho de navegação, telas e partida. */
export function GameShell({ onBack, backLabel, brand = 'Lab Defense' }: { onBack?: () => void; backLabel?: string; brand?: string }) {
  const s = useSession();
  const lv = levelInfo(s.profile.xp);
  const inMatch = s.screen.id === 'match';
  // partida e laboratório usam a tela inteira, sem o cabeçalho de navegação
  const board = inMatch || s.screen.id === 'lab' || (s.screen.id === 'reverse' && !!s.invasion);

  // Ao sair da aba do jogo, a partida em andamento é pausada (o estado é preservado)
  useEffect(() => {
    return () => {
      const e = session.state.engine;
      if (e && !e.isOver) e.setPaused(true);
    };
  }, []);

  // Confere a cada 10 s (e ao voltar para a aba) se o jogador foi banido
  const ready = s.auth === 'ready';
  useEffect(() => {
    if (!ready) return;
    const check = () => {
      if (document.visibilityState === 'visible') void session.checkStatus();
    };
    const timer = window.setInterval(check, 10_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [ready]);

  const back = () => onBack?.();

  if (s.auth !== 'ready') return <NickScreen />;

  return (
    <div className={`gd${board ? ' gd--match' : ''}`}>
      {!board && (
        <header className="gd-top">
          {onBack && (
            <button type="button" className="gd-back" onClick={back} title={`${backLabel} (a partida e o progresso são preservados)`}>
              <ArrowLeft size={16} /> <span className="hide-sm">{backLabel}</span>
            </button>
          )}
          <div className="gd-brand">
            <GameLogo />
            <div>
              <strong>{brand}</strong>
              <span>Operação Circuito</span>
            </div>
          </div>
          <nav className="gd-nav" aria-label="Seções do jogo">
            {NAV.map((n) => (
              <button
                key={n.id}
                type="button"
                className={s.screen.id === n.id || (n.id === 'campaign' && s.screen.id === 'loadout') ? 'is-on' : ''}
                onClick={() => session.go({ id: n.id } as Screen)}
              >
                {n.icon}
                <span>{n.label}</span>
              </button>
            ))}
          </nav>
          <div className="gd-profile" title={`${s.nick} · ${fmt(s.profile.xp)} XP · próximo nível em ${fmt(lv.next)} XP`}>
            <span className="gd-profile__nick">{s.nick}</span>
            <span className="gd-profile__lv">Nv {lv.level}</span>
            <Meter value={lv.frac} tone="accent" />
            <span className="gd-profile__cp mono" title="Energia concatenada (EC) — recurso permanente para evoluções">
              {fmt(s.profile.ec)} EC
            </span>
          </div>
        </header>
      )}
      {s.engine && !board && !s.engine.isOver && (
        <button type="button" className="gd-resume" onClick={() => session.go({ id: 'match' })}>
          <Gamepad2 size={16} /> Partida em andamento ({s.stage?.name}) — voltar
        </button>
      )}
      {s.saveFailed && <div className="gd-savewarn">{s.netError ?? 'Não foi possível salvar o progresso no servidor.'} Verifique a conexão.</div>}
      {s.busy === 'verify' && (
        <div className="gd-verify" role="status">
          <span className="gd-verify__spin" /> Servidor verificando a partida (re-simulação dos seus comandos)…
        </div>
      )}
      {s.busy === 'start' && (
        <div className="gd-verify" role="status">
          <span className="gd-verify__spin" /> Preparando a partida no servidor…
        </div>
      )}
      <AccessCodeNotice />

      <div className="gd-screen" key={s.screen.id}>
        {s.screen.id === 'menu' && <MenuScreen />}
        {s.screen.id === 'campaign' && <CampaignScreen />}
        {s.screen.id === 'modes' && <ModesScreen />}
        {s.screen.id === 'ancestry' && <AncestryScreen />}
        {s.screen.id === 'reverse' && <ReverseScreen />}
        {s.screen.id === 'lab' && (
          <Suspense fallback={<p className="gd-muted">Abrindo o laboratório…</p>}>
            <LabScreen />
          </Suspense>
        )}
        {s.screen.id === 'loadout' && <LoadoutScreen key={s.screen.stageId + (s.screen.difficulty ?? 'normal')} stageId={s.screen.stageId} difficulty={s.screen.difficulty} />}
        {s.screen.id === 'match' && s.engine && <MatchScreen engine={s.engine} onExit={onBack ?? (() => session.go({ id: 'menu' }))} />}
        {s.screen.id === 'match' && !s.engine && <MenuScreen />}
        {s.screen.id === 'result' && <ResultScreen />}
        {s.screen.id === 'units' && <UnitsScreen initial={s.screen.unit} />}
        {s.screen.id === 'achievements' && <AchievementsScreen />}
        {s.screen.id === 'ranking' && <RankingScreen initial={s.screen} />}
        {s.screen.id === 'knowledge' && <KnowledgeScreen initial={s.screen.tab} />}
        {s.screen.id === 'settings' && <SettingsScreen />}
      </div>

      <div className="gd-toasts" aria-live="polite">
        {s.toasts.map((t) => (
          <div key={t.id} className={`gd-toast gd-toast--${t.tone}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
