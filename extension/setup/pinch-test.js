import { CONFIG } from '../lib/config.js';
import { PinchTrial } from './pinch-trial.js';

/** Past results kept on this page (localStorage), newest first, to compare sensitivity levels. */
const HISTORY_KEY = 'pinchTestHistory';
const HISTORY_SIZE = 5;

const ADVICE = {
  lower: 'Some clicks happened without a pinch: try a lower pinch sensitivity.',
  higher: 'Several pinches did not click: try a higher pinch sensitivity.',
  aim: 'Clicks often landed beside the target: a bigger pointing area aims more steadily.',
};

/**
 * The Settings page's pinch test: shows targets one at a time in an arena,
 * then a "don't pinch" countdown, and reports hits, off-target clicks,
 * missed pinches and phantom clicks (scored by PinchTrial).
 *
 * Fed from the page's `camerabrowser:gesture` events, so it measures the
 * whole real path: detection in the offscreen engine and click delivery in
 * content.js. Ordinary mouse clicks are not counted.
 */
export class PinchTest {
  /** @param {{start:HTMLElement, arena:HTMLElement, target:HTMLElement, msg:HTMLElement, results:HTMLElement}} el */
  constructor(el) {
    this.el = el;
    this.trial = null;
    this.timer = null;
    el.start.addEventListener('click', () => this.start());
    // A real mouse click on the target must not score; keep it inert.
    el.target.addEventListener('click', (ev) => ev.preventDefault());
    this.renderHistory();
  }

  get running() {
    return this.trial !== null;
  }

  start() {
    this.trial = new PinchTrial(CONFIG.pinchTest);
    this.el.arena.hidden = false;
    this.el.target.hidden = false;
    this.el.start.textContent = 'Restart pinch test';
    this.el.arena.scrollIntoView({ block: 'center', behavior: 'smooth' });
    this.placeTarget();
    this.message();
  }

  /** @param {{type:string, pinch?:number, via?:string, target?:Element|null}} e a gesture event */
  onGesture(e) {
    if (!this.trial) return;
    const t = performance.now();
    if (e.type === 'cursor') {
      this.trial.closeness(e.pinch ?? 0, t);
    } else if (e.type === 'click' && e.via === 'indexPinch') {
      const onTarget = !!e.target && this.el.target.contains(e.target);
      const result = this.trial.click(onTarget, t);
      this.flash(result);
      if (result === 'hit' && this.trial.phase === 'aim') this.placeTarget();
      if (this.trial.phase === 'still') this.startStill();
    } else {
      return;
    }
    if (this.trial.phase === 'done') this.finish();
    else this.message();
  }

  placeTarget() {
    const { arena, target } = this.el;
    const pad = 12;
    const w = arena.clientWidth - target.offsetWidth - pad * 2;
    const h = arena.clientHeight - target.offsetHeight - pad * 2;
    target.style.left = `${pad + Math.random() * Math.max(0, w)}px`;
    target.style.top = `${pad + Math.random() * Math.max(0, h)}px`;
    this.trial.targetShown(performance.now());
  }

  startStill() {
    if (this.timer) return;
    this.el.target.hidden = true;
    // Ticks the countdown and ends the round even if no event arrives.
    this.timer = setInterval(() => {
      if (!this.trial) return;
      this.trial.closeness(0, performance.now());
      if (this.trial.phase === 'done') this.finish();
      else this.message();
    }, 250);
  }

  message() {
    const { trial } = this;
    const left = trial.stillLeft(performance.now());
    this.el.msg.textContent = left === null
      ? `Point at the dot and pinch. ${trial.hits} / ${trial.cfg.targets}`
      : `Now point around and move your hand, but don't pinch: ${Math.ceil(left / 1000)} s. Phantom clicks: ${trial.phantom}`;
  }

  flash(result) {
    if (!result) return;
    this.el.arena.dataset.flash = result;
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => delete this.el.arena.dataset.flash, 300);
  }

  finish() {
    clearInterval(this.timer);
    this.timer = null;
    const summary = this.trial.summary();
    this.trial = null;
    this.el.arena.hidden = true;
    this.el.start.textContent = 'Run the pinch test again';
    const sensitivity = Number(document.getElementById('pinchSensitivity')?.value) || null;
    const history = [{ ...summary, sensitivity, at: Date.now() }, ...this.history()].slice(0, HISTORY_SIZE);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    this.renderHistory();
  }

  history() {
    try {
      return JSON.parse(localStorage.getItem(HISTORY_KEY)) ?? [];
    } catch {
      return [];
    }
  }

  renderHistory() {
    const runs = this.history();
    const { results } = this.el;
    results.hidden = runs.length === 0;
    if (!runs.length) return;
    const [last] = runs;
    const pct = (v) => `${Math.round(v * 100)}%`;
    const secs = (ms) => (ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`);
    const rows = runs
      .map((r) => `<tr><td>${Number(r.sensitivity) || '–'}</td><td>${Number(r.hits)}</td><td>${Number(r.offTarget)}</td>` +
        `<td>${Number(r.missed)}</td><td>${Number(r.phantom)}</td><td>${pct(Number(r.hitRate))}</td>` +
        `<td>${secs(r.avgMs === null ? null : Number(r.avgMs))}</td></tr>`)
      .join('');
    results.innerHTML =
      `<p class="pinch-advice">${ADVICE[last.advice] ?? 'Pinch looks good at this sensitivity.'}</p>` +
      '<table><thead><tr><th>Sensitivity</th><th>Hits</th><th>Off target</th><th>Missed pinches</th>' +
      `<th>Phantom clicks</th><th>Hit rate</th><th>Time per target</th></tr></thead><tbody>${rows}</tbody></table>`;
  }
}
