import { useEffect, useLayoutEffect, useRef } from 'react';
import type { GameEngine } from '../engine/GameEngine';
import { Renderer, type RenderUi } from '../render/renderer';
import { registerTickable, unregisterTickable } from '../../simulations/engine';

/** Canvas do tabuleiro (partida e laboratório): ajuste de tamanho e desenho a cada quadro. */
export function useBoard(eng: GameEngine) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const ui = useRef<RenderUi>({ placing: null, ghost: null, ghostOk: false, ghostReason: '', selected: null, hover: null, multi: [] });

  // canvas: ajuste de tamanho (refeito quando a engine troca, para redesenhar o mapa novo)
  useLayoutEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const r = new Renderer(canvas);
    rendererRef.current = r;
    const ro = new ResizeObserver(() => r.fit(wrap.clientWidth, wrap.clientHeight));
    ro.observe(wrap);
    r.fit(wrap.clientWidth, wrap.clientHeight);
    return () => ro.disconnect();
  }, [eng]);

  // desenho a cada quadro, no mesmo ticker global que avança a engine
  useEffect(() => {
    const drawer = { tick: () => rendererRef.current?.draw(eng, ui.current) };
    registerTickable(drawer);
    return () => unregisterTickable(drawer);
  }, [eng]);

  return { wrapRef, canvasRef, rendererRef, ui };
}
