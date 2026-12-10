import type { HandStats } from "../../types/hand";

interface DiagnosticsPanelProps {
  stats: HandStats | null;
  handsDetected: number;
  recognitionState: string;
  latencyMs: number | null;
  gpuState: string;
  mediaPipeStatus?: string;
  mediaPipeError?: string | null;
}

export default function DiagnosticsPanel(props: DiagnosticsPanelProps) {
  const { stats, handsDetected, recognitionState, latencyMs, gpuState, mediaPipeStatus, mediaPipeError } = props;
  const detectionMotor =
    mediaPipeStatus === "running"
      ? "MediaPipe Hands (navegador)"
      : mediaPipeStatus === "loading"
        ? "MediaPipe Hands (carregando...)"
        : mediaPipeStatus === "error"
          ? `MediaPipe Hands (erro: ${mediaPipeError ?? "falha"})`
          : "Backend (fallback)";
  const rows: Array<[string, string]> = [
    ["Estado da webcam", "Ativa"],
    ["Motor de detecção", detectionMotor],
    ["Estado do reconhecimento", recognitionState],
    ["Quantidade de mãos detectadas", String(handsDetected)],
    ["Taxa de processamento", stats ? `${stats.fps.toFixed(1)} fps` : "Indefinido"],
    ["Latencia", latencyMs !== null ? `${latencyMs.toFixed(0)} ms` : "Indefinido"],
    ["Estado da GPU", gpuState],
    ["Qualidade do rastreamento", stats ? `${Math.round(stats.trackingQuality * 100)}%` : "Indefinido"],
  ];

  return (
    <div className="card">
      <div className="card-title">Diagnóstico em tempo real</div>
      <div className="col" style={{ gap: 8 }}>
        {rows.map(([label, value]) => (
          <div key={label} className="row" style={{ justifyContent: "space-between" }}>
            <span className="muted small">{label}</span>
            <span className="small mono">{value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
