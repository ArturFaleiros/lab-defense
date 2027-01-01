import { Battery, Gauge, Heart, Radar, Sparkles, Zap, Footprints } from 'lucide-react';
import type { BonusKey } from '../data/bonus';
import { POWERUP_BY_ID, powerUpText } from '../data/powerups';
import { RARITIES } from '../data/units';

const ICON: Partial<Record<BonusKey, typeof Zap>> = { damage: Zap, cadence: Gauge, range: Radar, life: Heart, speed: Footprints, abilityDmg: Battery, effect: Sparkles };
const ATTR: Partial<Record<BonusKey, string>> = { damage: 'Dano', cadence: 'Velocidade de ataque', range: 'Alcance', life: 'Vida', speed: 'Velocidade', abilityDmg: 'Dano de habilidade', effect: 'Eficácia de habilidades' };

/** Escolha obrigatória de um power-up (a simulação fica parada até a escolha). */
export function PowerUpOverlay({ offer, chosen, onPick }: { offer: string[]; chosen: readonly string[]; onPick: (i: number) => void }) {
  return (
    <div className="gd-pu" role="dialog" aria-modal="true" aria-label="Escolha um power-up">
      <h2>Escolha um power-up</h2>
      <p className="gd-muted">Vale só para esta partida. Bônus repetidos se somam.</p>
      <div className="gd-pu__cards">
        {offer.map((id, i) => {
          const p = POWERUP_BY_ID[id];
          const rarity = RARITIES[p.rarity];
          const color = p.rarity === 'mitico' ? '#ff4d4d' : p.rarity === 'secreto' ? '#39fff0' : rarity.color;
          const Icon = ICON[p.stat] ?? Zap;
          const stacks = chosen.filter((c) => POWERUP_BY_ID[c].stat === p.stat).length;
          return (
            <button key={`${id}-${i}`} type="button" className="gd-pu__card" style={{ '--rar': color } as React.CSSProperties} onClick={() => onPick(i)}>
              <Icon size={30} aria-hidden />
              <strong>{p.name}</strong>
              <span className="gd-pu__rar">{rarity.name}</span>
              <span>{powerUpText(p)}</span>
              <span className="gd-muted">
                Atributo: {ATTR[p.stat]} · até o fim da partida · acumula{stacks ? ` (você já tem ${stacks})` : ''}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
