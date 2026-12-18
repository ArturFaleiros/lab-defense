import { useEffect, useRef, useState } from 'react';
import { MODIFIERS, type ModifierId } from '../data/difficulty';
import type { Difficulty } from '../types';
import { DIFFICULTIES } from '../data/difficulty';
import { Button } from '../../components/ui';

/**
 * §11.1 — Apresentação dos modificadores, antes do início do Difícil e do Impossível.
 *
 * Os modificadores entram em cascata curta (todos visíveis em menos de meio segundo) e a tela
 * segue sozinha depois de alguns segundos; Esc, Enter, Espaço ou o botão pulam na hora. A
 * identificação continua fixa na `ModBar` do HUD durante a partida.
 */

/** Tempo em tela (ms): base + leitura por modificador; e a duração da saída. */
const HOLD_BASE = 2200;
const HOLD_PER = 450;
const OUT = 240;

export interface ModifierIntroProps {
  modifiers: ModifierId[];
  difficulty: Difficulty;
  onDone: () => void;
}

export function ModifierIntro({ modifiers, difficulty, onDone }: ModifierIntroProps) {
  const [shown, setShown] = useState(false);
  const [flying, setFlying] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const hold = HOLD_BASE + modifiers.length * HOLD_PER;
    timers.current.push(window.setTimeout(() => setShown(true), 20));
    timers.current.push(window.setTimeout(() => setFlying(true), hold));
    timers.current.push(window.setTimeout(() => onDone(), hold + OUT));
    return () => {
      for (const t of timers.current) window.clearTimeout(t);
      timers.current = [];
    };
  }, [modifiers, onDone]);

  // Esc / Enter / clique pulam a apresentação
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onDone();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  const d = DIFFICULTIES[difficulty];

  return (
    <div className={`gd-mintro${flying ? ' is-flying' : ''}`} role="dialog" aria-modal="true" aria-label="Modificadores desta partida">
      <div className="gd-mintro__head">
        <span className="gd-diffbadge" style={{ ['--diff' as string]: d.color }}>
          {d.name}
        </span>
        <strong>
          {modifiers.length} modificador{modifiers.length === 1 ? '' : 'es'} nesta partida
        </strong>
        <span className="gd-muted">
          Vida dos inimigos ×{d.hp.toFixed(2).replace('.', ',')} · velocidade ×{d.speed.toFixed(2).replace('.', ',')}
          {difficulty === 'impossivel' ? ' · resistência progressiva a controle e dano' : ''}
        </span>
      </div>

      <ul className="gd-mintro__list">
        {modifiers.map((id, i) => {
          const m = MODIFIERS[id];
          return (
            <li
              key={id}
              className={`gd-mintro__item${shown ? ' is-in' : ''}`}
              style={{ ['--mod' as string]: m.color, ['--i' as string]: String(i) }}
            >
              <span className="gd-mintro__code" aria-hidden="true">
                {m.code}
              </span>
              <span className="gd-mintro__body">
                <strong>{m.name}</strong>
                <span>{m.desc}</span>
                <em className="mono">{m.math}</em>
                <span className="gd-mintro__counter">Contrajogo: {m.counter}</span>
              </span>
            </li>
          );
        })}
      </ul>

      <div className="gd-mintro__foot">
        <Button variant="primary" onClick={onDone}>
          Começar
        </Button>
        <span className="gd-muted">Os indicadores ficam fixos no canto superior durante a partida (Esc pula).</span>
      </div>
    </div>
  );
}
