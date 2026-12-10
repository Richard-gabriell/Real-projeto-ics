import { useEffect, useRef, useState } from "react";
import { Hands, HAND_CONNECTIONS, type NormalizedLandmark, type Results } from "@mediapipe/hands";
import type { HandState, MeshData, Vec3 } from "../../types/hand";

export type MediaPipeStatus = "idle" | "loading" | "running" | "error";

export interface UseMediaPipeHandsResult {
  hands: HandState[];
  status: MediaPipeStatus;
  error: string | null;
}

const HANDS_BASE_URL = "/mediapipe/";
const MODEL_KEY_PREFIX = "third_party/mediapipe/modules/hand_landmark/";

const FINGER_GROUPS: Array<{ name: "thumb" | "index" | "middle" | "ring" | "pinky"; indices: number[] }> = [
  { name: "thumb", indices: [1, 2, 3, 4] },
  { name: "index", indices: [5, 6, 7, 8] },
  { name: "middle", indices: [9, 10, 11, 12] },
  { name: "ring", indices: [13, 14, 15, 16] },
  { name: "pinky", indices: [17, 18, 19, 20] },
];

const FINGER_REFERENCE_LENGTH = 0.15;

function toAssetUrl(path: string): string {
  const clean = path.replace(/^\/+/, "");
  const withoutModelPrefix = clean.startsWith(MODEL_KEY_PREFIX) ? clean.slice(MODEL_KEY_PREFIX.length) : clean;
  return `${HANDS_BASE_URL}${withoutModelPrefix}`;
}

function distance(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z ?? 0) - (b.z ?? 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function buildMesh(joints: NormalizedLandmark[]): MeshData {
  const positions: number[] = [];
  for (const joint of joints) {
    positions.push(joint.x, joint.y, joint.z);
  }
  const faces: number[] = [];
  const ref = { x: 0, y: 0, z: 1 };
  for (let i = 0; i < joints.length - 1; i += 1) {
    const a = joints[i];
    const b = joints[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const boneLength = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (boneLength < 1e-6) {
      continue;
    }
    let side = { x: dy * ref.z - dz * ref.y, y: dz * ref.x - dx * ref.z, z: dx * ref.y - dy * ref.x };
    let sideLength = Math.sqrt(side.x * side.x + side.y * side.y + side.z * side.z);
    if (sideLength < 1e-6) {
      side = { x: -dy, y: -dz, z: -dx };
      const norm = Math.sqrt(side.x * side.x + side.y * side.y + side.z * side.z) || 1;
      side = { x: side.x / norm, y: side.y / norm, z: side.z / norm };
    } else {
      side = { x: side.x / sideLength, y: side.y / sideLength, z: side.z / sideLength };
    }
    const width = 0.3 * boneLength;
    const vA = positions.length / 3;
    positions.push(a.x, a.y, a.z);
    const vB = positions.length / 3;
    positions.push(b.x, b.y, b.z);
    const vBs = positions.length / 3;
    positions.push(b.x + side.x * width, b.y + side.y * width, b.z + side.z * width);
    const vAs = positions.length / 3;
    positions.push(a.x + side.x * width, a.y + side.y * width, a.z + side.z * width);
    faces.push(vA, vB, vBs);
    faces.push(vA, vBs, vAs);
  }
  return { positions, faces };
}

function toHandState(handIndex: number, label: "Left" | "Right", score: number, results: Results): HandState | null {
  const landmarkLists = results.multiHandLandmarks;
  if (!landmarkLists || !landmarkLists[handIndex] || landmarkLists[handIndex].length < 21) {
    return null;
  }
  const lms = landmarkLists[handIndex];
  const joints: Vec3[] = lms.map((lm) => ({ x: lm.x, y: lm.y, z: lm.z ?? 0 }));
  const fingers = FINGER_GROUPS.map((group) => {
    const fingerJoints = group.indices.map((i) => ({ x: lms[i].x, y: lms[i].y, z: lms[i].z ?? 0 }));
    let curl = 0;
    let extension = 0;
    if (fingerJoints.length >= 2) {
      const first = fingerJoints[0];
      const last = fingerJoints[fingerJoints.length - 1];
      const boneLength = Math.hypot(last.x - first.x, last.y - first.y, last.z - first.z);
      if (boneLength > 1e-6) {
        curl = Math.min(1, Math.max(0, 1 - boneLength / FINGER_REFERENCE_LENGTH));
        extension = Math.min(1, Math.max(0, boneLength / FINGER_REFERENCE_LENGTH));
      }
    }
    return {
      name: group.name,
      joints: fingerJoints,
      metacarpal: fingerJoints[0],
      direction: { x: 0, y: 0, z: 0 },
      curl,
      extension,
    };
  });
  const palm = { x: joints[0].x, y: joints[0].y, z: joints[0].z };
  const pinchDistance = distance(lms[4], lms[8]);
  const spreadDistance = distance(lms[5], lms[9]);
  const mesh = buildMesh(lms);
  return {
    id: `mp-${label}-${handIndex}`,
    label: label === "Left" ? "left" : "right",
    confidence: score,
    palmPosition: { x: palm.x, y: palm.y, z: palm.z },
    palmOrientation: [0, 0, 0, 1],
    fingers,
    fingerAngles: [],
    fingerDistances: [],
    pinchDistance,
    spreadDistance,
    mesh,
  };
}

export function useMediaPipeHands(videoRef: { current: HTMLVideoElement | null }, enabled: boolean): UseMediaPipeHandsResult {
  const [hands, setHands] = useState<HandState[]>([]);
  const [status, setStatus] = useState<MediaPipeStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const solutionRef = useRef<Hands | null>(null);
  const rafRef = useRef<number>(0);
  const statusRef = useRef<MediaPipeStatus>("idle");
  const sendingRef = useRef(false);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    if (!enabled) {
      setHands([]);
      setStatus("idle");
      setError(null);
      statusRef.current = "idle";
      return;
    }
    const videoEl = videoRef.current;
    if (!videoEl) {
      return;
    }
    let cancelled = false;
    setStatus("loading");
    statusRef.current = "loading";
    setError(null);
    const solution = new Hands({ locateFile: (path: string) => toAssetUrl(path) });
    solutionRef.current = solution;
    solution.onResults((results: Results) => {
      if (cancelled) {
        return;
      }
      const landmarkLists = results.multiHandLandmarks ?? [];
      const multiHandedness = results.multiHandedness ?? [];
      const detected: HandState[] = [];
      for (let i = 0; i < landmarkLists.length; i += 1) {
        const hand = toHandState(i, multiHandedness[i]?.label ?? "Left", multiHandedness[i]?.score ?? 0.9, results);
        if (hand) {
          detected.push(hand);
        }
      }
      setHands(detected);
    });
    solution.setOptions({
      maxNumHands: 2,
      modelComplexity: 0,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5,
      selfieMode: true,
    });
    const loop = () => {
      if (cancelled) {
        return;
      }
      const activeSolution = solutionRef.current;
      const currentVideo = videoRef.current;
      if (
        !sendingRef.current &&
        activeSolution &&
        currentVideo &&
        currentVideo.readyState >= 2 &&
        currentVideo.videoWidth > 0 &&
        currentVideo.videoHeight > 0
      ) {
        sendingRef.current = true;
        void activeSolution
          .send({ image: currentVideo })
          .catch((err: unknown) => {
            if (!cancelled && statusRef.current !== "error") {
              statusRef.current = "error";
              setError(err instanceof Error ? err.message : "MediaPipe parou durante o processamento da frame.");
              setStatus("error");
            }
          })
          .finally(() => {
            sendingRef.current = false;
          });
      }
      rafRef.current = window.requestAnimationFrame(loop);
    };

    solution
      .initialize()
      .then(() => {
        if (cancelled) {
          return;
        }
        statusRef.current = "running";
        setStatus("running");
        rafRef.current = window.requestAnimationFrame(loop);
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        statusRef.current = "error";
        setError(err instanceof Error ? err.message : "Falha ao inicializar o MediaPipe Hands.");
        setStatus("error");
      });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafRef.current);
      const current = solutionRef.current;
      solutionRef.current = null;
      if (current) {
        try {
          void current.close();
        } catch {
          // ignore close errors during teardown
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, videoRef]);

  return { hands, status, error };
}
