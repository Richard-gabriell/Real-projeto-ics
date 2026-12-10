import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { GestureCommand } from "../types/hand";
import type { ProjectData } from "../types/project";
import type { LibraryItem } from "../types/library";

export interface SensitivitySettings {
  draw: number;
  grab: number;
  confirm: number;
  zoom: number;
  rotation: number;
}

export interface PerformanceSettings {
  mode: "performance" | "balanced" | "quality";
  maxHands: number;
  frameRate: number;
}

export interface VisualSettings {
  background: string;
  accent: string;
  showMesh: boolean;
  showSkeleton: boolean;
}

export interface StudioState {
  project: ProjectData;
  gestures: GestureCommand[];
  history: ProjectData[];
  future: ProjectData[];
  sensitivity: SensitivitySettings;
  performance: PerformanceSettings;
  visual: VisualSettings;
}

interface StudioContextValue extends StudioState {
  setProject: (project: ProjectData) => void;
  undo: () => void;
  redo: () => void;
  clearHistory: () => void;
  setGestures: (gestures: GestureCommand[]) => void;
  updateSensitivity: (patch: Partial<SensitivitySettings>) => void;
  updatePerformance: (patch: Partial<PerformanceSettings>) => void;
  updateVisual: (patch: Partial<VisualSettings>) => void;
}

const DEFAULT_PROJECT: ProjectData = {
  id: "project-default",
  name: "Projetos",
  mode: "3d",
  createdAt: Date.now(),
  updatedAt: Date.now(),
  strokes: [],
  objects: [],
  colors: ["#005bff", "#00a8ff", "#eaf4ff"],
};

const DEFAULT_VALUE: StudioContextValue = {
  project: DEFAULT_PROJECT,
  gestures: [],
  history: [],
  future: [],
  sensitivity: { draw: 0.8, grab: 0.8, confirm: 0.8, zoom: 0.8, rotation: 0.8 },
  performance: { mode: "balanced", maxHands: 2, frameRate: 30 },
  visual: { background: "#05070d", accent: "#005bff", showMesh: true, showSkeleton: true },
  setProject: () => undefined,
  undo: () => undefined,
  redo: () => undefined,
  clearHistory: () => undefined,
  setGestures: () => undefined,
  updateSensitivity: () => undefined,
  updatePerformance: () => undefined,
  updateVisual: () => undefined,
};

const StudioContext = createContext<StudioContextValue | null>(null);

export function StudioProvider({ children }: { children: ReactNode }) {
  const [project, setProjectState] = useState<ProjectData>(DEFAULT_PROJECT);
  const [gestures, setGestures] = useState<GestureCommand[]>([]);
  const [history, setHistory] = useState<ProjectData[]>([]);
  const [future, setFuture] = useState<ProjectData[]>([]);
  const [sensitivity, setSensitivity] = useState<SensitivitySettings>(DEFAULT_VALUE.sensitivity);
  const [performance, setPerformance] = useState<PerformanceSettings>(DEFAULT_VALUE.performance);
  const [visual, setVisual] = useState<VisualSettings>(DEFAULT_VALUE.visual);

  const setProject = useCallback((next: ProjectData) => {
    setProjectState((prev) => {
      const snapshot: ProjectData = { ...prev, ...next, updatedAt: Date.now() };
      setHistory((h) => [...h.slice(-49), prev]);
      setFuture([]);
      return snapshot;
    });
  }, []);

  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) {
        return h;
      }
      const previous = h[h.length - 1];
      setFuture((f) => [DEFAULT_PROJECT, ...f].slice(0, 50));
      setProjectState((prev) => ({ ...prev, ...previous, updatedAt: Date.now() }));
      return h.slice(0, -1);
    });
  }, []);

  const redo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) {
        return f;
      }
      const next = f[0];
      setHistory((h) => [...h.slice(-49), DEFAULT_PROJECT].slice(-50));
      setProjectState((prev) => ({ ...prev, ...next, updatedAt: Date.now() }));
      return f.slice(1);
    });
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
    setFuture([]);
  }, []);

  const value = useMemo<StudioContextValue>(
    () => ({
      project,
      gestures,
      history,
      future,
      sensitivity,
      performance,
      visual,
      setProject,
      undo,
      redo,
      clearHistory,
      setGestures,
      updateSensitivity: (patch) => setSensitivity((s) => ({ ...s, ...patch })),
      updatePerformance: (patch) => setPerformance((p) => ({ ...p, ...patch })),
      updateVisual: (patch) => setVisual((v) => ({ ...v, ...patch })),
    }),
    [project, gestures, history, future, sensitivity, performance, visual, setProject, undo, redo, clearHistory]
  );

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error("useStudio deve ser usado dentro de StudioProvider.");
  }
  return ctx;
}

export function useLibrary(): { items: LibraryItem[]; reload: () => void; add: (item: LibraryItem) => void; remove: (id: string) => void; duplicate: (id: string) => void } {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const reload = useCallback(() => undefined, []);
  const add = useCallback((item: LibraryItem) => undefined, []);
  const remove = useCallback((id: string) => undefined, []);
  const duplicate = useCallback((id: string) => undefined, []);
  return { items, reload, add, remove, duplicate };
}
