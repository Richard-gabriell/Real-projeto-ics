import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Brush, Circle as CircleIcon, Trash2, Triangle, Square } from "lucide-react";
import WebcamView from "../components/Webcam/WebcamView";
import HandOverlay3D from "../components/HandOverlay/HandOverlay3D";
import DiagnosticsPanel from "../components/Panels/DiagnosticsPanel";
import SketchCanvas from "../components/SketchCanvas/SketchCanvas";
import { useWebcam } from "../lib/webcam/useWebcam";
import { useHandSocket } from "../lib/websocket/useHandSocket";
import { useMediaPipeHands } from "../lib/hands/useMediaPipeHands";
import { interpretHand } from "../lib/gestures/interpretGesture";
import { createTrajectoryEngine } from "../lib/gestures/trajectoryEngine";
import type { GestureCommand, HandState } from "../types/hand";
import type { CreatedObject, ProjectData, SketchStroke } from "../types/project";
import { saveProjectEntry } from "../lib/db/indexedDb";
import type { LibraryItem } from "../types/library";

const TOOLS: Array<{ id: SketchStroke["tool"]; label: string; icon: typeof Brush }> = [
  { id: "free", label: "Livre", icon: Brush },
  { id: "line", label: "Linha", icon: Brush },
  { id: "circle", label: "Circulo", icon: CircleIcon },
  { id: "triangle", label: "Triangulo", icon: Triangle },
  { id: "square", label: "Quadrado", icon: Square },
];

const PRIMITIVES: Array<{ kind: string; label: string }> = [
  { kind: "box", label: "Caixa" },
  { kind: "sphere", label: "Esfera" },
  { kind: "cylinder", label: "Cilindro" },
  { kind: "cone", label: "Cone" },
  { kind: "torus", label: "Torus" },
];

const COLORS = ["#005bff", "#00a8ff", "#eaf4ff", "#7c3aed", "#f59e0b", "#22c55e"];

export default function Studio() {
  const webcam = useWebcam();
  const socket = useHandSocket("/ws");
  const mediaPipe = useMediaPipeHands(webcam.videoRef, webcam.status === "active");
  const trajectoryRef = useRef(createTrajectoryEngine());
  const lastHandRef = useRef<HandState | null>(null);
  const gestureStartedRef = useRef(false);
  const objectCounterRef = useRef(0);

  const [mode, setMode] = useState<"2d" | "3d">("3d");
  const [tool, setTool] = useState<SketchStroke["tool"]>("free");
  const [color, setColor] = useState(COLORS[0]);
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [strokes, setStrokes] = useState<SketchStroke[]>([]);
  const [currentStroke, setCurrentStroke] = useState<SketchStroke | null>(null);
  const [objects, setObjects] = useState<CreatedObject[]>([]);
  const [libraryMessage, setLibraryMessage] = useState<string | null>(null);
  const [gestures, setGestures] = useState<GestureCommand[]>([]);
  const [gpuState, setGpuState] = useState("Indefinido");

  const hands = mediaPipe.status === "running" ? mediaPipe.hands : socket.lastUpdate?.hands ?? [];
  const stats = socket.lastUpdate?.stats ?? null;

  useEffect(() => {
    void webcam.start();
  }, [webcam.start]);

  useEffect(() => {
    if (webcam.status !== "active") {
      return;
    }
    const interval = window.setInterval(() => {
      if (mediaPipe.status === "running") {
        return;
      }
      const video = webcam.videoRef.current;
      if (!video || video.readyState < 2) {
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = 1280;
      canvas.height = 720;
      const context = canvas.getContext("2d");
      if (!context) {
        return;
      }
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = canvas.toDataURL("image/jpeg", 0.7).split(",")[1];
      if (!image) {
        return;
      }
      socket.sendFrame({ frame: { image } });
    }, 33);
    return () => {
      window.clearInterval(interval);
    };
  }, [webcam.status, socket.sendFrame, mediaPipe.status]);

  useEffect(() => {
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
      if (!gl) {
        setGpuState("WebGL Indisponível");
        return;
      }
      const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
      const vendor = debugInfo ? gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) : "Indefinido";
      const renderer = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : "Indefinido";
      setGpuState(`WebGL Ativo - ${String(renderer)} - ${String(vendor)}`);
    } catch {
      setGpuState("Indefinido");
    }
  }, []);

  const handleStrokeStart = useCallback((stroke: SketchStroke) => {
    setCurrentStroke(stroke);
  }, []);

  const handleStrokeAdd = useCallback((point: { x: number; y: number }) => {
    setCurrentStroke((prev) => {
      if (!prev) {
        return prev;
      }
      const next = { ...prev, points: [...prev.points, point] };
      trajectoryRef.current.add({ x: point.x, y: point.y, z: 0, t: Date.now() });
      return next;
    });
  }, []);

  const handleStrokeEnd = useCallback(() => {
    setCurrentStroke((prev) => {
      if (prev && prev.points.length > 1) {
        setStrokes((s) => [...s, prev]);
      }
      return null;
    });
  }, []);

  const handleHand = useCallback(
    (hand: HandState) => {
      const commands = interpretHand({
        hand,
        previousHand: lastHandRef.current,
        twoHands: hands.filter((h) => h.id !== hand.id),
        sensitivity: 0.8,
      });
      lastHandRef.current = hand;
      const command = commands[commands.length - 1];
      if (command) {
        setGestures((g) => [...g.slice(-19), command]);
      }
      const drawing = commands.some((c) => c.type === "draw");
      if (drawing) {
        if (!gestureStartedRef.current) {
          trajectoryRef.current.start("draw");
          gestureStartedRef.current = true;
        }
        trajectoryRef.current.add({
          x: hand.palmPosition.x,
          y: hand.palmPosition.y,
          z: hand.palmPosition.z,
          t: Date.now(),
        });
      } else {
        gestureStartedRef.current = false;
        const shape = trajectoryRef.current.end();
        if (shape && shape.kind !== "free") {
          const tool: SketchStroke["tool"] = shape.kind === "line" || shape.kind === "circle" || shape.kind === "triangle" || shape.kind === "square" ? shape.kind : "free";
          const stroke: SketchStroke = {
            id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            tool,
            points: shape.points.map((p) => ({ x: p.x, y: p.y })),
            color,
            width: strokeWidth,
            createdAt: Date.now(),
          };
          setStrokes((s) => [...s, stroke]);
          const size = typeof shape.parameters?.size === "number" ? shape.parameters.size : 0.5;
          const created: CreatedObject = {
            id: `obj-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            name: `Objeto ${objectCounterRef.current + 1}`,
            kind: "primitive",
            primitives: [
              {
                id: `prim-${Date.now()}`,
                kind: shape.kind === "circle" ? "torus" : "box",
                position: { x: hand.palmPosition.x, y: hand.palmPosition.y, z: hand.palmPosition.z },
                rotation: { x: 0, y: 0, z: 0 },
                scale: { x: size, y: size, z: size },
                color,
                opacity: 1,
              },
            ],
            color,
            position: { x: hand.palmPosition.x, y: hand.palmPosition.y, z: hand.palmPosition.z },
            rotation: { x: 0, y: 0, z: 0 },
            scale: { x: size, y: size, z: size },
            createdAt: Date.now(),
          };
          setObjects((o) => [...o, created]);
          objectCounterRef.current += 1;
        }
      }
    },
    [hands, color, strokeWidth]
  );

  useEffect(() => {
    hands.forEach((hand) => {
      handleHand(hand);
    });
  }, [hands, handleHand]);

  const clearCanvas = useCallback(() => {
    setStrokes([]);
    setCurrentStroke(null);
  }, []);

  const saveToLibrary = useCallback(async () => {
    const projectData: ProjectData = {
      id: `proj-${Date.now()}`,
      name: `Criacao ${new Date().toLocaleDateString("pt-BR")}`,
      mode,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      strokes,
      objects,
      colors: [color],
    };
    const entry: LibraryItem = {
      id: `lib-${Date.now()}`,
      name: projectData.name,
      category: mode === "2d" ? "Desenhos" : "Criações 3D",
      description: "Criação gerada pelo HANDVERSE.",
      project: projectData,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      favorite: false,
    };
    await saveProjectEntry(entry);
    setLibraryMessage("Criação salva na biblioteca.");
  }, [strokes, objects, mode, color]);

  const handsDetected = hands.length;

  return (
    <div className="grid" style={{ gridTemplateColumns: "minmax(0, 2fr) minmax(300px, 1fr)", alignItems: "start" }}>
      <div className="col" style={{ gap: 16 }}>
        <div className="card" style={{ padding: 14 }}>
          <div className="row mb">
            <button className={`btn sm ${mode === "2d" ? "primary" : "ghost"}`} onClick={() => setMode("2d")}>MODO 2D</button>
            <button className={`btn sm ${mode === "3d" ? "primary" : "ghost"}`} onClick={() => setMode("3d")}>MODO 3D</button>
            <div className="topbar-spacer" />
            <span className="badge">{mode === "2d" ? "DESENHO 2D" : "CRIAÇÃO 3D"}</span>
          </div>
          {mode === "2d" ? (
            <div style={{ width: "100%", height: 420, borderRadius: 12, overflow: "hidden", border: "1px solid rgba(0,168,255,0.25)", background: "#000" }}>
              <SketchCanvas
                strokes={strokes}
                currentStroke={currentStroke}
                tool={tool}
                color={color}
                width={strokeWidth}
                onStrokeStart={handleStrokeStart}
                onStrokeAdd={handleStrokeAdd}
                onStrokeEnd={handleStrokeEnd}
              />
            </div>
          ) : (
            <div style={{ position: "relative", width: "100%", height: 420, borderRadius: 12, overflow: "hidden", border: "1px solid rgba(0,168,255,0.25)", background: "#000" }}>
              <HandOverlay3D hand={hands[0] ?? null} showMesh showSkeleton objects={objects} />
            </div>
          )}
        </div>

        {mode === "2d" ? (
          <div className="card">
            <div className="card-title"><Brush size={15} /> Ferramentas de desenho</div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              {TOOLS.map((t) => {
                const Icon = t.icon;
                return (
                  <button key={t.id} className={`btn sm ${tool === t.id ? "primary" : "ghost"}`} onClick={() => setTool(t.id)}>
                    <Icon size={14} /> {t.label}
                  </button>
                );
              })}
              <div className="topbar-spacer" />
              <label className="row small muted">Cor
                <input type="color" value={color} onChange={(e) => setColor(e.target.value)} style={{ width: 40, height: 32, border: "none", background: "transparent", padding: 0 }} />
              </label>
              <label className="row small muted">Largura
                <input type="range" min={1} max={20} value={strokeWidth} onChange={(e) => setStrokeWidth(Number(e.target.value))} />
              </label>
              <button className="btn sm ghost" onClick={clearCanvas}><Trash2 size={14} /> Limpar</button>
            </div>
          </div>
        ) : (
          <div className="card">
            <div className="card-title">Primitivas 3D</div>
            <div className="row" style={{ flexWrap: "wrap" }}>
              {PRIMITIVES.map((p) => (
                <button key={p.kind} className="btn sm ghost" onClick={() => addPrimitive(p.kind, color, setObjects)}>{p.label}</button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="col" style={{ gap: 16 }}>
        <div className="card" style={{ padding: 14 }}>
          <div className="card-title">Webcam e mão</div>
          <div style={{ width: "100%", height: 300, borderRadius: 12, overflow: "hidden", border: "1px solid rgba(0,168,255,0.25)", background: "#000" }}>
            <WebcamView videoRef={webcam.videoRef} stream={webcam.stream} hands={hands} trackingQuality={stats?.trackingQuality ?? 0} />
          </div>
          <div className="row mt">
            {webcam.status === "active" ? (
              <button className="btn ghost" onClick={() => webcam.stop()}>Parar captura</button>
            ) : (
              <button className="btn primary" onClick={() => void webcam.start()}>Iniciar captura</button>
            )}
            {webcam.error ? <span className="small muted">{webcam.error}</span> : null}
            {webcam.status ? <span className="small muted">{webcam.status}</span> : null}
          </div>
          {hands[0] ? (
            <div className="mt">
              <HandOverlay3D hand={hands[0]} showMesh showSkeleton objects={objects} />
            </div>
          ) : null}
          {hands[0] ? (
            <div className="mt">
              <div className="small mono">
                PALM Y: {hands[0].palmPosition.y.toFixed(3)} | PINCH: {hands[0].pinchDistance.toFixed(3)}
              </div>
            </div>
          ) : null}
        </div>

        <DiagnosticsPanel
          stats={stats}
          handsDetected={handsDetected}
          recognitionState={mediaPipe.status === "running" || socket.status === "connected" ? "Ativo" : "Indefinido"}
          latencyMs={socket.latencyMs}
          gpuState={gpuState}
          mediaPipeStatus={mediaPipe.status}
          mediaPipeError={mediaPipe.error}
        />

        <div className="card">
          <div className="card-title">Ações</div>
          <div className="col">
            <button className="btn primary" onClick={saveToLibrary}>Salvar na biblioteca</button>
            {libraryMessage ? <span className="small muted">{libraryMessage}</span> : null}
            <Link to="/library" className="btn ghost">Abrir biblioteca</Link>
            <Link to="/learn" className="btn ghost">Abrir tutoriais</Link>
          </div>
        </div>

        {gestures.slice(-5).map((g, i) => (
          <div key={i} className="row small mono">
            <span className="badge">{g.type}</span>
            <span className="muted">conf {Math.round(g.confidence * 100)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function addPrimitive(kind: string, color: string, setObjects: (value: CreatedObject[] | ((prev: CreatedObject[]) => CreatedObject[])) => void) {
  const primitiveKind: "box" | "sphere" | "cylinder" | "cone" | "torus" =
    kind === "box" ? "box" : kind === "sphere" ? "sphere" : kind === "cylinder" ? "cylinder" : kind === "cone" ? "cone" : "torus";
  const object: CreatedObject = {
    id: `obj-${Date.now()}`,
    name: `Objeto ${Date.now()}`,
    kind: "primitive",
    primitives: [
      {
        id: `prim-${Date.now()}`,
        kind: primitiveKind,
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 0.5, y: 0.5, z: 0.5 },
        color,
        opacity: 1,
      },
    ],
    color,
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    createdAt: Date.now(),
  };
  setObjects((o) => [...o, object]);
}
