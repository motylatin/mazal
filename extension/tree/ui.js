/**
 * The DOM side of the game: hearts, inventory, buttons, hints, panels and
 * floating text. It knows nothing about three.js or the rules; main.js
 * pushes state in and gets intents back through `actions`.
 */
export class TreeHud {
  /**
   * @param {{select(kind):void, dragStart(kind, pointerId, x, y):void, finish():void,
   *          restart():void, start():void, mute():void, turn(dir):void, zoom(dir):void,
   *          chooseTree(id):void, changeTree():void, skipIntro():void}} actions
   */
  constructor(actions, { tapSlopPx = 8 } = {}) {
    this.actions = actions;
    this.slop = tapSlopPx;
    this.$ = (id) => document.getElementById(id);
    this.slots = new Map();
    this.suppressClick = false;
    this.$('btn-finish').addEventListener('click', () => actions.finish());
    this.$('btn-again').addEventListener('click', () => actions.restart());
    this.$('btn-sound').addEventListener('click', () => actions.mute());
    this.$('btn-left').addEventListener('click', () => actions.turn(1));
    this.$('btn-right').addEventListener('click', () => actions.turn(-1));
    this.$('btn-in').addEventListener('click', () => actions.zoom(-1));
    this.$('btn-out').addEventListener('click', () => actions.zoom(1));
    this.$('btn-start').addEventListener('click', () => actions.start());
    this.$('btn-skip').addEventListener('click', () => actions.skipIntro());
    for (const b of document.querySelectorAll('[data-change-tree]')) b.addEventListener('click', () => actions.changeTree());
    for (const b of document.querySelectorAll('[data-restart]')) b.addEventListener('click', () => actions.restart());
  }

  setHearts(n, max) {
    const box = this.$('hearts');
    const lost = box.querySelectorAll('i.full').length > n;
    box.replaceChildren(...Array.from({ length: max }, (_, i) => {
      const el = document.createElement('i');
      el.className = i < n ? 'full' : 'empty';
      if (lost && i === n) el.classList.add('pop');
      el.textContent = i < n ? '❤️' : '🤍';
      return el;
    }));
    box.setAttribute('aria-label', `${n} of ${max} hearts`);
  }

  setPresentsLeft(n) {
    this.$('presents-left').textContent = n;
  }

  /** @param {{kind:string, name:string, count:number, thumb:string}[]} entries */
  setInventory(entries, selected) {
    const bar = this.$('inventory');
    this.$('inventory-empty').hidden = entries.some((e) => e.count > 0);
    const keep = new Set();
    for (const e of entries) {
      if (e.count <= 0) continue;
      keep.add(e.kind);
      let slot = this.slots.get(e.kind);
      if (!slot) {
        slot = this.makeSlot(e);
        this.slots.set(e.kind, slot);
      }
      slot.querySelector('b').textContent = e.count;
      slot.classList.toggle('on', selected === e.kind);
      bar.append(slot); // keeps catalogue order
    }
    for (const [kind, slot] of this.slots) {
      if (!keep.has(kind)) {
        slot.remove();
        this.slots.delete(kind);
      }
    }
  }

  makeSlot(e) {
    const slot = document.createElement('button');
    slot.className = 'slot';
    slot.title = `${e.name}: tap, then tap the tree. Or drag it onto the tree.`;
    slot.dataset.kind = e.kind;
    const img = document.createElement('img');
    img.src = e.thumb;
    img.alt = e.name;
    img.draggable = false;
    slot.append(img, document.createElement('b'));
    // Press and move = drag onto the tree; press and release = select.
    slot.addEventListener('pointerdown', (ev) => {
      if (!ev.isTrusted || ev.button > 0) return;
      const sx = ev.clientX;
      const sy = ev.clientY;
      const onMove = (m) => {
        if (m.pointerId !== ev.pointerId || Math.hypot(m.clientX - sx, m.clientY - sy) < this.slop) return;
        cleanup();
        this.suppressClick = true;
        slot.releasePointerCapture?.(ev.pointerId);
        this.actions.dragStart(e.kind, ev.pointerId, m.clientX, m.clientY);
      };
      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', cleanup);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', cleanup);
    });
    slot.addEventListener('click', () => {
      if (this.suppressClick) {
        this.suppressClick = false;
        return;
      }
      this.actions.select(e.kind);
    });
    return slot;
  }

  bump(kind) {
    const slot = this.slots.get(kind);
    if (!slot) return;
    slot.classList.remove('bump');
    void slot.offsetWidth; // restart the CSS animation
    slot.classList.add('bump');
  }

  setFinishEnabled(on) {
    this.$('btn-finish').disabled = !on;
  }

  setHint(text) {
    this.$('hint').textContent = text;
  }

  setMuted(muted) {
    this.$('btn-sound').textContent = muted ? '🔇' : '🔊';
  }

  /** Shows one panel by name ('start' | 'finished' | 'lost'), or none. */
  showPanel(name, fill = {}) {
    for (const p of document.querySelectorAll('.panel')) p.hidden = p.dataset.panel !== name;
    for (const [id, text] of Object.entries(fill)) this.$(id).textContent = text;
    document.body.classList.toggle('panel-open', !!name);
  }

  setPlaying(playing) {
    this.$('hud').classList.toggle('locked', !playing);
  }

  float(text, x, y, cls = '') {
    const el = document.createElement('div');
    el.className = `float ${cls}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.$('floats').append(el);
    el.addEventListener('animationend', () => el.remove());
  }

  /** @param {{id:string, name:string, thumb:string}[]} types */
  buildTreePicker(types) {
    this.$('tree-picker').replaceChildren(...types.map((t) => {
      const b = document.createElement('button');
      b.className = 'tree-choice';
      b.dataset.tree = t.id;
      const img = document.createElement('img');
      img.src = t.thumb;
      img.alt = '';
      const label = document.createElement('span');
      label.textContent = t.name;
      b.append(img, label);
      b.addEventListener('click', () => this.actions.chooseTree(t.id));
      return b;
    }));
  }

  setTreeChoice(id) {
    for (const b of document.querySelectorAll('.tree-choice')) b.classList.toggle('on', b.dataset.tree === id);
  }

  /** Intro and finale hide the play controls (the intro offers Skip). */
  setIntro(on) {
    this.$('btn-skip').hidden = !on;
    document.body.classList.toggle('cinematic', on);
  }

  setFinale(on) {
    document.body.classList.toggle('cinematic', on);
  }

  setPaused(paused) {
    this.$('paused').hidden = !paused;
  }
}
