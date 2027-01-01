import { useMemo, useRef, useState } from 'react';
import { Check, Lock, Minus, Plus, RotateCcw } from 'lucide-react';
import { ANCESTRY_NODES, NODE_BY_ID, nodeBlock, TREE_ORDER, TREES, type AncestryNode, type TreeId } from '../data/ancestry';
import { BONUS_LABEL, type BonusKey } from '../data/bonus';
import { DAMAGE_TYPES } from '../data/damageTypes';
import { damageTypesOf, UNITS, UNIT_ORDER } from '../data/units';
import { session, useSession } from '../session';
import { Button } from '../../components/ui';

export const bonusText = (n: AncestryNode): string => (Object.entries(n.bonus) as [BonusKey, number][]).map(([k, v]) => `+${Math.round(v * 100)}% de ${BONUS_LABEL[k]}`).join(' e ');

const BRANCH_X = [-230, 230, 0];
const depthOf = (id: string): number => 1 + Math.max(0, ...NODE_BY_ID[id].requires.map(depthOf));

/** Posição de cada nó: três galhos sobre o tronco; nós de mesma profundidade abrem para os lados. */
function layout(tree: TreeId) {
  const nodes = ANCESTRY_NODES.filter((n) => n.tree === tree);
  const pos: Record<string, { x: number; y: number }> = {};
  for (const branch of [0, 1, 2] as const) {
    const rows: Record<number, string[]> = {};
    for (const n of nodes.filter((x) => x.branch === branch)) (rows[depthOf(n.id)] ??= []).push(n.id);
    for (const [d, ids] of Object.entries(rows)) {
      ids.forEach((id, i) => (pos[id] = { x: BRANCH_X[branch] + (i - (ids.length - 1) / 2) * 84, y: -Number(d) * 88 }));
    }
  }
  const top = Math.min(...Object.values(pos).map((p) => p.y)) - 70;
  return { nodes, pos, top };
}

export function AncestryScreen() {
  const { profile, busy } = useSession();
  const a = profile.ancestry;
  const [tree, setTree] = useState<TreeId>('geral');
  const [sel, setSel] = useState('G01');
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const [pending, setPending] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const { nodes, pos, top } = useMemo(() => layout(tree), [tree]);
  const color = TREES[tree].color;
  const width = 720 / view.zoom;
  const height = (-top + 90) / view.zoom;
  const done = nodes.filter((n) => a.unlocked.includes(n.id)).length;
  const node = NODE_BY_ID[sel];
  const block = nodeBlock(a, sel);
  const owned = a.unlocked.includes(sel);
  const benefited = node.tree === 'geral' ? 'Todas as unidades' : UNIT_ORDER.filter((u) => damageTypesOf(UNITS[u]).includes(node.tree as never)).map((u) => UNITS[u].short).join(', ');

  const choose = (t: TreeId) => {
    setTree(t);
    setSel(ANCESTRY_NODES.find((n) => n.tree === t)!.id);
    setView({ zoom: 1, x: 0, y: 0 });
  };
  const zoomBy = (f: number) => setView((v) => ({ ...v, zoom: Math.min(2.5, Math.max(0.6, v.zoom * f)) }));
  const unlock = async () => {
    setPending(true);
    if (await session.unlockAncestry(sel)) {
      setFresh(sel);
      window.setTimeout(() => setFresh(null), 900);
    }
    setPending(false);
  };

  return (
    <div className="gd-page gd-anc" style={{ '--tree': color } as React.CSSProperties}>
      <div className="gd-pagehead">
        <div>
          <div className="gd-kicker">Progressão permanente</div>
          <h1 className="gd-h1">Árvore de Ancestralidade</h1>
          <p className="gd-muted">Campanha no Difícil (1 ponto) e no Impossível (3 pontos) e desafios técnicos rendem Pontos de Colheita. Cada melhoria custa 1 ponto da própria categoria.</p>
        </div>
      </div>

      <div className="gd-anc__points">
        {TREE_ORDER.map((t) => (
          <button key={t} type="button" className={`gd-anc__pt${t === tree ? ' is-on' : ''}`} style={{ '--c': TREES[t].color } as React.CSSProperties} onClick={() => choose(t)}>
            <strong className="mono">{a.points[t]}</strong>
            <span>{t === 'geral' ? 'Geral' : DAMAGE_TYPES[t].name}</span>
          </button>
        ))}
      </div>

      <div className="gd-anc__body">
        <div className="gd-anc__tree">
          <div className="gd-anc__tools">
            <span className="mono">
              {TREES[tree].name} · {done}/{nodes.length}
            </span>
            <button type="button" onClick={() => zoomBy(1.25)} aria-label="Aproximar">
              <Plus size={16} />
            </button>
            <button type="button" onClick={() => zoomBy(0.8)} aria-label="Afastar">
              <Minus size={16} />
            </button>
            <button type="button" onClick={() => setView({ zoom: 1, x: 0, y: 0 })} aria-label="Recentralizar">
              <RotateCcw size={16} />
            </button>
          </div>
          <svg
            ref={svg}
            viewBox={`${-width / 2 + view.x} ${top / 2 + 45 - height / 2 + view.y} ${width} ${height}`}
            onWheel={(e) => zoomBy(e.deltaY < 0 ? 1.1 : 0.9)}
            onPointerDown={(e) => (drag.current = { x: e.clientX, y: e.clientY, moved: false })}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || !svg.current) return;
              const dx = e.clientX - d.x;
              const dy = e.clientY - d.y;
              if (!d.moved && Math.hypot(dx, dy) < 6) return;
              const k = width / svg.current.clientWidth;
              d.moved = true;
              d.x = e.clientX;
              d.y = e.clientY;
              setView((v) => ({ ...v, x: v.x - dx * k, y: v.y - dy * k }));
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerLeave={() => (drag.current = null)}
          >
            <rect className="gd-anc__trunk" x={-14} y={-44} width={28} height={90} rx={10} />
            {nodes.map((n) =>
              (n.requires.length ? n.requires : ['']).map((r) => {
                const to = pos[n.id];
                const from = r ? pos[r] : { x: 0, y: -10 };
                const lit = a.unlocked.includes(n.id);
                return (
                  <path
                    key={`${n.id}-${r}`}
                    className={`gd-anc__edge${lit ? ' is-lit' : ''}${fresh === n.id ? ' is-fresh' : ''}`}
                    d={`M${from.x},${from.y} C${from.x},${(from.y + to.y) / 2} ${to.x},${(from.y + to.y) / 2} ${to.x},${to.y}`}
                  />
                );
              }),
            )}
            {[0, 1, 2].map((b) => (
              <text key={b} className="gd-anc__branch" x={BRANCH_X[b]} y={top + 24} textAnchor="middle">
                {TREES[tree].branches[b]}
              </text>
            ))}
            {nodes.map((n) => {
              const state = a.unlocked.includes(n.id) ? 'done' : nodeBlock(a, n.id) ? 'locked' : 'open';
              const p = pos[n.id];
              return (
                <g
                  key={n.id}
                  className={`gd-anc__node is-${state}${sel === n.id ? ' is-sel' : ''}${fresh === n.id ? ' is-fresh' : ''}`}
                  transform={`translate(${p.x},${p.y})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${n.name}: ${bonusText(n)}`}
                  onPointerUp={() => !drag.current?.moved && setSel(n.id)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setSel(n.id)}
                >
                  <circle r={26} />
                  <text textAnchor="middle" dy={5}>
                    {state === 'done' ? '✓' : n.id}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <aside className="gd-card gd-anc__panel">
          <h3 className="gd-h3">{node.name}</h3>
          <p className="gd-muted mono">
            {node.id} · {TREES[node.tree].name} · {TREES[node.tree].branches[node.branch]}
          </p>
          <p className="gd-text">
            <strong>{bonusText(node)}</strong>
          </p>
          <dl className="gd-anc__dl">
            <dt>Custo</dt>
            <dd>1 ponto de {TREES[node.tree].point}</dd>
            <dt>Requisitos</dt>
            <dd>{node.requires.length ? node.requires.map((r) => `${a.unlocked.includes(r) ? '✓' : '✗'} ${NODE_BY_ID[r].name}`).join(', ') : 'Nenhum'}</dd>
            <dt>Estado</dt>
            <dd>{owned ? 'Desbloqueada' : block ? 'Bloqueada' : 'Disponível'}</dd>
            <dt>Beneficia</dt>
            <dd>{benefited}</dd>
          </dl>
          <Button variant="primary" icon={owned ? <Check /> : block ? <Lock /> : <Plus />} disabled={!!block || pending || !!busy} onClick={unlock}>
            {owned ? 'Desbloqueada' : 'Desbloquear'}
          </Button>
          {block && !owned && <p className="gd-muted">{block}</p>}
        </aside>
      </div>
    </div>
  );
}
