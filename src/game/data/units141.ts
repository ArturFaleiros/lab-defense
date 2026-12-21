import { stats, type UnitDef } from './unitTypes';

/** Patch 1.4.1 — Osciloscópio Digital (leitura de sinais) e Forno de Indução. */

const OSCILO: UnitDef = {
  id: 'oscilo',
  name: 'Osciloscópio Digital',
  short: 'Osciloscópio',
  classes: ['Support', 'Hybrid'],
  rarity: 'epico',
  role: 'Lê o sinal de cada alvo: o inimigo medido fica exposto e recebe mais dano de toda a equipe.',
  damageType: 'comutacao',
  behavior: 'probe',
  cost: 520,
  limit: 3,
  color: '#38f9a2',
  base: stats({ damage: 60, interval: 0.9, range: 165, targets: 1, mark: 0.15, markDur: 2.5 }),
  levels: [
    { cost: 260, title: 'Ponta de prova ×10', why: 'A ponta ×10 aumenta a impedância de entrada e reduz a carga sobre o circuito medido, preservando o sinal.', patch: { range: 185, damage: 85 } },
    { cost: 380, title: 'Segundo canal', why: 'Com dois canais é possível observar e comparar dois pontos do circuito ao mesmo tempo.', patch: { targets: 2 } },
    { cost: 520, title: 'Disparo (trigger) por borda', why: 'O trigger estabiliza a forma de onda na tela e permite capturar eventos repetitivos sem perder nenhum.', patch: { interval: 0.75, markDur: 3.5 } },
    { cost: 700, title: 'Amostragem em tempo real', why: 'Taxa de amostragem alta (acima do dobro da maior frequência, por Nyquist) revela detalhes rápidos do sinal.', patch: { damage: 130, mark: 0.2 } },
  ],
  tiers: [
    { name: 'Osciloscópio Digital', ec: 0, summary: 'Forma base.', why: '', apply: () => {} },
    {
      name: 'Osciloscópio de Fósforo Digital',
      ec: 260,
      summary: 'Dano +40% e leitura +5 pontos.',
      why: 'O fósforo digital acumula aquisições e destaca eventos raros pela intensidade.',
      damageBonus: 1.4,
      apply: (s) => {
        s.mark += 0.05;
      },
    },
    {
      name: 'Analisador de Domínio Misto',
      ec: 520,
      summary: 'Dano +80%, +1 canal e leitura +1 s.',
      why: 'Combina canais analógicos, digitais e análise de espectro em uma única base de tempo.',
      damageBonus: 1.8,
      apply: (s) => {
        s.targets += 1;
        s.markDur += 1;
      },
    },
  ],
  special:
    'Leitura de sinal: cada pulso marca o alvo por alguns segundos; alvos marcados recebem mais dano de TODAS as unidades (e do próprio calor/ionização). A marca não acumula: renova.',
  tech: {
    definition: 'Instrumento que mostra a tensão de um sinal em função do tempo, permitindo medir amplitude, período, frequência e distorções.',
    principle: 'O sinal é atenuado, amostrado por um conversor A/D a taxa fs e desenhado com a base de tempo sincronizada pelo trigger.',
    characteristics: ['Largura de banda', 'Taxa de amostragem', 'Número de canais', 'Trigger'],
    applications: ['Diagnóstico de placas', 'Análise de fontes chaveadas', 'Verificação de sinais digitais'],
    mechanic: 'Medir a falha a deixa identificada: a equipe inteira acerta o ponto certo e causa mais dano.',
    physicsNote: 'Real: medição, trigger, amostragem e teorema de Nyquist. Lúdico: o pulso causar dano e a leitura aumentar o dano das outras unidades.',
    formula: { tex: 'f_s > 2 f_{max}', label: 'Critério de Nyquist' },
  },
  unlockText: 'Conclua a fase 5-1.',
};

const FORNO: UnitDef = {
  id: 'forno',
  name: 'Forno de Indução',
  short: 'Forno de Indução',
  classes: ['DPS', 'Control'],
  rarity: 'lendario',
  role: 'Induz correntes parasitas em um grupo: quanto mais metal junto, mais forte o aquecimento.',
  damageType: 'magnetico',
  secondaryType: 'termico',
  behavior: 'induction',
  cost: 680,
  limit: 2,
  color: '#ff8a3d',
  base: stats({ damage: 70, interval: 1.6, range: 130, splash: 55, heat: 1, heatMax: 5, heatCoef: 2.4, cluster: 0.08, clusterMax: 0.4 }),
  levels: [
    { cost: 340, title: 'Bobina de cobre refrigerada', why: 'O tubo de cobre conduz água por dentro e permite correntes maiores sem superaquecer a própria bobina.', patch: { damage: 100 } },
    { cost: 480, title: 'Frequência média', why: 'A profundidade de penetração diminui com a frequência (efeito pelicular): a escolha define onde o calor é gerado.', patch: { splash: 70, heatMax: 7 } },
    { cost: 650, title: 'Concentrador de fluxo', why: 'Materiais magnéticos direcionam o fluxo para a peça e aumentam o acoplamento.', patch: { cluster: 0.1, clusterMax: 0.6, range: 145 } },
    { cost: 900, title: 'Inversor ressonante', why: 'Um inversor em ressonância com a bobina transfere potência com menos perdas de comutação.', patch: { damage: 150, interval: 1.35, heatCoef: 3.6 } },
  ],
  tiers: [
    { name: 'Forno de Indução', ec: 0, summary: 'Forma base.', why: '', apply: () => {} },
    {
      name: 'Forno de Indução a Vácuo',
      ec: 380,
      summary: 'Dano +35% e calor +25%.',
      why: 'Fundir sob vácuo evita oxidação e reduz perdas para o ambiente.',
      damageBonus: 1.35,
      apply: (s) => {
        s.heatCoef *= 1.25;
      },
    },
    {
      name: 'Levitação Eletromagnética',
      ec: 650,
      summary: 'Dano +65%, área +15 e calor +50%.',
      why: 'As correntes induzidas geram força que sustenta e aquece o metal sem contato com cadinho.',
      damageBonus: 1.65,
      apply: (s) => {
        s.heatCoef *= 1.5;
        s.splash += 15;
      },
    },
  ],
  special:
    'Correntes parasitas: golpe magnético em área que também aquece (dano térmico contínuo). +8% de dano por inimigo extra na área (até +40%) e um estágio de calor a mais em alvos blindados.',
  tech: {
    definition: 'Equipamento que aquece metais por indução: um campo magnético alternado gera correntes na própria peça.',
    principle: 'Pela lei de Faraday, o fluxo variável induz correntes parasitas (de Foucault); elas dissipam P = I²R no interior do metal, além das perdas por histerese.',
    characteristics: ['Frequência de operação', 'Profundidade de penetração', 'Acoplamento bobina-carga'],
    applications: ['Fundição de metais', 'Têmpera superficial', 'Cooktops de indução'],
    mechanic: 'Grupos de inimigos acoplam mais energia; a blindagem metálica vira alvo de aquecimento.',
    physicsNote: 'Real: indução, correntes de Foucault, efeito pelicular e aquecimento Joule. Lúdico: atingir “falhas” e somar bônus por grupo.',
    formula: { tex: '\\delta = \\sqrt{\\dfrac{\\rho}{\\pi f \\mu}}', label: 'Profundidade de penetração' },
  },
  unlockText: 'Conclua a fase 5-3.',
};

export const UNITS_141 = { oscilo: OSCILO, forno: FORNO };
