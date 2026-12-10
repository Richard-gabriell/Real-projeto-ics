import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { HandState } from "../../types/hand";
import type { CreatedObject } from "../../types/project";
import { renderHandSkeleton, updateHandMesh } from "../../lib/three/HandMeshRenderer";
import { createPrimitiveObject } from "../../lib/creation/threeObjectFactory";
import { createScene, disposeScene, type SceneHandle } from "../../lib/three/SceneManager";

interface HandOverlay3DProps {
  hand: HandState | null;
  showMesh: boolean;
  showSkeleton: boolean;
  objects?: CreatedObject[];
}

export default function HandOverlay3D({ hand, showMesh, showSkeleton, objects = [] }: HandOverlay3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<SceneHandle | null>(null);
  const groupsRef = useRef<Map<string, THREE.Group>>(new Map());
  const handRef = useRef<HandState | null>(null);
  handRef.current = hand;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const handle = createScene(canvas);
    sceneRef.current = handle;
    const group = new THREE.Group();
    group.position.y = 0.35;
    handle.scene.add(group);
    groupsRef.current.set("default", group);

    const camera = handle.camera;
    camera.position.set(0, 0.3, 0.8);
    camera.lookAt(0, 0.3, 0);

    return () => {
      disposeScene(handle);
      sceneRef.current = null;
      groupsRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const handle = sceneRef.current;
    const group = groupsRef.current.get("default");
    if (!handle || !group) {
      return;
    }
    group.clear();
    (objects ?? []).forEach((object) => {
      const meshes = createPrimitiveObject(object.primitives ?? []);
      meshes.forEach((mesh) => group.add(mesh));
    });
  }, [objects]);

  useEffect(() => {
    const handle = sceneRef.current;
    const group = groupsRef.current.get("default");
    if (!handle || !group) {
      return;
    }
    const currentHand = handRef.current;
    if (currentHand) {
      const mesh = updateHandMesh(group, currentHand);
      if (mesh && !showMesh) {
        group.remove(mesh);
      }
    }
    renderHandSkeleton(group, currentHand ?? (null as unknown as HandState), showSkeleton);
  }, [hand, showMesh, showSkeleton]);

  useEffect(() => {
    const handle = sceneRef.current;
    const canvas = canvasRef.current;
    if (!handle || !canvas) {
      return;
    }
    const parent = canvas.parentElement;
    if (parent) {
      handle.camera.aspect = Math.max(0.1, parent.clientWidth / Math.max(1, parent.clientHeight));
      handle.camera.updateProjectionMatrix();
    }
  }, [hand]);

  return <canvas ref={canvasRef} data-testid="hand-overlay-3d" style={{ width: "100%", height: "100%", display: "block" }} />;
}
