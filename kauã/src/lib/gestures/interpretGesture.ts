import type { FingerState, GestureCommand, HandState, Vec3 } from "../../types/hand";

export interface GestureInput {
  hand: HandState;
  previousHand: HandState | null;
  twoHands: HandState[];
  sensitivity: number;
}

const FINGER_ORDER: FingerState["name"][] = ["thumb", "index", "middle", "ring", "pinky"];

function fingerByName(hand: HandState, name: FingerState["name"]): FingerState | undefined {
  return hand.fingers.find((f) => f.name === name);
}

function distance(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function fingerExtension(f: FingerState): number {
  return f.extension;
}

function fingerCurl(f: FingerState): number {
  return f.curl;
}

function averageCurl(hand: HandState): number {
  const curls = hand.fingers.map((f) => f.curl);
  const sum = curls.reduce((acc, v) => acc + v, 0);
  return sum / Math.max(1, curls.length);
}

function isPointingUp(hand: HandState, sensitivity: number): boolean {
  const index = fingerByName(hand, "index");
  const middle = fingerByName(hand, "middle");
  if (!index || !middle) {
    return false;
  }
  const pointing = index.extension > 0.72 && middle.extension > 0.72 && index.curl < 0.25 && middle.curl < 0.25;
  return pointing && hand.palmPosition.y > -0.05;
}

function isPinching(hand: HandState, sensitivity: number): boolean {
  const pinch = hand.pinchDistance;
  const threshold = 0.12 * Math.max(1, 1 / Math.max(0.5, sensitivity));
  const thumb = fingerByName(hand, "thumb");
  const index = fingerByName(hand, "index");
  const ok = (thumb !== undefined) && (index !== undefined) && pinch < threshold;
  return ok && averageCurl(hand) > 0.25;
}

function isOpenHand(hand: HandState): boolean {
  const open = hand.fingers.every((f) => f.extension > 0.6);
  const loose = averageCurl(hand) < 0.3;
  return open && loose;
}

function isClosedHand(hand: HandState): boolean {
  const closed = hand.fingers.every((f) => f.curl > 0.7);
  const tight = averageCurl(hand) > 0.75;
  return closed && tight;
}

function centroid(hand: HandState): Vec3 {
  const positions: Vec3[] = [hand.palmPosition];
  hand.fingers.forEach((f) => {
    if (f.joints.length > 0) {
      positions.push(f.joints[f.joints.length - 1]);
    }
  });
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  positions.forEach((p) => {
    sumX += p.x;
    sumY += p.y;
    sumZ += p.z;
  });
  const count = positions.length;
  return { x: sumX / count, y: sumY / count, z: sumZ / count };
}

function velocity(hand: HandState, previousHand: HandState | null): Vec3 {
  if (!previousHand) {
    return { x: 0, y: 0, z: 0 };
  }
  const current = centroid(hand);
  const previous = centroid(previousHand);
  const dt = 0.033;
  const raw = {
    x: (current.x - previous.x) / dt,
    y: (current.y - previous.y) / dt,
    z: (current.z - previous.z) / dt,
  };
  const magnitude = Math.sqrt(raw.x * raw.x + raw.y * raw.y + raw.z * raw.z);
  const scale = magnitude > 0 ? 1 / magnitude : 1;
  return { x: raw.x * scale, y: raw.y * scale, z: raw.z * scale };
}

function distanceBetween(a: HandState, b: HandState): number {
  const pa = centroid(a);
  const pb = centroid(b);
  const dx = pa.x - pb.x;
  const dy = pa.y - pb.y;
  const dz = pa.z - pb.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function emit(type: string, confidence: number, parameters?: Record<string, number | string>): GestureCommand {
  return { type, confidence, source: "gesture", parameters };
}

export function interpretHand(input: GestureInput): GestureCommand[] {
  const commands: GestureCommand[] = [];
  const { hand, sensitivity } = input;
  const s = Math.max(0.3, sensitivity);

  if (hand.confidence < 0.55) {
    return commands;
  }

  if (isOpenHand(hand)) {
    commands.push(emit("release", 0.85));
  }

  if (isClosedHand(hand)) {
    commands.push(emit("confirm", 0.8));
  }

  if (isPinching(hand, s)) {
    commands.push(emit("grab", 0.78));
  }

  if (isPointingUp(hand, s)) {
    commands.push(emit("draw", 0.82, { finger: "index" }));
  }

  const vel = velocity(hand, input.previousHand);
  const speed = Math.sqrt(vel.x * vel.x + vel.y * vel.y + vel.z * vel.z);

  const other = input.twoHands.find((h) => h.id !== hand.id);
  if (other) {
    const interHandDistance = distanceBetween(hand, other);
    if (interHandDistance > 0.28) {
      commands.push(emit("zoomIn", 0.7));
    } else if (interHandDistance < 0.14) {
      commands.push(emit("zoomOut", 0.7));
    }
  }

  if (speed > 0.05) {
    commands.push(emit("move", 0.6, { speed }));
  }

  return commands;
}

export const GESTURE_LABELS: Record<string, string> = {
  draw: "Desenhar",
  grab: "Pegar",
  release: "Liberar",
  confirm: "Confirmar",
  cancel: "Cancelar",
  move: "Mover",
  zoomIn: "Ampliar",
  zoomOut: "Reduzir",
  rotateCW: "Rotacionar horaria",
  rotateCCW: "Rotacionar anti-horaria",
  circle: "Circulo",
  triangle: "Triangulo",
  square: "Quadrado",
  star: "Estrela",
  spiral: "Espiral",
};
