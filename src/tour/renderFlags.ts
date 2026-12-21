import type * as THREE from "three";

/**
 * Shared render-loop state. When the volumetric pipeline is active the main
 * scene pass draws into an off-screen HDR target; planar reflectors use this
 * to tell the main pass apart from auxiliary passes (reflections, caches).
 */
export const renderFlags: { mainTarget: THREE.WebGLRenderTarget | null } = {
  mainTarget: null,
};

/** True while the renderer is drawing the main camera view (canvas or HDR target). */
export function isMainPass(renderer: THREE.WebGLRenderer) {
  const current = renderer.getRenderTarget();
  return current === null || current === renderFlags.mainTarget;
}
