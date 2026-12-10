import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";

export async function exportObjectToGlb(object: THREE.Object3D): Promise<Blob> {
  const exporter = new GLTFExporter();
  const result = await new Promise<{ data: ArrayBuffer }>((resolve, reject) => {
    exporter.parse(
      object,
      (gltf) => {
        const binary = gltf as unknown as { data: ArrayBuffer };
        resolve({ data: binary.data });
      },
      (error) => reject(error),
      { binary: true }
    );
  });
  return new Blob([result.data], { type: "model/gltf-binary" });
}

export async function exportSketchToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  const dataUrl = canvas.toDataURL("image/png");
  const base64 = dataUrl.split(",")[1];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: "image/png" });
}
