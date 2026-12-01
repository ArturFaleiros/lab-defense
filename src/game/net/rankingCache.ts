import type { RankingResponse } from '../progress/ranking';
import { api } from './api';

/** Cache curto (15 s) dos rankings: o pódio de cada fase não refaz o pedido a cada clique. */
const TTL_MS = 15_000;
const cache = new Map<string, { at: number; data: RankingResponse }>();
const inflight = new Map<string, Promise<RankingResponse>>();

const keyOf = (p: Record<string, string | number>) =>
  Object.keys(p)
    .sort()
    .map((k) => `${k}=${p[k]}`)
    .join('&');

export function fetchRanking(params: Record<string, string | number>, fresh = false): Promise<RankingResponse> {
  const key = keyOf(params);
  const hit = cache.get(key);
  if (!fresh && hit && Date.now() - hit.at < TTL_MS) return Promise.resolve(hit.data);
  const running = inflight.get(key);
  if (running && !fresh) return running;
  const p = api
    .ranking(params)
    .then((data) => {
      cache.set(key, { at: Date.now(), data });
      return data;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** Descarta os rankings guardados (depois de uma partida, o resultado pode ter mudado). */
export function invalidateRankings(): void {
  cache.clear();
}
