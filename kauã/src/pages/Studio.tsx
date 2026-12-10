import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Brush, Eraser, Minus, Square, Circle as CircleIcon, Triangle, MousePointer2,
  Trash2, Save, Download, Undo2, Redo2, Box, Globe, Cylinder, Cone, Pyramid, Donut,
  ImageDown, Copy, Camera, Hand, Layers, ZoomIn, ZoomOut
} from "lucide-react";
import WebcamView from "../components/Webcam/WebcamView";
import SketchCanvas from "../components/SketchCanvas/SketchCanvas";
import Scene3D, { Scene3DHandle } from "../components/Scene3D/Scene3D";
import DiagnosticsPanel from "../components/Panels/DiagnosticsPanel";
import { useWebcam } from "../lib/webcam/useWebcam";
import { useMediaPipeHands } from "../lib/hands/useMediaPipeHands";
import type { HandState, GestureCommand } from "../types/hand";
import type { CreatedObject, ProjectData, SketchStroke } from "../types/project";
import type { LibraryItem } from "../types/library";
import { saveProjectEntry, getProjectEntry, getAllProjectEntries } from "../lib/db/indexedDb";
import { createDefaultObject, makeDinosaur, exportSceneToGLB } from "../lib/creation/objectFactory";
import { getSupabase, isSupabaseConfigured } from "../lib/supabase/client";
import { upsertRemoteCreation } from "../lib/supabase/creations";

const COLORS = ["#005bff", "#00a8ff", "#eaf4ff", "#7c3aed", "#f59e0b", "#22c55e", "#ef4444", "#ffffff", "#111827"];

function uid(prefix: string) { return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`; }

function isPinching(hand: HandState) { return hand.pinchDistance < 0.07; }
function isOpenPalm(hand: HandState) {
  return hand.fingers.every(f => f.extension > 0.55) && hand.pinchDistance > 0.12;
}
function isFist(hand: HandState) {
  return hand.fingers.every(f => f.curl > 0.65);
}

export default function Studio() {
  const webcam = useWebcam();
  const cameraEnabled = useRef(false);
  const mediaPipe = useMediaPipeHands(webcam.videoRef, cameraEnabled.current && webcam.status === "active");

  const [mode, setMode] = useState<"2d" | "3d">("2d");
  const [tool, setTool] = useState<SketchStroke["tool"] | "select">("pen");
  const [color, setColor] = useState("#00a8ff");
  const [strokeWidth, setStrokeWidth] = useState(4);

  // 2D state
  const [strokes, setStrokes] = useState<SketchStroke[]>([]);
  const [currentStroke, setCurrentStroke] = useState<SketchStroke | null>(null);
  const [selectedStrokeId, setSelectedStrokeId] = useState<string | null>(null);
  const [history2D, setHistory2D] = useState<SketchStroke[][]>([]);
  const [future2D, setFuture2D] = useState<SketchStroke[][]>([]);

  // 3D state
  const [objects, setObjects] = useState<CreatedObject[]>([]);
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [history3D, setHistory3D] = useState<CreatedObject[][]>([]);
  const [future3D, setFuture3D] = useState<CreatedObject[][]>([]);
  const [gridVisible, setGridVisible] = useState(true);

  // project meta
  const [projectId, setProjectId] = useState(() => uid("proj"));
  const [projectName, setProjectName] = useState("Minha Criação");
  const [createdAt, setCreatedAt] = useState(() => Date.now());
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Gesture control state
  const [gestureEnabled, setGestureEnabled] = useState(true);
  const [gesturePaused, setGesturePaused] = useState(false);
  const [gestureLabel, setGestureLabel] = useState<string>("Aguardando mão...");
  const [gesturePointer, setGesturePointer] = useState<{x:number;y:number;down:boolean} | null>(null);
  const [gesturePointer3D, setGesturePointer3D] = useState<{x:number;y:number;pinching:boolean} | null>(null);
  const [gestureRotateDelta, setGestureRotateDelta] = useState(0);
  const [gestureScaleDelta, setGestureScaleDelta] = useState(0);
  const smoothPosRef = useRef<{x:number;y:number} | null>(null);
  const pinchDownRef = useRef(false);
  const lastPalmOpenRef = useRef(false);
  const palmOpenSinceRef = useRef<number>(0);
  const twoHandDistRef = useRef<number | null>(null);
  const twoHandAngleRef = useRef<number | null>(null);

  // Scene ref for 3D
  const sceneRef = useRef<Scene3DHandle | null>(null);

  useEffect(() => {
    const openId = localStorage.getItem("handverse:openProjectId");
    if (!openId) return;
    localStorage.removeItem("handverse:openProjectId");
    (async () => {
      const entry = await getProjectEntry(openId);
      if (!entry || !entry.project) return;
      loadProject(entry.project as ProjectData);
      setStatusMsg(`Projeto "${entry.name}" carregado.`);
    })();
  }, []);

  function loadProject(p: ProjectData) {
    setProjectId(p.id || uid("proj"));
    setProjectName(p.name || "Sem nome");
    setMode(p.mode || "2d");
    setCreatedAt(p.createdAt || Date.now());
    const doc = p.document || { version: 1, strokes: [], objects: [], background: "#0b1020" };
    setStrokes(doc.strokes || []);
    setObjects(doc.objects || []);
    setHistory2D([]); setFuture2D([]); setHistory3D([]); setFuture3D([]);
    setSelectedStrokeId(null); setSelectedObjectId(null);
  }

  function newProject(nextMode: "2d"|"3d") {
    setProjectId(uid("proj"));
    setProjectName("Minha Criação");
    setMode(nextMode);
    setCreatedAt(Date.now());
    setStrokes([]); setObjects([]);
    setHistory2D([]); setFuture2D([]); setHistory3D([]); setFuture3D([]);
    setSelectedStrokeId(null); setSelectedObjectId(null);
    setStatusMsg("Novo projeto criado.");
  }

  // History
  const canUndo = useMemo(() => mode === "2d" ? history2D.length > 0 : history3D.length > 0, [mode, history2D, history3D]);
  const canRedo = useMemo(() => mode === "2d" ? future2D.length > 0 : future3D.length > 0, [mode, future2D, future3D]);

  const pushHistory2D = useCallback((prev: SketchStroke[]) => {
    setHistory2D(h => [...h.slice(-49), prev]);
    setFuture2D([]);
  }, []);
  const pushHistory3D = useCallback((prev: CreatedObject[]) => {
    setHistory3D(h => [...h.slice(-49), prev]);
    setFuture3D([]);
  }, []);

  const undo = useCallback(() => {
    if (mode === "2d") {
      setHistory2D(h => {
        if (h.length === 0) return h;
        const prev = h[h.length - 1];
        setStrokes(curr => { setFuture2D(f => [...f, curr]); return prev; });
        return h.slice(0, -1);
      });
    } else {
      setHistory3D(h => {
        if (h.length === 0) return h;
        const prev = h[h.length - 1];
        setObjects(curr => { setFuture3D(f => [...f, curr]); return prev; });
        return h.slice(0, -1);
      });
    }
  }, [mode]);

  const redo = useCallback(() => {
    if (mode === "2d") {
      setFuture2D(f => {
        if (f.length === 0) return f;
        const next = f[f.length - 1];
        setStrokes(curr => { setHistory2D(h => [...h, curr]); return next; });
        return f.slice(0, -1);
      });
    } else {
      setFuture3D(f => {
        if (f.length === 0) return f;
        const next = f[f.length - 1];
        setObjects(curr => { setHistory3D(h => [...h, curr]); return next; });
        return f.slice(0, -1);
      });
    }
  }, [mode]);

  // 2D handlers
  const onStrokeStart = useCallback((s: SketchStroke) => { setCurrentStroke(s); }, []);
  const onStrokeAdd = useCallback((pt: {x:number;y:number}) => {
    setCurrentStroke(prev => prev ? { ...prev, points: [...prev.points, pt] } : prev);
  }, []);
  const onStrokeEnd = useCallback(() => {
    setCurrentStroke(prev => {
      if (prev && prev.points.length > 0) {
        setStrokes(curr => { pushHistory2D(curr); return [...curr, prev]; });
      }
      return null;
    });
  }, [pushHistory2D]);

  const deleteSelectedStroke = useCallback(() => {
    if (!selectedStrokeId) return;
    setStrokes(curr => { pushHistory2D(curr); return curr.filter(s => s.id !== selectedStrokeId); });
    setSelectedStrokeId(null);
  }, [selectedStrokeId, pushHistory2D]);

  const clearCanvas = useCallback(() => {
    setStrokes(curr => { if (curr.length===0) return curr; pushHistory2D(curr); return []; });
    setCurrentStroke(null);
    setSelectedStrokeId(null);
  }, [pushHistory2D]);

  // 3D handlers
  const addObject = useCallback((kind: "box"|"sphere"|"cylinder"|"cone"|"pyramid"|"torus") => {
    const nameMap: Record<string,string> = {box:"Cubo",sphere:"Esfera",cylinder:"Cilindro",cone:"Cone",pyramid:"Pirâmide",torus:"Torus"};
    const obj = createDefaultObject(nameMap[kind] || kind, kind, color);
    setObjects(curr => { pushHistory3D(curr); return [...curr, obj]; });
    setSelectedObjectId(obj.id);
  }, [color, pushHistory3D]);

  const addDinosaur = useCallback(() => {
    const dino = makeDinosaur("#4ade80");
    setObjects(curr => { pushHistory3D(curr); return [...curr, dino]; });
    setSelectedObjectId(dino.id);
  }, [pushHistory3D]);

  const updateObject = useCallback((id: string, prop: string, value: any) => {
    setObjects(curr => curr.map(o => {
      if (o.id !== id) return o;
      const next = { ...o };
      ;(next as any)[prop] = value;
      if (prop === "color" && next.primitives) {
        next.primitives = next.primitives.map((p: any) => ({ ...p, color: value as string }));
      }
      return next;
    }));
  }, []);

  const commitObjectTransform = useCallback((id: string, prop: string, value: any) => {
    setObjects(curr => curr.map(o => o.id === id ? { ...o, [prop]: value } : o));
  }, []);

  const deleteSelectedObject = useCallback(() => {
    if (!selectedObjectId) return;
    setObjects(curr => { pushHistory3D(curr); return curr.filter(o => o.id !== selectedObjectId); });
    setSelectedObjectId(null);
  }, [selectedObjectId, pushHistory3D]);

  const duplicateSelectedObject = useCallback(() => {
    if (!selectedObjectId) return;
    setObjects(curr => {
      const src = curr.find(o => o.id === selectedObjectId);
      if (!src) return curr;
      const copy: CreatedObject = {
        ...JSON.parse(JSON.stringify(src)),
        id: uid("obj"),
        name: src.name + " (cópia)",
        position: { x: src.position.x + 0.4, y: src.position.y, z: src.position.z + 0.4 },
        createdAt: Date.now(),
      };
      copy.primitives = copy.primitives.map((p: any) => ({ ...p, id: uid("prim") }));
      pushHistory3D(curr);
      return [...curr, copy];
    });
  }, [selectedObjectId, pushHistory3D]);

  const selectedObject = useMemo(() => objects.find(o => o.id === selectedObjectId) ?? null, [objects, selectedObjectId]);

  // Extrusion from 2D stroke
  const extrudeLastStroke = useCallback(() => {
    const src = selectedStrokeId ? strokes.find(s=>s.id===selectedStrokeId) : strokes[strokes.length-1];
    if (!src || src.points.length < 3) { setStatusMsg("Desenhe/seleciona uma forma no 2D para extrudar."); return; }
    const xs = src.points.map(p=>p.x), ys = src.points.map(p=>p.y);
    const minX=Math.min(...xs), maxX=Math.max(...xs), minY=Math.min(...ys), maxY=Math.max(...ys);
    const cx=(minX+maxX)/2, cy=(minY+maxY)/2;
    const scale = 1 / Math.max(maxX-minX, maxY-minY, 1);
    const pts = src.points.map(p => ({ x: (p.x - cx) * scale, y: -((p.y - cy) * scale) }));
    const simplified = pts.filter((_,i) => i % Math.max(1, Math.floor(pts.length/64)) === 0);
    const obj = createDefaultObject("Extrusão", "extrusion", src.color || color);
    obj.primitives[0].extrusionPoints = simplified;
    obj.primitives[0].extrusionDepth = 0.4;
    obj.primitives[0].scale = { x: 1.5, y: 1.5, z: 1 };
    setObjects(curr => { pushHistory3D(curr); return [...curr, obj]; });
    setSelectedObjectId(obj.id);
    setMode("3d");
    setStatusMsg("Forma extrudada para 3D.");
  }, [strokes, selectedStrokeId, color, pushHistory3D]);

  // --- Gesture mapping ---
  useEffect(() => {
    if (!cameraEnabled.current || !gestureEnabled) { setGesturePointer(null); setGesturePointer3D(null); return; }
    const hands = mediaPipe.hands;
    if (!hands || hands.length === 0) {
      setGestureLabel("Aguardando mão...");
      setGesturePointer(null); setGesturePointer3D(null);
      smoothPosRef.current = null;
      pinchDownRef.current = false;
      return;
    }

    // Two-hand gestures
    if (hands.length >= 2) {
      const a = hands[0].palmPosition;
      const b = hands[1].palmPosition;
      const d = Math.hypot(a.x-b.x, a.y-b.y);
      const angle = Math.atan2(b.y-a.y, b.x-a.x);
      if (twoHandDistRef.current !== null) {
        const dd = d - twoHandDistRef.current;
        if (Math.abs(dd) > 0.003) setGestureScaleDelta(dd * 1.5); else setGestureScaleDelta(0);
      }
      if (twoHandAngleRef.current !== null) {
        const da = angle - twoHandAngleRef.current;
        if (Math.abs(da) > 0.01) setGestureRotateDelta(-da); else setGestureRotateDelta(0);
      }
      twoHandDistRef.current = d;
      twoHandAngleRef.current = angle;
      setGestureLabel("Duas mãos: escala/rotação");
      setGesturePointer(null); setGesturePointer3D(null);
      return;
    } else {
      twoHandDistRef.current = null;
      twoHandAngleRef.current = null;
      setGestureScaleDelta(0);
      setGestureRotateDelta(0);
    }

    const hand = hands[0];
    const palmOpen = isOpenPalm(hand);
    if (palmOpen && !lastPalmOpenRef.current) { palmOpenSinceRef.current = Date.now(); }
    if (palmOpen && lastPalmOpenRef.current) {
      if (Date.now() - palmOpenSinceRef.current > 1200) {
        setGesturePaused(p => { const np = !p; setStatusMsg(np ? "Gestos pausados (palma aberta)." : "Gestos retomados."); return np; });
        palmOpenSinceRef.current = Date.now() + 999999;
      }
    }
    lastPalmOpenRef.current = palmOpen;

    if (gesturePaused) {
      setGestureLabel("Pausado (mostre a palma para retomar)");
      setGesturePointer(null); setGesturePointer3D(null);
      return;
    }

    const indexTip = hand.fingers.find(f=>f.name==="index")?.joints?.[3] ?? hand.palmPosition;
    const raw = { x: 1 - indexTip.x, y: indexTip.y };
    const prev = smoothPosRef.current;
    const alpha = 0.35;
    const smoothed = prev ? { x: prev.x + (raw.x - prev.x) * alpha, y: prev.y + (raw.y - prev.y) * alpha } : raw;
    smoothPosRef.current = smoothed;

    const pinching = isPinching(hand);
    const fist = isFist(hand);
    pinchDownRef.current = pinching;

    if (fist) {
      setGestureLabel("Punho: sem ação");
      setGesturePointer(null); setGesturePointer3D(null);
      lastPalmOpenRef.current = false;
      return;
    }

    if (mode === "2d") {
      if (pinching) {
        setGestureLabel("Pinça: desenhando");
        setGesturePointer({ x: smoothed.x, y: smoothed.y, down: true });
      } else {
        setGestureLabel("Indicador: mova a mão (pinça para desenhar)");
        setGesturePointer({ x: smoothed.x, y: smoothed.y, down: false });
      }
      setGesturePointer3D(null);
    } else {
      if (pinching) {
        setGestureLabel(selectedObjectId ? "Pinça: movendo objeto" : "Pinça: selecione objeto para mover");
        setGesturePointer3D({ x: smoothed.x * 2 - 1, y: -(smoothed.y * 2 - 1), pinching: true });
      } else {
        setGestureLabel("Mão: mirando (pinça para mover objeto)");
        setGesturePointer3D({ x: smoothed.x * 2 - 1, y: -(smoothed.y * 2 - 1), pinching: false });
      }
      setGesturePointer(null);
    }
    lastPalmOpenRef.current = palmOpen;
  }, [mediaPipe.hands, cameraEnabled.current, gestureEnabled, gesturePaused, mode, selectedObjectId]);

  // Build project document
  const buildProject = useCallback((): ProjectData => {
    const thumb = sceneRef.current?.getThumbnail();
    return {
      id: projectId,
      name: projectName,
      mode,
      createdAt,
      updatedAt: Date.now(),
      document: { version: 1, strokes, objects, background: "#0b1020" },
      thumbnailDataUrl: thumb,
    };
  }, [projectId, projectName, mode, createdAt, strokes, objects, sceneRef]);

  const saveLocal = useCallback(async () => {
    setSaving(true);
    try {
      const project = buildProject();
      const item: LibraryItem = {
        id: project.id,
        name: project.name,
        mode: project.mode,
        description: project.mode === "2d" ? "Desenho 2D" : "Cena 3D",
        project,
        createdAt: new Date(createdAt).toISOString(),
        updatedAt: new Date().toISOString(),
        favorite: false,
        thumbnailDataUrl: project.thumbnailDataUrl,
        source: "local",
      };
      await saveProjectEntry(item);
      if (isSupabaseConfigured()) {
        const res = await upsertRemoteCreation(item);
        if (!res.ok) {
          setStatusMsg(`Salvo localmente. Supabase: ${res.error}`);
        } else {
          setStatusMsg("Salvo localmente e no Supabase.");
        }
      } else {
        setStatusMsg("Salvo localmente (Supabase não configurado).");
      }
    } catch (e: any) {
      setStatusMsg(`Erro ao salvar: ${e?.message ?? e}`);
    } finally {
      setSaving(false);
    }
  }, [buildProject, createdAt]);

  const exportPNG = useCallback(() => {
    const canvas = document.querySelector('[data-testid="sketch-canvas"]') as HTMLCanvasElement | null;
    if (!canvas) { setStatusMsg("Canvas 2D não encontrado."); return; }
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url; a.download = `${projectName || "desenho"}.png`; a.click();
    setStatusMsg("PNG exportado.");
  }, [projectName]);

  const exportGLB = useCallback(async () => {
    if (!sceneRef.current) { setStatusMsg("Cena 3D não disponível."); return; }
    try {
      const blob = await sceneRef.current.exportGLB();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `${projectName || "cena"}.glb`; a.click();
      URL.revokeObjectURL(url);
      setStatusMsg("GLB exportado.");
    } catch (e: any) {
      setStatusMsg(`Falha ao exportar GLB: ${e?.message ?? e}`);
    }
  }, [projectName, sceneRef]);

  const handleStartCamera = () => {
    // If camera already enabled, stop it first to reset the stream
    if (cameraEnabled.current) {
      handleStopCamera();
      return;
    }
    cameraEnabled.current = true;
    webcam.start();
  };
  const handleStopCamera = () => {
    webcam.stop();
    cameraEnabled.current = false;
    setGesturePointer(null);
    setGesturePointer3D(null);
    setGesturePaused(false);
    setGestureLabel("Aguardando mão...");
  };

  // -----------------------------------------------------------------
  // RENDER
  // -----------------------------------------------------------------
  return (
    <div className="studio-page">
      <div style={{ display: "grid", gridTemplateColumns: "260px 1fr 320px", gap: 12, alignItems: "start" }}>
        {/* LEFT: tools */}
        <div style={{ gap: 10 }}>
          <div style={{ padding: 12 }} className="card">
            <div className="card-title">Projeto</div>
            <input value={projectName} onChange={e=>setProjectName(e.target.value)} placeholder="Nome da criação" style={{ width:"100%", marginBottom:8 }} />
            <div style={{ gap: 6, flexWrap:"wrap" }}>
              <button style={{ marginBottom: 4 }} className={`btn sm ${mode==="2d"?"primary":"ghost"}`} onClick={()=>setMode("2d")}>2D</button>
              <button style={{ marginBottom: 4 }} className={`btn sm ${mode==="3d"?"primary":"ghost"}`} onClick={()=>setMode("3d")}>3D</button>
              <button style={{ marginBottom: 4 }} className="btn sm ghost" onClick={()=>newProject(mode)} title="Novo">Novo</button>
            </div>
          </div>

          {mode === "2d" ? (
            <div style={{ padding: 12 }} className="card">
              <div className="card-title"><Brush size={14}/> Ferramentas 2D</div>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:6 }}>
                {[
                  {id:"select", label:"Selecionar", icon:MousePointer2},
                  {id:"pen", label:"Lápis", icon:Brush},
                  {id:"eraser", label:"Borracha", icon:Eraser},
                  {id:"line", label:"Linha", icon:Minus},
                  {id:"rect", label:"Retângulo", icon:Square},
                  {id:"circle", label:"Círculo", icon:CircleIcon},
                  {id:"triangle", label:"Triângulo", icon:Triangle},
                ].map((t: any) => {
                  const Icon = t.icon as any;
                  return <button key={t.id} className={`btn sm ${tool===t.id?"primary":"ghost"}`} onClick={()=>setTool(t.id as any)}><Icon size={14}/> {t.label}</button>;
                })}
              </div>
              <div style={{ marginTop: 8 }}>
                <label className="small muted">Cor</label>
                <div style={{ gap:6, flexWrap:"wrap", marginTop: 4 }}>
                  {COLORS.map(c => (
                    <button key={c} onClick={()=>setColor(c)} title={c}
                      style={{ width:24, height:24, borderRadius:6, background:c, border: color===c ? "2px solid #00a8ff" : "1px solid #334", cursor:"pointer" }} />
                  ))}
                  <input type="color" value={color} onChange={e=>setColor(e.target.value)} style={{ width:32, height:28, padding:0, border:"none", background:"transparent" }} />
                </div>
              </div>
              <div style={{ marginTop: 8 }}>
                <label className="small muted">Espessura: {strokeWidth}px</label>
                <input type="range" min={1} max={30} value={strokeWidth} onChange={e=>setStrokeWidth(Number(e.target.value))} style={{ width:"100%" }} />
              </div>
              <div style={{ marginTop: 8, gap:6, flexWrap:"wrap" }}>
                <button className="btn sm ghost" onClick={undo} disabled={!canUndo}><Undo2 size={14}/> Desfazer</button>
                <button className="btn sm ghost" onClick={redo} disabled={!canRedo}><Redo2 size={14}/> Refazer</button>
                <button className="btn sm ghost" onClick={deleteSelectedStroke} disabled={!selectedStrokeId}><Trash2 size={14}/> Excluir</button>
                <button className="btn sm ghost" onClick={clearCanvas}><Trash2 size={14}/> Limpar</button>
              </div>
              <div style={{ marginTop: 8 }}><button style={{width:"100%"}} onClick={extrudeLastStroke}><Box size={14}/> Extrudar para 3D</button></div>
            </div>
          ) : (
            <div style={{ padding: 12 }} className="card">
              <div className="card-title"><Box size={14}/> Objetos 3D</div>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:6 }}>
                <button className="btn sm ghost" onClick={()=>addObject("box")}><Box size={14}/> Cubo</button>
                <button className="btn sm ghost" onClick={()=>addObject("sphere")}><Globe size={14}/> Esfera</button>
                <button className="btn sm ghost" onClick={()=>addObject("cylinder")}><Cylinder size={14}/> Cilindro</button>
                <button className="btn sm ghost" onClick={()=>addObject("cone")}><Cone size={14}/> Cone</button>
                <button className="btn sm ghost" onClick={()=>addObject("pyramid")}><Pyramid size={14}/> Pirâmide</button>
                <button className="btn sm ghost" onClick={()=>addObject("torus")}><Donut size={14}/> Torus</button>
              </div>
              <button style={{width:"100%"}} className="btn sm mt" onClick={addDinosaur}>🦖 Dinossauro (modelo)</button>
              <div style={{ marginTop: 8, gap:6, flexWrap:"wrap" }}>
                <button className="btn sm ghost" onClick={undo} disabled={!canUndo}><Undo2 size={14}/></button>
                <button className="btn sm ghost" onClick={redo} disabled={!canRedo}><Redo2 size={14}/></button>
                <button className="btn sm ghost" onClick={duplicateSelectedObject} disabled={!selectedObjectId}><Copy size={14}/> Duplicar</button>
                <button className="btn sm ghost" onClick={deleteSelectedObject} disabled={!selectedObjectId}><Trash2 size={14}/> Excluir</button>
              </div>
              <div style={{ marginTop: 8, gap:6, alignItems:"center" }}>
                <label className="small muted row" style={{ gap:6 }}><input type="checkbox" checked={gridVisible} onChange={e=>setGridVisible(e.target.checked)} /> Grade</label>
              </div>
            </div>
          )}

          <div style={{ padding: 12 }} className="card">
            <div className="card-title">Salvar & Exportar</div>
            <div style={{ gap:6 }}>
              <button className="btn primary" onClick={saveLocal} disabled={saving}><Save size={14}/> {saving?"Salvando...":"Salvar criação"}</button>
              <button className="btn ghost" onClick={exportPNG}><ImageDown size={14}/> Exportar PNG (2D)</button>
              <button className="btn ghost" onClick={exportGLB} disabled={objects.length===0}><Download size={14}/> Exportar GLB (3D)</button>
              <a to="/library" className="btn ghost" style={{textAlign:"center", textDecoration:"none"}}><Layers size={14}/> Minhas Criações</a>
            </div>
            {statusMsg && <div className="small muted mt" style={{ lineHeight:1.4 }}>{statusMsg}</div>}
          </div>
        </div>

        {/* CENTER: editor */}
        <div style={{ gap: 10 }}>
          <div style={{ padding: 10 }} className="card">
            <div style={{ justifyContent:"space-between", alignItems:"center", marginBottom:8 }} className="row">
              <div style={{ gap:8 }} className="row">
                <span className="badge">{mode === "2d" ? "EDITOR 2D" : "EDITOR 3D"}</span>
                <span className="small muted">{mode==="2d" ? `${strokes.length} traço(s)` : `${objects.length} objeto(s)`}</span>
              </div>
              <div style={{ gap:8 }} className="row">
                {mode==="3d" && <span className="small muted">Arraste objetos / use pinça para mover.</span>}
              </div>
            </div>
            <div style={{ width: "100%", height: 520, borderRadius: 12, overflow: "hidden", border: "1px solid rgba(0,168,255,0.25)", background: "#0b1020", position:"relative" }}>
              {mode === "2d" ? (
                <SketchCanvas
                  strokes={strokes}
                  currentStroke={currentStroke}
                  tool={(tool as any)}
                  color={color}
                  width={strokeWidth}
                  onStrokeStart={onStrokeStart}
                  onStrokeAdd={onStrokeAdd}
                  onStrokeEnd={onStrokeEnd}
                  pointer={gesturePointer}
                  selectedId={selectedStrokeId}
                  onSelect={setSelectedStrokeId}
                />
              ) : (
                <Scene3D
                  ref={sceneRef}
                  objects={objects}
                  selectedId={selectedObjectId}
                  onSelect={setSelectedObjectId}
                  onTransform={commitObjectTransform}
                  gridVisible={gridVisible}
                  background="#0b1020"
                  gesturePointer={gesturePointer3D}
                  gestureRotateDelta={gestureRotateDelta}
                  gestureScaleDelta={gestureScaleDelta}
                />
              )}
            </div>
          </div>

          {mode === "3d" && selectedObject && (
            <div style={{ padding: 12 }} className="card">
              <div className="card-title">Propriedades do objeto</div>
              <div style={{ gap: 8, flexWrap:"wrap" }} className="row">
                <label className="small muted">Nome <input value={selectedObject.name} onChange={e=>updateObject(selectedObject.id,"name",e.target.value)} style={{width:160}}/></label>
                <label className="small muted">Cor <input type="color" value={selectedObject.color} onChange={e=>updateObject(selectedObject.id,"color",e.target.value)}/></label>
                <label className="small muted row" style={{gap:4}}><input type="checkbox" checked={selectedObject.visible} onChange={e=>updateObject(selectedObject.id,"visible",e.target.checked)}/> Visível</label>
              </div>
              <div style={{ marginTop: 10 }}>
                {propInput("Posição X", (selectedObject.position as any).x, v => updateObject(selectedObject.id,"position", { x: v, y: selectedObject.position.y, z: selectedObject.position.z }))}
                {propInput("Posição Y", (selectedObject.position as any).y, v => updateObject(selectedObject.id,"position", { x: selectedObject.position.x, y: v, z: selectedObject.position.z }))}
                {propInput("Posição Z", (selectedObject.position as any).z, v => updateObject(selectedObject.id,"position", { x: selectedObject.position.x, y: selectedObject.position.y, z: v }))}
                {propInput("Rotação X", (selectedObject.rotation as any).x, v => updateObject(selectedObject.id,"rotation", { x: v, y: selectedObject.rotation.y, z: selectedObject.rotation.z }))}
                {propInput("Rotação Y", (selectedObject.rotation as any).y, v => updateObject(selectedObject.id,"rotation", { x: selectedObject.rotation.x, y: v, z: selectedObject.rotation.z }))}
                {propInput("Rotação Z", (selectedObject.rotation as any).z, v => updateObject(selectedObject.id,"rotation", { x: selectedObject.rotation.x, y: selectedObject.rotation.y, z: v }))}
                {propInput("Escala X", (selectedObject.scale as any).x, v => updateObject(selectedObject.id,"scale", { x: v, y: selectedObject.scale.y, z: selectedObject.scale.z }))}
                {propInput("Escala Y", (selectedObject.scale as any).y, v => updateObject(selectedObject.id,"scale", { x: selectedObject.scale.x, y: v, z: selectedObject.scale.z }))}
                {propInput("Escala Z", (selectedObject.scale as any).z, v => updateObject(selectedObject.id,"scale", { x: selectedObject.scale.x, y: selectedObject.scale.y, z: v }))}
              </div>
            </div>
          )}

          {mode === "2d" && selectedStrokeId && (
            <div style={{ padding: 12 }} className="card">
              <div style={{ justifyContent:"space-between", alignItems:"center" }} className="row">
                <div className="card-title" style={{margin:0}}>Traço selecionado</div>
                <div style={{gap:6}} className="row">
                  <button className="btn sm ghost" onClick={deleteSelectedStroke}><Trash2 size={14}/> Excluir</button>
                  <button className="btn sm ghost" onClick={()=>setSelectedStrokeId(null)}>Desselecionar</button>
                </div>
              </div>
              <div className="small muted mt">Dica: selecione uma forma desenhada e clique em "Extrudar para 3D" para transformá-la em objeto.</div>
            </div>
          )}
        </div>

        {/* RIGHT: webcam + diagnostics */}
        <div style={{ gap: 10 }}>
          <div style={{ padding: 12 }} className="card">
            <div className="card-title"><Camera size={14}/> Webcam & Gestos</div>
            <div style={{ width: "100%", height: 240, borderRadius: 10, overflow: "hidden", background: "#000", border:"1px solid rgba(0,168,255,0.2)", position:"relative" }}>
              {cameraEnabled.current ? (
                <WebcamView videoRef={webcam.videoRef} hands={mediaPipe.hands} gestureLabel={gestureLabel} paused={gesturePaused} />
              ) : (
                <div style={{display:"flex",alignItems:"center",justifyContent:"center",height:"100%",flexDirection:"column",gap:8,color:"#8fa8c8",padding:16,textAlign:"center"}}>
                  <Camera size={36} />
                  <div className="small">A câmera só será ativada quando você clicar em "Iniciar câmera".</div>
                </div>
              )}
            </div>
            <div style={{ gap:6, flexWrap:"wrap" }} className="row">
              {!cameraEnabled.current ? (
                <button className="btn primary sm" onClick={handleStartCamera}><Camera size={14}/> Iniciar câmera</button>
              ) : (
                <button className="btn ghost sm" onClick={handleStopCamera}>Desligar câmera</button>
              )}
              <button style={{ marginLeft: 4 }} className={`btn sm ${gestureEnabled?"ghost":"primary"}`} onClick={()=>setGestureEnabled(g=>!g)}><Hand size={14}/> {gestureEnabled?"Gestos ON":"Gestos OFF"}</button>
            </div>
            {webcam.devices.length > 0 && (
              <div className="mt">
                <label className="small muted">Câmera</label>
                <select style={{ width:"100%", marginTop: 4 }} value={webcam.selectedDeviceId} onChange={async (e)=>{
                  webcam.selectedDeviceId = e.target.value as string;
                  if (cameraEnabled.current) await webcam.start(e.target.value as string);
                }}>
                  {webcam.devices.map((d: any) => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
                </select>
              </div>
            )}
            {webcam.error && <div className="small mt" style={{ color:"#f87171", lineHeight:1.4 }}>{webcam.error}</div>}
            {webcam.status === "requesting" && <div className="small mt">Solicitando permissão da câmera...</div>}
            <div className="small muted mt" style={{ lineHeight:1.5 }}>
              <b>Gestos:</b> indicador = cursor · pinça = desenhar/pegar · soltar pinça = soltar · palma aberta (segurar) = pausar/retomar · duas mãos = escala/rotação.
            </div>
          </div>

          <DiagnosticsPanel
            stats={null}
            handsDetected={mediaPipe.hands.length}
            recognitionState={mediaPipe.status === "running" ? "Reconhecendo" : mediaPipe.status === "loading" ? "Carregando modelo..." : mediaPipe.status === "error" ? "Erro" : "Parado"}
            latencyMs={null}
            gpuState={"WebGL"}
            mediaPipeStatus={mediaPipe.status}
            mediaPipeError={mediaPipe.error}
          />
          <div style={{ padding: 10 }} className="card">
            <div className="small muted">FPS detecção: <span className="mono">{mediaPipe.fps}</span> | Modo: {mode.toUpperCase()} | Gestos: {gesturePaused ? "PAUSADO" : "ATIVO"}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function propInput(name: string, value: any, onChange: (v: any) => void) {
  return (
    <div style={{ gap: 4, marginBottom: 4 }} className="row">
      <label className="small muted" style={{ width: 14 }}>{name}</label>
      <input
        type="number"
        step={0.1}
        value={Number((value as any)?.toFixed(2) || 0)}
        onChange={e => onChange(parseFloat(e.target.value) || 0)}
        style={{ width: '100%' }}
      />
    </div>
  );
}