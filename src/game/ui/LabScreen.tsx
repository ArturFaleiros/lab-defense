import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ChevronsUp, Coins, FlaskConical, Pause, Play, RotateCcw, Trash2, X } from 'lucide-react';
import { patchedHp } from '../data/balance';
import { DIFFICULTIES } from '../data/difficulty';
import { ENEMIES } from '../data/enemies';
import { MAP_ORDER, MAPS } from '../data/maps';
import { TRAITS } from '../data/traits';
import { RARITIES, UNIT_ORDER, UNITS } from '../data/units';
import { playSfx } from '../audio/sfx';
import {
  HP_MUL_RANGE,
  LAB_MAX_ENEMIES,
  LAB_MAX_QUEUE,
  LabEngine,
  SPEED_MUL_RANGE,
  clampNum,
  labConfig,
  type LabScenario,
} from '../engine/lab';
import { computeStats, dpsEstimate, maxLevel, placeCost } from '../engine/stats';
import { session, useEngineVersion } from '../session';
import type { Difficulty, EnemyId, LoadoutEntry, TraitId, UnitId, Vec } from '../types';
import { registerTickable, unregisterTickable } from '../../simulations/engine';
import { AbilityBar } from './AbilityBar';
import { EnemyIcon, fmt, ignoresShortcuts, MapPreview, UnitIcon } from './common';
import { BossBar, ModBar, PRIO_CYCLE } from './MatchScreen';
import { UnitManager } from './UnitManager';
import { statRows, UnitPanel } from './UnitPanel';
import { useBoard } from './useBoard';
import { Button, Segmented } from '../../components/ui';
import '../../styles/lab.css';

type Tab = 'cenario' | 'unidades' | 'inimigos' | 'gerenciar';

const ENEMY_IDS = Object.keys(ENEMIES) as EnemyId[];
const DIFF_IDS = Object.keys(DIFFICULTIES) as Difficulty[];

function createLab(sc: LabScenario): LabEngine {
  return new LabEngine(labConfig(sc));
}

/**
 * Laboratório Especial. Tudo aqui vive na memória desta tela: nada é salvo, enviado ao
 * servidor nem altera partidas normais. Sair descarta a sessão inteira.
 */
export default function LabScreen() {
  const [scenario, setScenario] = useState<LabScenario>({ map: 'placa', difficulty: 'normal', variant: 1 });
  const [eng, setEng] = useState(() => {
    const e = createLab({ map: 'placa', difficulty: 'normal', variant: 1 });
    e.setPaused(true);
    return e;
  });
  const [started, setStarted] = useState(false);

  /* troca de cenário ou reinício: engine nova, mantendo as preferências da bancada */
  const rebuild = (sc: LabScenario) => {
    const next = createLab(sc);
    next.config.loadout.splice(0, next.config.loadout.length, ...eng.config.loadout);
    next.setInfinite(eng.infinite);
    next.setMaxAlive(eng.maxAlive);
    next.setGlobalMultipliers(eng.globalHp, eng.globalSpeed);
    next.setPaused(!started);
    setScenario(sc);
    setEng(next);
  };

  return <LabRoom key="lab" eng={eng} scenario={scenario} started={started} onStart={() => { setStarted(true); eng.setPaused(false); }} onScenario={rebuild} />;
}

function LabRoom({
  eng,
  scenario,
  started,
  onStart,
  onScenario,
}: {
  eng: LabEngine;
  scenario: LabScenario;
  started: boolean;
  onStart: () => void;
  onScenario: (sc: LabScenario) => void;
}) {
  useEngineVersion(eng);
  const { wrapRef, canvasRef, rendererRef, ui } = useBoard(eng);
  const [tab, setTab] = useState<Tab>('cenario');
  const [placing, setPlacing] = useState<UnitId | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [multi, setMulti] = useState<number[]>([]);

  // liga a engine ao ticker global; ao sair ou trocar de cenário, desliga e solta referências
  useEffect(() => {
    eng.onEvent = (e) => {
      if (e.type === 'sfx') playSfx(e.id);
      else if (e.type === 'toast') session.toast(e.text, e.tone);
    };
    registerTickable(eng);
    setPlacing(null);
    setSelected(null);
    setMulti([]);
    return () => {
      unregisterTickable(eng);
      eng.onEvent = null;
    };
  }, [eng]);

  const sel = selected !== null ? eng.unit(selected) : undefined;

  ui.current.placing = placing;
  ui.current.selected = sel ? sel.uid : null;
  ui.current.multi = multi;

  const cancel = useCallback(() => {
    setPlacing(null);
    ui.current.ghost = null;
  }, [ui]);

  const updateGhost = (p: Vec | null) => {
    ui.current.ghost = p;
    if (!p || !placing) return;
    const r = eng.canPlace(placing, p.x, p.y);
    ui.current.ghostOk = r.ok;
    ui.current.ghostReason = r.reason ?? '';
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const r = rendererRef.current;
    if (!r || e.button !== 0) return;
    const p = r.toWorld(e.clientX, e.clientY);
    if (placing) {
      const res = eng.place(placing, p.x, p.y);
      if (!res.ok) session.toast(res.reason ?? 'Não foi possível posicionar.', 'warn');
      else if (!e.shiftKey) cancel();
      return;
    }
    const hit = eng.units.find((u) => (u.x - p.x) ** 2 + (u.y - p.y) ** 2 <= 20 * 20);
    setSelected(hit ? hit.uid : null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || ignoresShortcuts(e.target)) return;
      const k = e.key.toLowerCase();
      // mesmos atalhos da partida (as dicas de tela citam as teclas)
      if (e.altKey) {
        const alvo = /^[1-9]$/.test(k) ? eng.units.filter((u) => u.def.ability && u.stats.ability)[Number(k) - 1] : undefined;
        if (alvo) {
          e.preventDefault();
          eng.useAbility(alvo.uid);
        }
        return;
      }
      if (k === 'escape') {
        if (placing) cancel();
        else setSelected(null);
        return;
      }
      if (k === ' ') {
        // sem isto, o Espaço reativaria o último botão clicado (ex.: Reiniciar)
        e.preventDefault();
        (e.target as HTMLElement).blur?.();
        if (started) eng.setPaused(!eng.paused);
        return;
      }
      if (k === 'm') {
        setSelected(null);
        setTab((t) => (t === 'gerenciar' ? 'unidades' : 'gerenciar'));
        return;
      }
      const u = selected !== null ? eng.unit(selected) : undefined;
      if (!u) return;
      if (k === 'x' || k === 'delete') eng.sell(u.uid);
      if (k === 'u') eng.upgrade(u.uid);
      if (k === 'q') eng.useAbility(u.uid);
      if (k === 'l') eng.setLock(u.uid, !u.locked);
      if (k === 't') eng.setPriority(u.uid, PRIO_CYCLE[(PRIO_CYCLE.indexOf(u.priority) + 1) % PRIO_CYCLE.length]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [eng, placing, selected, started, cancel]);

  const diff = DIFFICULTIES[scenario.difficulty];

  return (
    <div className="gd-match gd-lab">
      <div className="gd-hud">
        <button type="button" className="gd-back" onClick={() => session.go({ id: 'modes' })} title="Sair do laboratório (a sessão é descartada)">
          <ArrowLeft size={16} />
        </button>
        <div className="gd-hud__stage">
          <strong>
            <FlaskConical size={14} /> Laboratório Especial
          </strong>
          <span>
            {MAPS[scenario.map].name} · {diff.name}
          </span>
        </div>
        <div className="gd-hud__stat" title="Créditos">
          <Coins size={15} className="is-amber" />
          <span className="mono">{eng.infinite ? '∞' : fmt(eng.credits)}</span>
        </div>
        <label className="gd-auto">
          <input type="checkbox" checked={eng.infinite} onChange={(e) => eng.setInfinite(e.target.checked)} /> Dinheiro infinito
        </label>
        <div className="gd-hud__stat" title="Inimigos vivos / limite · na fila">
          <span className="mono">
            {eng.aliveEnemies}/{eng.maxAlive}
            {eng.pending.length ? ` · fila ${eng.pending.length}` : ''}
          </span>
        </div>
        <div className="gd-hud__ctl">
          <div className="seg" role="radiogroup" aria-label="Velocidade">
            {([1, 2, 3] as const).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={eng.speed === s} className={eng.speed === s ? 'is-on' : ''} onClick={() => eng.setSpeed(s)}>
                {s}×
              </button>
            ))}
          </div>
          <Button
            size="sm"
            variant={started ? 'default' : 'primary'}
            icon={!started || eng.paused ? <Play /> : <Pause />}
            onClick={() => (started ? eng.setPaused(!eng.paused) : onStart())}
          >
            {!started ? 'Iniciar sessão' : eng.paused ? 'Continuar' : 'Pausar'}
          </Button>
          <Button size="sm" icon={<RotateCcw />} onClick={() => onScenario(scenario)} title="Recomeça com o mesmo cenário (remove tudo)">
            Reiniciar
          </Button>
          <Button size="sm" variant="danger" icon={<Trash2 />} onClick={() => { eng.removeEnemies(); eng.clearUnits(); setSelected(null); }}>
            Limpar tudo
          </Button>
        </div>
      </div>
      <ModBar eng={eng} />
      <div className="gd-match__body">
        <div className="gd-arena" ref={wrapRef}>
          <canvas
            ref={canvasRef}
            className={`gd-canvas${placing ? ' is-placing' : ''}`}
            onPointerMove={(e) => {
              const r = rendererRef.current;
              if (!r || e.pointerType === 'touch') return;
              const p = r.toWorld(e.clientX, e.clientY);
              ui.current.hover = p;
              updateGhost(placing ? p : null);
            }}
            onPointerLeave={() => {
              ui.current.hover = null;
              ui.current.ghost = null;
            }}
            onPointerUp={onPointerUp}
            onContextMenu={(e) => {
              e.preventDefault();
              cancel();
              setSelected(null);
            }}
          />
          <BossBar eng={eng} />
          <AbilityBar eng={eng} onFocus={setSelected} />
          {sel && (
            <div className="gd-sellfab">
              <Button size="sm" icon={<ChevronsUp />} disabled={sel.level >= maxLevel(sel.entry)} onClick={() => eng.maxOut(sel.uid)}>
                Nível máximo
              </Button>
              <Button size="sm" variant="danger" icon={<X />} disabled={sel.locked} onClick={() => eng.sell(sel.uid)}>
                Remover
              </Button>
            </div>
          )}
          {placing && (
            <div className="gd-placehint">
              Posicionando <strong>{UNITS[placing].short}</strong> · clique em área livre · Shift repete · Esc cancela
            </div>
          )}
        </div>

        <aside className="gd-side">
          {sel ? (
            <UnitPanel eng={eng} u={sel} onClose={() => setSelected(null)} />
          ) : (
            <>
              <div className="seg gd-lab__tabs" role="tablist" aria-label="Painel do laboratório">
                {(
                  [
                    ['cenario', 'Cenário'],
                    ['unidades', 'Unidades'],
                    ['inimigos', 'Inimigos'],
                    ['gerenciar', 'Gerenciar'],
                  ] as [Tab, string][]
                ).map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-on' : ''} onClick={() => setTab(id)}>
                    {label}
                  </button>
                ))}
              </div>
              {tab === 'cenario' && <ScenarioTab eng={eng} scenario={scenario} onScenario={onScenario} />}
              {tab === 'unidades' && <UnitsTab eng={eng} placing={placing} onPlace={(id) => setPlacing(id)} />}
              {tab === 'inimigos' && <EnemiesTab eng={eng} />}
              {tab === 'gerenciar' && <UnitManager eng={eng} selected={multi} onSelect={setMulti} onClose={() => setTab('unidades')} onFocus={setSelected} />}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function ScenarioTab({ eng, scenario, onScenario }: { eng: LabEngine; scenario: LabScenario; onScenario: (sc: LabScenario) => void }) {
  const d = DIFFICULTIES[scenario.difficulty];
  return (
    <div className="gd-lab__pane">
      <h3 className="gd-h3">Dificuldade</h3>
      <Segmented<Difficulty> value={scenario.difficulty} onChange={(v) => onScenario({ ...scenario, difficulty: v })} options={DIFF_IDS.map((id) => ({ id, label: DIFFICULTIES[id].name }))} ariaLabel="Dificuldade" />
      <p className="gd-muted">
        Vida ×{fmt(d.hp, 2)} · velocidade ×{fmt(d.speed, 2)} · {eng.modifiers.length} modificador(es)
      </p>
      {eng.modifiers.length > 0 && (
        <Button size="sm" onClick={() => onScenario({ ...scenario, variant: (scenario.variant ?? 1) + 1 })}>
          Sortear outros modificadores
        </Button>
      )}
      <h3 className="gd-h3">Mapa</h3>
      <p className="gd-muted">Trocar de mapa ou dificuldade reinicia a sessão.</p>
      <div className="gd-mapsel" role="radiogroup" aria-label="Mapa">
        {MAP_ORDER.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={m === scenario.map} className={m === scenario.map ? 'is-on' : ''} onClick={() => m !== scenario.map && onScenario({ ...scenario, map: m })}>
            <MapPreview map={m} />
            <span>{MAPS[m].name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function CompareTable({ a, b }: { a: LoadoutEntry; b: LoadoutEntry }) {
  const sa = computeStats(a, maxLevel(a), 0);
  const sb = computeStats(b, maxLevel(b), 0);
  const rowsB = new Map(statRows(b));
  const name = (e: LoadoutEntry) => `${UNITS[e.id].tiers[e.tier].name}${e.trait ? ` + ${TRAITS[e.trait].name}` : ''}`;
  return (
    <table className="gd-stats gd-lab__cmp">
      <thead>
        <tr>
          <th>Nível máximo</th>
          <th>A: {name(a)}</th>
          <th>B: {name(b)}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th>DPS estimado</th>
          <td className="mono">{fmt(dpsEstimate(a, sa), 1)}</td>
          <td className="mono">{fmt(dpsEstimate(b, sb), 1)}</td>
        </tr>
        {statRows(a).map(([label, f]) => (
          <tr key={label}>
            <th>{label}</th>
            <td className="mono">{f(sa)}</td>
            <td className="mono">{rowsB.get(label)?.(sb) ?? '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function UnitsTab({ eng, placing, onPlace }: { eng: LabEngine; placing: UnitId | null; onPlace: (id: UnitId) => void }) {
  const [id, setId] = useState<UnitId>(UNIT_ORDER[0]);
  const [pinned, setPinned] = useState<LoadoutEntry | null>(null);
  const entry = eng.entryFor(id)!;
  const def = UNITS[id];
  return (
    <div className="gd-lab__pane">
      <div className="gd-lab__grid" role="listbox" aria-label="Unidades">
        {UNIT_ORDER.map((u) => (
          <button key={u} type="button" role="option" aria-selected={u === id} className={u === id ? 'is-on' : ''} onClick={() => setId(u)} title={UNITS[u].name}>
            <UnitIcon id={u} tier={eng.entryFor(u)!.tier} size={34} />
            <span>{UNITS[u].short}</span>
          </button>
        ))}
      </div>

      <h3 className="gd-h3" style={{ color: RARITIES[def.rarity].color }}>
        {def.tiers[entry.tier].name}
      </h3>
      <label className="gd-lab__field">
        <span>Evolução</span>
        <select value={entry.tier} onChange={(e) => eng.configure(id, Number(e.target.value), entry.trait)}>
          {def.tiers.map((t, i) => (
            <option key={t.name} value={i}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <label className="gd-lab__field">
        <span>Passiva</span>
        <select value={entry.trait ?? ''} onChange={(e) => eng.configure(id, entry.tier, (e.target.value || null) as TraitId | null)}>
          <option value="">Nenhuma</option>
          {Object.values(TRAITS).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <p className="gd-muted">{def.tiers[entry.tier].summary}</p>
      <p className="gd-muted">{def.special}</p>
      <div className="gd-lab__row">
        <Button variant="primary" size="sm" active={placing === id} onClick={() => onPlace(id)}>
          Posicionar{eng.infinite ? '' : ` · ${placeCost(entry)}`}
        </Button>
        <Button size="sm" onClick={() => setPinned(entry)}>
          Fixar para comparar
        </Button>
        {pinned && (
          <Button size="sm" variant="ghost" onClick={() => setPinned(null)}>
            Limpar
          </Button>
        )}
      </div>
      {pinned && <CompareTable a={pinned} b={entry} />}
    </div>
  );
}

/** Campo numérico que aceita digitação livre e só entrega valores dentro dos limites. */
function NumberField({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const v = clampNum(Number(text.replace(',', '.')), min, max, value);
    setText(String(v));
    onChange(v);
  };
  return (
    <label className="gd-lab__field">
      <span>
        {label} <em>({min}–{max})</em>
      </span>
      <input type="number" inputMode="decimal" min={min} max={max} step={step} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
    </label>
  );
}

function EnemiesTab({ eng }: { eng: LabEngine }) {
  const [qty, setQty] = useState(10);
  const [individual, setIndividual] = useState(false);
  const [hp, setHp] = useState(1);
  const [speed, setSpeed] = useState(1);
  const [last, setLast] = useState<EnemyId | null>(null);

  const summon = (enemy: EnemyId) => {
    const r = eng.summon({ enemy, count: qty, ...(individual ? { hpMul: hp, speedMul: speed } : {}) });
    setLast(enemy);
    if (r.reason) session.toast(r.reason, 'warn');
  };

  const active = new Map<EnemyId, number>();
  for (const e of eng.enemies) active.set(e.def.id, (active.get(e.def.id) ?? 0) + 1);

  return (
    <div className="gd-lab__pane">
      <NumberField label="Quantidade por invocação" value={qty} min={1} max={LAB_MAX_QUEUE} step={1} onChange={(v) => setQty(Math.floor(v))} />
      <NumberField label="Máximo ao mesmo tempo" value={eng.maxAlive} min={1} max={LAB_MAX_ENEMIES} step={1} onChange={(v) => eng.setMaxAlive(v)} />
      <NumberField label="Vida global ×" value={eng.globalHp} min={HP_MUL_RANGE.min} max={HP_MUL_RANGE.max} step={0.1} onChange={(v) => eng.setGlobalMultipliers(v, eng.globalSpeed)} />
      <NumberField label="Velocidade global ×" value={eng.globalSpeed} min={SPEED_MUL_RANGE.min} max={SPEED_MUL_RANGE.max} step={0.1} onChange={(v) => eng.setGlobalMultipliers(eng.globalHp, v)} />
      <label className="gd-auto">
        <input type="checkbox" checked={individual} onChange={(e) => setIndividual(e.target.checked)} /> Multiplicadores próprios nesta invocação
      </label>
      {individual && (
        <>
          <NumberField label="Vida desta invocação ×" value={hp} min={HP_MUL_RANGE.min} max={HP_MUL_RANGE.max} step={0.1} onChange={setHp} />
          <NumberField label="Velocidade desta invocação ×" value={speed} min={SPEED_MUL_RANGE.min} max={SPEED_MUL_RANGE.max} step={0.1} onChange={setSpeed} />
        </>
      )}
      <div className="gd-lab__row">
        <Button size="sm" onClick={() => { eng.restoreMultipliers(); setIndividual(false); setHp(1); setSpeed(1); }}>
          Restaurar originais
        </Button>
        <Button size="sm" disabled={!last} onClick={() => last && summon(last)}>
          Repetir último
        </Button>
        <Button size="sm" variant="danger" icon={<Trash2 />} disabled={!eng.enemies.length && !eng.pending.length} onClick={() => eng.removeEnemies()}>
          Limpar inimigos
        </Button>
      </div>

      {active.size > 0 && (
        <>
          <h3 className="gd-h3">Ativos</h3>
          <div className="gd-lab__row">
            {[...active].map(([id, n]) => (
              <Button key={id} size="sm" variant="ghost" icon={<X />} onClick={() => eng.removeEnemies(id)} title="Remover este tipo">
                {ENEMIES[id].name} × {n}
              </Button>
            ))}
          </div>
        </>
      )}

      {[false, true].map((boss) => (
        <div key={String(boss)}>
          <h3 className="gd-h3">{boss ? 'Chefes' : 'Inimigos comuns'}</h3>
          <div className="gd-lab__grid">
            {ENEMY_IDS.filter((e) => !!ENEMIES[e].boss === boss).map((e) => (
              <button key={e} type="button" onClick={() => summon(e)} title={`${ENEMIES[e].traits.join(' · ')}\nVida-base ${fmt(patchedHp(ENEMIES[e].hp))}`}>
                <EnemyIcon id={e} size={34} />
                <span>{ENEMIES[e].name}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
