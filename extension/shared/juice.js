/**
 * Small "game feel" animations built on tween.js: springy pops, score
 * punches and camera kicks. tween.js supplies the easing curves (elastic,
 * back) that make movement overshoot and settle like a real object, which
 * hand-rolled sine curves only approximate.
 *
 * Call `update()` once per animation frame. Every effect restores the exact
 * value it started from, and starting an effect again on the same target
 * replaces the running one, so rapid hits never make a target drift or grow.
 *
 * tween.js is passed in rather than imported, so the unit tests can use the
 * npm package while pages use the copy vendored into extension/vendor/.
 */
export class Juice {
  /** @param {typeof import('@tweenjs/tween.js')} tween the tween.js module */
  constructor(tween) {
    this.lib = tween;
    this.tweens = new tween.Group();
    /** @type {WeakMap<object, Map<string, {tween: object, base: number}>>} */
    this.running = new WeakMap();
  }

  /** @param {number} [now] ms, defaults to performance.now() */
  update(now = performance.now()) {
    this.tweens.update(now);
  }

  /**
   * Springy "boing": a three.js object grows from `from` × its scale and
   * overshoots a little before settling (decorations landing, prizes).
   *
   * @param {{scale: {x:number,y:number,z:number, setScalar(n:number):void}}} obj
   * @param {{from?: number, ms?: number}} [opts]
   */
  boing(obj, { from = 0.55, ms = 650 } = {}) {
    const base = this.claim(obj, 'boing', obj.scale.x);
    const state = { k: 0 };
    this.start(obj, 'boing', base, new this.lib.Tween(state, this.tweens)
      .to({ k: 1 }, ms)
      .easing(this.lib.Easing.Elastic.Out)
      .onUpdate(() => obj.scale.setScalar(base * (from + (1 - from) * state.k))));
  }

  /**
   * Quick scale punch on a DOM element (score counters, hearts). Uses the CSS
   * `scale` property, so it never fights the element's own `transform`.
   *
   * @param {HTMLElement|null} el
   * @param {{scale?: number, ms?: number}} [opts]
   */
  punch(el, { scale = 1.35, ms = 420 } = {}) {
    if (!el) return;
    const state = { s: scale };
    this.start(el, 'punch', 1, new this.lib.Tween(state, this.tweens)
      .to({ s: 1 }, ms)
      .easing(this.lib.Easing.Back.Out)
      .onUpdate(() => (el.style.scale = String(state.s))), () => (el.style.scale = ''));
  }

  /**
   * Pops DOM elements in one after another, each overshooting slightly
   * (stars on a results panel).
   *
   * @param {Iterable<HTMLElement>} els
   * @param {{stagger?: number, ms?: number}} [opts]
   */
  popInSequence(els, { stagger = 170, ms = 480 } = {}) {
    [...els].forEach((el, i) => {
      el.style.scale = '0';
      const state = { s: 0 };
      this.start(el, 'punch', 1, new this.lib.Tween(state, this.tweens)
        .to({ s: 1 }, ms)
        .delay(i * stagger)
        .easing(this.lib.Easing.Back.Out)
        .onUpdate(() => (el.style.scale = String(state.s))), () => (el.style.scale = ''));
    });
  }

  /**
   * Knocks one numeric property (say a camera's `position.y`) by `amount`
   * and lets it spring back with a damped wobble: a hit you can feel.
   *
   * @param {object} target object holding the property
   * @param {string} key property name
   * @param {number} amount offset at the start of the kick
   * @param {number} [ms]
   */
  kick(target, key, amount, ms = 450) {
    const base = this.claim(target, key, target[key]);
    const state = { off: amount };
    this.start(target, key, base, new this.lib.Tween(state, this.tweens)
      .to({ off: 0 }, ms)
      .easing(this.lib.Easing.Elastic.Out)
      .onUpdate(() => (target[key] = base + state.off)), () => (target[key] = base));
  }

  /**
   * The value an effect should treat as "at rest": if an effect of the same
   * kind is still running on this target, its starting value, not the
   * half-animated current one.
   */
  claim(target, key, current) {
    return this.running.get(target)?.get(key)?.base ?? current;
  }

  /**
   * Replaces any running effect of the same kind on `target`, then starts
   * `tween`; `finish` runs when it completes (not when it is replaced).
   */
  start(target, key, base, tween, finish = null) {
    let map = this.running.get(target);
    if (!map) this.running.set(target, (map = new Map()));
    map.get(key)?.tween.stop();
    map.set(key, { tween, base });
    const done = () => map.get(key)?.tween === tween && map.delete(key);
    tween.onStop(done);
    tween.onComplete(() => {
      finish?.();
      done();
    });
    tween.start();
  }
}
