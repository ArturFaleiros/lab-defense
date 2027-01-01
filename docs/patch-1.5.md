# Patch 1.5 — Reverse Defense, Ancestralidade e Progressão

## Ordem de cálculo dos atributos (`src/game/data/bonus.ts`)
base → melhorias da partida → evolução → característica → ancestralidade geral → ancestralidade
específica → power-ups → dificuldade/modo (auras e modificadores, em combate).
Dentro de uma fonte os percentuais somam; entre fontes multiplicam. Ex.: 100 × 1,12 × 1,08 × 1,15 = 139,10.
Cadência: `intervalo final = intervalo / (1 + bônus)`. Tetos dos power-ups: cadência +150%, alcance e raio +80%,
velocidade +100%; alcance final limitado a 420.

## Power-ups (`data/powerups.ts`)
Uma escolha a cada 3 ondas concluídas, em campanha, chefes, desafios, infinito e Reverse Defense
(o Laboratório Especial não tem). Três cartas diferentes, cada uma com um sorteio ponderado pela raridade
(41/25/17/10/4/2/1). Cartas de vida e velocidade só aparecem no Reverse Defense.

## Ancestralidade e colheita (`data/ancestry.ts`)
95 nós. Pontos: campanha no Difícil 1 e no Impossível 3 (categorias sorteadas), em toda vitória verificada;
desafios técnicos 1/2/4 da própria categoria. Crédito e compra são feitos pelo servidor; cada partida
credita uma única vez.

Nós que o patch não descrevia (como C01, D01, GR01, T01) receberam nomes escolhidos na implementação.
Pré-requisitos não declarados encadeiam o nó anterior do galho; o galho III exige o 2º nó dos outros dois.

## Desafios técnicos (`T-<tipo>`)
Só unidades do tipo, sem classe Economia, recompensa por eliminação ×3. Seguem as regras normais de
modificadores. O limite de cópias é multiplicado (Descarga ×2, Térmico ×3, Grampeamento ×4) porque esses
tipos têm poucas unidades.

## Reverse Defense (`data/reverse.ts`, `engine/ReverseEngine.ts`)
- 3 fases; 12/15/25 ondas; vence ao zerar o núcleo; perde sem créditos ou ao fim das ondas.
- Torres: 2/3/4 iniciais, +1 a cada 4/3/2 ondas, teto 5/8/12; reconstruídas a cada onda.
- Os multiplicadores das dificuldades valem para a oposição: vida (×1,5/6/11) nas torres e no núcleo,
  velocidade (×1,1) na cadência das torres. O tower defense tradicional não muda.
- Modificadores: mesmo catálogo e períodos, com o alvo reinterpretado (`REVERSE_EFFECT`).
- Unidades de suporte e economia não invadem. Invasores recebem vida e velocidade próprias do modo e usam
  dano, cadência, alcance, área, atordoamento e lentidão reais. Habilidades disparam sozinhas.
- A equipe usa a evolução, a característica e a ancestralidade do jogador; unidades ainda não
  desbloqueadas entram sem evolução.

## Dados e migração
Perfil (`labdefense.profiles.data`) ganha `ancestry {points, unlocked, claimed}` e `reverse`. `sanitize()`
preenche os padrões sem apagar nada; não há migração SQL. Partidas abertas antes da atualização são
re-simuladas sem cartas, mas podem falhar na verificação se o deploy ocorrer durante o jogo.

## Limitações conhecidas
- Balanceamento verificado só com o jogador automático.
- O Reverse Defense não tem efeitos sonoros, ranking nem pontos de colheita.
- Bônus de "eficácia/alternância/propagação" só afetam unidades que têm a mecânica correspondente.
