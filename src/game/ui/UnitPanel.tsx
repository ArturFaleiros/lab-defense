import { useState } from 'react';
import { ArrowUpCircle, BookOpen, ChevronDown, ChevronUp, Coins, Sparkles, X } from 'lucide-react';
import { TRAITS } from '../data/traits';
import { MODIFIERS } from '../data/difficulty';
import { SYNERGY_BY_ID } from '../data/synergies';
import { RARITIES, UNITS, type UnitStats } from '../data/units';
import type { GameEngine, UnitInst } from '../engine/GameEngine';
import { capacitorCycle, levelsFor, maxLevel, needsBranch, rlSteadyDps, upgradeCost } from '../engine/stats';
import type { LoadoutEntry, TargetPriority } from '../types';
import { ClassTags, fmt, Meter, pct, UnitIcon } from './common';
import { EffectRow } from './effects';
import { DamageTypeTag } from './DamageType';
import { Button, Formula, Segmented } from '../../components/ui';

type Row = [label: string, value: (s: UnitStats) => string];

const sec = (v: number) => `${fmt(v, 2)} s`;

/** Linhas de atributos conforme o comportamento da unidade. */
export function statRows(entry: LoadoutEntry): Row[] {
  const def = UNITS[entry.id];
  switch (def.behavior) {
    case 'bolt': {
      const rows: Row[] = [
        ['Dano por golpe', (s) => fmt(s.damage, 1)],
        ['Intervalo', (s) => sec(s.interval)],
        ['Alcance', (s) => fmt(s.range)],
        ['Alvos', (s) => String(s.targets)],
      ];
      if (def.base.stun > 0) rows.push(['Interrupção', (s) => sec(s.stun)]);
      if (def.base.auraSpeed > 0) rows.push(['Aura de comando (cadência)', (s) => `+${pct(s.auraSpeed)} · raio ${fmt(s.aura)}`]);
      if (def.base.protect) rows.push(['Raio de proteção', (s) => fmt(s.aura)]);
      return rows;
    }
    case 'pulse':
      return [
        ['Dano do pulso (área)', (s) => fmt(s.damage, 1)],
        ['Raio do pulso', (s) => fmt(s.splash)],
        ['Intervalo', (s) => sec(s.interval)],
        ['Alcance', (s) => fmt(s.range)],
        ['Desaceleração', (s) => (s.slow ? `${pct(s.slow)} por ${sec(s.slowDur)}` : '—')],
        ['Recuo (eletroímã)', (s) => (s.knockback ? fmt(s.knockback) : '—')],
      ];
    case 'beam':
      return [
        ['Dano/s com corrente máxima', (s) => fmt(s.damage, 1)],
        ['Constante de tempo da rampa (τ)', (s) => sec(s.tau)],
        ['Liberação na interrupção (∝ I²)', (s) => fmt(s.burst, 0)],
        ['Alcance', (s) => fmt(s.range)],
        ['Alvos', (s) => String(s.targets)],
      ];
    case 'capacitor':
      return [
        ['Dano da descarga', (s) => fmt(s.damage, 1)],
        ['Constante de carga (τ = RC)', (s) => sec(s.tau)],
        ['Intervalo entre descargas (≈ τ·ln 10)', (s) => sec(capacitorCycle(s))],
        ['Descargas consecutivas', (s) => (s.salvo ? `+${s.salvo} × ${pct(s.salvoMul)}` : '—')],
        ['Raio da descarga', (s) => fmt(s.splash)],
        ['Desaceleração', (s) => `${pct(s.slow)} por ${sec(s.slowDur)}`],
        ['Cargas armazenáveis', (s) => String(s.charges)],
        ['Alcance', (s) => fmt(s.range)],
      ];
    case 'zone':
      return [
        ['Resistência R', (s) => fmt(s.resistance, 3)],
        ['Indutância L', (s) => fmt(s.inductance, 2)],
        ['τ = L/R', (s) => sec(s.tau)],
        ['Dano/s em regime (V/R)', (s) => fmt(rlSteadyDps(s), 1)],
        ['Desaceleração na zona', (s) => pct(s.slow)],
        ['Raio da zona', (s) => fmt(s.range)],
      ];
    case 'aura':
      return [
        ['Raio da aura', (s) => fmt(s.aura)],
        ['Bônus de dano', (s) => `+${pct(s.auraDamage)}`],
        ['Bônus de alcance', (s) => `+${pct(s.auraRange)}`],
        ['Bônus de cadência', (s) => (s.auraSpeed ? `${s.auraSpeed > 0 ? '+' : ''}${pct(s.auraSpeed)}` : '—')],
      ];
    case 'income':
      return [
        ['Créditos por ciclo', (s) => fmt(Math.round(s.income))],
        ['Intervalo', (s) => sec(s.interval)],
        ['Geração por minuto (onda ativa)', (s) => fmt((Math.round(s.income) * 60) / s.interval)],
        ['Reserva ao fim da onda (PFC)', (s) => (s.waveIncome ? `+${fmt(s.waveIncome)}` : '—')],
      ];
    case 'amplifier':
      return [
        ['Dano por golpe (sem ganho)', (s) => fmt(s.damage, 1)],
        ['Intervalo', (s) => sec(s.interval)],
        ['Estágios de ganho (hFE)', (s) => String(s.gain)],
        ['Ganho por estágio', (s) => `+${pct(s.gainStep)}`],
        ['Dano na saturação', (s) => fmt(s.damage * (1 + s.gain * s.gainStep), 1)],
        ['Alcance', (s) => fmt(s.range)],
        ['Alvos na saturação', (s) => String(s.targets + 1)],
      ];
    case 'heat':
      return [
        ['Dano por golpe', (s) => fmt(s.damage, 1)],
        ['Intervalo', (s) => sec(s.interval)],
        ['Aquecimento por golpe', (s) => `+${s.heat}`],
        ['Aquecimento máximo (n)', (s) => String(s.heatMax)],
        ['Dano térmico no máximo (k·n²/s)', (s) => fmt(s.heatCoef * s.heatMax * s.heatMax, 1)],
        ['Alcance', (s) => fmt(s.range)],
        ['Alvos', (s) => String(s.targets)],
      ];
    case 'wave':
      return [
        ['Dano do semiciclo positivo', (s) => fmt(s.damage, 1)],
        ['Semiciclo negativo', (s) => `${fmt(s.damage * 0.5, 1)} + desaceleração ${pct(s.slow)}`],
        ['Período (meio ciclo)', (s) => sec(s.interval)],
        ['Ondas para a ressonância', (s) => String(s.resonance)],
        ['Raio', (s) => fmt(s.range)],
      ];
    case 'rectifier':
      return [
        ['Créditos por 100 de dano', (s) => fmt(s.conversion, 2)],
        ['Raio de conversão e filtro', (s) => fmt(s.aura)],
      ];
    case 'timer':
      return [
        ['Período T', (s) => sec(s.interval)],
        ['Ciclo de trabalho D', (s) => pct(s.duty)],
        ['Interrupção no disparo', (s) => sec(s.stun)],
        ['Cadência no nível alto', (s) => `+${pct(s.auraSpeed)}`],
        ['Raio', (s) => fmt(s.range)],
        ['Temporizadores', (s) => String(s.charges)],
      ];
    case 'chain':
      return [
        ['Dano do arco', (s) => fmt(s.damage, 1)],
        ['Intervalo', (s) => sec(s.interval)],
        ['Saltos', (s) => String(s.chains)],
        ['Mantido por salto', (s) => pct(s.chainDecay)],
        ['Alcance', (s) => fmt(s.range)],
      ];
    case 'probe':
      return [
        ['Dano do pulso', (s) => fmt(s.damage, 1)],
        ['Intervalo', (s) => sec(s.interval)],
        ['Alcance', (s) => fmt(s.range)],
        ['Canais (alvos)', (s) => String(s.targets)],
        ['Leitura: dano extra no alvo', (s) => `+${pct(s.mark)} por ${sec(s.markDur)}`],
      ];
    case 'induction':
      return [
        ['Dano magnético (área)', (s) => fmt(s.damage, 1)],
        ['Raio', (s) => fmt(s.splash)],
        ['Intervalo', (s) => sec(s.interval)],
        ['Calor no máximo (k·n²/s)', (s) => fmt(s.heatCoef * s.heatMax * s.heatMax, 1)],
        ['Bônus por inimigo extra', (s) => `+${pct(s.cluster)} (até +${pct(s.clusterMax)})`],
        ['Alcance', (s) => fmt(s.range)],
      ];
    case 'super':
      return [
        ['Dano/s por feixe (corrente máxima)', (s) => fmt(s.damage, 1)],
        ['Feixes simultâneos', (s) => String(s.targets)],
        ['Constante de tempo da corrente', (s) => sec(s.tau)],
        ['Efeito Meissner', (s) => `raio ${fmt(s.meissner)} · −${pct(s.meissnerSlow)}`],
        ['Alcance', (s) => fmt(s.range)],
      ];
    /* ---------------- 1.2 ---------------- */
    case 'switching':
      return [
        ['Dano por golpe (f mínima)', (s) => fmt(s.damage, 1)],
        ['Dano por golpe (f máxima)', (s) => fmt(s.damage * (1 + s.fsw * s.fswStep), 1)],
        ['Intervalo (f mínima)', (s) => sec(s.interval)],
        ['Intervalo (f máxima)', (s) => sec(s.interval / (1 + s.fsw * s.fswStep * 0.5))],
        ['Estágios de frequência', (s) => String(s.fsw)],
        ['Ganho por estágio', (s) => `+${pct(s.fswStep)}`],
        ['Limite térmico', (s) => fmt(s.thermal, 1)],
        ['Alcance', (s) => fmt(s.range)],
      ];
    case 'hv':
      return [
        ['Dano do disparo', (s) => fmt(s.damage, 1)],
        ['Contra blindados e chefes', (s) => `${fmt(s.damage * (1 + s.armorBonus), 1)} (+${pct(s.armorBonus)})`],
        ['Blindagem ignorada', (s) => fmt(s.armorPierce, 1)],
        ['Raio do disparo', (s) => fmt(s.splash)],
        ['Intervalo', (s) => sec(s.interval)],
        ['Interrupção', (s) => sec(s.stun)],
        ['Alcance', (s) => fmt(s.range)],
      ];
    case 'grid':
      return [
        ['Raio da malha', (s) => fmt(s.aura)],
        ['Bônus de dano (base)', (s) => `+${pct(s.auraDamage)}`],
        ['Bônus por conexão', (s) => `+${pct(s.perLink)}`],
        ['Conexões máximas', (s) => String(s.linkMax)],
        ['Bônus de dano (malha cheia)', (s) => `+${pct(s.auraDamage + s.perLink * s.linkMax)}`],
        ['Bônus de cadência', (s) => `+${pct(s.auraSpeed)}`],
        ['Bônus de alcance', (s) => `+${pct(s.auraRange)}`],
        ['Créditos por ciclo', (s) => `${fmt(Math.round(s.income))} (×2 com fonte/retificador)`],
        ['Intervalo do ciclo', (s) => sec(s.interval)],
      ];
    case 'crystal':
      return [
        ['Dano do pulso', (s) => fmt(s.damage, 1)],
        ['Período T', (s) => sec(s.interval)],
        ['Ciclo de trabalho D', (s) => pct(s.duty)],
        ['Cadência no nível alto', (s) => `+${pct(s.auraSpeed)}`],
        ['Lentidão aplicada', (s) => `${pct(s.slow)} por ${sec(s.slowDur)}`],
        ['Interrupção (PLL)', (s) => sec(s.stun)],
        ['Raio do pulso', (s) => fmt(s.range)],
        ['Raio da aura', (s) => fmt(s.aura)],
      ];
    case 'opamp':
      return [
        ['Dano por golpe (sem ganho)', (s) => fmt(s.damage, 1)],
        ['Intervalo', (s) => sec(s.interval)],
        ['Estágios de ganho', (s) => String(s.gain)],
        ['Ganho por estágio', (s) => `+${pct(s.gainStep)}`],
        ['Dano na saturação (clipping)', (s) => fmt(s.damage * (1 + s.gain * s.gainStep) * (1 + s.satBonus), 1)],
        ['Alvos', (s) => `${s.targets} (${s.targets + 1} saturado)`],
        ['Aura de amplificação', (s) => `+${pct(s.auraDamage)} · raio ${fmt(s.aura)}`],
        ['Alcance', (s) => fmt(s.range)],
      ];
    case 'plasma':
      return [
        ['Dano da descarga', (s) => fmt(s.damage, 1)],
        ['Intervalo', (s) => sec(s.interval)],
        ['Raio da descarga', (s) => fmt(s.splash)],
        ['Saltos', (s) => String(s.chains)],
        ['Mantido por salto', (s) => pct(s.chainDecay)],
        ['Ionização por descarga', (s) => `+${s.ion} (até ${s.ionMax})`],
        ['Dano contínuo no máximo (k·n²/s)', (s) => fmt(s.ionCoef * s.ionMax * s.ionMax, 1)],
        ['Lentidão do gás ionizado', (s) => `${pct(s.slow)} por ${sec(s.slowDur)}`],
        ['Alcance', (s) => fmt(s.range)],
      ];
  }
}

/**
 * §6 — Ficha de atributos. Mostra dano-base, dano após melhorias, cada fonte de modificação,
 * o multiplicador total, o dano final, o DPS real, o intervalo, o alcance e a quantidade de
 * alvos. Todos os números saem de `eng.breakdown(u)`, que usa as mesmas funções do sistema
 * de combate — então o valor exibido nunca pode divergir do valor usado para causar dano.
 * Como o painel re-renderiza a ~10 Hz (e imediatamente após cada comando), a ficha acompanha
 * buffs entrando e saindo em tempo real.
 */
function StatSheet({ eng, u }: { eng: GameEngine; u: UnitInst }) {
  const b = eng.breakdown(u);
  const upgradeDelta = b.leveledDamage - b.baseDamage;
  const modPct = (b.damageMul - 1) * 100;
  return (
    <section className="gd-sheet">
      <h4 className="gd-sheet__h">Atributos em combate</h4>
      <table className="gd-sheet__t">
        <tbody>
          <tr>
            <th>Dano-base</th>
            <td className="mono">{fmt(b.baseDamage, 1)}</td>
          </tr>
          <tr>
            <th>Após melhorias e evolução</th>
            <td className="mono">
              {fmt(b.leveledDamage, 1)} {upgradeDelta > 0.05 ? <em className="gd-sheet__up">(+{fmt(upgradeDelta, 1)})</em> : null}
            </td>
          </tr>
          {eng.damageLayers(u).map((l) => (
            <tr key={l.label}>
              <th>{l.label}</th>
              <td className="mono">{Math.abs(l.mul - 1) > 0.0005 ? `×${fmt(l.mul, 3)} → ${fmt(l.damage, 1)}` : '—'}</td>
            </tr>
          ))}
          <tr className="gd-sheet__sep">
            <th>Modificadores e auras em combate</th>
            <td className="mono">
              ×{fmt(b.damageMul, 3)} {Math.abs(modPct) > 0.5 ? <em className={modPct > 0 ? 'gd-sheet__up' : 'gd-sheet__down'}>({modPct > 0 ? '+' : ''}{Math.round(modPct)}%)</em> : null}
            </td>
          </tr>
          <tr className="gd-sheet__final">
            <th>Dano final</th>
            <td className="mono">{fmt(b.finalDamage, 1)}</td>
          </tr>
          <tr className="gd-sheet__final">
            <th>DPS real</th>
            <td className="mono">{fmt(b.dps, 1)}</td>
          </tr>
          <tr>
            <th>Alcance final</th>
            <td className="mono">{fmt(eng.rangeOf(u))}</td>
          </tr>
          {u.stats.splash > 0 && (
            <tr>
              <th>Raio de efeito</th>
              <td className="mono">{fmt(u.stats.splash)}</td>
            </tr>
          )}
          {(u.stats.stun > 0 || u.stats.slowDur > 0) && (
            <tr>
              <th>Duração de controle</th>
              <td className="mono">{fmt(u.stats.stun || u.stats.slowDur, 2)} s</td>
            </tr>
          )}
          <tr>
            <th>Ataques por segundo</th>
            <td className="mono">{b.finalInterval > 0 && Number.isFinite(b.finalInterval) ? fmt(1 / b.finalInterval, 2) : '—'}</td>
          </tr>
          <tr>
            <th>Intervalo de ataque</th>
            <td className="mono">
              {fmt(b.finalInterval, 2)} s
              {Math.abs(b.speedMul - 1) > 0.005 ? <em className="gd-sheet__note"> (base {fmt(b.leveledInterval, 2)} s · cadência ×{fmt(b.speedMul, 2)})</em> : null}
            </td>
          </tr>
          <tr>
            <th>Alcance</th>
            <td className="mono">
              {fmt(b.finalRange)}
              {Math.abs(b.finalRange - b.leveledRange) > 0.5 ? <em className="gd-sheet__note"> (base {fmt(b.leveledRange)})</em> : null}
            </td>
          </tr>
          <tr>
            <th>Quantidade de alvos</th>
            <td className="mono">{b.targets}</td>
          </tr>
        </tbody>
      </table>

      <h4 className="gd-sheet__h">Fontes dos modificadores</h4>
      {b.sources.length === 0 ? (
        <p className="gd-muted">Nenhum efeito ativo: o dano final é igual ao dano após melhorias.</p>
      ) : (
        <>
          <EffectRow sources={b.sources} max={14} />
          <ul className="gd-sheet__src">
            {b.sources.map((s, i) => (
              <li key={`${s.code}-${i}`}>
                <b>{s.code}</b> {s.label}: <span className="mono">{s.value}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

const PRIORITIES: { id: TargetPriority; label: string }[] = [
  { id: 'primeiro', label: 'Primeiro' },
  { id: 'ultimo', label: 'Último' },
  { id: 'resistente', label: 'Mais resistente' },
  { id: 'objetivo', label: 'Perto do núcleo' },
];

function Live({ eng, u }: { eng: GameEngine; u: UnitInst }) {
  const t = eng.time;
  const items: React.ReactNode[] = [];
  if (u.def.behavior === 'beam') {
    items.push(
      <div key="i" className="gd-live">
        <span>Corrente I/Imax</span>
        <Meter value={u.ramp} tone="violet" />
        <span className="mono">{pct(u.ramp)}</span>
      </div>,
      <div key="e" className="gd-live">
        <span>Energia (∝ I²)</span>
        <Meter value={u.ramp * u.ramp} tone="amber" />
        <span className="mono">{pct(u.ramp * u.ramp)}</span>
      </div>,
    );
  }
  if (u.def.behavior === 'capacitor') {
    items.push(
      <div key="v" className="gd-live">
        <span>Tensão v/V</span>
        <Meter value={u.stored >= u.stats.charges ? 1 : u.ramp} tone="amber" />
        <span className="mono">{pct(u.stored >= u.stats.charges ? 1 : u.ramp)}</span>
      </div>,
      <div key="c" className="gd-live">
        <span>Cargas prontas</span>
        <span className="mono">
          {u.stored}/{u.stats.charges}
        </span>
      </div>,
    );
  }
  if (u.def.behavior === 'zone') {
    const r = eng.rangeOf(u);
    const inside = eng.enemies.filter((e) => (e.x - u.x) ** 2 + (e.y - u.y) ** 2 <= r * r);
    const tmax = inside.reduce((m, e) => Math.max(m, e.rlTime), 0);
    items.push(
      <div key="z" className="gd-live">
        <span>Inimigos na zona</span>
        <span className="mono">{inside.length}</span>
      </div>,
      <div key="zt" className="gd-live">
        <span>Maior permanência t/τ</span>
        <Meter value={1 - Math.exp(-tmax / u.stats.tau)} tone="accent" />
        <span className="mono">{fmt(tmax / u.stats.tau, 1)}τ</span>
      </div>,
    );
  }
  if (u.def.behavior === 'amplifier') {
    items.push(
      <div key="g" className="gd-live">
        <span>Ganho {eng.saturated(u) ? '(saturado)' : ''}</span>
        <Meter value={u.stats.gain ? u.stacks / u.stats.gain : 0} tone="accent" />
        <span className="mono">
          {u.stacks}/{u.stats.gain}
        </span>
      </div>,
    );
  }
  if (u.def.behavior === 'super') {
    items.push(
      <div key="s" className="gd-live">
        <span>Corrente persistente</span>
        <Meter value={u.ramp} tone="accent" />
        <span className="mono">{pct(u.ramp)}</span>
      </div>,
      <div key="q" className="gd-live">
        <span>Energia do quench (½LI²)</span>
        <span className="mono">{fmt(u.stats.burst * u.stats.damage * u.ramp * u.ramp * eng.dmgMul(u))}</span>
      </div>,
    );
  }
  if (u.def.behavior === 'timer') {
    items.push(
      <div key="t" className="gd-live">
        <span>Saída {u.high ? 'em nível ALTO' : 'em nível baixo'}</span>
        <Meter value={u.timerT / u.stats.interval} tone={u.high ? 'green' : 'violet'} />
        <span className="mono">{sec(Math.max(0, u.stats.interval - u.timerT))}</span>
      </div>,
    );
  }
  if (u.def.behavior === 'rectifier') {
    items.push(
      <div key="r" className="gd-live">
        <span>Unidades convertidas</span>
        <span className="mono">{eng.units.filter((o) => o.buff.rect === u.uid).length}</span>
      </div>,
    );
  }
  if (u.def.behavior === 'income') {
    items.push(
      <div key="g" className="gd-live">
        <span>Próximo ciclo</span>
        <Meter value={u.incomeT / u.stats.interval} tone="green" />
        <span className="mono">{eng.phase === 'wave' ? sec(Math.max(0, u.stats.interval - u.incomeT)) : 'em pausa'}</span>
      </div>,
    );
  }
  const status: string[] = [];
  if (t < u.stunUntil) status.push(`Desativada por ${fmt(u.stunUntil - t, 1)} s`);
  if (u.buff.noise > 0) status.push(`Ruído: cadência −${pct(u.buff.noise)}`);
  const ov = eng.overloadState(u);
  if (ov === 'boost') status.push('Sobrecarga controlada: +40% de dano');
  if (ov === 'cool') status.push('Resfriamento: −20% de cadência');
  if (t < u.overheatUntil) status.push(`Superaquecida (Curto Franco): −40% de cadência por ${fmt(u.overheatUntil - t, 1)} s`);
  if (u.buff.emi > 0) status.push(`EMI irradiada: alcance −${pct(u.buff.emi)}`);
  if (u.buff.brownout > 0) status.push(`Subtensão (Apagão): dano −${pct(u.buff.brownout)}`);
  for (const m of u.buff.mods) status.push(`Modificador — ${MODIFIERS[m].name}`);
  if (eng.time < eng.incomeHaltUntil && (u.def.behavior === 'income' || u.def.behavior === 'rectifier')) status.push('Rejeição de carga: geração parada');
  const syn = u.links
    .map((uid) => eng.unit(uid))
    .filter(Boolean)
    .map((s) => s!.def.short);
  const buffs: string[] = [];
  if (u.buff.protected) buffs.push('Protegida por diodo');
  if (u.buff.dmg > 0.001) buffs.push(`Dano +${pct(u.buff.dmg)}`);
  if (u.buff.speed > 0.001) buffs.push(`Cadência +${pct(u.buff.speed)}`);
  if (u.buff.range > 0.001) buffs.push(`Alcance +${pct(u.buff.range)}`);
  if (u.buff.powered) buffs.push('Alimentada: recarga 10% mais rápida');
  if (u.buff.filtered) buffs.push('Filtrada pelo retificador: ruído pela metade');
  if (u.buff.timer > 0) buffs.push(`CI 555 em nível alto: cadência +${pct(u.buff.timer)}`);
  for (const sid of u.buff.syn) buffs.push(`${SYNERGY_BY_ID[sid].name}: ${SYNERGY_BY_ID[sid].effect}`);

  return (
    <div className="gd-livebox">
      {items}
      <div className="gd-live">
        <span>{u.def.behavior === 'income' || u.def.behavior === 'rectifier' ? 'Créditos gerados' : 'Dano causado'}</span>
        <span className="mono">{fmt(u.def.behavior === 'income' || u.def.behavior === 'rectifier' ? u.earned : u.dealt)}</span>
      </div>
      {u.def.behavior !== 'income' && u.def.behavior !== 'aura' && u.def.behavior !== 'rectifier' && (
        <div className="gd-live">
          <span>Eliminações</span>
          <span className="mono">{u.kills}</span>
        </div>
      )}
      {(syn.length > 0 || buffs.length > 0) && (
        <div className="gd-syn">
          <strong>Sinergias ativas</strong>
          {syn.length > 0 && <span>Recebe de: {[...new Set(syn)].join(', ')}</span>}
          {buffs.map((b) => (
            <span key={b}>• {b}</span>
          ))}
        </div>
      )}
      {status.map((s) => (
        <div key={s} className="gd-status">
          {s}
        </div>
      ))}
    </div>
  );
}

export function TechInfo({ id }: { id: UnitInst['def']['id'] }) {
  const def = UNITS[id];
  return (
    <div className="gd-tech">
      <p>
        <strong>Definição.</strong> {def.tech.definition}
      </p>
      <p>
        <strong>Princípio de funcionamento.</strong> {def.tech.principle}
      </p>
      {def.tech.formula && <Formula tex={def.tech.formula.tex} label={def.tech.formula.label} compact />}
      <strong>Características elétricas</strong>
      <ul>
        {def.tech.characteristics.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <strong>Aplicações práticas</strong>
      <ul>
        {def.tech.applications.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <p>
        <strong>Relação com a mecânica.</strong> {def.tech.mechanic}
      </p>
      <p className="gd-physics">{def.tech.physicsNote}</p>
    </div>
  );
}

export function UnitPanel({ eng, u, onClose }: { eng: GameEngine; u: UnitInst; onClose: () => void }) {
  const [tech, setTech] = useState(false);
  const def = u.def;
  const rows = statRows(u.entry);
  const cost = upgradeCost(u.entry, u.level);
  const branchStep = needsBranch(def, u.level);
  const next = cost !== null && !branchStep ? eng.statsFor(u.entry, u.level + 1, u.branch) : null;
  const nextLv = levelsFor(u.entry)[u.level];
  const trait = u.entry.trait ? TRAITS[u.entry.trait] : null;
  const canPay = cost !== null && eng.credits >= cost;
  const attacks = !['aura', 'income', 'zone', 'rectifier', 'timer', 'wave'].includes(def.behavior);
  const abilityBlock = eng.abilityBlock(u);
  const exclusive = u.level >= def.levels.length;

  return (
    <div className="gd-unitpanel">
      <div className="gd-unitpanel__scroll" key={u.uid}>
      <div className="gd-unitpanel__head">
        <UnitIcon id={def.id} tier={u.entry.tier} level={u.level} size={52} />
        <div>
          <strong>{def.tiers[u.entry.tier].name}</strong>
          <ClassTags id={def.id} />
          <span className="gd-muted">
            <span style={{ color: RARITIES[def.rarity].color }}>{RARITIES[def.rarity].name}</span> · Nível {u.level}/{maxLevel(u.entry)}
            {u.branch >= 0 && def.branches ? ` · ${def.branches[u.branch].name}` : ''}
          </span>
        </div>
        <button type="button" className="gd-x" onClick={onClose} title="Fechar (Esc)">
          <X size={16} />
        </button>
      </div>
      <DamageTypeTag id={def.id} />
      <p className="gd-role">{def.role}</p>
      {trait && (
        <p className="gd-traitline" style={{ borderColor: trait.color }}>
          <strong style={{ color: trait.color }}>{trait.name}:</strong> {trait.desc} {trait.limitation}
        </p>
      )}

      {/* §6: ficha de atributos — os valores vêm de eng.breakdown(), a mesma fonte do combate */}
      <StatSheet eng={eng} u={u} />

      <table className="gd-stats">
        <tbody>
          {rows.map(([label, f]) => {
            const cur = f(u.stats);
            const nv = next ? f(next) : null;
            return (
              <tr key={label}>
                <th>{label}</th>
                <td className="mono">{cur}</td>
                <td className="mono gd-next">{nv && nv !== cur ? `→ ${nv}` : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {def.ability && (
        <div className="gd-ability">
          <div>
            <strong>
              <Sparkles size={14} /> {def.ability.name}
            </strong>
            <span>{def.ability.desc}</span>
          </div>
          {u.stats.ability ? (
            <div className="gd-ability__act">
              <Button
                variant={abilityBlock ? 'default' : 'primary'}
                size="sm"
                disabled={!!abilityBlock}
                onClick={() => eng.useAbility(u.uid)}
                title="Usar habilidade (Q)"
              >
                {abilityBlock ?? 'Usar (Q)'}
              </Button>
              <Meter value={1 - u.abilityCd / def.ability.cooldown} tone="amber" />
              {eng.time < u.abilityUntil && <span className="gd-note">Ativa: {fmt(u.abilityUntil - eng.time, 1)} s</span>}
              <span className="gd-muted">Recarga total: {def.ability.cooldown} s</span>
            </div>
          ) : (
            <span className="gd-muted">Libera no nível {levelsFor(u.entry).findIndex((l) => l.patch.ability) + 1}</span>
          )}
        </div>
      )}

      {attacks && (
        <div className="gd-prio">
          <span className="gd-sub">Prioridade de alvo (T)</span>
          <Segmented<TargetPriority> value={u.priority} onChange={(p) => eng.setPriority(u.uid, p)} options={PRIORITIES} ariaLabel="Prioridade de alvo" />
          {def.behavior === 'beam' && <span className="gd-note">O indutor mantém o alvo atual até perdê-lo (trocar de alvo interrompe a corrente).</span>}
        </div>
      )}

      <Live eng={eng} u={u} />

      <p className="gd-special">
        <strong>Habilidade especial.</strong> {def.special}
      </p>

      <div className="gd-unitpanel__foot">
        <Button variant="danger" size="sm" icon={<Coins />} onClick={() => eng.sell(u.uid)} title="Vende e devolve 60% do investido">
          Vender (+{eng.sellValue(u)})
        </Button>
        <Button variant="ghost" size="sm" icon={<BookOpen />} onClick={() => setTech((v) => !v)}>
          Ficha técnica {tech ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </Button>
      </div>
      {tech && <TechInfo id={def.id} />}
      </div>

      {/* melhoria em área própria, de altura fixa: o botão não muda de lugar com o tamanho do texto */}
      <div className="gd-dock">
        {cost !== null && nextLv ? (
          <>
            <div className="gd-upgrade__title" title={nextLv.title}>
              <ArrowUpCircle size={15} />
              <span>
                Nível {u.level + 1}: {nextLv.title}
              </span>
              {exclusive && (
                <span className="gd-excl" title={`Exclusiva de ${def.tiers[u.entry.tier].name}`}>
                  Exclusiva
                </span>
              )}
            </div>
            <div className="gd-dock__why" key={`${u.uid}-${u.level}`}>
              <p>{nextLv.why}</p>
              {branchStep &&
                def.branches?.map((b) => (
                  <p key={b.id}>
                    <strong>{b.name}:</strong> {b.desc} <em>{b.why}</em>
                  </p>
                ))}
            </div>
            <div className="gd-dock__act">
              {branchStep && def.branches ? (
                def.branches.map((b, i) => (
                  <Button key={b.id} variant="primary" disabled={!canPay} onClick={() => eng.upgrade(u.uid, i)} title={`${b.name} · ${cost} créditos`}>
                    {b.name} · {cost}
                  </Button>
                ))
              ) : (
                <Button variant="primary" icon={<ArrowUpCircle />} disabled={!canPay} onClick={() => eng.upgrade(u.uid)} title="Melhorar (U)">
                  Melhorar · {cost} {canPay ? '' : `(faltam ${fmt(cost - eng.credits)})`}
                </Button>
              )}
            </div>
          </>
        ) : (
          <div className="gd-maxed">Nível máximo alcançado.</div>
        )}
      </div>
    </div>
  );
}
