import { describe, expect, it } from 'vitest';
import { isOffensive } from './moderation';

describe('moderação de nicks', () => {
  it('bloqueia termos proibidos e tentativas de contorno', () => {
    for (const nick of [
      'puta', 'PUTA', 'Pútá', 'p.u.t.a', 'p u t a', 'pu_ta', 'puuuuta', 'puta123', 'SuperPuta', 'xX_merda_Xx', 'c4r4lh0', 'M3rd4', 'porrrra',
      'Hitler88', 'n4zista', 'nigger', 'vou te matar', 'se_mata', 'maconheiro_maconha', 'cocaína', 'pedófilo', 'Estuprador', 'fdp', 'xvideos', 'viado',
    ])
      expect(isOffensive(nick), nick).toBe(true);
  });

  it('não bloqueia nomes legítimos parecidos', () => {
    for (const nick of [
      'Artur Faleiros', 'Artur_01', 'computador', 'Enviado', 'deputado', 'Sexta-feira', 'Paulo', 'Rolando', 'Cuca', 'Vasco', 'Niger', 'kkkkk',
      'Sapato', 'Matheus', 'Engenheiro_42', 'Capacitor', 'Resistor10k', 'Analista', 'Pintor', 'Bostonzinho', 'Curto Circuito', 'dono', 'Rosemata',
      'Essex', 'Scunthorpe', 'Grape', 'Heroína',
    ])
      expect(isOffensive(nick), nick).toBe(false);
  });
});
