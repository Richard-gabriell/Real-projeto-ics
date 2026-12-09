export interface SketchStroke {
  id: string;
  tool: "pen" | "line" | "circle" | "triangle" | "square" | "free";
  points: Array<{ x: number; y: number }>;
  color: string;
  width: number;
  createdAt: number;
}

export interface ShapePrimitive {
  id: string;
  kind: "box" | "sphere" | "cylinder" | "cone" | "torus";
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  scale: { x: number; y: number; z: number };
  color: string;
  opacity: number;
}

export interface CreatedObject {
  id: string;
  name: string;
  kind: "sketch" | "primitive" | "assembled";
  strokes?: SketchStroke[];
  primitives?: ShapePrimitive[];
  color: string;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  scale: { x: number; y: number; z: number };
  createdAt: number;
}

export interface ProjectData {
  id: string;
  name: string;
  mode: "2d" | "3d";
  createdAt: number;
  updatedAt: number;
  strokes: SketchStroke[];
  objects: CreatedObject[];
  colors: string[];
}
