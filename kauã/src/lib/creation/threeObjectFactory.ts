import * as THREE from "three";
import type { ShapePrimitive } from "../../types/project";

export function createPrimitiveObject(primitives: ShapePrimitive[]): THREE.Object3D[] {
  return primitives.map((primitive) => {
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(primitive.color),
      roughness: 0.55,
      metalness: 0.25,
      opacity: primitive.opacity,
      transparent: primitive.opacity < 1,
    });
    let mesh: THREE.Mesh;
    const size = Math.max(primitive.scale.x, primitive.scale.y, primitive.scale.z, 0.05);
    switch (primitive.kind) {
      case "box":
        mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), material);
        break;
      case "sphere":
        mesh = new THREE.Mesh(new THREE.SphereGeometry(size / 2, 32, 24), material);
        break;
      case "cylinder":
        mesh = new THREE.Mesh(new THREE.CylinderGeometry(size / 2, size / 2, size, 32), material);
        break;
      case "cone":
        mesh = new THREE.Mesh(new THREE.ConeGeometry(size / 2, size, 32), material);
        break;
      case "torus":
        mesh = new THREE.Mesh(new THREE.TorusGeometry(size / 2.5, size / 8, 16, 48), material);
        break;
      default:
        mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), material);
    }
    mesh.position.set(primitive.position.x, primitive.position.y, primitive.position.z);
    mesh.rotation.set(primitive.rotation.x, primitive.rotation.y, primitive.rotation.z);
    mesh.scale.set(primitive.scale.x, primitive.scale.y, primitive.scale.z);
    mesh.userData.primitiveId = primitive.id;
    return mesh;
  });
}

export function exportSketchToSvg(strokes: Array<{ tool: string; color: string; width: number; points: Array<{ x: number; y: number }> }>): string {
  const parts: string[] = [];
  strokes.forEach((stroke, index) => {
    const points = stroke.points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
    parts.push(`<path d="M ${points}" fill="none" stroke="${stroke.color}" stroke-width="${stroke.width}" stroke-linecap="round" stroke-linejoin="round" />`);
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">${parts.join("")}</svg>`;
}
