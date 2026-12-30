import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ChevronDown, ChevronUp, RotateCcw, Search } from 'lucide-react';
import type { FileCategory, FileItem, Folder } from '../../types/cloud';
import { buildGalaxyLayout3D, type GalaxyNode3D } from '../../utils/spatialHelpers';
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
import { CATEGORY_LABELS_BN, formatBytesBn, formatNumberBn } from '../../utils/formatBn';
import { CATEGORY_ACCENTS } from '../FileTypeIcon';

interface FileGalaxy3DProps {
  files: FileItem[];
  folders: Folder[];
  filter: 'all' | 'folders' | 'starred';
  onFilterChange: (next: 'all' | 'folders' | 'starred') => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  focusNodeId?: string | null;
  onOpenFolder: (folderId: string) => void;
  onPreviewFile: (file: FileItem) => void;
  onFallbackRequested?: () => void;
}

const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();
const _flyTarget = new THREE.Vector3();
const _flyCamPos = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _dummy = new THREE.Object3D();

export const FileGalaxy3D: React.FC<FileGalaxy3DProps> = ({
  files,
  folders,
  filter,
  onFilterChange,
  searchQuery,
  onSearchChange,
  focusNodeId,
  onOpenFolder,
  onPreviewFile,
  onFallbackRequested,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<GalaxyNode3D | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);

  const layout = useMemo(
    () => buildGalaxyLayout3D(files, folders, filter),
    [files, folders, filter]
  );

  const callbacksRef = useRef({
    onOpenFolder,
    onPreviewFile,
    searchQuery,
    autoOrbit,
  });
  callbacksRef.current = { onOpenFolder, onPreviewFile, searchQuery, autoOrbit };

  const cameraActionRef = useRef<{
    reset: () => void;
    flyToNode: (nodeId: string) => void;
  }>({ reset: () => {}, flyToNode: () => {} });

  useEffect(() => {
    if (focusNodeId) {
      cameraActionRef.current.flyToNode(focusNodeId);
    } else if (searchQuery.trim() === '') {
      cameraActionRef.current.reset();
    }
  }, [focusNodeId, searchQuery]);

  // Keyboard shortcut H to toggle Cinema / Zen bottom dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'h' || e.key === 'H') {
        setDockOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !isWebGLAvailable()) {
      setWebglFailed(true);
      onFallbackRequested?.();
      return;
    }

    let disposed = false;
    let bundle: ReturnType<typeof createStudioRenderer> | null = null;
    try {
      bundle = createStudioRenderer(mount, { alpha: false, exposure: 1.12 });
    } catch {
      setWebglFailed(true);
      onFallbackRequested?.();
      return;
    }

    const { renderer, isSoftwareGl, pmremTexture } = bundle;
    const tokensInit = readCurrentPaletteTokens();
    const scene = new THREE.Scene();
    scene.environment = pmremTexture;
    scene.background = new THREE.Color(tokensInit.isDark ? 0x060a12 : 0xf2f1ec);
    scene.fog = new THREE.FogExp2(tokensInit.isDark ? 0x060a12 : 0xf2f1ec, 0.022);

    const camera = new THREE.PerspectiveCamera(
      48,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      140
    );
    camera.position.set(0, 9.5, 19.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 5.5;
    controls.maxDistance = 42;
    controls.maxPolarAngle = Math.PI * 0.85;
    controls.target.set(0, 0, 0);

    const { hemiLight, rimLight } = attachStudioLighting(scene, { intensity: 1.05 });

    // Instanced deep-space background stars
    const starCount = 260;
    const starGeo = new THREE.OctahedronGeometry(0.065, 0);
    const starMat = new THREE.MeshBasicMaterial({ color: 0xaecbff, transparent: true, opacity: 0.55 });
    const stars = new THREE.InstancedMesh(starGeo, starMat, starCount);
    const starSeeds = Array.from({ length: starCount }, (_, i) => ({
      x: (Math.sin(i * 12.9898) * 43758.5453 % 1) * 68,
      y: (Math.sin(i * 78.233) * 19534.23 % 1) * 34,
      z: (Math.sin(i * 39.425) * 28412.11 % 1) * 68,
      s: 0.45 + (i % 5) * 0.25,
    }));
    starSeeds.forEach((p, i) => {
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.scale.setScalar(p.s);
      _dummy.updateMatrix();
      stars.setMatrixAt(i, _dummy.matrix);
    });
    stars.instanceMatrix.needsUpdate = true;
    stars.computeBoundingSphere();
    scene.add(stars);

    // Subtle orbital guide rings around root
    const guideMat = new THREE.MeshBasicMaterial({
      color: tokensInit.isDark ? 0x263248 : 0xcbd5e1,
      transparent: true,
      opacity: 0.42,
    });
    [6.4, 8.6, 10.8].forEach((rad) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.025, 8, 96), guideMat);
      ring.rotation.x = Math.PI / 2;
      scene.add(ring);
    });

    // Glow sprite texture shared across root + folder halos
    const glowTex = createGlowSpriteTexture('#ffffff');

    // Build interactive node meshes & filament edges
    const galaxyGroup = new THREE.Group();
    scene.add(galaxyGroup);

    const nodeEntries = new Map<
      string,
      {
        node: GalaxyNode3D;
        group: THREE.Group;
        core: THREE.Mesh;
        mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
        ring?: THREE.Mesh;
      }
    >();
    const pickable: THREE.Mesh[] = [];

    layout.nodes.forEach((node) => {
      const g = new THREE.Group();
      g.position.set(node.position.x, node.position.y, node.position.z);

      let core: THREE.Mesh;
      let mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;

      if (node.kind === 'root') {
        mat = new THREE.MeshPhysicalMaterial({
          color: node.color,
          emissive: node.color,
          emissiveIntensity: 0.45,
          metalness: 0.4,
          roughness: 0.14,
          clearcoat: 1,
          transmission: isSoftwareGl ? 0 : 0.6,
          transparent: true,
          opacity: isSoftwareGl ? 0.85 : 0.96,
        });
        core = new THREE.Mesh(new THREE.IcosahedronGeometry(node.radius, 2), mat);
        const haloRingA = new THREE.Mesh(
          new THREE.TorusGeometry(node.radius + 0.65, 0.04, 12, 72),
          new THREE.MeshStandardMaterial({
            color: 0x4fd1b8,
            metalness: 0.88,
            roughness: 0.24,
          })
        );
        haloRingA.rotation.x = Math.PI * 0.38;
        g.add(haloRingA);
        const haloRingB = new THREE.Mesh(
          new THREE.TorusGeometry(node.radius + 1.15, 0.025, 12, 84),
          new THREE.MeshStandardMaterial({
            color: 0xe6c17a,
            metalness: 0.9,
            roughness: 0.28,
          })
        );
        haloRingB.rotation.y = Math.PI * 0.35;
        g.add(haloRingB);

        const glow = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: node.color,
            transparent: true,
            opacity: 0.42,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
        glow.scale.set(6.5, 6.5, 1);
        g.add(glow);
      } else if (node.kind === 'folder') {
        mat = new THREE.MeshStandardMaterial({
          color: node.color,
          emissive: node.color,
          emissiveIntensity: 0.34,
          metalness: 0.58,
          roughness: 0.24,
        });
        core = new THREE.Mesh(new THREE.OctahedronGeometry(node.radius, 1), mat);
        const satRing = new THREE.Mesh(
          new THREE.TorusGeometry(node.radius + 0.38, 0.028, 12, 48),
          new THREE.MeshStandardMaterial({
            color: node.color,
            metalness: 0.82,
            roughness: 0.25,
          })
        );
        satRing.rotation.x = Math.PI * 0.42;
        g.add(satRing);

        const glow = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: node.color,
            transparent: true,
            opacity: 0.28,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
        glow.scale.set(3.2, 3.2, 1);
        g.add(glow);
        g.add(core);
        core.userData = { node };
        pickable.push(core);
        galaxyGroup.add(g);
        nodeEntries.set(node.id, { node, group: g, core, mat, ring: satRing });
        return;
      } else {
        mat = new THREE.MeshStandardMaterial({
          color: node.color,
          emissive: node.color,
          emissiveIntensity: 0.42,
          metalness: 0.32,
          roughness: 0.3,
        });
        core = new THREE.Mesh(new THREE.SphereGeometry(node.radius, 18, 18), mat);
      }

      core.userData = { node };
      g.add(core);
      pickable.push(core);
      galaxyGroup.add(g);
      nodeEntries.set(node.id, { node, group: g, core, mat });
    });

    // Connection filaments between parent & child nodes
    const nodePosMap = new Map(layout.nodes.map((n) => [n.id, n.position]));
    layout.edges.forEach((edge) => {
      const a = nodePosMap.get(edge.fromId);
      const b = nodePosMap.get(edge.toId);
      if (!a || !b) return;
      const pts = [new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z)];
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({
        color: edge.color,
        transparent: true,
        opacity: edge.kind === 'folder-link' ? 0.52 : 0.24,
      });
      galaxyGroup.add(new THREE.Line(lineGeo, lineMat));
    });

    // Camera transition state (immediately cancelled when user drags)
    let flying = false;
    controls.addEventListener('start', () => {
      flying = false;
    });
    cameraActionRef.current.reset = () => {
      _flyTarget.set(0, 0, 0);
      _flyCamPos.set(0, 9.5, 19.5);
      flying = true;
    };
    cameraActionRef.current.flyToNode = (nodeId: string) => {
      const entry = nodeEntries.get(nodeId);
      if (!entry) return;
      galaxyGroup.updateMatrixWorld(true);
      entry.core.getWorldPosition(_worldPos);
      _flyTarget.copy(_worldPos);
      _camDir.copy(_worldPos).normalize();
      if (_camDir.lengthSq() < 0.001) _camDir.set(0, 0.35, 1).normalize();
      const dist = entry.node.kind === 'folder' ? 8.2 : 6.4;
      _flyCamPos.copy(_worldPos).addScaledVector(_camDir, dist);
      _flyCamPos.y = Math.max(2.2, _worldPos.y + dist * 0.42);
      flying = true;
    };

    let hoveredMesh: THREE.Mesh | null = null;
    let lastCast = 0;

    const handleMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const now = performance.now();
      if (now - lastCast < 45) return;
      lastCast = now;

      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(pickable, false);
      const next = (hits[0]?.object as THREE.Mesh) || null;
      if (next !== hoveredMesh) {
        if (hoveredMesh) {
          hoveredMesh.scale.setScalar(1);
        }
        hoveredMesh = next;
        if (hoveredMesh) {
          hoveredMesh.scale.setScalar(1.28);
          setHovered(hoveredMesh.userData.node as GalaxyNode3D);
          renderer.domElement.style.cursor = 'pointer';
        } else {
          setHovered(null);
          renderer.domElement.style.cursor = 'grab';
        }
      }
    };

    const handleClick = () => {
      if (!hoveredMesh?.userData?.node) return;
      const node = hoveredMesh.userData.node as GalaxyNode3D;
      if (node.kind === 'folder' && node.rawFolder) {
        callbacksRef.current.onOpenFolder(node.rawFolder.id);
      } else if (node.kind === 'file' && node.rawFile) {
        callbacksRef.current.onPreviewFile(node.rawFile);
      } else if (node.kind === 'root') {
        _flyTarget.set(0, 0, 0);
        _flyCamPos.set(0, 9.5, 19.5);
        flying = true;
      }
    };

    renderer.domElement.addEventListener('pointermove', handleMove);
    renderer.domElement.addEventListener('click', handleClick);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) {
        setWebglFailed(true);
        onFallbackRequested?.();
      }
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
      const bgHex = tokens.isDark ? 0x060a12 : 0xf2f1ec;
      (scene.background as THREE.Color).set(bgHex);
      (scene.fog as THREE.FogExp2).color.set(bgHex);
      hemiLight.intensity = tokens.isDark ? 0.85 : 1.35;
      rimLight.color.set(tokens.secondary);
      starMat.color.set(tokens.isDark ? tokens.primary : tokens.secondary);
      starMat.opacity = tokens.isDark ? 0.55 : 0.25;
      guideMat.color.set(tokens.isDark ? 0x263248 : 0xcbd5e1);

      const q = callbacksRef.current.searchQuery.trim().toLowerCase();
      nodeEntries.forEach((entry) => {
        const match = !q || entry.node.kind === 'root' || entry.node.label.toLowerCase().includes(q);
        entry.mat.opacity = match ? 1 : 0.16;
        entry.mat.transparent = !match || entry.node.kind === 'root';
        if (entry.node.kind === 'folder' && entry.ring && !reduced) {
          entry.ring.rotation.z = elapsed * 0.4;
        }
        if (entry.node.kind === 'root' && !reduced) {
          entry.core.rotation.y = elapsed * 0.22;
        }
      });

      if (!reduced && callbacksRef.current.autoOrbit && !flying && !isSoftwareGl && !q) {
        galaxyGroup.rotation.y += delta * 0.045;
      }

      if (flying) {
        controls.target.lerp(_flyTarget, 1 - Math.exp(-5 * delta));
        camera.position.lerp(_flyCamPos, 1 - Math.exp(-5 * delta));
        if (camera.position.distanceTo(_flyCamPos) < 0.12) flying = false;
      }

      controls.update();
      renderer.render(scene, camera);
    }, mount);

    return () => {
      disposed = true;
      stopLoop();
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', handleMove);
      renderer.domElement.removeEventListener('click', handleClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      disposeObjectTree(scene);
      glowTex.dispose();
      bundle?.dispose();
    };
  }, [layout]);

  if (webglFailed) return null;

  return (
    <div className="relative w-full h-[560px] lg:h-[640px] rounded-[18px] border border-[var(--mj-border)]/75 overflow-hidden bg-[#060A12]">
      {/* Isolated WebGL mount */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal top-left spec readout (solid/rgba surface — zero backdrop-filter over WebGL) */}
      <div
        className="pointer-events-none absolute top-4 left-4 rounded-[10px] border border-white/10 px-3.5 py-2 text-xs text-[var(--mj-text)]"
        style={{ backgroundColor: 'color-mix(in srgb, var(--mj-surface) 88%, transparent)' }}
      >
        <div className="font-semibold">৩ডি নক্ষত্রপুঞ্জ মানচিত্র</div>
        <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums mt-0.5">
          {formatNumberBn(layout.folderCount)} খোপ · {formatNumberBn(layout.fileCount)} ফাইল
        </div>
      </div>

      {/* Hover inspection readout (bottom-left above dock) */}
      {hovered && (
        <div
          className="pointer-events-none absolute top-4 right-4 max-w-[260px] rounded-xl border border-[var(--mj-secondary)]/45 px-3.5 py-2.5 text-xs space-y-0.5 shadow-xl"
          style={{ backgroundColor: 'color-mix(in srgb, var(--mj-surface) 92%, transparent)' }}
        >
          <div className="font-semibold truncate" style={{ color: hovered.color }}>
            {hovered.label}
          </div>
          <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
            {hovered.kind === 'root'
              ? 'ক্লিক করে কেন্দ্রে ফিরুন'
              : hovered.kind === 'folder'
                ? 'ক্লিক করে খোপটি খুলুন'
                : `${hovered.category ? CATEGORY_LABELS_BN[hovered.category] : ''} · ${formatBytesBn(hovered.sizeBytes || 0)}`}
          </div>
        </div>
      )}

      {/* Legend strip (non-occluding bottom-left on wide screens) */}
      <div
        className="pointer-events-none hidden lg:flex items-center gap-3 absolute left-4 bottom-20 rounded-xl border border-[var(--mj-border)]/70 px-3 py-1.5 text-[11px]"
        style={{ backgroundColor: 'color-mix(in srgb, var(--mj-surface) 84%, transparent)' }}
      >
        {(['image', 'video', 'document', 'audio', 'archive'] as FileCategory[]).map((cat) => (
          <span key={cat} className="inline-flex items-center gap-1.5 text-[var(--mj-text-muted)]">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: CATEGORY_ACCENTS[cat].hex }}
            />
            <span>{CATEGORY_LABELS_BN[cat]}</span>
          </span>
        ))}
      </div>

      {/* Unified Collapsible Bottom Control Dock (zero viewport occlusion) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[min(780px,94%)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="inline-flex items-center gap-1 px-3 py-1 rounded-t-lg border border-b-0 border-[var(--mj-border)]/80 text-[11px] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] transition cursor-pointer"
          style={{ backgroundColor: 'color-mix(in srgb, var(--mj-surface) 92%, transparent)' }}
        >
          {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          <span>{dockOpen ? 'নিয়ন্ত্রণ লুকান (H)' : 'নিয়ন্ত্রণ দেখুন (H)'}</span>
        </button>

        {dockOpen && (
          <div
            className="w-full flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-[14px] border border-[var(--mj-border)]/80 shadow-2xl"
            style={{ backgroundColor: 'color-mix(in srgb, var(--mj-surface) 92%, transparent)' }}
          >
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'all', label: 'সবকিছু' },
                  { id: 'folders', label: 'শুধু খোপ' },
                  { id: 'starred', label: 'প্রিয়' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onFilterChange(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs transition cursor-pointer whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-[var(--mj-primary)] text-[var(--mj-primary-fg)] font-semibold'
                      : 'text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] hover:bg-[var(--mj-elevated)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1 min-w-[140px] max-w-[240px]">
              <Search className="w-3.5 h-3.5 text-[var(--mj-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="নক্ষত্রপুঞ্জে খুঁজুন…"
                aria-label="মানচিত্রে খুঁজুন"
                className="w-full pl-8 pr-2.5 py-1 rounded-lg border border-[var(--mj-border)] bg-[var(--mj-bg)] text-xs outline-none focus:border-[var(--mj-primary)]"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAutoOrbit((v) => !v)}
                className={`px-2.5 py-1 rounded-lg border text-xs transition cursor-pointer whitespace-nowrap ${
                  autoOrbit
                    ? 'border-[var(--mj-secondary)]/55 text-[var(--mj-secondary)]'
                    : 'border-[var(--mj-border)] text-[var(--mj-text-muted)]'
                }`}
              >
                {autoOrbit ? 'ঘূর্ণন চালু' : 'ঘূর্ণন বন্ধ'}
              </button>
              <button
                type="button"
                onClick={() => cameraActionRef.current.reset()}
                aria-label="ক্যামেরা রিসেট"
                className="p-1.5 rounded-lg border border-[var(--mj-border)] text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] cursor-pointer transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
