import * as THREE from "three";

export interface SceneHandle {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  frameId: number;
}

export function createScene(canvas: HTMLCanvasElement): SceneHandle {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#05070d");
  const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
  camera.position.set(0, 0.25, 0.65);

  const resize = () => {
    const parent = canvas.parentElement;
    if (!parent) {
      return;
    }
    const width = parent.clientWidth || 1;
    const height = parent.clientHeight || 1;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };

  resize();
  window.addEventListener("resize", resize);

  const handle: SceneHandle = { scene, camera, renderer, frameId: 0 };

  handle.frameId = window.setInterval(() => {
    renderer.render(scene, camera);
  }, 16);

  return handle;
}

export function disposeScene(handle: SceneHandle) {
  window.clearInterval(handle.frameId);
  handle.renderer.dispose();
}
