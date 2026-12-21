import { useState } from 'react';
import { ArrowRightToLine, Flame, Magnet, ToggleRight, Zap } from 'lucide-react';
import { DAMAGE_TYPES } from '../data/damageTypes';
import { damageTypesOf, UNITS } from '../data/units';
import type { DamageType, UnitId } from '../types';

export const DAMAGE_ICONS = { Magnet, ToggleRight, Zap, ArrowRightToLine, Flame };

/**
 * 1.4.1 — “TIPO DE DANO” da ficha técnica. Clicar no selo abre a explicação logo abaixo
 * (no fluxo da página, então nunca é cortada nem cobre botões).
 */
export function DamageTypeTag({ id }: { id: UnitId }) {
  const types = damageTypesOf(UNITS[id]);
  const [open, setOpen] = useState<DamageType | null>(null);
  const info = open && types.includes(open) ? DAMAGE_TYPES[open] : null;
  return (
    <div className="gd-dmgtype">
      <div className="gd-dmgtype__row">
        <span className="gd-dmgtype__label">Tipo de dano</span>
        {types.length === 0 && <span className="gd-muted">Sem dano direto</span>}
        {types.map((t) => {
          const d = DAMAGE_TYPES[t];
          const Icon = DAMAGE_ICONS[d.icon];
          return (
            <button
              key={t}
              type="button"
              className="gd-dmgtag"
              style={{ ['--dmg' as string]: d.color }}
              aria-expanded={open === t}
              onClick={() => setOpen(open === t ? null : t)}
            >
              <Icon size={14} aria-hidden="true" />
              {d.name}
            </button>
          );
        })}
      </div>
      {info && (
        <div className="gd-dmgtype__info" style={{ ['--dmg' as string]: info.color }} role="note">
          <strong>Dano {info.name.toLowerCase()}</strong>
          <span>{info.summary}</span>
          <span className="gd-muted">{info.inGame}</span>
        </div>
      )}
    </div>
  );
}
