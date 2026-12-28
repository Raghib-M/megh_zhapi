import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { FileCategory } from '../../types/cloud';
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
import { formatBytesBn, formatPercentBn } from '../../utils/formatBn';
import { VaultAuraVisualizer } from '../VaultAuraVisualizer';

export interface VaultCoreSegment {
  category: FileCategory;
  label: string;
  bytes: number;
  count: number;
  color: string;
}

interface VaultCore3DProps {
  segments: VaultCoreSegment[];
  usedBytes: number;
  quotaBytes: number;
  healthScore: number;
  fileCount: number;
  onSelectCategory?: (cat: FileCategory) => void;
}

const _dummy = new THREE.Object3D();
const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();

export const VaultCore3D: React.FC<VaultCore3DProps> = ({
  segments,
  usedBytes,
  quotaBytes,
  healthScore,
  fileCount,
  onSelectCategory,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const dataRef = useRef({ segments, usedBytes, quotaBytes, healthScore, fileCount, onSelectCategory });
  dataRef.current = { segments, usedBytes, quotaBytes, healthScore, fileCount, onSelectCategory };

  const [hovered, setHovered] = useState<VaultCoreSegment | null>(null);
  const [fallback, setFallback] = useState(false);

  const usagePct = quotaBytes > 0 ? Math.min(100, (usedBytes / quotaBytes) * 100) : 0;

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !isWebGLAvailable()) {
      setFallback(true);
      return;
    }

    let disposed = false;
    let bundle: ReturnType<typeof createStudioRenderer> | null = null;
    try {
      bundle = createStudioRenderer(mount, { alpha: true, exposure: 1.15 });
    } catch {
      setFallback(true);
      return;
    }

    const { renderer, isSoftwareGl, pmremTexture } = bundle;
    const scene = new THREE.Scene();
    scene.environment = pmremTexture;

    const camera = new THREE.PerspectiveCamera(
      38,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      50
    );
    camera.position.set(0, 1.45, 7.8);
    camera.lookAt(0, 0, 0);

    const { rimLight } = attachStudioLighting(scene, { intensity: 1.05 });

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Central translucent crystal sphere + faceted metallic inner core
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x9bb8fa,
      metalness: 0.08,
      roughness: 0.1,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      transmission: isSoftwareGl ? 0 : 0.88,
      thickness: 1.2,
      ior: 1.54,
      transparent: true,
      opacity: isSoftwareGl ? 0.36 : 0.92,
      depthWrite: false,
      attenuationColor: new THREE.Color(0x4fd1b8),
      attenuationDistance: 1.8,
    });
    const glassCore = new THREE.Mesh(new THREE.SphereGeometry(1.12, 32, 32), glassMat);
    glassCore.renderOrder = 2;
    rootGroup.add(glassCore);

    const innerMat = new THREE.MeshStandardMaterial({
      color: 0x4fd1b8,
      emissive: 0x4fd1b8,
      emissiveIntensity: 0.65,
      metalness: 0.82,
      roughness: 0.22,
    });
    const innerCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 1), innerMat);
    rootGroup.add(innerCore);

    // Equatorial precision titanium bezel ring
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0xd0d8e8,
      metalness: 0.92,
      roughness: 0.26,
    });
    const bezelRing = new THREE.Mesh(new THREE.TorusGeometry(1.62, 0.032, 16, 84), bezelMat);
    bezelRing.rotation.x = Math.PI * 0.44;
    rootGroup.add(bezelRing);

    // Outer ambient dashed-feeling track ring
    const trackMat = new THREE.MeshStandardMaterial({
      color: 0x7fa5f8,
      metalness: 0.78,
      roughness: 0.38,
      transparent: true,
      opacity: 0.42,
    });
    const trackRing = new THREE.Mesh(new THREE.TorusGeometry(2.38, 0.018, 12, 96), trackMat);
    trackRing.rotation.x = -Math.PI * 0.36;
    rootGroup.add(trackRing);

    // Category orbital arcs (re-created softly from segments)
    const arcGroup = new THREE.Group();
    arcGroup.rotation.x = Math.PI * 0.22;
    rootGroup.add(arcGroup);

    const activeSegs = segments.filter((s) => s.bytes > 0 || s.count > 0);
    const totalVal =
      activeSegs.reduce((sum, s) => sum + (s.bytes > 0 ? s.bytes : s.count), 0) || 1;
    const clickableMeshes: THREE.Mesh[] = [];

    if (activeSegs.length === 0) {
      // Quiet empty-sky twin orbital arcs
      const emptyMat = new THREE.MeshStandardMaterial({
        color: 0x4fd1b8,
        emissive: 0x4fd1b8,
        emissiveIntensity: 0.28,
        metalness: 0.75,
        roughness: 0.3,
      });
      const emptyArc = new THREE.Mesh(new THREE.TorusGeometry(2.02, 0.055, 16, 96), emptyMat);
      arcGroup.add(emptyArc);
    } else {
      const gap = activeSegs.length > 1 ? 0.09 : 0;
      const avail = Math.PI * 2 - gap * activeSegs.length;
      let cursor = -Math.PI * 0.5;
      activeSegs.forEach((seg) => {
        const weight = seg.bytes > 0 ? seg.bytes : seg.count;
        const arcLen = Math.max(0.22, (weight / totalVal) * avail);
        const geo = new THREE.TorusGeometry(2.02, 0.082, 16, Math.max(12, Math.round(arcLen * 24)), arcLen);
        const mat = new THREE.MeshStandardMaterial({
          color: seg.color,
          emissive: seg.color,
          emissiveIntensity: 0.38,
          metalness: 0.62,
          roughness: 0.24,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.z = cursor;
        mesh.userData = { segment: seg };
        arcGroup.add(mesh);
        clickableMeshes.push(mesh);
        cursor += arcLen + gap;
      });
    }

    // Soft additive halo glow behind core
    const glowTex = createGlowSpriteTexture('#4fd1b8');
    const glowMat = new THREE.SpriteMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halo = new THREE.Sprite(glowMat);
    halo.scale.set(5.4, 5.4, 1);
    rootGroup.add(halo);

    // Instanced orbiting memory dust particles
    const moteCount = 48;
    const moteGeo = new THREE.OctahedronGeometry(0.055, 0);
    const moteMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.7,
      roughness: 0.2,
    });
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    const seeds = Array.from({ length: moteCount }, (_, i) => ({
      r: 2.45 + (i % 5) * 0.19,
      phase: (i / moteCount) * Math.PI * 2,
      speed: 0.22 + (i % 4) * 0.05,
      tilt: ((i % 7) - 3) * 0.25,
    }));
    const c = new THREE.Color();
    for (let i = 0; i < moteCount; i++) {
      c.set(activeSegs[i % Math.max(1, activeSegs.length)]?.color || (i % 2 === 0 ? '#7FA5F8' : '#4FD1B8'));
      motes.setColorAt(i, c);
    }
    if (motes.instanceColor) motes.instanceColor.needsUpdate = true;
    motes.frustumCulled = false;
    rootGroup.add(motes);

    let pointerTiltX = 0;
    let pointerTiltY = 0;
    let hoveredMesh: THREE.Mesh | null = null;
    let lastCast = 0;

    const updatePointer = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      pointerTiltX = _pointer.x * 0.35;
      pointerTiltY = _pointer.y * 0.22;

      const now = performance.now();
      if (now - lastCast < 48 || clickableMeshes.length === 0) return;
      lastCast = now;
      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(clickableMeshes, false);
      const next = (hits[0]?.object as THREE.Mesh) || null;
      if (next !== hoveredMesh) {
        if (hoveredMesh) {
          (hoveredMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.38;
        }
        hoveredMesh = next;
        if (hoveredMesh) {
          (hoveredMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.95;
          setHovered(hoveredMesh.userData.segment as VaultCoreSegment);
          renderer.domElement.style.cursor = 'pointer';
        } else {
          setHovered(null);
          renderer.domElement.style.cursor = 'grab';
        }
      }
    };

    const handleClick = () => {
      if (hoveredMesh?.userData?.segment && dataRef.current.onSelectCategory) {
        dataRef.current.onSelectCategory((hoveredMesh.userData.segment as VaultCoreSegment).category);
      }
    };

    const handleLeave = () => {
      pointerTiltX = 0;
      pointerTiltY = 0;
      if (hoveredMesh) {
        (hoveredMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.38;
        hoveredMesh = null;
        setHovered(null);
      }
    };

    renderer.domElement.addEventListener('pointermove', updatePointer);
    renderer.domElement.addEventListener('pointerleave', handleLeave);
    renderer.domElement.addEventListener('click', handleClick);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) setFallback(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const ro = new ResizeObserver(() => {
      if (!mount || disposed) return;
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    ro.observe(mount);

    const reduced = prefersReducedMotion();
    const stopLoop = startPacedLoop(renderer, isSoftwareGl, (delta, elapsed) => {
      const tokens = readCurrentPaletteTokens();
      rimLight.color.set(tokens.secondary);
      innerMat.color.set(tokens.secondary);
      innerMat.emissive.set(tokens.secondary);
      trackMat.color.set(tokens.primary);
      glowMat.opacity = tokens.isDark ? 0.32 : 0.14;

      const t = reduced ? 0 : elapsed;
      rootGroup.rotation.y = THREE.MathUtils.damp(rootGroup.rotation.y, pointerTiltX + t * 0.14, 3.5, delta);
      rootGroup.rotation.x = THREE.MathUtils.damp(rootGroup.rotation.x, -pointerTiltY, 3.5, delta);

      innerCore.rotation.y = -t * 0.45;
      innerCore.rotation.x = t * 0.22;
      bezelRing.rotation.z = t * 0.18;
      trackRing.rotation.z = -t * 0.12;
      arcGroup.rotation.z = t * 0.08;

      for (let i = 0; i < moteCount; i++) {
        const s = seeds[i];
        const a = s.phase + t * s.speed;
        _dummy.position.set(
          Math.cos(a) * s.r,
          Math.sin(a) * s.r * Math.sin(s.tilt),
          Math.sin(a) * s.r * Math.cos(s.tilt)
        );
        _dummy.rotation.set(t + i, t * 0.5, 0);
        _dummy.scale.setScalar(0.85 + Math.sin(t * 2 + i) * 0.22);
        _dummy.updateMatrix();
        motes.setMatrixAt(i, _dummy.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);
    });

    return () => {
      disposed = true;
      stopLoop();
      ro.disconnect();
      renderer.domElement.removeEventListener('pointermove', updatePointer);
      renderer.domElement.removeEventListener('pointerleave', handleLeave);
      renderer.domElement.removeEventListener('click', handleClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      disposeObjectTree(scene);
      glowTex.dispose();
      bundle?.dispose();
    };
  }, [segments]);

  if (fallback) {
    return (
      <VaultAuraVisualizer
        segments={segments}
        usedBytes={usedBytes}
        quotaBytes={quotaBytes}
        healthScore={healthScore}
        fileCount={fileCount}
        mode="hero"
        onSelectCategory={onSelectCategory}
      />
    );
  }

  return (
    <div className="flex flex-col items-center gap-1 select-none shrink-0">
      <div className="relative w-[224px] h-[210px] sm:w-[258px] sm:h-[228px]">
        <div ref={mountRef} className="w-full h-full" />
      </div>
      <div className="pointer-events-none flex flex-col items-center text-center">
        <div className="text-[11px] font-medium text-[var(--mj-secondary)]">
          {hovered ? hovered.label : fileCount === 0 ? 'নীরব আকাশ' : 'ব্যবহৃত ভল্ট'}
        </div>
        <div className="text-lg font-semibold tabular-nums leading-tight text-[var(--mj-text)]">
          {hovered ? formatBytesBn(hovered.bytes) : formatPercentBn(usagePct)}
        </div>
      </div>
    </div>
  );
};
