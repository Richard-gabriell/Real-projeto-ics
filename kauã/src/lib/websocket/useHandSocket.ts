import { useCallback, useEffect, useRef, useState } from "react";
import type { HandTrackingUpdate } from "../../types/hand";

export type SocketStatus = "disconnected" | "connecting" | "connected" | "error";

export interface HandSocketState {
  status: SocketStatus;
  lastUpdate: HandTrackingUpdate | null;
  error: string | null;
  latencyMs: number | null;
}

const DEFAULT_STATE: HandSocketState = {
  status: "disconnected",
  lastUpdate: null,
  error: null,
  latencyMs: null,
};

export function useHandSocket(url: string) {
  const wsRef = useRef<WebSocket | null>(null);
  const [state, setState] = useState<HandSocketState>(DEFAULT_STATE);

  const connect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
    }
    const ws = new WebSocket(url);
    wsRef.current = ws;
    setState((prev) => ({ ...prev, status: "connecting", error: null }));

    ws.onopen = () => {
      setState((prev) => ({ ...prev, status: "connected", error: null }));
    };

    ws.onmessage = (event: MessageEvent) => {
      try {
        const data = JSON.parse(String(event.data)) as HandTrackingUpdate;
        if (data?.type === "hand_update") {
          setState((prev) => ({
            ...prev,
            lastUpdate: data,
            status: "connected",
            latencyMs: data.stats?.latencyMs ?? prev.latencyMs,
          }));
        }
      } catch {
        setState((prev) => ({ ...prev, error: "Resposta invalida do backend de hand tracking." }));
      }
    };

    ws.onerror = () => {
      setState((prev) => ({ ...prev, status: "error", error: "Falha na conexao WebSocket com o backend." }));
    };

    ws.onclose = () => {
      setState((prev) => ({ ...prev, status: "disconnected", lastUpdate: null }));
      wsRef.current = null;
    };
  }, [url]);

  useEffect(() => {
    connect();
    return () => {
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect]);

  const sendFrame = useCallback((frame: unknown) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    ws.send(JSON.stringify(frame));
    return true;
  }, []);

  const reset = useCallback(() => {
    setState((prev) => ({ ...prev, lastUpdate: null }));
  }, []);

  return { ...state, connect, sendFrame, reset };
}
