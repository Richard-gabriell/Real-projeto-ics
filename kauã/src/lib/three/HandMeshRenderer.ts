import * as THREE from "three";
import type { HandState, MeshData } from "../../types/hand";

export function buildHandMeshData(hand: HandState): MeshData | null {
  if (!hand.mesh) {
    return null;
  }
  return { positions: hand.mesh.positions, faces: hand.mesh.faces };
}

export function updateHandMesh(group: THREE.Group, hand: HandState): THREE.Mesh | null {
  const meshData = buildHandMeshData(hand);
  const existingMeshes = group.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh);
  existingMeshes.forEach((mesh) => group.remove(mesh));
  if (!meshData) {
    return null;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(meshData.positions, 3));
  geometry.setIndex(meshData.faces);
  const material = new THREE.MeshStandardMaterial({
    color: hand.label === "right" ? "#005bff" : "#00a8ff",
    roughness: 0.35,
    metalness: 0.3,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `hand-${hand.id}`;
  group.add(mesh);
  return mesh;
}

export function renderHandSkeleton(group: THREE.Group, hand: HandState | null, showSkeleton: boolean): void {
  group.children.forEach((child) => {
    if (child instanceof THREE.Line) {
      group.remove(child);
    }
  });
  if (!showSkeleton || !hand) {
    return;
  }
  const material = new THREE.LineBasicMaterial({ color: "#00a8ff", transparent: true, opacity: 0.9 });
  const joints: THREE.Vector3[] = [new THREE.Vector3(hand.palmPosition.x, hand.palmPosition.y, hand.palmPosition.z)];
  hand.fingers.forEach((finger) => {
    finger.joints.forEach((joint) => {
      joints.push(new THREE.Vector3(joint.x, joint.y, joint.z));
    });
  });
  for (let i = 0; i < joints.length - 1; i += 1) {
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([joints[i], joints[i + 1]]),
      material
    );
    group.add(line);
  }
}
