import { useEffect, useRef, useImperativeHandle, forwardRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { CreatedObject } from "../../types/project";
import { buildObject3D, exportSceneToGLB } from "../../lib/creation/objectFactory";

export interface Scene3DHandle {
  exportGLB: () => Promise<Blob>;
  getThumbnail: () => string;
}

interface Props {
  objects: CreatedObject[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onTransform: (id: string, patch: Partial<Pick<CreatedObject, "position" | "rotation" | "scale">>) => void;
  gridVisible: boolean;
  background: string;
  gesturePointer?: { x: number; y: number; pinching: boolean } | null;
  gestureRotateDelta?: number;
  gestureScaleDelta?: number;
}

const Scene3D = forwardRef<Scene3DHandle, Props>(function Scene3D(props, ref) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const groupMapRef = useRef<Map<string, THREE.Group>>(new Map());
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const raycasterRef = useRef(new THREE.Raycaster());
  const pointerRef = useRef(new THREE.Vector2());
  const draggingRef = useRef<{ id: string; plane: THREE.Plane; offset: THREE.Vector3 } | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  useImperativeHandle(ref, () => ({
    async exportGLB() {
      const exportGroup = new THREE.Group();
      groupMapRef.current.forEach((g) => exportGroup.add(g.clone(true)));
      return exportSceneToGLB(exportGroup);
    },
    getThumbnail() {
      const r = rendererRef.current;
      if (!r) return "";
      return r.domElement.toDataURL("image/png");
    },
  }));

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(props.background || "#0b1020");
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
    camera.position.set(3, 3, 4);
    camera.lookAt(0, 0.5, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0.5, 0);
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const dir = new THREE.DirectionalLight(0xffffff, 0.9);
    dir.position.set(5, 8, 5);
    scene.add(dir);
    const back = new THREE.DirectionalLight(0x88aaff, 0.35);
    back.position.set(-4, 3, -4);
    scene.add(back);

    const grid = new THREE.GridHelper(20, 20, 0x335577, 0x223344);
    scene.add(grid);
    gridRef.current = grid;

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 20),
      new THREE.MeshStandardMaterial({ color: "#0a0f1a", roughness: 1, metalness: 0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.001;
    ground.name = "__ground";
    scene.add(ground);

    const resize = () => {
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let raf = 0;
    const tick = () => {
      controls.update();
      groupMapRef.current.forEach((g, id) => {
        g.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
            if (mat && "emissive" in mat) {
              mat.emissive.setHex(propsRef.current.selectedId === id ? 0x223355 : 0x000000);
            }
          }
        });
      });
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    const onPointerDown = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycasterRef.current.setFromCamera(pointerRef.current, camera);
      const meshes: THREE.Object3D[] = [];
      groupMapRef.current.forEach((g) => g.traverse((c) => { if ((c as THREE.Mesh).isMesh) meshes.push(c); }));
      const hits = raycasterRef.current.intersectObjects(meshes, false);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        let objectId: string | null = null;
        while (obj) { if (obj.userData.objectId) { objectId = obj.userData.objectId; break; } obj = obj.parent; }
        if (objectId) {
          propsRef.current.onSelect(objectId);
          const g = groupMapRef.current.get(objectId);
          if (g) {
            const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -g.position.y);
            const intersection = new THREE.Vector3();
            raycasterRef.current.ray.intersectPlane(plane, intersection);
            const offset = intersection.clone().sub(g.position);
            draggingRef.current = { id: objectId, plane, offset };
            controls.enabled = false;
          }
          return;
        }
      }
      propsRef.current.onSelect(null);
    };
    const onPointerMove = (e: PointerEvent) => {
      const drag = draggingRef.current;
      if (!drag) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycasterRef.current.setFromCamera(pointerRef.current, camera);
      const intersection = new THREE.Vector3();
      if (raycasterRef.current.ray.intersectPlane(drag.plane, intersection)) {
        const pos = intersection.sub(drag.offset);
        const g = groupMapRef.current.get(drag.id);
        if (g) { g.position.copy(pos); propsRef.current.onTransform(drag.id, { position: { x: pos.x, y: pos.y, z: pos.z } }); }
      }
    };
    const onPointerUp = () => { draggingRef.current = null; controls.enabled = true; };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, [props.background]);

  useEffect(() => { if (sceneRef.current) sceneRef.current.background = new THREE.Color(props.background || "#0b1020"); }, [props.background]);
  useEffect(() => { if (gridRef.current) gridRef.current.visible = props.gridVisible; }, [props.gridVisible]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const map = groupMapRef.current;
    const seen = new Set<string>();
    for (const obj of props.objects) {
      seen.add(obj.id);
      let g = map.get(obj.id);
      if (!g) {
        g = buildObject3D(obj);
        map.set(obj.id, g);
        scene.add(g);
      } else {
        g.position.set(obj.position.x, obj.position.y, obj.position.z);
        g.rotation.set(obj.rotation.x, obj.rotation.y, obj.rotation.z);
        g.scale.set(obj.scale.x, obj.scale.y, obj.scale.z);
        g.visible = obj.visible;
        if (g.children.length !== obj.primitives.length) {
          while (g.children.length) g.remove(g.children[0]);
          const fresh = buildObject3D(obj);
          while (fresh.children.length) g.add(fresh.children[0]);
        } else {
          g.children.forEach((child, i) => {
            const prim = obj.primitives[i];
            if (prim && (child as THREE.Mesh).isMesh) {
              const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
              mat.color.set(prim.color);
              mat.opacity = prim.opacity;
              mat.transparent = prim.opacity < 1;
              child.position.set(prim.position.x, prim.position.y, prim.position.z);
              child.rotation.set(prim.rotation.x, prim.rotation.y, prim.rotation.z);
            }
          });
        }
      }
    }
    // Make sure all objects are added to scene even if objects decreased
    for (const [id, g] of map.entries()) {
      if (!seen.has(id)) { scene.add(g); map.delete(id); }
    }
    // Force re-render by updating background
    scene.background = new THREE.Color(props.background || "#0b1020");
  }, [props.objects, props.background]);

  useEffect(() => {
    const gp = props.gesturePointer;
    const sel = props.selectedId;
    if (!gp || !sel || !gp.pinching) return;
    const g = groupMapRef.current.get(sel);
    const camera = cameraRef.current;
    if (!g || !camera) return;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(gp.x, gp.y), camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -g.position.y);
    const hit = new THREE.Vector3();
    if (ray.ray.intersectPlane(plane, hit)) {
      g.position.x = hit.x;
      g.position.z = hit.z;
      propsRef.current.onTransform(sel, { position: { x: g.position.x, y: g.position.y, z: g.position.z } });
    }
  }, [props.gesturePointer, props.selectedId]);

  useEffect(() => {
    const sel = props.selectedId;
    if (!sel) return;
    const g = groupMapRef.current.get(sel);
    if (!g) return;
    if (props.gestureRotateDelta) {
      g.rotation.y += props.gestureRotateDelta;
      propsRef.current.onTransform(sel, { rotation: { x: g.rotation.x, y: g.rotation.y, z: g.rotation.z } });
    }
    if (props.gestureScaleDelta) {
      const f = 1 + props.gestureScaleDelta;
      g.scale.multiplyScalar(f);
      propsRef.current.onTransform(sel, { scale: { x: g.scale.x, y: g.scale.y, z: g.scale.z } });
    }
  }, [props.gestureRotateDelta, props.gestureScaleDelta, props.selectedId]);

  return <div ref={containerRef} style={{ width: "100%", height: "100%", minHeight: 420, borderRadius: 12, overflow: "hidden" }} />;
});

export default Scene3D;
