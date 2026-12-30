import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/**
 * Probes the WebGL2 renderer string (never user-agent) to detect software
 * renderers (SwiftShader, llvmpipe, WARP) solely to adjust rendering cost
 * (pixelRatio, antialias, shadows, transmission, frame pacing) while keeping
 * scene content, geometry detail, and layout identical across all devices.
 */
let cachedSoftwareGl: boolean | null = null;

export function detectSoftwareWebGL(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  if (typeof document === 'undefined') {
    cachedSoftwareGl = true;
    return true;
  }
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGl;
  } catch {
    cachedSoftwareGl = true;
    return true;
  }
}

export function isWebGLAvailable(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return false;
    (gl as WebGLRenderingContext).getExtension?.('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface StudioRendererBundle {
  renderer: THREE.WebGLRenderer;
  isSoftwareGl: boolean;
  pmremTexture: THREE.Texture;
  dispose: () => void;
}

export function createStudioRenderer(
  mount: HTMLElement,
  opts?: { alpha?: boolean; exposure?: number; clearColor?: number }
): StudioRendererBundle {
  const isSoftwareGl = detectSoftwareWebGL();
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    alpha: opts?.alpha ?? false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = opts?.exposure ?? 1.08;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (typeof opts?.clearColor === 'number') {
    renderer.setClearColor(opts.clearColor, opts?.alpha ? 0 : 1);
  } else if (opts?.alpha) {
    renderer.setClearColor(0x000000, 0);
  }

  const width = Math.max(1, mount.clientWidth);
  const height = Math.max(1, mount.clientHeight);
  renderer.setSize(width, height, false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  mount.innerHTML = '';
  mount.appendChild(renderer.domElement);

  // Zero-dependency procedural studio environment map for PBR metals & glass
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const pmremRT = pmremGenerator.fromScene(roomEnv, 0.04);
  roomEnv.dispose();
  pmremGenerator.dispose();

  return {
    renderer,
    isSoftwareGl,
    pmremTexture: pmremRT.texture,
    dispose: () => {
      pmremRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) {
        mount.removeChild(renderer.domElement);
      }
    },
  };
}

/**
 * Adds a balanced 3-point lighting rig (warm key + cool hemisphere fill + rim).
 */
export function attachStudioLighting(
  scene: THREE.Scene,
  opts?: { keyColor?: number; rimColor?: number; intensity?: number }
): {
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
} {
  const scale = opts?.intensity ?? 1;
  const hemiLight = new THREE.HemisphereLight(0xaecbff, 0x101829, 0.85 * scale);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(opts?.keyColor ?? 0xfff0d9, 2.0 * scale);
  keyLight.position.set(8, 12, 9);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(opts?.rimColor ?? 0x4fd1b8, 1.35 * scale);
  rimLight.position.set(-9, 5, -10);
  scene.add(rimLight);

  return { keyLight, hemiLight, rimLight };
}

export interface PaletteTokens {
  bg: string;
  surface: string;
  primary: string;
  secondary: string;
  accent: string;
  text: string;
  isDark: boolean;
}

export function readCurrentPaletteTokens(): PaletteTokens {
  if (typeof document === 'undefined') {
    return {
      bg: '#080C14',
      surface: '#0F1624',
      primary: '#7FA5F8',
      secondary: '#4FD1B8',
      accent: '#E6C17A',
      text: '#EEF2F8',
      isDark: true,
    };
  }
  const styles = getComputedStyle(document.documentElement);
  const pick = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;
  const isDark = document.documentElement.classList.contains('dark');
  return {
    bg: pick('--mj-bg', isDark ? '#080C14' : '#F6F5F0'),
    surface: pick('--mj-surface', isDark ? '#0F1624' : '#FDFCF9'),
    primary: pick('--mj-primary', isDark ? '#7FA5F8' : '#3451B2'),
    secondary: pick('--mj-secondary', isDark ? '#4FD1B8' : '#158473'),
    accent: pick('--mj-accent', isDark ? '#E6C17A' : '#A9771E'),
    text: pick('--mj-text', isDark ? '#EEF2F8' : '#131823'),
    isDark,
  };
}

/**
 * Creates a soft-edged radial glow CanvasTexture in sRGB space for sprites/halos.
 */
export function createGlowSpriteTexture(hex = '#ffffff'): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, hex);
    grad.addColorStop(0.28, `${hex}cc`);
    grad.addColorStop(0.62, `${hex}28`);
    grad.addColorStop(1, `${hex}00`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a paced continuous animation loop that waits for GPU completion + 80ms
 * idle breath on software WebGL (never starving the main thread), and uses smooth
 * requestAnimationFrame on real GPUs.
 */
export function startPacedLoop(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
  onFrame: (delta: number, elapsed: number) => void,
  mountEl?: HTMLElement | null
): () => void {
  let active = true;
  let visible = typeof document === 'undefined' ? true : !document.hidden;
  let inViewport = true;
  let frameId = 0;
  let timerId = 0;
  let lastTime = performance.now();
  const startTime = lastTime;

  const isRunning = () => active && visible && inViewport;

  const scheduleNext = () => {
    if (!isRunning()) return;
    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  };

  const cancelScheduled = () => {
    cancelAnimationFrame(frameId);
    window.clearTimeout(timerId);
    frameId = 0;
    timerId = 0;
  };

  const wake = () => {
    if (!isRunning() || frameId || timerId) return;
    lastTime = performance.now();
    if (isSoftwareGl) {
      timerId = window.setTimeout(tick, 16);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  };

  const onVisibility = () => {
    visible = !document.hidden;
    if (visible && inViewport) wake();
    else cancelScheduled();
  };
  document.addEventListener('visibilitychange', onVisibility);

  let io: IntersectionObserver | null = null;
  if (mountEl && typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver(
      (entries) => {
        inViewport = entries.some((entry) => entry.isIntersecting);
        if (visible && inViewport) wake();
        else cancelScheduled();
      },
      { threshold: 0.02 }
    );
    io.observe(mountEl);
  }

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      timerId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (!isRunning()) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        timerId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        timerId = window.setTimeout(cb, 80);
      }
    };
    timerId = window.setTimeout(poll, 6);
  };

  const tick = () => {
    frameId = 0;
    timerId = 0;
    if (!isRunning()) return;
    const now = performance.now();
    const delta = Math.min(0.1, (now - lastTime) / 1000);
    const elapsed = (now - startTime) / 1000;
    lastTime = now;
    onFrame(delta, elapsed);
    scheduleNext();
  };

  wake();

  return () => {
    active = false;
    cancelScheduled();
    document.removeEventListener('visibilitychange', onVisibility);
    io?.disconnect();
  };
}

/**
 * Recursively disposes geometries, materials, and textures owned by an Object3D.
 */
export function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine || (obj as THREE.Points).isPoints) {
      const geo = (obj as THREE.Mesh).geometry;
      if (geo) geo.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (Array.isArray(mat)) {
        for (const m of mat) disposeMaterial(m);
      } else if (mat) {
        disposeMaterial(mat);
      }
    }
  });
}

function disposeMaterial(mat: THREE.Material): void {
  const rec = mat as unknown as Record<string, unknown>;
  for (const key of Object.keys(rec)) {
    const val = rec[key];
    if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
      (val as THREE.Texture).dispose();
    }
  }
  mat.dispose();
}
