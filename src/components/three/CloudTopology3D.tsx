import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Network, Plus, RotateCcw } from 'lucide-react';
import type { EnvPoolStatus, StoragePool } from '../../types/cloud';
import { buildTopologyNodes3D, type TopologyNode3D } from '../../utils/spatialHelpers';
import { getProviderMeta, ROUTING_RULE_LABELS } from '../../utils/storageHubHelpers';
import { formatBytesBn, formatNumberBn } from '../../utils/formatBn';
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
import { CloudTopologyMap } from '../CloudTopologyMap';

interface CloudTopology3DProps {
  primaryQuotaBytes: number;
  primaryUsedBytes: number;
  primaryBackend: 'b2' | 'local';
  primaryBucketName?: string;
  pools: StoragePool[];
  envPools: EnvPoolStatus[];
  onSelectPool?: (pool: StoragePool) => void;
  onSelectEnvSlot?: (slot: EnvPoolStatus) => void;
  onAddPool?: () => void;
}

const _raycaster = new THREE.Raycaster();
const _pointer = new THREE.Vector2();

export const CloudTopology3D: React.FC<CloudTopology3DProps> = (props) => {
  const {
    primaryQuotaBytes,
    primaryUsedBytes,
    primaryBackend,
    primaryBucketName,
    pools,
    envPools,
    onSelectPool,
    onSelectEnvSlot,
    onAddPool,
  } = props;

  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<TopologyNode3D | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const nodes = useMemo(
    () =>
      buildTopologyNodes3D(
        primaryQuotaBytes,
        primaryUsedBytes,
        primaryBucketName,
        pools,
        envPools,
        (provider) => getProviderMeta(provider).color
      ),
    [primaryQuotaBytes, primaryUsedBytes, primaryBucketName, pools, envPools]
  );

  const totalLiveBytes = useMemo(
    () =>
      nodes
        .filter((n) => n.status !== 'disabled' && n.status !== 'slot')
        .reduce((sum, n) => sum + n.quotaBytes, 0),
    [nodes]
  );

  const cbRef = useRef({ onSelectPool, onSelectEnvSlot });
  cbRef.current = { onSelectPool, onSelectEnvSlot };
  const resetCamRef = useRef<() => void>(() => {});

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || !isWebGLAvailable()) {
      setWebglFailed(true);
      return;
    }

    let disposed = false;
    let bundle: ReturnType<typeof createStudioRenderer> | null = null;
    try {
      bundle = createStudioRenderer(mount, { alpha: false, exposure: 1.12 });
    } catch {
      setWebglFailed(true);
      return;
    }

    const { renderer, isSoftwareGl, pmremTexture } = bundle;
    const initTokens = readCurrentPaletteTokens();
    const scene = new THREE.Scene();
    scene.environment = pmremTexture;
    scene.background = new THREE.Color(initTokens.isDark ? 0x060a12 : 0xf2f1ec);
    scene.fog = new THREE.FogExp2(initTokens.isDark ? 0x060a12 : 0xf2f1ec, 0.028);

    const camera = new THREE.PerspectiveCamera(
      44,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.1,
      80
    );
    camera.position.set(0, 7.6, 14.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 6.5;
    controls.maxDistance = 26;
    controls.maxPolarAngle = Math.PI * 0.49;

    const { hemiLight, rimLight } = attachStudioLighting(scene, { intensity: 1.05 });

    // Subtle ground orbital grid plate
    const floorMat = new THREE.MeshBasicMaterial({
      color: initTokens.isDark ? 0x26344d : 0xcbd5e1,
      transparent: true,
      opacity: 0.35,
    });
    [3.2, 6.2].forEach((rad) => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.02, 8, 96), floorMat);
      r.rotation.x = Math.PI / 2;
      r.position.y = -0.8;
      scene.add(r);
    });

    const glowTex = createGlowSpriteTexture('#ffffff');

    // Central "মেঘঝাঁপি হাব" composite tower pedestal
    const hubGroup = new THREE.Group();
    scene.add(hubGroup);

    const hubMat = new THREE.MeshPhysicalMaterial({
      color: 0x7fa5f8,
      emissive: 0x4fd1b8,
      emissiveIntensity: 0.38,
      metalness: 0.6,
      roughness: 0.16,
      clearcoat: 1,
    });
    const hubCore = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 1), hubMat);
    hubCore.position.y = 0.25;
    hubGroup.add(hubCore);

    const hubBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.85, 0.35, 32),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.32 })
    );
    hubBase.position.y = -0.78;
    hubGroup.add(hubBase);

    const hubHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0x4fd1b8,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    hubHalo.scale.set(5.2, 5.2, 1);
    hubHalo.position.y = 0.25;
    hubGroup.add(hubHalo);

    // Secondary cloud nodes + spline data conduits + animated packets
    const pickable: THREE.Mesh[] = [];
    const packetTracks: Array<{
      curve: THREE.QuadraticBezierCurve3;
      mesh: THREE.Mesh;
      speed: number;
      phase: number;
    }> = [];

    nodes.forEach((node, idx) => {
      const g = new THREE.Group();
      g.position.set(node.position.x, node.position.y, node.position.z);

      const isActive = node.status === 'live' || node.status === 'ready';
      const mat = new THREE.MeshStandardMaterial({
        color: node.color,
        emissive: node.color,
        emissiveIntensity: isActive ? 0.48 : 0.14,
        metalness: 0.55,
        roughness: 0.26,
        transparent: node.status === 'disabled' || node.status === 'slot',
        opacity: node.status === 'disabled' ? 0.42 : node.status === 'slot' ? 0.65 : 1,
      });

      const body = new THREE.Mesh(new THREE.IcosahedronGeometry(node.radius * 0.72, 1), mat);
      body.userData = { node };
      g.add(body);
      pickable.push(body);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(node.radius * 0.96, 0.025, 10, 48),
        new THREE.MeshStandardMaterial({
          color: node.color,
          metalness: 0.8,
          roughness: 0.25,
          transparent: true,
          opacity: isActive ? 0.9 : 0.35,
        })
      );
      ring.rotation.x = Math.PI / 2;
      g.add(ring);

      scene.add(g);

      // Arched spline tube corridor connecting hub to node
      const start = new THREE.Vector3(0, 0.25, 0);
      const end = new THREE.Vector3(node.position.x, node.position.y, node.position.z);
      const mid = start.clone().lerp(end, 0.5);
      mid.y += 1.65 + (idx % 2) * 0.5;
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);

      const tubeGeo = new THREE.TubeGeometry(curve, 32, isActive ? 0.036 : 0.018, 8, false);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: node.color,
        transparent: true,
        opacity: isActive ? 0.6 : 0.22,
      });
      scene.add(new THREE.Mesh(tubeGeo, tubeMat));

      if (isActive) {
        const pktGeo = new THREE.SphereGeometry(0.11, 12, 12);
        const pktMat = new THREE.MeshBasicMaterial({ color: node.color });
        const pkt = new THREE.Mesh(pktGeo, pktMat);
        scene.add(pkt);
        packetTracks.push({
          curve,
          mesh: pkt,
          speed: 0.26 + (idx % 3) * 0.08,
          phase: idx * 0.33,
        });
      }
    });

    resetCamRef.current = () => {
      camera.position.set(0, 7.6, 14.5);
      controls.target.set(0, 0, 0);
    };

    let hoveredMesh: THREE.Mesh | null = null;
    let lastCast = 0;

    const handleMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const now = performance.now();
      if (now - lastCast < 48) return;
      lastCast = now;

      _raycaster.setFromCamera(_pointer, camera);
      const hits = _raycaster.intersectObjects(pickable, false);
      const next = (hits[0]?.object as THREE.Mesh) || null;
      if (next !== hoveredMesh) {
        if (hoveredMesh) hoveredMesh.scale.setScalar(1);
        hoveredMesh = next;
        if (hoveredMesh) {
          hoveredMesh.scale.setScalar(1.24);
          setHovered(hoveredMesh.userData.node as TopologyNode3D);
          renderer.domElement.style.cursor = 'pointer';
        } else {
          setHovered(null);
          renderer.domElement.style.cursor = 'grab';
        }
      }
    };

    const handleClick = () => {
      if (!hoveredMesh?.userData?.node) return;
      const n = hoveredMesh.userData.node as TopologyNode3D;
      if (n.pool && cbRef.current.onSelectPool) cbRef.current.onSelectPool(n.pool);
      else if (n.envSlot && cbRef.current.onSelectEnvSlot) cbRef.current.onSelectEnvSlot(n.envSlot);
    };

    renderer.domElement.addEventListener('pointermove', handleMove);
    renderer.domElement.addEventListener('click', handleClick);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) setWebglFailed(true);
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
    const stopLoop = startPacedLoop(renderer, isSoftwareGl, (_delta, elapsed) => {
      const tokens = readCurrentPaletteTokens();
      const bgHex = tokens.isDark ? 0x060a12 : 0xf2f1ec;
      (scene.background as THREE.Color).set(bgHex);
      (scene.fog as THREE.FogExp2).color.set(bgHex);
      hemiLight.intensity = tokens.isDark ? 0.85 : 1.35;
      rimLight.color.set(tokens.secondary);
      floorMat.color.set(tokens.isDark ? 0x26344d : 0xcbd5e1);

      if (!reduced) {
        hubCore.rotation.y = elapsed * 0.35;
        packetTracks.forEach((tr) => {
          const t = (elapsed * tr.speed + tr.phase) % 1;
          tr.curve.getPointAt(t, tr.mesh.position);
        });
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
  }, [nodes]);

  if (webglFailed) {
    return <CloudTopologyMap {...props} />;
  }

  return (
    <section className="rounded-3xl border border-[var(--mj-border)]/75 bg-[var(--mj-surface)]/95 p-5 space-y-4 overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Network className="w-4 h-4 text-[var(--mj-primary)]" />
            <span>৩ডি মাল্টি-ক্লাউড টপোলজি</span>
          </h2>
          <p className="text-xs text-[var(--mj-text-muted)] mt-0.5">
            ড্র্যাগ করে ঘোরান · যেকোনো নোডে ক্লিক করে সম্পাদনা বা সার্ভার সংযোগ নির্দেশিকা দেখুন।
          </p>
        </div>
        <div className="text-xs tabular-nums text-[var(--mj-text-muted)]">
          সক্রিয় ক্ষমতা:{' '}
          <span className="font-semibold text-[var(--mj-secondary)]">
            {formatBytesBn(totalLiveBytes)}
          </span>
          <span className="mx-1.5" aria-hidden="true">·</span>
          <span>{formatNumberBn(nodes.length)} টি নোড</span>
        </div>
      </div>

      <div className="relative h-[340px] sm:h-[400px] rounded-2xl border border-[var(--mj-border)]/70 overflow-hidden bg-[#060A12]">
        <div ref={mountRef} className="w-full h-full" />

        {hovered && (
          <div
            className="pointer-events-none absolute top-3 left-3 max-w-[260px] rounded-xl border border-[var(--mj-secondary)]/45 px-3 py-2 text-xs space-y-0.5 shadow-xl"
            style={{ backgroundColor: 'color-mix(in srgb, var(--mj-surface) 92%, transparent)' }}
          >
            <div className="font-semibold truncate" style={{ color: hovered.color }}>
              {hovered.label}
            </div>
            <div className="text-[11px] text-[var(--mj-text-muted)] tabular-nums">
              {formatBytesBn(hovered.quotaBytes)}
              {hovered.pool ? ` · ${ROUTING_RULE_LABELS[hovered.pool.routingRule]}` : ` · ${hovered.subtitle}`}
            </div>
          </div>
        )}

        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[var(--mj-border)]/80"
          style={{ backgroundColor: 'color-mix(in srgb, var(--mj-surface) 90%, transparent)' }}
        >
          <button
            type="button"
            onClick={() => resetCamRef.current()}
            className="inline-flex items-center gap-1.5 text-xs text-[var(--mj-text-muted)] hover:text-[var(--mj-text)] transition cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>রিসেট</span>
          </button>
          {onAddPool && (
            <>
              <span className="h-3.5 w-px bg-[var(--mj-border)]" aria-hidden="true" />
              <button
                type="button"
                onClick={onAddPool}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--mj-secondary)] hover:underline cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>নতুন পুল</span>
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
