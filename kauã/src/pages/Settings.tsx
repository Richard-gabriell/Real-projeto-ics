import { useEffect, useState } from "react";

interface SettingsProps {
  onSave: (settings: unknown) => void;
}

interface GesturesMap {
  draw: number;
  grab: number;
  confirm: number;
  zoom: number;
  rotation: number;
}

const DEFAULT_GESTURES: GesturesMap = { draw: 0.8, grab: 0.8, confirm: 0.8, zoom: 0.8, rotation: 0.8 };

export default function Settings({ onSave }: SettingsProps) {
  const [sensitivity, setSensitivity] = useState<GesturesMap>(DEFAULT_GESTURES);
  const [performanceMode, setPerformanceMode] = useState<"performance" | "balanced" | "quality">("balanced");
  const [frameRate, setFrameRate] = useState(30);
  const [maxHands, setMaxHands] = useState(2);
  const [showMesh, setShowMesh] = useState(true);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const raw = window.localStorage.getItem("handverse-settings");
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<typeof sensitivity>;
        setSensitivity({ ...DEFAULT_GESTURES, ...parsed });
      } catch {
        // mantem defaults
      }
    }
  }, []);

  const persist = (patch: Record<string, unknown>) => {
    const next = { ...sensitivity, ...patch };
    setSensitivity(next);
    window.localStorage.setItem("handverse-settings", JSON.stringify(next));
  };

  const save = () => {
    onSave({ sensitivity, performanceMode, frameRate, maxHands, showMesh, showSkeleton });
    window.localStorage.setItem("handverse-settings", JSON.stringify({ sensitivity, performanceMode, frameRate, maxHands, showMesh, showSkeleton }));
    setSaved(true);
  };

  return (
    <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" }}>
      <div className="card">
        <div className="card-title">Webcam</div>
        <div className="col">
          <label className="row small muted">Camera ativa
            <input type="checkbox" checked onChange={() => undefined} />
          </label>
          <span className="small muted">A webcam e ativada pelo modulo de captura do Estudio.</span>
        </div>
      </div>

      <div className="card">
        <div className="card-title">Sensibilidade dos gestos</div>
        {(Object.keys(sensitivity) as Array<keyof GesturesMap>).map((key) => (
          <div key={key} className="mb">
            <div className="row small muted" style={{ justifyContent: "space-between" }}>
              <span>{key}</span>
              <span className="mono">{sensitivity[key].toFixed(2)}</span>
            </div>
            <input type="range" min={0.3} max={1} step={0.05} value={sensitivity[key]} onChange={(e) => persist({ [key]: Number(e.target.value) })} />
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-title">Desempenho</div>
        <div className="col">
          <label className="row small muted">Modo
            <select value={performanceMode} onChange={(e) => setPerformanceMode(e.target.value as typeof performanceMode)}>
              <option value="performance">Performance</option>
              <option value="balanced">Equilibrado</option>
              <option value="quality">Qualidade</option>
            </select>
          </label>
          <label className="row small muted">Frame rate
            <input type="range" min={15} max={60} value={frameRate} onChange={(e) => setFrameRate(Number(e.target.value))} />
          </label>
          <label className="row small muted">Max mãos
            <input type="number" min={1} max={2} value={maxHands} onChange={(e) => setMaxHands(Number(e.target.value))} />
          </label>
        </div>
      </div>

      <div className="card">
        <div className="card-title">Visualização</div>
        <div className="col">
          <label className="row small muted">Mostrar malha 3D
            <input type="checkbox" checked={showMesh} onChange={(e) => setShowMesh(e.target.checked)} />
          </label>
          <label className="row small muted">Mostrar esqueleto
            <input type="checkbox" checked={showSkeleton} onChange={(e) => setShowSkeleton(e.target.checked)} />
          </label>
        </div>
      </div>

      <div className="card" style={{ gridColumn: "1 / -1" }}>
        <button className="btn primary" onClick={save}>Salvar preferências</button>
        {saved ? <span className="badge pulse" style={{ marginLeft: 10 }}>SALVO</span> : null}
      </div>
    </div>
  );
}
