import * as THREE from "three";
import type { CreatedObject, ShapePrimitive } from "../../types/project";

function materialFor(p: ShapePrimitive) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(p.color),
    roughness: 0.45,
    metalness: 0.2,
    transparent: p.opacity < 1,
    opacity: p.opacity,
  });
}

export function meshFromPrimitive(p: ShapePrimitive): THREE.Mesh {
  let geom: THREE.BufferGeometry;
  const sx = Math.max(0.05, p.scale.x);
  const sy = Math.max(0.05, p.scale.y);
  const sz = Math.max(0.05, p.scale.z);
  switch (p.kind) {
    case "box": geom = new THREE.BoxGeometry(sx, sy, sz); break;
    case "sphere": geom = new THREE.SphereGeometry(sx / 2, 32, 24); break;
    case "cylinder": geom = new THREE.CylinderGeometry(sx / 2, sx / 2, sy, 32); break;
    case "cone": geom = new THREE.ConeGeometry(sx / 2, sy, 32); break;
    case "pyramid": geom = new THREE.ConeGeometry(sx / 2, sy, 4); break;
    case "torus": geom = new THREE.TorusGeometry(sx / 2, sx / 6, 16, 48); break;
    case "extrusion": {
      const pts = (p.extrusionPoints && p.extrusionPoints.length >= 3)
        ? p.extrusionPoints
        : [{x:-0.5,y:-0.5},{x:0.5,y:-0.5},{x:0.5,y:0.5},{x:-0.5,y:0.5}];
      const shape = new THREE.Shape();
      shape.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x, pts[i].y);
      shape.closePath();
      const depth = p.extrusionDepth ?? sz;
      geom = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
      geom.center();
      break;
    }
    default: geom = new THREE.BoxGeometry(sx, sy, sz);
  }
  const mesh = new THREE.Mesh(geom, materialFor(p));
  mesh.position.set(p.position.x, p.position.y, p.position.z);
  mesh.rotation.set(p.rotation.x, p.rotation.y, p.rotation.z);
  // for extrusion geometry already sized; for others scale baked in
  if (p.kind !== "extrusion") {
    // geometry already uses scale dims; keep mesh scale 1
  } else {
    mesh.scale.set(sx, sy, 1);
  }
  mesh.userData.primitiveId = p.id;
  mesh.userData.kind = p.kind;
  return mesh;
}

export function buildObject3D(obj: CreatedObject): THREE.Group {
  const group = new THREE.Group();
  group.name = obj.id;
  group.position.set(obj.position.x, obj.position.y, obj.position.z);
  group.rotation.set(obj.rotation.x, obj.rotation.y, obj.rotation.z);
  group.scale.set(obj.scale.x, obj.scale.y, obj.scale.z);
  for (const prim of obj.primitives) {
    group.add(meshFromPrimitive(prim));
  }
  group.userData.objectId = obj.id;
  return group;
}

export function createPrimitive(kind: ShapePrimitive["kind"], color: string): ShapePrimitive {
  const base = 1.5; // Aumentado de 0.6 para 1.5 para modelos maiores
  return {
    id: `prim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind,
    position: { x: 0, y: base / 2, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: base, y: base, z: base },
    color,
    opacity: 1,
    extrusionDepth: 0.3,
  };
}

export function createDefaultObject(name: string, kind: ShapePrimitive["kind"], color: string): CreatedObject {
  const prim = createPrimitive(kind, color);
  return {
    id: `obj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    kind: kind === "extrusion" ? "extrusion" : "primitive",
    primitives: [prim],
    position: { x: (Math.random() - 0.5) * 1.5, y: 0, z: (Math.random() - 0.5) * 1.5 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    color,
    visible: true,
    createdAt: Date.now(),
  };
}

export function makeDinosaur(color: string): CreatedObject {
  // Simple dinosaur assembled from primitives (T-Rex-ish)
  const c = color || "#4ade80";
  const dark = "#2f855a";
  const prims: ShapePrimitive[] = [
    { id: "d-body", kind: "box", position: { x: 0, y: 0.7, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1.2, y: 0.6, z: 0.5 }, color: c, opacity: 1 },
    { id: "d-neck", kind: "cylinder", position: { x: 0.65, y: 1.0, z: 0 }, rotation: { x: 0, y: 0, z: -0.4 }, scale: { x: 0.25, y: 0.5, z: 0.25 }, color: c, opacity: 1 },
    { id: "d-head", kind: "box", position: { x: 0.95, y: 1.25, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 0.55, y: 0.35, z: 0.35 }, color: c, opacity: 1 },
    { id: "d-jaw", kind: "box", position: { x: 1.05, y: 1.05, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 0.45, y: 0.12, z: 0.3 }, color: dark, opacity: 1 },
    { id: "d-tail", kind: "cone", position: { x: -0.95, y: 0.75, z: 0 }, rotation: { x: 0, y: 0, z: Math.PI / 2 }, scale: { x: 0.35, y: 1.0, z: 0.35 }, color: c, opacity: 1 },
    { id: "d-leg-l", kind: "cylinder", position: { x: -0.2, y: 0.25, z: 0.18 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 0.18, y: 0.5, z: 0.18 }, color: dark, opacity: 1 },
    { id: "d-leg-r", kind: "cylinder", position: { x: -0.2, y: 0.25, z: -0.18 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 0.18, y: 0.5, z: 0.18 }, color: dark, opacity: 1 },
    { id: "d-foot-l", kind: "box", position: { x: -0.1, y: 0.05, z: 0.18 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 0.35, y: 0.08, z: 0.2 }, color: dark, opacity: 1 },
    { id: "d-foot-r", kind: "box", position: { x: -0.1, y: 0.05, z: -0.18 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 0.35, y: 0.08, z: 0.2 }, color: dark, opacity: 1 },
    { id: "d-arm-l", kind: "cylinder", position: { x: 0.35, y: 0.55, z: 0.28 }, rotation: { x: 0.5, y: 0, z: 0 }, scale: { x: 0.08, y: 0.35, z: 0.08 }, color: c, opacity: 1 },
    { id: "d-arm-r", kind: "cylinder", position: { x: 0.35, y: 0.55, z: -0.28 }, rotation: { x: -0.5, y: 0, z: 0 }, scale: { x: 0.08, y: 0.35, z: 0.08 }, color: c, opacity: 1 },
    { id: "d-eye-l", kind: "sphere", position: { x: 1.15, y: 1.32, z: 0.14 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 0.07, y: 0.07, z: 0.07 }, color: "#111111", opacity: 1 },
    { id: "d-eye-r", kind: "sphere", position: { x: 1.15, y: 1.32, z: -0.14 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 0.07, y: 0.07, z: 0.07 }, color: "#111111", opacity: 1 },
  ];
  return {
    id: `obj-dino-${Date.now()}`,
    name: "Dinossauro (T-Rex)",
    kind: "assembled",
    primitives: prims,
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    color: c,
    visible: true,
    createdAt: Date.now(),
  };
}

export function exportSceneToGLB(scene: THREE.Object3D): Promise<Blob> {
  // dynamic import to avoid bundling issues in some envs
  return import("three/examples/jsm/exporters/GLTFExporter.js").then(({ GLTFExporter }) => {
    return new Promise<Blob>((resolve, reject) => {
      const exporter = new GLTFExporter();
      exporter.parse(
        scene,
        (gltf) => {
          const buffer = gltf as ArrayBuffer;
          resolve(new Blob([buffer], { type: "model/gltf-binary" }));
        },
        (err) => reject(err),
        { binary: true }
      );
    });
  });
}
