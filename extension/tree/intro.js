import { Person, neighborLook, thiefLook } from './people.js';

const EDGE = 24; // where people come from: between the houses, in the fog

/**
 * The opening scene: townspeople walk in from the edges of the square and
 * set their presents down by the tree. Bombs arrive with tiptoeing thieves,
 * who glance around and dash off. When everyone has left, `onDone` runs
 * (main.js then blows the snow gust that mixes the pile).
 */
export class Intro {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./presents.js').PresentPile} pile
   * @param {{id:number, carrier:'thief'|'neighbor'}[]} deliveries
   * @param {{walkSpeed:number, stagger:number}} cfg
   * @param {{onDrop?(id:number, thief:boolean):void, onDone():void}} hooks
   */
  constructor(scene, pile, deliveries, cfg, hooks) {
    this.hooks = hooks;
    this.people = [];
    this.pending = deliveries.map((d, i) => ({ ...d, at: 0.4 + i * cfg.stagger }));
    this.scene = scene;
    this.pile = pile;
    this.cfg = cfg;
    this.t = 0;
    this.done = false;
  }

  update(dt) {
    if (this.done) return;
    this.t += dt;
    while (this.pending.length && this.pending[0].at <= this.t) this.spawn(this.pending.shift());
    for (const p of this.people) p.update(dt);
    if (!this.pending.length && this.people.every((p) => !p.busy)) this.finish();
  }

  spawn({ id, carrier }) {
    const thief = carrier === 'thief';
    const it = this.pile.items[id];
    const angle = Math.atan2(it.z, it.x);
    const r = Math.hypot(it.x, it.z);
    // Stand just outside the present, on the side away from the tree.
    const stand = r + it.size * 0.5 + 0.7;
    const sx = Math.cos(angle) * stand;
    const sz = Math.sin(angle) * stand;
    const from = angle + (Math.random() - 0.5) * 0.8;
    const exit = angle + (Math.random() - 0.5) * 1.6;
    const speed = this.cfg.walkSpeed * (thief ? 0.8 : 1);
    const p = new Person(this.scene, thief ? thiefLook() : neighborLook())
      .setPosition(Math.cos(from) * EDGE, Math.sin(from) * EDGE)
      .carry(this.pile.buildCarried(id))
      .walkTo(sx, sz, speed, thief ? 'sneak' : 'walk')
      .then((q) => q.root.lookAt(0, 0, 0))
      .wait(0.45, 'crouch', (q) => {
        q.drop();
        this.pile.show(id);
        this.hooks.onDrop?.(id, thief);
      });
    if (thief) p.wait(0.6, 'look').walkTo(Math.cos(exit) * EDGE, Math.sin(exit) * EDGE, speed * 2.2, 'run');
    else p.wait(0.5, 'wave').walkTo(Math.cos(exit) * EDGE, Math.sin(exit) * EDGE, speed);
    p.then((q) => (q.gone = true));
    this.people.push(p);
  }

  /** Ends now: everyone leaves, every present is in place. */
  skip() {
    for (const d of this.pending) this.pile.show(d.id);
    this.pending = [];
    for (const it of this.pile.items) if (it.state === 'hidden') this.pile.show(it.id);
    this.finish();
  }

  finish() {
    if (this.done) return;
    this.done = true;
    for (const p of this.people) p.dispose();
    this.people = [];
    this.hooks.onDone();
  }
}
