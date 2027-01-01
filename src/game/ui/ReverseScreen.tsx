import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, Lock, Pause, Play, Swords } from 'lucide-react';
import { DIFFICULTIES, DIFFICULTY_ORDER, MODIFIERS, modifiersFor } from '../data/difficulty';
import { MAPS, MAP_H, MAP_W } from '../data/maps';
import { DEFENSES, MAX_INVADERS, REVERSE_EFFECT, REVERSE_STAGES, type ReverseStage } from '../data/reverse';
import { STAGE_BY_ID } from '../data/stages';
import { DAMAGE_TYPES } from '../data/damageTypes';
import { UNITS } from '../data/units';
import type { ReverseEngine } from '../engine/ReverseEngine';
import { isReverseUnlocked } from '../progress/profile';
import { drawMapBackground } from '../render/renderer';
import { drawUnit } from '../render/sprites';
import { session, useSession, type Invasion } from '../session';
import type { Difficulty } from '../types';
import { registerTickable, unregisterTickable } from '../../simulations/engine';
import { fmt, Meter, UnitIcon } from './common';
import { PowerUpOverlay } from './PowerUpOverlay';
import { Button } from '../../components/ui';

export function ReverseScreen() {
  const { invasion } = useSession();
  return invasion ? <Invade key={invasion.engine.config.stage.id} inv={invasion} /> : <Select />;
}

const modsOf = (stage: ReverseStage, d: Difficulty) => modifiersFor({ ...STAGE_BY_ID['1-1'], map: stage.map, modifiers: undefined, tech: undefined }, d);

function Select() {
  const { profile, busy } = useSession();
  const [id, setId] = useState(REVERSE_STAGES[0].id);
  const [diff, setDiff] = useState<Difficulty>('normal');
  const stage = REVERSE_STAGES.find((s) => s.id === id)!;
  const open = isReverseUnlocked(profile, id, diff);
  return (
    <div className="gd-page">
      <div className="gd-pagehead">
        <div>
          <div className="gd-kicker">Reverse Defense</div>
          <h1 className="gd-h1">Invasão do Núcleo</h1>
          <p className="gd-muted">Você ataca: invoque unidades, derrube torres e leve-as até o núcleo. Há um número fixo de ondas e não há limite de tempo.</p>
        </div>
      </div>
      <div className="gd-rv__stages">
        {REVERSE_STAGES.map((s) => (
          <button key={s.id} type="button" className={`gd-card gd-rv__stage${s.id === id ? ' is-sel' : ''}`} onClick={() => setId(s.id)}>
            <strong>
              {!isReverseUnlocked(profile, s.id, 'normal') && <Lock size={14} />} {s.name}
            </strong>
            <span className="gd-muted">{s.desc}</span>
            <span className="mono gd-muted">Vencidas: {profile.reverse[s.id]?.map((d) => DIFFICULTIES[d].name).join(', ') || 'nenhuma'}</span>
          </button>
        ))}
      </div>
      <section className="gd-card">
        <div className="gd-rv__diffs" role="radiogroup" aria-label="Dificuldade">
          {DIFFICULTY_ORDER.map((d) => (
            <button key={d} type="button" role="radio" aria-checked={d === diff} className={d === diff ? 'is-on' : ''} style={{ '--c': DIFFICULTIES[d].color } as React.CSSProperties} onClick={() => setDiff(d)}>
              {!isReverseUnlocked(profile, id, d) && <Lock size={13} />} {DIFFICULTIES[d].name} · {DIFFICULTIES[d].waves} ondas
            </button>
          ))}
        </div>
        <p className="gd-text">
          Núcleo com <strong className="mono">{fmt(stage.coreHp * DIFFICULTIES[diff].hp)}</strong> de vida; torres com vida ×{fmt(DIFFICULTIES[diff].hp, 1)} e cadência ×{fmt(DIFFICULTIES[diff].speed, 1)}.
        </p>
        {modsOf(stage, diff).length > 0 && (
          <ul className="gd-rv__mods">
            {modsOf(stage, diff).map((m) => (
              <li key={m}>
                <strong style={{ color: MODIFIERS[m].color }}>{MODIFIERS[m].name}:</strong> {MODIFIERS[m].tags.map((t) => REVERSE_EFFECT[t]).join('; ')}
                {MODIFIERS[m].period ? ` (${MODIFIERS[m].duration} s a cada ${MODIFIERS[m].period} s)` : ''}
              </li>
            ))}
          </ul>
        )}
        <div className="gd-rv__roster">
          {stage.roster.map((r) => (
            <span key={r.unit}>
              <UnitIcon id={r.unit} tier={profile.tiers[r.unit] ?? 0} size={40} />
              <small>
                {UNITS[r.unit].short} · onda {r.wave}
              </small>
            </span>
          ))}
        </div>
        <Button variant="primary" icon={<Swords />} disabled={!open || !!busy} onClick={() => void session.startInvasion(id, diff)}>
          {open ? 'Iniciar invasão' : 'Bloqueada: vença a fase ou dificuldade anterior'}
        </Button>
      </section>
    </div>
  );
}

function draw(ctx: CanvasRenderingContext2D, bg: HTMLCanvasElement, eng: ReverseEngine, tiers: Record<string, number>) {
  ctx.drawImage(bg, 0, 0);
  const t = eng.time;
  const circle = (x: number, y: number, r: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
    ctx.fill();
  };
  const bar = (x: number, y: number, w: number, frac: number, color: string) => {
    ctx.fillStyle = 'rgba(0,0,0,.65)';
    ctx.fillRect(x - w / 2, y, w, 4);
    ctx.fillStyle = color;
    ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, frac)), 4);
  };
  for (const d of eng.defenses) {
    const color = DAMAGE_TYPES[d.def.damageType].color;
    ctx.globalAlpha = 0.07;
    circle(d.x, d.y, d.def.range, color);
    ctx.globalAlpha = 1;
    circle(d.x, d.y, 16, '#101827');
    ctx.strokeStyle = t < d.stunUntil ? '#ffffff' : color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(d.def.name[0], d.x, d.y + 5);
    bar(d.x, d.y - 25, 32, d.hp / d.maxHp, color);
  }
  const { core } = eng;
  if (eng.phase === 'won') {
    // destruição do núcleo: ondas de choque a partir do centro
    const k = Math.min(1, (performance.now() - wonAt(eng)) / 1200);
    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = Math.max(0, 1 - k - i * 0.15);
      circle(core.x, core.y, 20 + k * (120 + i * 50), ['#ffffff', '#ffb347', '#ff5a36'][i]);
    }
    ctx.globalAlpha = 1;
  } else {
    circle(core.x, core.y, 24, t - eng.coreHitAt < 0.15 ? '#ffffff' : '#3d9bff');
    bar(core.x, core.y - 38, 70, eng.coreHp / eng.coreMax, '#39d08a');
  }
  for (const u of eng.invaders) {
    drawUnit(ctx, u.id, u.x, u.y, { tier: (tiers[u.id] ?? 0) as 0 | 1 | 2, level: 0, fire: u.cd > u.stats.interval - 0.15 ? 1 : 0, aim: u.angle, charge: 0.7, stunned: t < u.stunUntil, t }, 0.62);
    bar(u.x, u.y - 22, 26, u.hp / u.stats.maxHp, '#f2bf4a');
  }
  ctx.lineWidth = 2;
  for (const s of eng.shots) {
    ctx.strokeStyle = s.hostile ? '#ff5f5f' : '#7fffd4';
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  for (const h of eng.hits) ctx.fillText(h.text, h.x, h.y - (1 - (h.until - t)) * 14);
}

const victories = new WeakMap<ReverseEngine, number>();
function wonAt(eng: ReverseEngine): number {
  if (!victories.has(eng)) victories.set(eng, performance.now());
  return victories.get(eng)!;
}

function Invade({ inv }: { inv: Invasion }) {
  const eng = inv.engine;
  useSyncExternalStore(eng.subscribe, eng.getSnapshot);
  const { profile, busy } = useSession();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [, refresh] = useState(0);
  const roster = eng.roster();

  useEffect(() => {
    const c = canvas.current!;
    c.width = MAP_W;
    c.height = MAP_H;
    const bg = document.createElement('canvas');
    bg.width = MAP_W;
    bg.height = MAP_H;
    drawMapBackground(bg.getContext('2d')!, MAPS[eng.config.stage.map]);
    const ctx = c.getContext('2d')!;
    const drawer = { tick: () => draw(ctx, bg, eng, profile.tiers) };
    registerTickable(eng);
    registerTickable(drawer);
    return () => {
      unregisterTickable(drawer);
      unregisterTickable(eng);
    };
  }, [eng, profile.tiers]);

  // teclas 1–9 invocam; espaço pausa
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= roster.length) eng.summon(roster[n - 1].entry.id);
      if (e.code === 'Space') {
        e.preventDefault();
        eng.paused = !eng.paused;
        refresh((v) => v + 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const state = eng.isOver ? (eng.phase === 'won' ? 'Núcleo destruído' : 'Invasão fracassada') : eng.paused ? 'Pausado' : eng.phase === 'prep' ? 'Aguardando invocação' : 'Invasão em curso';
  const set = (patch: () => void) => {
    patch();
    refresh((v) => v + 1);
  };

  return (
    <div className="gd-rv">
      <header className="gd-rv__hud">
        <button type="button" onClick={() => session.leaveInvasion()} title={eng.isOver ? 'Voltar' : 'Abandonar a invasão'}>
          <ArrowLeft size={16} /> {eng.isOver ? 'Voltar' : 'Abandonar'}
        </button>
        <span>
          Onda <strong className="mono">{eng.wave}</strong>/{eng.totalWaves} · próxima {Math.min(eng.totalWaves, eng.wave + 1)} com {eng.nextDefenseCount()} torres
        </span>
        <span>
          Torres ativas <strong className="mono">{eng.defenses.length}</strong>
        </span>
        <span>
          Créditos <strong className="mono">{fmt(eng.money)}</strong>
        </span>
        <span className="gd-rv__core">
          Núcleo <strong className="mono">
            {fmt(eng.coreHp)}/{fmt(eng.coreMax)}
          </strong>
          <Meter value={eng.coreHp / eng.coreMax} tone="accent" />
        </span>
        <span>{state}</span>
        <button type="button" onClick={() => set(() => (eng.paused = !eng.paused))} aria-label={eng.paused ? 'Continuar' : 'Pausar'}>
          {eng.paused ? <Play size={16} /> : <Pause size={16} />}
        </button>
        {[1, 2, 3].map((v) => (
          <button key={v} type="button" className={eng.speed === v ? 'is-on' : ''} onClick={() => set(() => (eng.speed = v))}>
            {v}×
          </button>
        ))}
      </header>

      <div className="gd-rv__arena">
        <canvas ref={canvas} />
        {eng.powerUps.offer && <PowerUpOverlay offer={eng.powerUps.offer} chosen={eng.powerUps.chosen} onPick={(i) => eng.choosePowerUp(i)} />}
        {eng.isOver && (
          <div className="gd-rv__end">
            <h2>{eng.phase === 'won' ? 'Vitória — núcleo destruído' : 'Derrota'}</h2>
            {eng.lossReason && <p>{eng.lossReason}</p>}
            {busy === 'verify' && <p>O servidor está verificando a invasão…</p>}
            {inv.reward?.won && (
              <p>
                Recompensa: <strong>+{inv.reward.ec} EC</strong> e <strong>+{inv.reward.xp} XP</strong> {inv.reward.firstWin ? '(primeira vitória nesta dificuldade)' : '(repetição)'}
              </p>
            )}
            <Button variant="primary" onClick={() => session.leaveInvasion()} disabled={busy === 'verify'}>
              Continuar
            </Button>
          </div>
        )}
      </div>

      <div className="gd-rv__bar">
        {roster.map((r, i) => {
          const s = eng.statsOf(r.entry);
          const cost = eng.costOf(r.entry.id);
          return (
            <button key={r.entry.id} type="button" disabled={!r.unlocked || eng.money < cost || eng.isOver || !!eng.powerUps.offer} onClick={() => eng.summon(r.entry.id)} title={`Vida ${fmt(s.maxHp)} · DPS ${fmt(s.dps)} · velocidade ${fmt(s.speed)} · alcance ${fmt(s.range)} · dano no núcleo ${fmt(s.coreDamage)}`}>
              <UnitIcon id={r.entry.id} tier={r.entry.tier} size={40} dim={!r.unlocked} />
              <strong>
                {i + 1}. {UNITS[r.entry.id].short}
              </strong>
              {r.unlocked ? (
                <>
                  <span className="mono">{cost} créditos</span>
                  <small>
                    ♥{fmt(s.maxHp)} · DPS {fmt(s.dps)} · núcleo {fmt(s.coreDamage)}
                  </small>
                </>
              ) : (
                <small>
                  <Lock size={12} /> onda {r.wave}
                </small>
              )}
            </button>
          );
        })}
      </div>
      <p className="gd-rv__legend gd-muted">
        Invasores no caminho: {eng.invaders.length}/{MAX_INVADERS}. Torres:{' '}
        {Object.values(DEFENSES)
          .map((d) => `${d.name[0]} = ${d.name} (${d.effect})`)
          .join(' · ')}
      </p>
    </div>
  );
}
