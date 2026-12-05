/**
 * Town Square Tree game rules: presents, hearts, inventory and placed
 * decorations. No browser or three.js dependencies, so it is unit tested in
 * Node (test/tree-rules.test.js). Rendering and input only read this state
 * and call its methods.
 */

/** Fisher-Yates shuffle into a new array. */
export function shuffle(items, rng = Math.random) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A random colour index from `colors` that differs from `last` (when there is a choice). */
export function pickStarColor(colors, last, rng = Math.random) {
  const choices = colors.length > 1 ? colors.filter((c) => c !== last) : colors;
  return choices[Math.floor(rng() * choices.length)];
}

export const kindKey = (type, color) => `${type}:${color}`;

export function parseKind(key) {
  const [type, color] = key.split(':');
  return { type, color: Number(color) };
}

/**
 * Scatters presents on a ring around the tree without overlaps. Rejection
 * sampling with a slowly shrinking gap, so it always finishes even when the
 * ring is crowded.
 * @param {number[]} [sizes] keep these sizes (re-laying an existing pile)
 * @returns {{x:number, z:number, size:number, turn:number}[]}
 */
export function layoutPresents(count, { inner, outer }, rng = Math.random, sizes = null) {
  const out = [];
  let gap = 0.25;
  let tries = 0;
  while (out.length < count) {
    const size = sizes?.[out.length] ?? 0.9 + rng() * 0.7;
    // sqrt keeps the density even across the ring's area.
    const r = Math.sqrt(inner * inner + rng() * (outer * outer - inner * inner));
    const a = rng() * Math.PI * 2;
    const p = { x: Math.cos(a) * r, z: Math.sin(a) * r, size, turn: rng() * Math.PI };
    const clear = out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > (q.size + p.size) * 0.75 + gap);
    if (clear) out.push(p);
    if (++tries % 200 === 0) gap -= 0.1;
  }
  return out;
}

/**
 * One round. `catalog` lists the decoration types as plain data:
 * `[{ id, colors }]`, where `colors` is how many colour variants it has.
 */
export class TreeRound {
  /**
   * @param {{hearts:number, presents:number, bombShare:number, minToFinish:number}} config
   * @param {{id:string, colors:number}[]} catalog
   */
  constructor(config, catalog, rng = Math.random) {
    this.config = config;
    this.rng = rng;
    this.hearts = config.hearts;
    this.status = 'playing'; // playing | finished | lost
    this.inventory = new Map(); // kind key -> count
    this.placed = new Map(); // placed id -> kind key
    this.nextPlacedId = 1;
    const bombs = Math.round(config.presents * config.bombShare);
    const contents = [];
    for (let i = 0; i < config.presents; i++) {
      if (i < bombs) {
        contents.push({ bomb: true });
      } else {
        // Cycle through types so every round has a good mix, then shuffle.
        const type = catalog[i % catalog.length];
        contents.push({ bomb: false, kind: kindKey(type.id, Math.floor(rng() * type.colors)) });
      }
    }
    this.presents = shuffle(contents, rng).map((c, id) => ({ id, ...c, opened: false, carrier: null }));
    this.assignCarriers(config.intro ?? { deliveries: 0, thieves: 0 });
  }

  /**
   * Picks the presents that townspeople carry in during the intro. Every
   * bomb among them is carried by a thief (`carrier: 'thief'`), the rest by
   * neighbours. Other bombs are already in the pile, so watching the
   * thieves never makes the round safe.
   */
  assignCarriers({ deliveries, thieves }) {
    const bombs = shuffle(this.presents.filter((p) => p.bomb), this.rng).slice(0, thieves);
    const gifts = shuffle(this.presents.filter((p) => !p.bomb), this.rng).slice(0, Math.max(0, deliveries - bombs.length));
    for (const p of bombs) p.carrier = 'thief';
    for (const p of gifts) p.carrier = 'neighbor';
  }

  /** Presents brought in during the intro, in a random arrival order. */
  get deliveries() {
    return shuffle(this.presents.filter((p) => p.carrier), this.rng);
  }

  /**
   * Mixes what is inside the unopened presents (the snow gust after the
   * intro), so the player can't tell which ones the thieves left.
   */
  reshuffle() {
    const closed = this.presents.filter((p) => !p.opened);
    const contents = shuffle(closed.map(({ bomb, kind }) => ({ bomb, kind })), this.rng);
    closed.forEach((p, i) => Object.assign(p, contents[i], { carrier: null }));
  }

  get playing() {
    return this.status === 'playing';
  }

  get unopened() {
    return this.presents.filter((p) => !p.opened).length;
  }

  /**
   * Opens a present: a decoration goes to the inventory, a bomb costs a heart.
   * @returns {{bomb:boolean, kind?:string, lost:boolean}|null} null if it can't be opened
   */
  open(id) {
    const p = this.presents[id];
    if (!this.playing || !p || p.opened) return null;
    p.opened = true;
    if (p.bomb) {
      this.hearts = Math.max(0, this.hearts - 1);
      if (this.hearts === 0) this.status = 'lost';
      return { bomb: true, lost: this.status === 'lost' };
    }
    this.inventory.set(p.kind, (this.inventory.get(p.kind) ?? 0) + 1);
    return { bomb: false, kind: p.kind, lost: false };
  }

  count(kind) {
    return this.inventory.get(kind) ?? 0;
  }

  /** Moves one decoration from the inventory onto the tree. @returns placed id or null */
  place(kind) {
    if (!this.playing || this.count(kind) < 1) return null;
    this.inventory.set(kind, this.count(kind) - 1);
    const id = this.nextPlacedId++;
    this.placed.set(id, kind);
    return id;
  }

  /** Takes a placed decoration off the tree, back into the inventory. */
  remove(placedId) {
    const kind = this.placed.get(placedId);
    if (!this.playing || !kind) return false;
    this.placed.delete(placedId);
    this.inventory.set(kind, this.count(kind) + 1);
    return true;
  }

  get canFinish() {
    return this.playing && this.placed.size >= this.config.minToFinish;
  }

  /**
   * Ends decorating and chooses the star's colour.
   * @param {number[]} colors star colours
   * @param {number|null} lastColor the previous round's star colour
   * @returns {number|null} the new star colour, or null if not allowed yet
   */
  finish(colors, lastColor) {
    if (!this.canFinish) return null;
    this.status = 'finished';
    this.starColor = pickStarColor(colors, lastColor, this.rng);
    return this.starColor;
  }
}
