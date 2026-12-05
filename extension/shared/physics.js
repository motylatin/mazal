/**
 * Loads the Rapier physics engine (WASM) once per page.
 *
 * Rapier's -compat build carries its wasm inline; the MV3 CSP allows it via
 * 'wasm-unsafe-eval'. If it cannot start (very old browser, blocked wasm),
 * games get null and fall back to their simple hand-rolled motion, so
 * physics only ever adds realism and never breaks a game.
 *
 * @returns {Promise<typeof import('@dimforge/rapier3d-compat').default|null>}
 */
let loading = null;
export function loadPhysics() {
  loading ??= import('../vendor/rapier/rapier.mjs')
    .then(async (mod) => {
      const RAPIER = mod.default;
      await RAPIER.init();
      return RAPIER;
    })
    .catch((err) => {
      console.warn('Physics unavailable, using simple motion', err);
      return null;
    });
  return loading;
}
