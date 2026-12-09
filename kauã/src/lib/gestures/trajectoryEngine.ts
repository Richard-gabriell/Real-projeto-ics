export interface TrajectoryPoint {
  x: number;
  y: number;
  z: number;
  t: number;
}

export type TrajectoryShapeKind =
  | "line"
  | "circle"
  | "triangle"
  | "square"
  | "star"
  | "spiral"
  | "polygon"
  | "free";

export interface TrajectoryShape {
  kind: TrajectoryShapeKind;
  points: TrajectoryPoint[];
  confidence: number;
  parameters?: Record<string, number>;
}

interface EngineState {
  points: TrajectoryPoint[];
  maxPoints: number;
  startedAt: number | null;
  gestureType: string | null;
}

const MAX_POINTS = 512;

export function createTrajectoryEngine() {
  let state: EngineState = { points: [], maxPoints: MAX_POINTS, startedAt: null, gestureType: null };

  function reset() {
    state = { points: [], maxPoints: MAX_POINTS, startedAt: null, gestureType: null };
  }

  function start(gestureType: string) {
    state = { points: [], maxPoints: MAX_POINTS, startedAt: Date.now(), gestureType };
  }

  function add(point: TrajectoryPoint) {
    if (!state.startedAt) {
      state.startedAt = Date.now();
      state.points = [point];
      return;
    }
    const last = state.points[state.points.length - 1];
    const dx = point.x - last.x;
    const dy = point.y - last.y;
    const dz = point.z - last.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < 0.005) {
      return;
    }
    state.points.push(point);
    if (state.points.length > state.maxPoints) {
      state.points = state.points.slice(state.points.length - state.maxPoints);
    }
  }

  function end(): TrajectoryShape | null {
    if (!state.startedAt || state.points.length < 2) {
      reset();
      return null;
    }
    const shape = detectShape(state.points, state.gestureType);
    reset();
    return shape;
  }

  function detectShape(points: TrajectoryPoint[], gestureType: string | null): TrajectoryShape {
    const pts = [...points].sort((a, b) => a.t - b.t);
    const shapeKind = gestureType ?? classifyByGeometry(pts);
    const lineLength = computeLength(pts);
    const confidence = Math.min(0.98, 0.55 + pts.length * 0.04);

    if (shapeKind === "line") {
      return { kind: "line", points: pts, confidence, parameters: { length: lineLength } };
    }
    if (shapeKind === "circle") {
      const center = estimateCircleCenter(pts);
      const radius = estimateRadius(pts, center);
      return { kind: "circle", points: pts, confidence, parameters: { radius, centerX: center.x, centerY: center.y, centerZ: center.z } };
    }
    if (shapeKind === "triangle") {
      const pts2 = [...pts].sort((a, b) => a.t - b.t);
      const tri = [...pts2.slice(0, 3), pts2[0]];
      return { kind: "triangle", points: tri, confidence, parameters: { vertices: 3 } };
    }
    if (shapeKind === "square") {
      const center = estimateCircleCenter(pts);
      const radius = estimateRadius(pts, center);
      return { kind: "square", points: pts, confidence, parameters: { size: radius * 2 } };
    }
    if (shapeKind === "star") {
      const center = estimateCircleCenter(pts);
      const outer = estimateRadius(pts, center);
      const inner = outer * 0.45;
      const star = buildStar(center, outer, inner, 5);
      return { kind: "star", points: star, confidence, parameters: { spikes: 5 } };
    }
    if (shapeKind === "spiral") {
      const center = estimateCircleCenter(pts);
      const radius = estimateRadius(pts, center);
      const spiral = buildSpiral(center, radius);
      return { kind: "spiral", points: spiral, confidence, parameters: { turns: 1.5 } };
    }
    return { kind: "free", points: pts, confidence };
  }

  function computeLength(points: TrajectoryPoint[]): number {
    let total = 0;
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1];
      const b = points[i];
      total += Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2 + (b.z - a.z) ** 2);
    }
    return total;
  }

  function estimateCircleCenter(points: TrajectoryPoint[]): { x: number; y: number; z: number } {
    const cx = points.reduce((acc, p) => acc + p.x, 0) / points.length;
    const cy = points.reduce((acc, p) => acc + p.y, 0) / points.length;
    const cz = points.reduce((acc, p) => acc + p.z, 0) / points.length;
    return { x: cx, y: cy, z: cz };
  }

  function estimateRadius(points: TrajectoryPoint[], center: { x: number; y: number; z: number }): number {
    let maxR = 0;
    points.forEach((p) => {
      const r = Math.sqrt((p.x - center.x) ** 2 + (p.y - center.y) ** 2 + (p.z - center.z) ** 2);
      if (r > maxR) {
        maxR = r;
      }
    });
    return maxR || 0.1;
  }

  function buildStar(center: { x: number; y: number; z: number }, outer: number, inner: number, spikes: number): TrajectoryPoint[] {
    const points: TrajectoryPoint[] = [];
    const total = spikes * 2;
    for (let i = 0; i < total; i += 1) {
      const angle = (Math.PI * 2 * i) / total - Math.PI / 2;
      const radius = i % 2 === 0 ? outer : inner;
      points.push({ x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle), z: center.z, t: Date.now() + i });
    }
    return points;
  }

  function buildSpiral(center: { x: number; y: number; z: number }, maxRadius: number): TrajectoryPoint[] {
    const points: TrajectoryPoint[] = [];
    const turns = 1.5;
    for (let i = 0; i <= 40; i += 1) {
      const t = i / 40;
      const angle = t * turns * Math.PI * 2;
      const radius = maxRadius * t;
      points.push({ x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle), z: center.z + radius * 0.35 * Math.sin(t * 6), t: Date.now() + i });
    }
    return points;
  }

  function classifyByGeometry(points: TrajectoryPoint[]): TrajectoryShapeKind {
    if (points.length < 2) {
      return "free";
    }
    const first = points[0];
    const last = points[points.length - 1];
    const closed = Math.hypot(last.x - first.x, last.y - first.y, last.z - first.z) < 0.08;
    if (closed && points.length >= 3) {
      const turns = countTurns(points);
      if (turns === 3) {
        return "triangle";
      }
      if (turns >= 4) {
        return "square";
      }
      if (turns > 2) {
        return "circle";
      }
    }
    const kind = points.length <= 2 ? "line" : "free";
    return kind;
  }

  function countTurns(points: TrajectoryPoint[]): number {
    let turns = 0;
    const sampled = points.length > 24 ? samplePoints(points, 24) : points;
    for (let i = 2; i < sampled.length; i += 1) {
      const a = Math.atan2(sampled[i - 1].y, sampled[i - 1].x) - Math.atan2(sampled[i - 2].y, sampled[i - 2].x);
      if (Math.abs(normalizeAngle(a)) > 0.35) {
        turns += 1;
      }
    }
    return turns;
  }

  function samplePoints(points: TrajectoryPoint[], count: number): TrajectoryPoint[] {
    const step = Math.max(1, Math.floor(points.length / count));
    const out: TrajectoryPoint[] = [];
    for (let i = 0; i < points.length; i += step) {
      out.push(points[i]);
    }
    return out;
  }

  function normalizeAngle(a: number): number {
    let v = a;
    while (v > Math.PI) {
      v -= Math.PI * 2;
    }
    while (v < -Math.PI) {
      v += Math.PI * 2;
    }
    return v;
  }

  return { start, add, end, reset };
}

export function createDefaultTrajectoryEngine() {
  return createTrajectoryEngine();
}
