// A tiny software renderer: draws the site's 3D meshes (the studio's chess set, the cup) with plain canvas triangles, so a 3D
// model can be a normal layer over the video (the WebGL stage is busy with the board and cannot be read back per layer).
// Triangles shaded from corner to corner, back faces dropped, far ones painted first. A piece is ~3000 triangles: fine per frame.
// shortcut: no depth buffer (painter's order), good for single convex-ish models; upgrade if models ever intersect each other.
import { STRIDE, type Mesh } from "../../three/mesh";

export interface Soft {
  /** Positions and normals, three numbers per vertex; scaled so the model is `tall` high and centred on its mid-height. */
  pos: Float32Array;
  nor: Float32Array;
  tri: Uint32Array;
  /** Scratch: turned positions and normals of the current frame. */
  tp: Float32Array;
  tn: Float32Array;
  /** Scratch: light per vertex (shade, added shine, unused). */
  lit: Float32Array;
  order: number[];
  /** Height of the model (its foot is at -tall / 2). */
  tall: number;
}

export function soften(mesh: Mesh, tall = 1): Soft {
  const n = mesh.vertices.length / STRIDE;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minY = Math.min(minY, mesh.vertices[i * STRIDE + 1]);
    maxY = Math.max(maxY, mesh.vertices[i * STRIDE + 1]);
  }
  const s = tall / (maxY - minY || 1);
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = mesh.vertices[i * STRIDE] * s;
    pos[i * 3 + 1] = (mesh.vertices[i * STRIDE + 1] - (minY + maxY) / 2) * s;
    pos[i * 3 + 2] = mesh.vertices[i * STRIDE + 2] * s;
    for (let k = 0; k < 3; k++) nor[i * 3 + k] = mesh.vertices[i * STRIDE + 3 + k];
  }
  return { pos, nor, tri: Uint32Array.from(mesh.indices), tp: new Float32Array(n * 3), tn: new Float32Array(n * 3), lit: new Float32Array(n * 3), order: [], tall };
}

export interface Pose {
  /** Centre on the canvas and pixels per model height. */
  x: number;
  y: number;
  size: number;
  /** Turn about the upright axis, tip toward the viewer, lean sideways (radians). */
  yaw: number;
  pitch?: number;
  roll?: number;
  /** Squash (below 1) or stretch along the model's own height, from its foot. */
  squash?: number;
  color: [number, number, number];
  /** 0 = matte, 1 = polished metal with a hard highlight. */
  metal?: number;
  /** Studio light for a filmed look: `ambient` = light in the shade (default 0.2), `rim` = light on edges that turn away
   *  (default 0.18), `ground` = how much the model darkens toward its foot, where the floor blocks the light (default 0). */
  ambient?: number;
  rim?: number;
  ground?: number;
  /** Sticker look: a border of this many pixels in this colour around the model's silhouette. */
  outline?: [number, string];
}

// Light from the upper left front; H is halfway to the viewer, for the highlight.
const L = [-0.42, 0.66, 0.62];
const HV = (() => {
  const v = [L[0], L[1], L[2] + 1];
  const len = Math.hypot(v[0], v[1], v[2]);
  return v.map((c) => c / len);
})();

/** Draws the model; returns how many triangles were painted (back faces are skipped). */
export function drawSoft(ctx: CanvasRenderingContext2D, m: Soft, p: Pose): number {
  const cy = Math.cos(p.yaw);
  const sy = Math.sin(p.yaw);
  const cp = Math.cos(p.pitch ?? 0);
  const sp = Math.sin(p.pitch ?? 0);
  const cr = Math.cos(p.roll ?? 0);
  const sr = Math.sin(p.roll ?? 0);
  const q = p.squash ?? 1;
  const wide = q === 1 ? 1 : 1 / Math.sqrt(q);
  const turn = (src: Float32Array, dst: Float32Array, i: number, shape: boolean) => {
    let x = src[i];
    let y = src[i + 1];
    let z = src[i + 2];
    if (shape) {
      x *= wide;
      z *= wide;
      y = (y + m.tall / 2) * q - m.tall / 2;
    }
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    dst[i] = x1 * cr - y2 * sr;
    dst[i + 1] = x1 * sr + y2 * cr;
    dst[i + 2] = z2;
  };
  for (let i = 0; i < m.pos.length; i += 3) {
    turn(m.pos, m.tp, i, true);
    turn(m.nor, m.tn, i, false);
  }
  const { tp, tn, tri } = m;
  const order = m.order;
  order.length = 0;
  for (let t = 0; t < tri.length; t += 3) {
    if (tn[tri[t] * 3 + 2] + tn[tri[t + 1] * 3 + 2] + tn[tri[t + 2] * 3 + 2] > 0) order.push(t);
  }
  const depth = (t: number) => tp[tri[t] * 3 + 2] + tp[tri[t + 1] * 3 + 2] + tp[tri[t + 2] * 3 + 2];
  order.sort((a, b) => depth(a) - depth(b));
  const metal = p.metal ?? 0.6;
  ctx.save();
  ctx.lineJoin = "round";
  if (p.outline) {
    // Every visible triangle stroked thick in one colour grows the silhouette outward: a cut-out sticker's border.
    ctx.lineWidth = p.outline[0] * 2;
    ctx.strokeStyle = p.outline[1];
    ctx.beginPath();
    for (const t of order) {
      for (let k = 0; k < 3; k++) {
        const v = tri[t + k] * 3;
        if (k) ctx.lineTo(p.x + tp[v] * p.size, p.y - tp[v + 1] * p.size);
        else ctx.moveTo(p.x + tp[v] * p.size, p.y - tp[v + 1] * p.size);
      }
      ctx.closePath();
    }
    ctx.stroke();
  }
  // Light per corner, once: neighbouring triangles then agree along their shared edge and the surface reads as round.
  if (m.lit.length !== tn.length) m.lit = new Float32Array(tn.length);
  const lit = m.lit;
  const amb = p.ambient ?? 0.2;
  const ground = p.ground ?? 0;
  for (let i = 0; i < tn.length; i += 3) {
    const nz = tn[i + 2];
    lit[i] = amb + (1 - amb) * Math.max(0, tn[i] * L[0] + tn[i + 1] * L[1] + nz * L[2]);
    if (ground) lit[i] *= 1 - ground * Math.pow(1 - Math.min(1, (m.pos[i + 1] / m.tall + 0.5) / 0.4), 2);
    lit[i + 1] = Math.pow(Math.max(0, tn[i] * HV[0] + tn[i + 1] * HV[1] + nz * HV[2]), 26) * metal;
    // Edges that turn away from the viewer catch a little light from behind, which lifts the model off a dark picture.
    lit[i + 1] += Math.pow(1 - Math.max(0, nz), 3) * (p.rim ?? 0.18);
  }
  const colour = (k: number, add: number) => {
    const ch = (v: number) => Math.min(255, Math.round((v * k + add) * 255));
    return `rgb(${ch(p.color[0])},${ch(p.color[1])},${ch(p.color[2])})`;
  };
  ctx.lineWidth = 0.9;
  for (const t of order) {
    const a = tri[t] * 3;
    const b = tri[t + 1] * 3;
    const c = tri[t + 2] * 3;
    const ax = p.x + tp[a] * p.size;
    const ay = p.y - tp[a + 1] * p.size;
    const bx = p.x + tp[b] * p.size;
    const by = p.y - tp[b + 1] * p.size;
    const cx = p.x + tp[c] * p.size;
    const cyy = p.y - tp[c + 1] * p.size;
    // Brightness at the corners; where they differ, a gradient across the triangle carries it from the darkest to the brightest.
    const sa = lit[a] + lit[a + 1];
    const sb = lit[b] + lit[b + 1];
    const sc = lit[c] + lit[c + 1];
    const lo = sa <= sb && sa <= sc ? a : sb <= sc ? b : c;
    const hi = sa >= sb && sa >= sc ? a : sb >= sc ? b : c;
    const det = (bx - ax) * (cyy - ay) - (cx - ax) * (by - ay);
    const gx = ((sb - sa) * (cyy - ay) - (sc - sa) * (by - ay)) / (det || 1);
    const gy = ((sc - sa) * (bx - ax) - (sb - sa) * (cx - ax)) / (det || 1);
    const g2 = gx * gx + gy * gy;
    const flat = colour((lit[a] + lit[b] + lit[c]) / 3, (lit[a + 1] + lit[b + 1] + lit[c + 1]) / 3);
    let fill: string | CanvasGradient = flat;
    if (Math.abs(det) > 1 && g2 > 1e-12 && lit[hi] + lit[hi + 1] - lit[lo] - lit[lo + 1] > 0.02) {
      const at = (s: number) => [ax + (gx * (s - sa)) / g2, ay + (gy * (s - sa)) / g2];
      const [p0, p1] = [at(lit[lo] + lit[lo + 1]), at(lit[hi] + lit[hi + 1])];
      fill = ctx.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
      fill.addColorStop(0, colour(lit[lo], lit[lo + 1]));
      fill.addColorStop(1, colour(lit[hi], lit[hi + 1]));
    }
    ctx.fillStyle = fill;
    ctx.strokeStyle = fill;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.lineTo(cx, cyy);
    ctx.closePath();
    ctx.fill();
    // A hair of stroke closes the seams the canvas leaves between neighbouring triangles.
    ctx.stroke();
  }
  ctx.restore();
  return order.length;
}
