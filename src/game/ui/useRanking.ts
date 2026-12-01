import { useEffect, useState } from 'react';
import { ApiError } from '../net/api';
import { fetchRanking } from '../net/rankingCache';
import type { RankingResponse } from '../progress/ranking';
import { session } from '../session';

export interface RankingState {
  data: RankingResponse | null;
  loading: boolean;
  error: string | null;
}

/** Carrega um ranking do servidor (`null` = não carregar). Refaz o pedido quando os parâmetros mudam. */
export function useRanking(params: Record<string, string | number> | null): RankingState & { reload: () => void } {
  const key = params ? JSON.stringify(params) : '';
  const [state, setState] = useState<RankingState & { key: string }>({ key: '', data: null, loading: !!params, error: null });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    fetchRanking(JSON.parse(key) as Record<string, string | number>, nonce > 0)
      .then((data) => alive && setState({ key, data, loading: false, error: null }))
      .catch((e: unknown) => {
        if (!alive || session.checkBanned(e)) return;
        const msg = e instanceof ApiError && e.status === 0 ? 'Sem conexão com o servidor.' : e instanceof Error ? e.message : 'Não foi possível carregar o ranking.';
        setState({ key, data: null, loading: false, error: msg });
      });
    return () => {
      alive = false;
    };
  }, [key, nonce]);

  // enquanto os parâmetros mudaram e a resposta nova não chegou, não mostra dados de outro ranking
  const stale = !!key && state.key !== key;
  return {
    data: stale ? null : state.data,
    loading: !!key && (stale || state.loading),
    error: stale ? null : state.error,
    reload: () => {
      setState((s) => ({ ...s, loading: true, error: null }));
      setNonce((n) => n + 1);
    },
  };
}
