import { beforeAll, describe, expect, it } from 'vitest';
import { STAGE_BY_ID } from '../src/game/data/stages';
import { EXPERT_PRESETS, runBot } from '../src/game/engine/bot';
import { GameEngine } from '../src/game/engine/GameEngine';
import { attachRecorder, matchRng, powerUpRng } from '../src/game/engine/replay';
import { buildConfig } from '../src/game/engine/setup';
import { REVERSE_STAGES } from '../src/game/data/reverse';
import { runReverseBot } from '../src/game/engine/reverseBot';
import { ReverseEngine } from '../src/game/engine/ReverseEngine';
import { handle, type Route } from './api';
import { setDb } from './db';
import { pgliteDb } from './pglite';

const ORIGIN = 'http://test.local';
let raw: Awaited<ReturnType<typeof pgliteDb>>['raw'];

beforeAll(async () => {
  process.env.INSECURE_COOKIES = '1';
  const db = await pgliteDb();
  raw = db.raw;
  setDb(db);
}, 60_000);

async function call(route: Route, body: unknown, o: { cookie?: string; origin?: string | null; method?: string; ip?: string; query?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (o.origin !== null) headers.origin = o.origin ?? ORIGIN;
  if (o.cookie) headers.cookie = o.cookie;
  const method = o.method ?? (body === undefined ? 'GET' : 'POST');
  const res = await handle(route, new Request(`${ORIGIN}/api/${route}${o.query ?? ''}`, { method, headers, body: method === 'GET' ? undefined : JSON.stringify(body) }), o.ip ?? '203.0.113.7');
  const setCookie = res.headers.get('set-cookie');
  return { status: res.status, data: (await res.json()) as any, cookie: setCookie ? setCookie.split(';')[0] : undefined };
}

let ipSeq = 1;
async function newPlayer(nick: string) {
  // cada jogador de teste vem de um IP diferente (o limite real é 5 contas novas por IP/hora)
  const r = await call('session', { nick }, { ip: `10.0.0.${ipSeq++}` });
  expect(r.status).toBe(201);
  return { cookie: r.cookie!, code: r.data.code as string };
}

/** Simula o navegador: começa a partida, joga com o bot registrando os comandos e envia o log. */
async function playMatch(cookie: string, stageId: string, o: { cheat?: boolean; elapsedSec?: number } = {}) {
  const start = await call('match', { action: 'start', stageId, units: EXPERT_PRESETS[0].order.slice(0, 5) }, { cookie });
  expect(start.status).toBe(200);
  const s = start.data;
  const eng = new GameEngine(buildConfig(STAGE_BY_ID[stageId], s.entries, s.showDamage, s.difficulty ?? 'normal', matchRng(s.seed), s.powerUps ? powerUpRng(s.seed) : undefined));
  eng.autoStart = s.autoStart;
  const log = attachRecorder(eng);
  if (o.cheat) {
    const upd = eng.update.bind(eng);
    eng.update = (dt: number) => {
      eng.credits = 999_999;
      upd(dt);
    };
  }
  const order = [...new Set(s.entries.map((e: { id: string }) => e.id))] as never[];
  runBot(eng, { order: [...order, ...order, ...order], upgrades: true, maxUnits: 28, abilities: true }, 6000);
  // finge que a partida durou o tempo real compatível (o servidor recusa simulação rápida demais)
  await raw.query(`update labdefense.matches set started_at = now() - make_interval(secs => $2) where id = $1`, [s.matchId, o.elapsedSec ?? eng.time]);
  const fin = await call('match', { action: 'finish', matchId: s.matchId, log, steps: eng.steps, claimed: { won: eng.phase === 'won', waves: eng.phase === 'won' ? eng.totalWaves : eng.wave, kills: eng.stats.kills } }, { cookie });
  return { start: s, fin, eng, log };
}

describe('sessão por nick', () => {
  it('cria jogador, registra o IP e devolve perfil inicial', async () => {
    const r = await call('session', { nick: 'Artur_01' }, { ip: '198.51.100.20' });
    expect(r.status).toBe(201);
    expect(r.cookie).toMatch(/^ld_session=/);
    expect(r.data.profile.ec).toBe(0);
    const ips = await raw.query<{ ip: string; created_ip: string }>(
      `select host(pi.ip) as ip, host(p.created_ip) as created_ip from labdefense.player_ips pi join labdefense.players p on p.id = pi.player_id where p.nick_key = 'artur_01'`,
    );
    expect(ips.rows[0]).toEqual({ ip: '198.51.100.20', created_ip: '198.51.100.20' });
    const me = await call('me', undefined, { cookie: r.cookie });
    expect(me.data.nick).toBe('Artur_01');
  });

  it('não deixa outra pessoa usar um nick existente sem o código de acesso', async () => {
    const { code } = await newPlayer('Dono');
    expect((await call('session', { nick: 'dono' })).status).toBe(409);
    expect((await call('session', { nick: 'Dono', code: 'chute' })).status).toBe(403);
    const ok = await call('session', { nick: 'Dono', code });
    expect(ok.status).toBe(200);
    expect(ok.cookie).toBeTruthy();
  });

  it('valida o nick', async () => {
    for (const nick of ['ab', 'x'.repeat(17), '<script>', 'admin', 'Seu Caralho', ' -oi- ']) expect((await call('session', { nick })).status).toBe(400);
  });

  it('bloqueia requisições de outros sites (CSRF) e sem sessão', async () => {
    expect((await call('session', { nick: 'Teste1' }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await call('session', { nick: 'Teste2' }, { origin: null })).status).toBe(403);
    const anon = await call('me', undefined);
    expect(anon.status).toBe(200);
    expect(anon.data.nick).toBeNull();
    expect((await call('me', undefined, { cookie: 'ld_session=00000000-0000-0000-0000-000000000000.forjado' })).status).toBe(401);
  });

  it('limita criação de contas por IP', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await call('session', { nick: `Spam${i}x` }, { ip: '192.0.2.99' })).status);
    expect(statuses.filter((s) => s === 201).length).toBe(5);
    expect(statuses).toContain(429);
  });
});

describe('ranking', () => {
  let seq = 0;
  /** Cria um jogador e partidas já verificadas (tempo em segundos; waves no infinito). */
  async function seed(nick: string, rows: { stage: string; diff?: string | null; status?: string; won?: boolean; time: number; waves?: number }[], banned = false) {
    const p = await raw.query<{ id: string }>(
      `insert into labdefense.players (nick, nick_key, token_hash, banned) values ($1, $2, '\\x00', $3) returning id`,
      [nick, nick.toLowerCase(), banned],
    );
    for (const r of rows) {
      await raw.query(
        `insert into labdefense.matches (player_id, stage_id, difficulty, seed, loadout, status, started_at, finished_at, sim_steps, result)
         values ($1, $2, $3, 1, '{}', $4, now() - interval '1 hour', now() - make_interval(secs => $7), $5, $6)`,
        [p.rows[0].id, r.stage, r.diff === undefined ? 'impossivel' : r.diff, r.status ?? 'verified', Math.round(r.time * 60), JSON.stringify({ won: r.won ?? true, waves: r.waves ?? 10, time: r.time }), 1000 - seq++],
      );
    }
  }
  const mine = (data: any) => (data.entries as { nick: string }[]).filter((e) => e.nick.startsWith('Rk'));

  it('por fase: menor tempo vence, vale a melhor marca de cada jogador e banidos ficam de fora', async () => {
    await seed('RkLento', [{ stage: '2-1', time: 300 }]);
    await seed('RkRapido', [{ stage: '2-1', time: 120.5 }, { stage: '2-1', time: 200 }]);
    await seed('RkMedio', [{ stage: '2-1', time: 200 }, { stage: '2-1', diff: 'normal', time: 50 }]);
    await seed('RkDerrota', [{ stage: '2-1', time: 10, won: false }]);
    await seed('RkAbandono', [{ stage: '2-1', time: 10, status: 'abandoned' }]);
    await seed('RkBanido', [{ stage: '2-1', time: 5 }], true);
    const { cookie } = await newPlayer('RkViewer');
    const r = await call('ranking', undefined, { cookie, query: '?view=stage&stage=2-1&difficulty=impossivel&limit=50' });
    expect(r.status).toBe(200);
    expect(mine(r.data).map((e: any) => [e.nick, e.time])).toEqual([['RkRapido', 120.5], ['RkMedio', 200], ['RkLento', 300]]);
    expect(r.data.entries.map((e: any) => e.rank)).toEqual([1, 2, 3]);
    expect(r.data.total).toBe(3);
    expect(r.data.me).toBeNull();
    // cada dificuldade tem o seu ranking
    const n = await call('ranking', undefined, { cookie, query: '?view=stage&stage=2-1&difficulty=normal' });
    expect(mine(n.data).map((e: any) => e.nick)).toEqual(['RkMedio']);
    // nada além de nick, posição e marca
    expect(Object.keys(r.data.entries[0]).sort()).toEqual(['me', 'nick', 'rank', 'time']);
  });

  it('mostra a posição do próprio jogador mesmo fora do topo', async () => {
    const { cookie } = await newPlayer('RkUltimo');
    await raw.query(
      `insert into labdefense.matches (player_id, stage_id, difficulty, seed, loadout, status, sim_steps, result)
       select id, '2-1', 'impossivel', 1, '{}', 'verified', 600000, '{"won":true,"waves":10}' from labdefense.players where nick_key = 'rkultimo'`,
    );
    const r = await call('ranking', undefined, { cookie, query: '?view=stage&stage=2-1&difficulty=impossivel&limit=2' });
    expect(r.data.entries).toHaveLength(2);
    expect(r.data.me).toMatchObject({ nick: 'RkUltimo', rank: 4, me: true, time: 10000 });
    expect(r.data.total).toBe(4);
  });

  it('geral: mais fases vencidas primeiro, depois menor tempo médio', async () => {
    await seed('RkTres', [{ stage: '1-1', diff: 'dificil', time: 100 }, { stage: '1-2', diff: 'dificil', time: 200 }, { stage: '1-3', diff: 'dificil', time: 300 }]);
    await seed('RkTresLento', [{ stage: '1-1', diff: 'dificil', time: 400 }, { stage: '1-2', diff: 'dificil', time: 400 }, { stage: '1-3', diff: 'dificil', time: 400 }]);
    await seed('RkUmaRapida', [{ stage: '1-1', diff: 'dificil', time: 10 }, { stage: '1-1', diff: 'dificil', time: 30 }]);
    await seed('RkNormal', [{ stage: '1-1', diff: 'normal', time: 1 }]);
    const { cookie } = await newPlayer('RkViewer2');
    const r = await call('ranking', undefined, { cookie, query: '?view=overall&difficulty=dificil&limit=50' });
    expect(r.status).toBe(200);
    expect(mine(r.data).map((e: any) => [e.nick, e.cleared, e.avgTime, e.totalTime])).toEqual([
      ['RkTres', 3, 200, 600],
      ['RkTresLento', 3, 400, 1200],
      ['RkUmaRapida', 1, 10, 10],
    ]);
    expect(r.data.campaignStages).toBeGreaterThan(10);
  });

  it('infinito: maior wave (inclui partida abandonada), desempate pelo menor tempo, filtro por mapa', async () => {
    await seed('RkW40', [{ stage: 'E-ponte', diff: null, status: 'verified', won: false, waves: 40, time: 900 }, { stage: 'E-placa', diff: null, status: 'abandoned', won: false, waves: 12, time: 100 }]);
    await seed('RkW40Rapido', [{ stage: 'E-ponte', diff: null, status: 'abandoned', won: false, waves: 40, time: 700 }]);
    await seed('RkW25', [{ stage: 'E-placa', diff: null, status: 'abandoned', won: false, waves: 25, time: 500 }]);
    await seed('RkZero', [{ stage: 'E-placa', diff: null, status: 'abandoned', won: false, waves: 0, time: 5 }]);
    await seed('RkAberta', [{ stage: 'E-placa', diff: null, status: 'open', won: false, waves: 99, time: 5 }]);
    const { cookie } = await newPlayer('RkViewer3');
    const all = await call('ranking', undefined, { cookie, query: '?view=endless&map=all&limit=50' });
    expect(all.status).toBe(200);
    expect(mine(all.data).map((e: any) => [e.nick, e.waves, e.map, e.time])).toEqual([
      ['RkW40Rapido', 40, 'ponte', 700],
      ['RkW40', 40, 'ponte', 900],
      ['RkW25', 25, 'placa', 500],
    ]);
    const placa = await call('ranking', undefined, { cookie, query: '?view=endless&map=placa&limit=50' });
    expect(mine(placa.data).map((e: any) => [e.nick, e.waves])).toEqual([['RkW25', 25], ['RkW40', 12]]);
  });

  it('exige sessão, só aceita GET e valida os parâmetros', async () => {
    const { cookie } = await newPlayer('RkViewer4');
    expect((await call('ranking', undefined, { query: '?view=overall' })).status).toBe(401);
    expect((await call('ranking', {}, { cookie, method: 'POST', query: '?view=overall' })).status).toBe(405);
    for (const q of ['', '?view=x', '?view=stage&stage=9-9', '?view=stage&stage=E-placa', '?view=stage&stage=1-1&difficulty=facil', "?view=endless&map=x'--", '?view=overall&difficulty=;drop']) {
      expect((await call('ranking', undefined, { cookie, query: q })).status, q).toBe(400);
    }
  });
});

describe('banimento', () => {
  it('jogador banido vê o motivo e não joga mais (mesmo com o cookie)', async () => {
    const { cookie } = await newPlayer('Trapaceiro');
    await raw.query(`update labdefense.players set banned = true, ban_reason = 'uso de cheat' where nick_key = 'trapaceiro'`);
    const me = await call('me', undefined, { cookie });
    expect(me.status).toBe(403);
    expect(me.data).toMatchObject({ error: 'banned', banKind: 'player', reason: 'uso de cheat' });
    const again = await call('session', { nick: 'Trapaceiro' }, { cookie });
    expect(again.status).toBe(403);
    expect(again.data.reason).toBe('uso de cheat');
    expect((await call('match', { action: 'start', stageId: '1-1', units: ['rele'] }, { cookie })).status).toBe(403);
  });

  it('banimento por IP bloqueia contas e novos nicks daquele IP, com o motivo', async () => {
    const ip = '192.0.2.55';
    const r = await call('session', { nick: 'MesmaRede' }, { ip });
    expect(r.status).toBe(201);
    await raw.query(`insert into labdefense.ip_bans (ip, reason) values ($1, 'contas falsas')`, [ip]);
    const me = await call('me', undefined, { cookie: r.cookie, ip });
    expect(me.status).toBe(403);
    expect(me.data).toMatchObject({ error: 'banned', banKind: 'ip', reason: 'contas falsas' });
    expect((await call('session', { nick: 'NovoNick' }, { ip })).status).toBe(403);
    // outro IP continua livre
    expect((await call('me', undefined, { cookie: r.cookie, ip: '192.0.2.56' })).status).toBe(200);
  });

  it('checagem leve de status detecta o banimento sem alterar nada', async () => {
    const { cookie } = await newPlayer('Status01');
    const before = await raw.query<{ n: string }>(`select count(*)::text as n from labdefense.events`);
    const ok = await call('status', undefined, { cookie });
    expect(ok.status).toBe(200);
    expect(ok.data).toEqual({ ok: true, session: true });
    expect((await call('status', undefined)).data).toEqual({ ok: true, session: false });
    const after = await raw.query<{ n: string }>(`select count(*)::text as n from labdefense.events`);
    expect(after.rows[0].n).toBe(before.rows[0].n);
    await raw.query(`update labdefense.players set banned = true, ban_reason = 'xingamento' where nick_key = 'status01'`);
    const ban = await call('status', undefined, { cookie });
    expect(ban.status).toBe(403);
    expect(ban.data).toMatchObject({ error: 'banned', banKind: 'player', reason: 'xingamento' });
    expect((await call('status', {}, { cookie })).status).toBe(405);
  });

  it('banimento sem motivo informado', async () => {
    const { cookie } = await newPlayer('SemMotivo');
    await raw.query(`update labdefense.players set banned = true where nick_key = 'semmotivo'`);
    const me = await call('me', undefined, { cookie });
    expect(me.data).toMatchObject({ error: 'banned', reason: null });
  });
});

describe('partidas verificadas pelo servidor', () => {
  it('vitória legítima é re-simulada e recompensada', async () => {
    const { cookie } = await newPlayer('Jogador1');
    const { start, fin, eng } = await playMatch(cookie, '1-1');
    expect(eng.phase).toBe('won');
    expect(fin.status).toBe(200);
    expect(fin.data.mismatch).toBe(false);
    expect(fin.data.summary.won).toBe(true);
    expect(fin.data.report.ec).toBeGreaterThan(0);
    expect(fin.data.profile.stages['1-1'].cleared).toBe(true);
    // o servidor grava o tempo de jogo simulado (base do ranking)
    const row = await raw.query<{ t: number; steps: number }>(`select (result->>'time')::float8 as t, sim_steps as steps from labdefense.matches where id = $1`, [start.matchId]);
    expect(row.rows[0].t).toBeCloseTo(row.rows[0].steps / 60, 1);
    expect(row.rows[0].t).toBeGreaterThan(30);
    const rk = await call('ranking', undefined, { cookie, query: '?view=stage&stage=1-1&difficulty=normal&limit=50' });
    expect(rk.status).toBe(200);
    expect(rk.data.me).toMatchObject({ nick: 'Jogador1', me: true });
    expect(rk.data.me.time).toBeCloseTo(row.rows[0].t, 1);
  }, 60_000);

  it('não aceita a mesma partida duas vezes', async () => {
    const { cookie } = await newPlayer('Jogador2');
    const { start, fin, log, eng } = await playMatch(cookie, '1-1');
    expect(fin.status).toBe(200);
    const again = await call('match', { action: 'finish', matchId: start.matchId, log, steps: eng.steps }, { cookie });
    expect(again.status).toBe(409);
  }, 60_000);

  it('créditos alterados pelo console não mudam o resultado do servidor', async () => {
    const { cookie } = await newPlayer('Trapaca1');
    const { fin, eng } = await playMatch(cookie, '1-1', { cheat: true });
    expect(eng.credits).toBeGreaterThan(900_000);
    // A vitória do cliente foi comprada com créditos falsos. A re-simulação honesta não
    // consegue reproduzi-la, então o servidor tem dois desfechos legítimos — e em NENHUM
    // deles a vitória falsa é aceita:
    //   422 → o replay honesto não encerra no mesmo número de passos (partida recusada);
    //   200 → o replay honesto encerra com outro resultado (registrado como divergência).
    // Qual dos dois acontece depende da força das unidades no balanceamento vigente; o que
    // o teste garante é a propriedade de segurança, não o caminho.
    if (fin.status === 422) {
      expect(fin.data.profile).toBeUndefined();
      const rejected = await raw.query<{ reject_reason: string }>(
        `select reject_reason from labdefense.matches where status = 'rejected' order by finished_at desc limit 1`,
      );
      expect(rejected.rows[0].reject_reason).toBe('not_finished');
    } else {
      expect(fin.status).toBe(200);
      // o servidor ignora os créditos falsos: o resultado é o da re-simulação honesta
      expect(fin.data.mismatch).toBe(true);
      expect(fin.data.summary.won).toBe(false);
      const ev = await raw.query(`select 1 from labdefense.events where kind = 'match_mismatch'`);
      expect(ev.rows.length).toBeGreaterThan(0);
    }
  }, 60_000);

  it('recusa partida enviada rápido demais (bot/acelerador)', async () => {
    const { cookie } = await newPlayer('Bot1');
    const { fin } = await playMatch(cookie, '1-1', { elapsedSec: 1 });
    expect(fin.status).toBe(422);
    expect(fin.data.profile).toBeUndefined();
  }, 60_000);

  it('não deixa começar fase bloqueada nem inventar resultado', async () => {
    const { cookie } = await newPlayer('Novato1');
    expect((await call('match', { action: 'start', stageId: '11-3', units: ['rele'] }, { cookie })).status).toBe(403);
    const s = await call('match', { action: 'start', stageId: '1-1', units: ['rele', 'tesla'] }, { cookie });
    expect(s.data.entries.map((e: { id: string }) => e.id)).toEqual(['rele']); // unidade não liberada é descartada
    await raw.query(`update labdefense.matches set started_at = now() - interval '1 hour' where id = $1`, [s.data.matchId]);
    // log vazio dizendo que venceu: o replay não termina → recusado
    const forged = await call('match', { action: 'finish', matchId: s.data.matchId, log: [], steps: 1000, claimed: { won: true, waves: 12, kills: 999 } }, { cookie });
    expect(forged.status).toBe(422);
  }, 60_000);

  it('perfil não pode ser escrito diretamente', async () => {
    const { cookie } = await newPlayer('Hacker1');
    const r = await call('profile', { action: 'set', profile: { ec: 999999 } }, { cookie });
    expect(r.status).toBe(400);
    const ev = await call('profile', { action: 'evolve', unit: 'rele' }, { cookie });
    expect(ev.status).toBe(400); // sem EC suficiente
  });

  it('desafio só após vitória verificada e uma única vez por partida', async () => {
    const { cookie } = await newPlayer('Quiz1');
    const stageId = '1-1';
    const quizStage = STAGE_BY_ID[stageId];
    expect((await call('profile', { action: 'quiz', stageId, choice: 0 }, { cookie })).status).toBe(409);
    await playMatch(cookie, stageId);
    if (!quizStage.quiz) return;
    const wrong = await call('profile', { action: 'quiz', stageId, choice: 3 }, { cookie });
    expect(wrong.status).toBe(200);
    // sem nova partida, não dá para tentar de novo
    expect((await call('profile', { action: 'quiz', stageId, choice: 0 }, { cookie })).status).toBe(409);
  }, 60_000);
});

describe('Patch 1.5 no servidor', () => {
  const setData = (nick: string, patch: string) =>
    raw.query(`update labdefense.profiles set data = data || $2::jsonb where player_id = (select id from labdefense.players where nick_key = $1)`, [nick, patch]);

  it('compra de melhoria: consome um ponto, persiste e não repete', async () => {
    const { cookie } = await newPlayer('Arvore');
    expect((await call('profile', { action: 'ancestry_unlock', node: 'G01' }, { cookie })).status).toBe(409);
    await setData('arvore', JSON.stringify({ ancestry: { points: { geral: 2 }, unlocked: [], claimed: [] } }));
    const ok = await call('profile', { action: 'ancestry_unlock', node: 'G01' }, { cookie });
    expect(ok.status).toBe(200);
    expect(ok.data.profile.ancestry).toMatchObject({ unlocked: ['G01'], points: { geral: 1 } });
    expect((await call('profile', { action: 'ancestry_unlock', node: 'G01' }, { cookie })).status).toBe(409);
    expect((await call('profile', { action: 'ancestry_unlock', node: 'G05' }, { cookie })).status).toBe(409);
    const me = await call('me', undefined, { cookie });
    expect(me.data.profile.ancestry.unlocked).toEqual(['G01']);
  });

  it('desafio técnico recusa unidade de farm na seleção', async () => {
    const { cookie } = await newPlayer('Tecnico');
    await setData('tecnico', JSON.stringify({ stages: { '1-1': { cleared: true, stars: 1, clearedDiff: ['normal'], objectives: [false, false], quizDone: false } } }));
    const r = await call('match', { action: 'start', stageId: 'T-magnetico', units: ['bobina', 'fonte'] }, { cookie });
    expect([r.status, r.data.error]).toEqual([400, 'units']);
    expect((await call('match', { action: 'start', stageId: 'T-magnetico', units: ['bobina'] }, { cookie })).status).toBe(200);
  });

  it('Reverse Defense: o servidor re-simula, recompensa uma vez e respeita o desbloqueio', async () => {
    const { cookie } = await newPlayer('Invasor');
    expect((await call('match', { action: 'start', stageId: 'R-1', units: [], difficulty: 'dificil' }, { cookie })).status).toBe(403);
    const start = await call('match', { action: 'start', stageId: 'R-1', units: [] }, { cookie });
    expect(start.status).toBe(200);
    const s = start.data;
    const eng = new ReverseEngine({ stage: REVERSE_STAGES[0], entries: s.entries, difficulty: 'normal', powerUpRand: powerUpRng(s.seed) });
    const log = attachRecorder(eng);
    runReverseBot(eng);
    await raw.query(`update labdefense.matches set started_at = now() - make_interval(secs => $2) where id = $1`, [s.matchId, eng.time]);
    const body = { action: 'finish', matchId: s.matchId, log, steps: eng.steps };
    const fin = await call('match', body, { cookie });
    expect(fin.status).toBe(200);
    expect(fin.data.reverse).toMatchObject({ won: true, firstWin: true, ec: 150 });
    expect(fin.data.profile.reverse['R-1']).toEqual(['normal']);
    expect((await call('match', body, { cookie })).status).toBe(409);
    expect((await call('me', undefined, { cookie })).data.profile.ec).toBe(150);
  });
});
