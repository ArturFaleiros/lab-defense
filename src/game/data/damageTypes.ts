import type { DamageType } from '../types';

/**
 * 1.4.1 — fonte ÚNICA dos tipos de dano: ficha das unidades, base técnica, modificador de
 * resistência e interface consultam esta tabela. São os mesmos identificadores que o combate
 * usa em `GameEngine.hit` e em `EnemyDef.resist`.
 */
export interface DamageTypeDef {
  id: DamageType;
  name: string;
  /** nome do ícone lucide usado pela interface */
  icon: 'Magnet' | 'ToggleRight' | 'Zap' | 'ArrowRightToLine' | 'Flame';
  color: string;
  /** resumo de uma linha */
  summary: string;
  /** explicação técnica */
  tech: string;
  /** como aparece no jogo */
  inGame: string;
}

export const DAMAGE_TYPES: Record<DamageType, DamageTypeDef> = {
  magnetico: {
    id: 'magnetico',
    name: 'Magnético',
    icon: 'Magnet',
    color: '#5aa9ff',
    summary: 'Energia transferida por campo magnético e indução, sem contato elétrico.',
    tech: 'Um fluxo magnético variável induz tensão e corrente no alvo (lei de Faraday). Não exige circuito fechado entre a fonte e o alvo, mas perde eficácia quando o núcleo satura.',
    inGame: 'É o único tipo que atinge inimigos com o circuito aberto. Inimigos saturáveis passam a recebê-lo cada vez menos.',
  },
  comutacao: {
    id: 'comutacao',
    name: 'Comutação',
    icon: 'ToggleRight',
    color: '#ffb347',
    summary: 'Golpes gerados pelo chaveamento de contatos ou de semicondutores.',
    tech: 'Ligar e desligar um circuito muda corrente e tensão de forma abrupta (di/dt e dv/dt altos), o que estressa o que estiver no caminho.',
    inGame: 'Base de relés, transistores e temporizadores. Junções em polarização reversa bloqueiam boa parte dele.',
  },
  descarga: {
    id: 'descarga',
    name: 'Descarga',
    icon: 'Zap',
    color: '#c99bff',
    summary: 'Energia acumulada liberada de uma vez, como arco ou faísca.',
    tech: 'Carga armazenada (E = ½CV²) ou alta tensão ioniza o meio e conduz por um canal de baixa impedância.',
    inGame: 'Capacitores, Tesla e plasma. Alvos ionizados conduzem melhor e recebem mais deste tipo.',
  },
  grampeamento: {
    id: 'grampeamento',
    name: 'Grampeamento',
    icon: 'ArrowRightToLine',
    color: '#6ff0b0',
    summary: 'Limita o excesso de tensão, desviando a energia do surto.',
    tech: 'Acima de um limiar o diodo conduz e mantém a tensão grampeada, dando à energia um caminho controlado.',
    inGame: 'Dobra o dano em surtos, remove a proteção da Sobretensão e força junções reversas a conduzir.',
  },
  termico: {
    id: 'termico',
    name: 'Térmico',
    icon: 'Flame',
    color: '#ff7a59',
    summary: 'Calor e elevação de temperatura.',
    tech: 'A potência dissipada (P = I²R, correntes parasitas) vira calor; a temperatura sobe enquanto a geração supera a dissipação.',
    inGame: 'Dano contínuo que acumula por estágios e ignora a blindagem. Impede a regeneração da Fuga de Corrente.',
  },
};

export const DAMAGE_TYPE_ORDER: DamageType[] = ['magnetico', 'comutacao', 'descarga', 'grampeamento', 'termico'];
