import * as THREE from 'three';
import { createDishModel } from './dishBuilder.js';

export function renderDishThumbnails(dishes) {
  const width = 560;
  const height = 420;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 30);
  camera.position.set(2.5, 2.35, 3.1);
  camera.lookAt(0, 0.35, 0);

  // Studio Lighting
  const hemi = new THREE.HemisphereLight(0xfff8ee, 0x2b241d, 1.15);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.1);
  keyLight.position.set(3.5, 5.5, 3.5);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xffd2a6, 0.9);
  rimLight.position.set(-3.5, 2.5, -2.5);
  scene.add(rimLight);

  // Subtle table shadow catcher
  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(3.2, 48),
    new THREE.ShadowMaterial({ opacity: 0.28 })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  const thumbnails = {};

  for (const dish of dishes) {
    const model = createDishModel(dish.modelId || dish.id);
    scene.add(model);
    renderer.render(scene, camera);
    thumbnails[dish.id] = renderer.domElement.toDataURL('image/png');
    scene.remove(model);
  }

  renderer.dispose();
  return thumbnails;
}
