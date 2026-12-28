import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  attachStudioLighting,
  createGlowSpriteTexture,
  createStudioRenderer,
  disposeObjectTree,
  isWebGLAvailable,
  prefersReducedMotion,
  readCurrentPaletteTokens,
  startPacedLoop,
} from '../../utils/threeRuntime';

interface SpatialLoginSceneProps {
  theme: 'dark' | 'light';
  unlocking?: boolean;
  parallax?: { x: number; y: number };
}

const _dummy = new THREE.Object3D();
const _targetColor = new THREE.Color();

export const SpatialLoginScene: React.FC<SpatialLoginSceneProps> = ({
  theme,
  unlocking = false,
  parallax = { x: 0, y: 0 },
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef({ theme, unlocking, parallax });
  propsRef.current = { theme, unlocking, parallax };
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !isWebGLAvailable()) {
      setFallback(true);
      return;
    }

    let disposed = false;
    let bundle: ReturnType<typeof createStudioRenderer> | null = null;
    try {
      bundle = createStudioRenderer(mount, { alpha: true, exposure: 1.12 });
    } catch {
      setFallback(true);
      return;
    }

    const { renderer, isSoftwareGl, pmremTexture } = bundle;
    const scene = new THREE.Scene();
    scene.environment = pmremTexture;
    scene.fog = new THREE.FogExp2(theme === 'dark' ? 0x060a12 : 0xf4f3ee, 0.045);

    const camera = new THREE.PerspectiveCamera(
      44,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      80
    );
    camera.position.set(0, 0.65, 13.8);

    const { keyLight, hemiLight, rimLight } = attachStudioLighting(scene, { intensity: 1.0 });

    // Composite Monsoon Glass Prism Vault Core (multi-part THREE.Group)
    const portalGroup = new THREE.Group();
    portalGroup.position.set(0.35, 0.3, -2.4);
    portalGroup.scale.setScalar(0.74);
    scene.add(portalGroup);

    const coreGeo = new THREE.OctahedronGeometry(1.55, 0);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0x7fa5f8,
      metalness: 0.12,
      roughness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      transmission: isSoftwareGl ? 0 : 0.85,
      thickness: 1.4,
      ior: 1.52,
      transparent: true,
      opacity: isSoftwareGl ? 0.42 : 0.94,
      attenuationColor: new THREE.Color(0x4fd1b8),
      attenuationDistance: 2.2,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    portalGroup.add(coreMesh);

    const innerGeo = new THREE.IcosahedronGeometry(0.76, 1);
    const innerMat = new THREE.MeshStandardMaterial({
      color: 0x4fd1b8,
      emissive: 0x4fd1b8,
      emissiveIntensity: 0.72,
      metalness: 0.75,
      roughness: 0.18,
    });
    const innerMesh = new THREE.Mesh(innerGeo, innerMat);
    portalGroup.add(innerMesh);

    // Dual precision anodized gyroscopic rings (softened for atmospheric depth)
    const ringMatA = new THREE.MeshStandardMaterial({
      color: 0x9bb8fa,
      metalness: 0.9,
      roughness: 0.28,
      transparent: true,
      opacity: 0.56,
    });
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.036, 16, 84), ringMatA);
    ringA.rotation.x = Math.PI * 0.36;
    portalGroup.add(ringA);

    const ringMatB = new THREE.MeshStandardMaterial({
      color: 0x4fd1b8,
      metalness: 0.86,
      roughness: 0.34,
      transparent: true,
      opacity: 0.48,
    });
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(2.95, 0.026, 16, 96), ringMatB);
    ringB.rotation.y = Math.PI * 0.22;
    ringB.rotation.x = -Math.PI * 0.24;
    portalGroup.add(ringB);

    const ringMatC = new THREE.MeshStandardMaterial({
      color: 0xe6c17a,
      metalness: 0.88,
      roughness: 0.3,
      transparent: true,
      opacity: 0.42,
    });
    const ringC = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.018, 12, 108), ringMatC);
    ringC.rotation.x = Math.PI * 0.48;
    portalGroup.add(ringC);

    // Halo glow sprite anchored behind prism
    const glowTex = createGlowSpriteTexture('#4fd1b8');
    const glowMat = new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glowSprite = new THREE.Sprite(glowMat);
    glowSprite.scale.set(9.5, 9.5, 1);
    portalGroup.add(glowSprite);

    // Instanced orbiting monsoon crystal droplets around the portal
    const shardCount = 64;
    const shardGeo = new THREE.OctahedronGeometry(0.09, 0);
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.65,
      roughness: 0.2,
    });
    const shards = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
    const shardSeeds = Array.from({ length: shardCount }, (_, i) => ({
      r: 3.1 + (i % 7) * 0.55 + Math.random() * 0.35,
      speed: 0.14 + (i % 5) * 0.04,
      phase: (i / shardCount) * Math.PI * 2,
      yAmp: 0.7 + (i % 4) * 0.35,
      scale: 0.65 + (i % 6) * 0.16,
    }));
    const paletteHexes = ['#7FA5F8', '#4FD1B8', '#E6C17A', '#E58A9E'];
    shardSeeds.forEach((_, i) => {
      _targetColor.set(paletteHexes[i % paletteHexes.length]);
      shards.setColorAt(i, _targetColor);
    });
    if (shards.instanceColor) shards.instanceColor.needsUpdate = true;
    shards.frustumCulled = false;
    portalGroup.add(shards);

    // Distant ambient starfield / rain mist
    const starCount = 160;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 28;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * 16;
      starPos[i * 3 + 2] = -4 - Math.random() * 14;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.075,
      color: 0x9bb8fa,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) setFallback(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const handleResize = () => {
      if (!mount || disposed) return;
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(mount);

    const reduced = prefersReducedMotion();
    let zoomProgress = 0;

    const stopLoop = startPacedLoop(renderer, isSoftwareGl, (delta, elapsed) => {
      const { theme: activeTheme, unlocking: isUnlocking, parallax: ptr } = propsRef.current;
      const tokens = readCurrentPaletteTokens();
      const dark = activeTheme === 'dark';

      // Smoothly adapt material & fog mood to dark/light theme and sky season
      (scene.fog as THREE.FogExp2).color.set(dark ? 0x060a12 : 0xf4f3ee);
      hemiLight.intensity = dark ? 0.85 : 1.35;
      keyLight.intensity = dark ? 2.0 : 1.6;
      rimLight.color.set(tokens.secondary);
      innerMat.color.set(tokens.secondary);
      innerMat.emissive.set(tokens.secondary);
      innerMat.emissiveIntensity = dark ? 0.72 : 0.42;
      ringMatA.color.set(tokens.primary);
      ringMatB.color.set(tokens.secondary);
      ringMatC.color.set(tokens.accent);
      glowMat.opacity = dark ? 0.34 : 0.14;
      starMat.color.set(dark ? tokens.primary : tokens.secondary);
      starMat.opacity = dark ? 0.58 : 0.28;

      // Responsive horizontal framing — gracefully sits in center negative space between wordmark and PIN card
      const narrow = mount.clientWidth < 960;
      const targetPortalX = narrow ? 0 : 0.35;
      portalGroup.position.x = THREE.MathUtils.damp(portalGroup.position.x, targetPortalX, 4, delta);

      const t = reduced ? 0 : elapsed;
      if (isUnlocking) {
        zoomProgress = Math.min(1, zoomProgress + delta * 1.65);
      }

      const normX = THREE.MathUtils.clamp(ptr.x / 8, -1, 1);
      const normY = THREE.MathUtils.clamp(ptr.y / 6, -1, 1);
      const camTargetX = normX * 0.55;
      const camTargetY = 0.65 - normY * 0.35;
      const camTargetZ = THREE.MathUtils.lerp(13.8, 4.4, zoomProgress * zoomProgress);
      camera.position.x = THREE.MathUtils.damp(camera.position.x, camTargetX, 3.2, delta);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, camTargetY, 3.2, delta);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, camTargetZ, 3.8, delta);
      camera.lookAt(narrow ? 0 : 0.15, 0.1, -2.2);

      const spinBoost = 1 + zoomProgress * 4.5;
      coreMesh.rotation.y = t * 0.24 * spinBoost;
      coreMesh.rotation.x = Math.sin(t * 0.3) * 0.2;
      innerMesh.rotation.y = -t * 0.42 * spinBoost;
      innerMesh.rotation.z = t * 0.25 * spinBoost;
      ringA.rotation.z = t * 0.18 * spinBoost;
      ringB.rotation.z = -t * 0.14 * spinBoost;
      ringC.rotation.z = t * 0.09 * spinBoost;

      for (let i = 0; i < shardCount; i++) {
        const s = shardSeeds[i];
        const a = s.phase + t * s.speed * spinBoost;
        _dummy.position.set(
          Math.cos(a) * s.r,
          Math.sin(a * 1.4) * s.yAmp,
          Math.sin(a) * s.r * 0.85
        );
        _dummy.rotation.set(t * 0.4 + i, t * 0.3, 0);
        const pulse = s.scale * (0.9 + Math.sin(t * 1.5 + i) * 0.12);
        _dummy.scale.setScalar(pulse);
        _dummy.updateMatrix();
        shards.setMatrixAt(i, _dummy.matrix);
      }
      shards.instanceMatrix.needsUpdate = true;

      stars.rotation.y = t * 0.015;
      renderer.render(scene, camera);
    });

    return () => {
      disposed = true;
      stopLoop();
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      disposeObjectTree(scene);
      glowTex.dispose();
      bundle?.dispose();
    };
  }, []);

  if (fallback) return null;

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[1] overflow-hidden"
    />
  );
};
