import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createDishModel } from './dishBuilder.js';

export class Dish3DViewer {
  constructor(container) {
    this.container = container;
    this.autoRotate = true;
    this.exploded = false;
    this.explodeProgress = 0;
    this.candleMode = false;
    this.currentModel = null;
    this.steamParticles = null;
    this.animationFrameId = null;

    this.init();
  }

  init() {
    const width = this.container.clientWidth || 640;
    const height = this.container.clientHeight || 480;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 50);
    this.camera.position.set(2.6, 2.2, 3.2);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 6.5;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.target.set(0, 0.35, 0);
    this.controls.autoRotate = this.autoRotate;
    this.controls.autoRotateSpeed = 1.8;

    // Pedestal / table surface
    const tableGeo = new THREE.CylinderGeometry(2.6, 2.6, 0.12, 64);
    const tableMat = new THREE.MeshStandardMaterial({
      color: 0x1e1a17,
      roughness: 0.72,
      metalness: 0.1
    });
    this.table = new THREE.Mesh(tableGeo, tableMat);
    this.table.position.y = -0.06;
    this.table.receiveShadow = true;
    this.scene.add(this.table);

    // Subtle golden ring on table
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.1, 2.13, 64),
      new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.3, metalness: 0.8 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    this.scene.add(ring);

    // Lights
    this.hemiLight = new THREE.HemisphereLight(0xfff8ee, 0x2a211b, 1.15);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
    this.keyLight.position.set(3.8, 5.8, 3.6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xffcf99, 0.95);
    this.rimLight.position.set(-3.5, 2.5, -3.0);
    this.scene.add(this.rimLight);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.animate();
  }

  loadDish(dish) {
    if (this.currentModel) {
      this.scene.remove(this.currentModel);
    }
    if (this.steamParticles) {
      this.scene.remove(this.steamParticles);
      this.steamParticles = null;
    }

    this.exploded = false;
    this.explodeProgress = 0;

    if (dish.modelUrl) {
      this.currentModel = this.createGLTFShowcase(dish.modelUrl);
    } else if (dish.photoUrl) {
      this.currentModel = this.createCustomPhotoShowcase(dish.photoUrl);
    } else {
      this.currentModel = createDishModel(dish.modelId || dish.id);
    }
    this.currentModel.scale.set(0.01, 0.01, 0.01);
    this.appearScale = 0.01;
    this.scene.add(this.currentModel);

    if (dish.isHot) {
      this.createSteam();
    }

    this.resetCamera();
  }

  createGLTFShowcase(modelUrl) {
    const group = new THREE.Group();
    const loader = new GLTFLoader();

    // Temporary subtle loading ring while .glb downloads
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.03, 12, 48),
      new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.3, metalness: 0.8 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.35;
    group.add(ring);

    loader.load(
      modelUrl,
      (gltf) => {
        group.remove(ring);
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scale = 2.0 / maxDim;

        model.scale.setScalar(scale);
        model.position.x = -center.x * scale;
        model.position.z = -center.z * scale;
        model.position.y = -box.min.y * scale + 0.02;

        model.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });

        model.userData.basePos = model.position.clone();
        model.userData.explodeOffset = new THREE.Vector3(0, 0.35, 0);
        group.add(model);
      },
      undefined,
      () => {
        group.remove(ring);
        group.add(createDishModel('burger-wagyu'));
      }
    );

    return group;
  }

  createCustomPhotoShowcase(photoUrl) {
    const group = new THREE.Group();

    // Base pedestal plate
    const basePlate = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.25, 0.08, 48),
      new THREE.MeshStandardMaterial({ color: 0x26211c, roughness: 0.4, metalness: 0.25 })
    );
    basePlate.position.y = 0.04;
    basePlate.receiveShadow = true;
    basePlate.castShadow = true;
    basePlate.userData.basePos = basePlate.position.clone();
    basePlate.userData.explodeOffset = new THREE.Vector3(0, -0.15, 0);
    group.add(basePlate);

    // Gold base ring
    const baseRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.18, 0.02, 12, 64),
      new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.28, metalness: 0.8 })
    );
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = 0.08;
    group.add(baseRing);

    // 3D Photo frame group
    const frameGroup = new THREE.Group();
    const frameW = 2.0;
    const frameH = 1.5;
    const frameD = 0.08;

    const frameMesh = new THREE.Mesh(
      new THREE.BoxGeometry(frameW + 0.14, frameH + 0.14, frameD),
      new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.3, metalness: 0.72 })
    );
    frameMesh.castShadow = true;
    frameGroup.add(frameMesh);

    const backingMat = new THREE.MeshStandardMaterial({ color: 0x181512, roughness: 0.5 });
    const photoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.02 });

    const frontPlane = new THREE.Mesh(new THREE.PlaneGeometry(frameW, frameH), photoMat);
    frontPlane.position.z = frameD / 2 + 0.004;
    frameGroup.add(frontPlane);

    const backPlane = new THREE.Mesh(new THREE.PlaneGeometry(frameW, frameH), photoMat);
    backPlane.rotation.y = Math.PI;
    backPlane.position.z = -(frameD / 2 + 0.004);
    frameGroup.add(backPlane);

    const loader = new THREE.TextureLoader();
    loader.load(photoUrl, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      const img = texture.image;
      if (img && img.width && img.height) {
        const aspect = img.width / img.height;
        let w = frameW;
        let h = w / aspect;
        if (h > 1.65) {
          h = 1.65;
          w = h * aspect;
        }
        frontPlane.scale.set(w / frameW, h / frameH, 1);
        backPlane.scale.set(w / frameW, h / frameH, 1);
        frameMesh.scale.set((w + 0.14) / (frameW + 0.14), (h + 0.14) / (frameH + 0.14), 1);
      }
      photoMat.map = texture;
      photoMat.needsUpdate = true;
    });

    frameGroup.position.set(0, 1.02, 0);
    frameGroup.userData.basePos = frameGroup.position.clone();
    frameGroup.userData.explodeOffset = new THREE.Vector3(0, 0.45, 0);
    group.add(frameGroup);

    // Subtle stand pillar
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.14, 0.22, 24),
      backingMat
    );
    pillar.position.y = 0.18;
    group.add(pillar);

    return group;
  }

  createSteam() {
    const count = 28;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 0.9;
      positions[i * 3 + 1] = 0.4 + Math.random() * 1.1;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 0.9;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.08,
      transparent: true,
      opacity: 0.22,
      depthWrite: false
    });
    this.steamParticles = new THREE.Points(geo, mat);
    this.scene.add(this.steamParticles);
  }

  setAutoRotate(enabled) {
    this.autoRotate = enabled;
    this.controls.autoRotate = enabled;
  }

  setExploded(enabled) {
    this.exploded = enabled;
  }

  setCandleMode(enabled) {
    this.candleMode = enabled;
    if (enabled) {
      this.hemiLight.intensity = 0.45;
      this.keyLight.color.setHex(0xffb469);
      this.keyLight.intensity = 2.4;
      this.rimLight.color.setHex(0xff8c42);
      this.rimLight.intensity = 1.25;
    } else {
      this.hemiLight.intensity = 1.15;
      this.keyLight.color.setHex(0xfff4e0);
      this.keyLight.intensity = 2.2;
      this.rimLight.color.setHex(0xffcf99);
      this.rimLight.intensity = 0.95;
    }
  }

  resetCamera() {
    this.camera.position.set(2.6, 2.2, 3.2);
    this.controls.target.set(0, 0.35, 0);
    this.controls.update();
  }

  handleResize() {
    if (!this.container) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  animate() {
    this.animationFrameId = requestAnimationFrame(() => this.animate());

    // Smooth pop-in animation when dish appears
    if (this.currentModel && this.appearScale < 1) {
      this.appearScale += (1 - this.appearScale) * 0.14;
      if (1 - this.appearScale < 0.005) this.appearScale = 1;
      this.currentModel.scale.setScalar(this.appearScale);
    }

    // Smooth exploded view interpolation
    const targetExplode = this.exploded ? 1 : 0;
    if (Math.abs(this.explodeProgress - targetExplode) > 0.002) {
      this.explodeProgress += (targetExplode - this.explodeProgress) * 0.1;
      if (this.currentModel) {
        this.currentModel.traverse((child) => {
          if (child.userData.explodeOffset && child.userData.basePos) {
            child.position
              .copy(child.userData.basePos)
              .addScaledVector(child.userData.explodeOffset, this.explodeProgress);
          }
        });
      }
    }

    // Gentle rising steam animation
    if (this.steamParticles) {
      const pos = this.steamParticles.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + 0.005;
        if (y > 1.65) y = 0.4;
        pos.setY(i, y);
        pos.setX(i, pos.getX(i) + Math.sin(y * 4 + i) * 0.0012);
      }
      pos.needsUpdate = true;
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.animationFrameId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
