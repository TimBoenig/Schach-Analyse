// A tiny software renderer: draws the site's 3D meshes (the studio's chess set, the cup) with plain canvas triangles, so a 3D
// model can be a normal layer over the video (the WebGL stage is busy with the board and cannot be read back per layer).
// Flat-shaded triangles, back faces dropped, far ones painted first. A piece is ~3000 triangles: fine per frame.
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
  return { pos, nor, tri: Uint32Array.from(mesh.indices), tp: new Float32Array(n * 3), tn: new Float32Array(n * 3), order: [], tall };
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
  ctx.lineWidth = 0.9;
  for (const t of order) {
    const a = tri[t] * 3;
    const b = tri[t + 1] * 3;
    const c = tri[t + 2] * 3;
    let nx = tn[a] + tn[b] + tn[c];
    let ny = tn[a + 1] + tn[b + 1] + tn[c + 1];
    let nz = tn[a + 2] + tn[b + 2] + tn[c + 2];
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    const diff = Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
    const spec = Math.pow(Math.max(0, nx * HV[0] + ny * HV[1] + nz * HV[2]), 26) * metal;
    // Edges that turn away from the viewer catch a little light from behind, which lifts the model off a dark picture.
    const rim = Math.pow(1 - nz, 3) * 0.3;
    const k = 0.2 + 0.8 * diff;
    const ch = (v: number) => Math.min(255, Math.round((v * k + spec + rim * 0.6) * 255));
    const colour = `rgb(${ch(p.color[0])},${ch(p.color[1])},${ch(p.color[2])})`;
    ctx.fillStyle = colour;
    ctx.strokeStyle = colour;
    ctx.beginPath();
    ctx.moveTo(p.x + tp[a] * p.size, p.y - tp[a + 1] * p.size);
    ctx.lineTo(p.x + tp[b] * p.size, p.y - tp[b + 1] * p.size);
    ctx.lineTo(p.x + tp[c] * p.size, p.y - tp[c + 1] * p.size);
    ctx.closePath();
    ctx.fill();
    // A hair of stroke closes the seams the canvas leaves between neighbouring triangles.
    ctx.stroke();
  }
  ctx.restore();
  return order.length;
}
