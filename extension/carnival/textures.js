import * as THREE from '../vendor/three/three.module.js';

/**
 * Every texture in Carnival Pop! is painted at runtime on a canvas, so the
 * game ships no image files. Results are cached by key.
 */

const cache = new Map();

function canvasTexture(key, w, h, paint) {
  if (cache.has(key)) return cache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}

/** Vertical candy stripes, for tents and awnings. */
export function stripes(a, b, count = 12) {
  return canvasTexture(`stripes-${a}-${b}-${count}`, 512, 64, (ctx, w, h) => {
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = i % 2 ? b : a;
      ctx.fillRect((i * w) / count, 0, w / count + 1, h);
    }
  });
}

export function wood(base = '#c98a4b') {
  return canvasTexture(`wood-${base}`, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      ctx.strokeStyle = `rgba(90,50,20,${0.08 + Math.random() * 0.12})`;
      ctx.lineWidth = 1 + Math.random() * 3;
      const y = Math.random() * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + 6, w * 0.6, y - 6, w, y + 2);
      ctx.stroke();
    }
  });
}

/** Tin can label: a colour band with a star. */
export function canLabel(color) {
  return canvasTexture(`can-${color}`, 256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#d8dde6';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(0, h * 0.18, w, h * 0.64);
    ctx.fillStyle = '#fff';
    for (const x of [w * 0.25, w * 0.75]) star(ctx, x, h / 2, h * 0.2, h * 0.09);
  });
}

function star(ctx, cx, cy, outer, inner, points = 5) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = (i * Math.PI) / points - Math.PI / 2;
    ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  ctx.closePath();
  ctx.fill();
}

/**
 * Cartoon faces for puppets. mood: 'happy' | 'silly' (tongue out, after a
 * hit) | 'teddy'.
 */
export function face(skin, mood = 'happy') {
  return canvasTexture(`face-${skin}-${mood}`, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = skin;
    ctx.fillRect(0, 0, w, h);
    // The sphere's UVs wrap; draw the face in the middle of the texture.
    const cx = w / 2;
    ctx.fillStyle = '#fff';
    for (const dx of [-30, 30]) {
      ctx.beginPath();
      ctx.ellipse(cx + dx, 110, 18, mood === 'silly' ? 10 : 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#222';
    for (const dx of [-30, 30]) {
      ctx.beginPath();
      ctx.arc(cx + dx + (mood === 'silly' ? (dx > 0 ? -6 : 6) : 0), 112, 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,120,140,.55)';
    for (const dx of [-55, 55]) {
      ctx.beginPath();
      ctx.arc(cx + dx, 150, 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#5a1e1e';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, 150, 28, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    if (mood === 'silly') {
      ctx.fillStyle = '#ff6f91';
      ctx.beginPath();
      ctx.ellipse(cx, 182, 14, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (mood === 'teddy') {
      ctx.fillStyle = '#e9c9a0';
      ctx.beginPath();
      ctx.ellipse(cx, 150, 34, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3a2416';
      ctx.beginPath();
      ctx.ellipse(cx, 140, 10, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** A round button face with a number, for the robot. */
export function numberDisk(n, color, lit) {
  return canvasTexture(`num-${n}-${color}-${lit}`, 128, 128, (ctx, w, h) => {
    ctx.fillStyle = lit ? '#fff7c2' : color;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = lit ? color : '#fff';
    ctx.font = 'bold 76px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(n), w / 2, h / 2 + 4);
  });
}

export function clockFace() {
  return canvasTexture('clock', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#e8f7ff';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2 - 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#3aa0ff';
    ctx.stroke();
    ctx.strokeStyle = '#123';
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(w / 2, h / 2);
    ctx.lineTo(w / 2, 26);
    ctx.moveTo(w / 2, h / 2);
    ctx.lineTo(w - 36, h / 2);
    ctx.stroke();
    ctx.fillStyle = '#7fd4ff';
    ctx.font = 'bold 22px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('❄', w / 2, h - 22);
  });
}

/** Ball designs for the Prize Shelf. Each paints an equirectangular texture. */
export const BALL_DESIGNS = {
  classic: { name: 'Classic red', paint: (ctx, w, h) => fill(ctx, w, h, '#ff4b5c', '#ffd2d7') },
  beach: {
    name: 'Beach ball',
    paint: (ctx, w, h) => {
      const colors = ['#ff4b5c', '#ffffff', '#3aa0ff', '#ffd23f', '#ffffff', '#4fd67a'];
      colors.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.fillRect((i * w) / colors.length, 0, w / colors.length + 1, h);
      });
    },
  },
  stars: {
    name: 'Starry',
    paint: (ctx, w, h) => {
      ctx.fillStyle = '#2b2d8f';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffe066';
      for (let i = 0; i < 14; i++) star(ctx, (i * 73) % w, ((i * 41) % h) + 10, 14, 6);
    },
  },
  polka: {
    name: 'Polka dots',
    paint: (ctx, w, h) => {
      ctx.fillStyle = '#ff8fd1';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff';
      for (let x = 16; x < w; x += 42) for (let y = 16; y < h; y += 42) {
        ctx.beginPath();
        ctx.arc(x + ((y / 42) % 2) * 21, y, 9, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  },
  galaxy: {
    name: 'Galaxy',
    paint: (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#2a0845');
      g.addColorStop(1, '#6441a5');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) {
        ctx.fillStyle = `rgba(255,255,255,${Math.random()})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    },
  },
  candy: {
    name: 'Candy swirl',
    paint: (ctx, w, h) => {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ff3f6c';
      ctx.lineWidth = 14;
      for (let x = -h; x < w; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + h, 0);
        ctx.stroke();
      }
    },
  },
};

function fill(ctx, w, h, base, shine) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = shine;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.bezierCurveTo(w / 3, h / 2 - 20, (2 * w) / 3, h / 2 + 20, w, h / 2);
  ctx.stroke();
}

export function ballTexture(design) {
  const d = BALL_DESIGNS[design] ?? BALL_DESIGNS.classic;
  return canvasTexture(`ball-${design}`, 256, 128, d.paint);
}

/** Rainbow bands, for the Rainbow Ball bonus. */
export function rainbowTexture() {
  return canvasTexture('rainbow', 256, 128, (ctx, w, h) => {
    const colors = ['#ff4b5c', '#ff9f1c', '#ffe066', '#4fd67a', '#3aa0ff', '#9b6bff'];
    colors.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, (i * h) / colors.length, w, h / colors.length + 1);
    });
  });
}
