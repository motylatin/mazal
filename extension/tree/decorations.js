import * as THREE from '../vendor/three/three.module.js';
import { canvasTexture, mergeGeometries, placed } from './geometry.js';

/** Fairy-light bulbs brighter than white so the bloom picks them out (shared/glow.js). GUESS. */
const BULB_GLOW = 2.4;

/**
 * Decoration types. To add one, append an entry: `id`, a display `name`,
 * its `colors` and `build(kit, color)`, which returns an Object3D whose
 * origin is the point that touches the tree, with +Z pointing away from the
 * tree and +Y up. `kit` (a ResourceKit) shares geometry and materials
 * between copies. Sprites flagged `userData.twinkle` pulse gently (see main.js).
 */

const GOLD = 0xf2c14e;
const shiny = (kit, color, extra = {}) =>
  kit.get(`phong:${color}:${JSON.stringify(extra)}`, () => new THREE.MeshPhongMaterial({ color, shininess: 90, specular: 0x666666, ...extra }));
const matte = (kit, color) => kit.get(`lambert:${color}`, () => new THREE.MeshLambertMaterial({ color }));
const mesh = (geo, mat) => new THREE.Mesh(geo, mat);

/** Small gold cap + hook that hanging ornaments share. */
function hook(kit) {
  return mesh(
    kit.get('geo:hook', () => mergeGeometries([
      placed(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 10), { y: -0.05 }),
      placed(new THREE.TorusGeometry(0.05, 0.015, 6, 12), { y: 0.03 }),
    ])),
    shiny(kit, GOLD),
  );
}

export const DECORATIONS = [
  {
    id: 'bauble',
    name: 'Bauble',
    colors: [0xe8304a, 0xf2c14e, 0x2f7ae5, 0xc0c8d8, 0x9b4bd6, 0x2fae5a],
    build(kit, color) {
      const g = new THREE.Group();
      const ball = mesh(kit.get('geo:bauble', () => new THREE.SphereGeometry(0.3, 24, 16)), shiny(kit, color));
      ball.position.set(0, -0.32, 0.22);
      const cap = hook(kit);
      cap.position.set(0, -0.02, 0.22);
      g.add(ball, cap);
      return g;
    },
  },
  {
    id: 'cane',
    name: 'Candy cane',
    colors: [0xe8304a, 0x2fae5a, 0x2f7ae5],
    build(kit, color) {
      const geo = kit.get('geo:cane', () => {
        const path = new THREE.CurvePath();
        path.add(new THREE.LineCurve3(new THREE.Vector3(0, -0.75, 0), new THREE.Vector3(0, 0.05, 0)));
        // Hook: half a circle bending over to the front.
        const hookCurve = new THREE.EllipseCurve(0.14, 0.05, 0.14, 0.14, Math.PI, 0, true);
        path.add(new (class extends THREE.Curve {
          getPoint(t, out = new THREE.Vector3()) {
            const p = hookCurve.getPoint(t);
            return out.set(p.x, p.y, 0);
          }
        })());
        return new THREE.TubeGeometry(path, 48, 0.055, 10, false);
      });
      const tex = kit.get(`tex:cane:${color}`, () => canvasTexture(128, (c, s) => {
        c.fillStyle = '#fff';
        c.fillRect(0, 0, s, s);
        c.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
        // Diagonal bands become a spiral once wrapped round the tube.
        for (let i = -s; i < s * 2; i += s / 4) {
          c.beginPath();
          c.moveTo(i, 0);
          c.lineTo(i + s / 8, 0);
          c.lineTo(i + s / 8 + s, s);
          c.lineTo(i + s, s);
          c.fill();
        }
      }, { repeat: [6, 1] }));
      const m = mesh(geo, kit.get(`mat:cane:${color}`, () => new THREE.MeshPhongMaterial({ map: tex, shininess: 60 })));
      m.position.set(-0.14, 0.05, 0.14);
      m.rotation.z = 0.15;
      return m;
    },
  },
  {
    id: 'bell',
    name: 'Bell',
    colors: [GOLD, 0xc0c8d8, 0xe8304a],
    build(kit, color) {
      const g = new THREE.Group();
      const body = mesh(kit.get('geo:bell', () => {
        const pts = [[0, 0], [0.08, -0.01], [0.13, -0.08], [0.16, -0.22], [0.2, -0.36], [0.29, -0.46], [0.3, -0.5], [0.0, -0.5]]
          .map(([x, y]) => new THREE.Vector2(x, y));
        const geo = new THREE.LatheGeometry(pts, 24);
        geo.computeVertexNormals();
        return geo;
      }), shiny(kit, color, { side: THREE.DoubleSide }));
      const clapper = mesh(kit.get('geo:clapper', () => new THREE.SphereGeometry(0.07, 10, 8)), shiny(kit, 0x8a6a2a));
      clapper.position.y = -0.5;
      const bow = mesh(bowGeometry(kit), matte(kit, 0xc4161c));
      bow.scale.setScalar(0.5);
      bow.position.set(0, 0.02, 0.05);
      const swing = new THREE.Group();
      swing.add(body, clapper);
      swing.position.z = 0.2;
      bow.position.z = 0.25;
      g.add(swing, bow);
      return g;
    },
  },
  {
    id: 'bow',
    name: 'Ribbon bow',
    colors: [0xc4161c, GOLD, 0x2f7ae5, 0xff8fd1, 0xffffff],
    build(kit, color) {
      const m = mesh(bowGeometry(kit), shiny(kit, color, { side: THREE.DoubleSide }));
      m.position.z = 0.08;
      return m;
    },
  },
  {
    id: 'lights',
    name: 'Fairy lights',
    colors: [0xffd27a, 0xff4b5c, 0x4fd67a, 0x4fb4ff, 0xff8fd1],
    build(kit, color) {
      const g = new THREE.Group();
      const wire = mesh(kit.get('geo:wire', () => {
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(-0.5, 0, 0.06), new THREE.Vector3(0, -0.25, 0.12), new THREE.Vector3(0.5, 0, 0.06),
        );
        return new THREE.TubeGeometry(curve, 16, 0.015, 5, false);
      }), matte(kit, 0x1f3d1f));
      g.add(wire);
      const bulbGeo = kit.get('geo:bulb', () => placed(new THREE.SphereGeometry(0.075, 12, 8), { s: [1, 1.5, 1] }));
      const bulbMat = kit.get(`mat:bulb:${color}`, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(BULB_GLOW) }));
      const haloMat = kit.get(`mat:halo:${color}`, () => new THREE.SpriteMaterial({
        map: kit.get('tex:halo', () => canvasTexture(64, (c, s) => {
          const grd = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
          grd.addColorStop(0, 'rgba(255,255,255,1)');
          grd.addColorStop(0.3, 'rgba(255,255,255,.45)');
          grd.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = grd;
          c.fillRect(0, 0, s, s);
        })),
        color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      for (const t of [0.1, 0.5, 0.9]) {
        const x = -0.5 + t;
        const y = -0.5 * t * (1 - t) * 2; // follows the wire's sag
        const bulb = mesh(bulbGeo, bulbMat);
        bulb.position.set(x, y - 0.1, 0.14);
        const halo = new THREE.Sprite(haloMat);
        halo.scale.setScalar(0.5);
        halo.position.copy(bulb.position);
        halo.userData.twinkle = true;
        g.add(bulb, halo);
      }
      return g;
    },
  },
  {
    id: 'gingerbread',
    name: 'Gingerbread',
    colors: [0xe8304a, 0x2fae5a, 0xffffff],
    build(kit, color) {
      const g = new THREE.Group();
      const body = mesh(kit.get('geo:ginger', () => {
        const s = new THREE.Shape();
        // Head, arms and legs as one outline (clockwise from the neck).
        s.absarc(0, 0.22, 0.13, -Math.PI * 0.2, Math.PI * 1.2, false);
        s.lineTo(-0.26, 0.08); s.quadraticCurveTo(-0.32, 0.02, -0.26, -0.03);
        s.lineTo(-0.1, -0.04); s.lineTo(-0.2, -0.32); s.quadraticCurveTo(-0.17, -0.39, -0.1, -0.35);
        s.lineTo(0, -0.18); s.lineTo(0.1, -0.35); s.quadraticCurveTo(0.17, -0.39, 0.2, -0.32);
        s.lineTo(0.1, -0.04); s.lineTo(0.26, -0.03); s.quadraticCurveTo(0.32, 0.02, 0.26, 0.08);
        s.lineTo(0.1, 0.12);
        const geo = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 10 });
        return geo;
      }), matte(kit, 0xb5651d));
      const dotGeo = kit.get('geo:icing', () => new THREE.SphereGeometry(0.03, 8, 6));
      const icing = matte(kit, 0xffffff);
      const buttons = shiny(kit, color);
      for (const [x, y, mat] of [[-0.05, 0.25, icing], [0.05, 0.25, icing], [0, 0.07, buttons], [0, -0.03, buttons]]) {
        const d = mesh(dotGeo, mat);
        d.position.set(x, y, 0.1);
        body.add(d);
      }
      body.position.set(0, -0.2, 0.04);
      g.add(body);
      return g;
    },
  },
  {
    id: 'snowflake',
    name: 'Snowflake',
    colors: [0xffffff, 0x9fdcff, 0xf2e2a0],
    build(kit, color) {
      const geo = kit.get('geo:flake', () => {
        const arm = [];
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          arm.push(placed(new THREE.BoxGeometry(0.05, 0.36, 0.04), { x: Math.sin(a) * 0.18, y: Math.cos(a) * 0.18, rz: -a }));
          for (const side of [-1, 1]) {
            const bx = Math.sin(a) * 0.24;
            const by = Math.cos(a) * 0.24;
            arm.push(placed(new THREE.BoxGeometry(0.035, 0.13, 0.03), { x: bx + Math.sin(a + side * 0.9) * 0.05, y: by + Math.cos(a + side * 0.9) * 0.05, rz: -a - side * 0.9 }));
          }
        }
        arm.push(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 6).rotateX(Math.PI / 2));
        return mergeGeometries(arm);
      });
      const m = mesh(geo, shiny(kit, color, { emissive: color, emissiveIntensity: 0.25 }));
      m.position.set(0, -0.3, 0.12);
      return m;
    },
  },
];

/** Two loops, a knot and two tails: used by the ribbon bow and the bell. */
function bowGeometry(kit) {
  return kit.get('geo:bowtie', () => {
    const loop = () => new THREE.TorusGeometry(0.14, 0.04, 8, 20);
    return mergeGeometries([
      placed(loop(), { x: -0.15, y: 0.02, rz: 0.25, s: [1, 0.65, 0.6] }),
      placed(loop(), { x: 0.15, y: 0.02, rz: -0.25, s: [1, 0.65, 0.6] }),
      placed(new THREE.SphereGeometry(0.07, 10, 8), { s: [1, 0.9, 0.7] }),
      placed(new THREE.BoxGeometry(0.08, 0.3, 0.02), { x: -0.08, y: -0.17, rz: -0.35 }),
      placed(new THREE.BoxGeometry(0.08, 0.3, 0.02), { x: 0.08, y: -0.17, rz: 0.35 }),
    ]);
  });
}

export const decorationById = (id) => DECORATIONS.find((d) => d.id === id);

/** Plain data for the game rules: `[{ id, colors }]`. */
export const decorationCatalog = () => DECORATIONS.map((d) => ({ id: d.id, colors: d.colors.length }));
