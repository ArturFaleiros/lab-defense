# Lab Defense — Operação Circuito

Tower defense educacional de eletrônica (relés, bobinas, indutores, diodos…), separado do EMLab.
O progresso fica em um banco **PostgreSQL** e cada partida é **verificada pelo servidor**.

## Como rodar

| Situação | Comando |
|---|---|
| Desenvolvimento | `npm install`, depois `npm run dev:api` (API + PostgreSQL embutido) e `npm run dev` → http://localhost:5173 |
| Testes | `npm test` (engine, progressão, balanceamento, replay anti-trapaça e API com banco) |
| Build de produção | `npm run build` → `dist/` (site) e `api/*.js` (funções da Vercel) |

Variáveis de ambiente na Vercel: `DATABASE_URL` (obrigatória) e, opcionalmente, `DATABASE_CA` (certificado raiz do
Supabase, para verificar o TLS) e `ALLOWED_ORIGINS` (domínios extras, separados por vírgula).

## Como a trapaça é bloqueada

1. **O servidor é a fonte da verdade.** O navegador nunca grava progresso: envia intenções e recebe o perfil do servidor.
   Editar `localStorage`, variáveis ou requisições não altera EC, XP, fases ou unidades.
2. **Replay determinístico.** A simulação avança em passos fixos de 1/60 s com semente sorteada pelo servidor. O navegador
   registra só os comandos (posicionar, melhorar, vender, habilidade, onda…); ao final, o servidor re-simula a partida e
   concede a recompensa que **ele** calculou. Créditos/vidas alterados pelo console não existem no replay.
3. **Plausibilidade.** Partida mais rápida que a velocidade máxima (3×), log malformado, fase/dificuldade/unidade
   bloqueada, partida repetida ou expirada → recusada e registrada em auditoria.
4. **Sessão por nick.** Cookie `HttpOnly; Secure; SameSite=Strict` (o JavaScript da página não lê); o banco guarda só o
   hash SHA-256 do segredo. Para usar o nick em outro dispositivo há um código de acesso mostrado uma única vez.
5. **Limites e bloqueios.** Limite de requisições por IP/jogador, bloqueio de IP e de jogador, verificação de origem (CSRF).
6. **Navegador endurecido.** Sem source maps, código do app ofuscado, `console`/`debugger` removidos, React DevTools
   desligado em produção, nada exposto em `window`, CSP estrita e demais cabeçalhos de segurança (`vercel.json`).

Limite honesto: código que roda no navegador sempre pode ser lido por quem insiste (com ou sem IA). A ofuscação só
encarece isso; o que garante a integridade do progresso é a validação no servidor.

## Ranking

Aba **Ranking** (Geral, Por fase e Infinito) e **pódio (top 3)** em cada fase, no modo infinito e na tela de resultado.
Tudo vem de partidas **verificadas pelo servidor**; o navegador nunca envia tempo nem wave para o ranking.

| Ranking | Critério |
|---|---|
| Por fase (por dificuldade) | menor **tempo de jogo** para vencer; vale a melhor marca de cada jogador |
| Geral (por dificuldade) | mais fases da campanha vencidas; empate pelo **menor tempo médio** das melhores marcas de cada fase |
| Infinito (por mapa ou todos) | maior **wave** alcançada; empate pelo menor tempo. Partida abandonada vale a wave em que o jogador parou |

- O tempo é o tempo de jogo simulado (`sim_steps / 60`): a pausa não conta e a velocidade 2×/3× não altera a marca.
- Aparecem só nick, posição e marca (nunca IP). Jogadores banidos ficam fora.
- Não há tabela nova: as consultas usam `labdefense.matches`. Opcional: `server/migrations/ranking-index.sql`.
- API: `GET /api/ranking?view=stage|overall|endless` (exige sessão; `limit` até 50).

## Dados pessoais (LGPD)

O servidor registra **nick** e **endereço IP** (criação da conta, último acesso e histórico de IPs por jogador), usados
para segurança e prevenção de trapaças. O **nick e as marcas aparecem no ranking público**; o IP nunca é exibido. O aviso
aparece na tela de entrada. A função `labdefense.purge_old_ip_data()` apaga registros de IP e eventos com mais de 180 dias.

## Estrutura

```
src/game/        jogo (dados, engine determinística, replay, progresso, render, áudio, telas)
src/game/net/    cliente da API
src/security/    endurecimento do navegador
server/          API (sessão por nick, perfil, partidas com re-simulação, ranking), acesso ao PostgreSQL, esquema SQL
scripts/         empacotamento das funções (build-api) e servidor local (dev-api)
```

## Patch 1.4.1 — Proteção do Núcleo Eletromagnético

- Vida-base dos inimigos ×2 (Singularidade no Impossível: ×1,5) e recompensa por eliminação ×0,75 (arredondada para baixo). Valores e fórmulas em `src/game/data/balance.ts`; o cadastro mantém os números originais.
- Tipos de dano em uma fonte única (`src/game/data/damageTypes.ts`).
- Difícil/Impossível: uma resistência de 15–30% a um tipo de dano por partida, somada à do inimigo (teto de 90%).
- Novos inimigos: Capacitor de Sobrecarga, Diodo de Polaridade Reversa e Transformador de Alta Tensão.
- Novas unidades: Osciloscópio Digital (conclua 5-1) e Forno de Indução (conclua 5-3).
- Nova fase única `F-2` após a 11-3; unidades secretas com +30% de dano-base.
- Balanceamento: com as novas regras, 2-3 exige evolução II e 4-3 evolução III para o jogador automático; a F-2 só é vencida por composições fortes.
- Partidas iniciadas antes da atualização e enviadas depois não passam na verificação do servidor. Recordes antigos foram mantidos.

## Patch 1.4

- **Laboratório Especial** (Modos → Laboratório Especial): sala de treinamento livre, só no navegador; nada é salvo nem enviado ao servidor (`src/game/engine/lab.ts`).
- **Moderação de nicks** (`src/game/moderation.ts`), validada no servidor na criação da conta.
- **Resposta rápida** agora vale para MOSFET, IGBT, Cristal, Amp. Op. e Plasma.
- **Balanceamento**: o bônus de dano de cada evolução (`damageBonus`) é o total sobre a forma base/melhorias e não se acumula com o da evolução anterior.
- **Níveis novos** (evolução III): Ímã Supercondutor 2000/3200/4800 créditos (dano-base 1500/2100/2900, ×1,7); Tocha de Arco Transferido 2200/3400/5000 (1000/1400/1950, ×1,6).
