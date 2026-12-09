export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface MeshData {
  positions: number[];
  faces: number[];
}

export interface FingerState {
  name: "thumb" | "index" | "middle" | "ring" | "pinky";
  joints: Vec3[];
  metacarpal: Vec3;
  direction: Vec3;
  curl: number;
  extension: number;
}

export interface HandState {
  id: string;
  label: "left" | "right";
  confidence: number;
  palmPosition: Vec3;
  palmOrientation: number[];
  fingers: FingerState[];
  fingerAngles: number[];
  fingerDistances: number[];
  pinchDistance: number;
  spreadDistance: number;
  mesh?: MeshData;
}

export interface GestureCommand {
  type: string;
  confidence: number;
  source: "gesture" | "custom" | "trajectory";
  parameters?: Record<string, number | string>;
}

export interface HandStats {
  fps: number;
  latencyMs: number;
  processingMs: number;
  handsDetected: number;
  trackingQuality: number;
}

export interface HandTrackingUpdate {
  type: "hand_update";
  frameId: number;
  hands: HandState[];
  gestures: GestureCommand[];
  stats: HandStats;
}
