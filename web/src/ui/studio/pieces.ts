// The studio's 3D chess set, built from code like the site's other 3D objects
// (lathe profiles plus a knight lofted along a bent spine): no model files, nothing to
// license. Vertex colours are white; the renderer tints each side.
import { lathe, merge, STRIDE, type Material, type Mesh, type ProfilePoint } from "../three/mesh";
import type { PieceSymbol } from "chess.js";

const WHITE: Material = { color: [1, 1, 1], metal: 0 };

function arc(cx: number, cy: number, r: number, from: number, to: number, n: number): ProfilePoint[] {
  const out: ProfilePoint[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    out.push([Math.max(0, cx + r * Math.cos(a)), cy + r * Math.sin(a)]);
  }
  return out;
}

export function translate(mesh: Mesh, dx: number, dy: number, dz: number): Mesh {
  const vertices = mesh.vertices.slice();
  for (let i = 0; i < vertices.length; i += STRIDE) {
    vertices[i] += dx;
    vertices[i + 1] += dy;
    vertices[i + 2] += dz;
  }
  return { vertices, indices: mesh.indices.slice() };
}

const sphere = (r: number, segments = 18) => lathe(arc(0, 0, r, -90, 90, 10), WHITE, segments);

/** Ear clipping for a simple polygon (counter-clockwise or clockwise). */
export function triangulate(poly: [number, number][]): number[] {
  const area = poly.reduce((s, [x, y], i) => {
    const [nx, ny] = poly[(i + 1) % poly.length];
    return s + x * ny - nx * y;
  }, 0);
  const idx = poly.map((_, i) => i);
  if (area < 0) idx.reverse();
  const out: number[] = [];
  const inside = (p: [number, number], a: [number, number], b: [number, number], c: [number, number]) => {
    const d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]);
    const d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1]);
    const d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1]);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  let guard = 0;
  while (idx.length > 3 && guard++ < 5000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length];
      const ib = idx[i];
      const ic = idx[(i + 1) % idx.length];
      const [a, b, c] = [poly[ia], poly[ib], poly[ic]];
      const convex = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
      if (!convex) continue;
      if (idx.some((j) => j !== ia && j !== ib && j !== ic && inside(poly[j], a, b, c))) continue;
      out.push(ia, ib, ic);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}

/**
 * Extrudes a side outline (points as [z, y]) to a slab of the given thickness
 * along x, with flat sides and crisp edges, plus a narrow bevel band so the
 * edges catch the light.
 */
export function extrude(outline: [number, number][], thickness: number, material: Material, bevel = 0.025): Mesh {
  const vertices: number[] = [];
  const indices: number[] = [];
  const h = thickness / 2;
  const tri = triangulate(outline);
  // Centre of the outline, to pull the bevel inwards.
  const cz = outline.reduce((s, p) => s + p[0], 0) / outline.length;
  const cy = outline.reduce((s, p) => s + p[1], 0) / outline.length;
  const shrink = (p: [number, number]): [number, number] => {
    const dz = cz - p[0];
    const dy = cy - p[1];
    const l = Math.hypot(dz, dy) || 1;
    return [p[0] + (dz / l) * bevel, p[1] + (dy / l) * bevel];
  };
  for (const side of [-1, 1]) {
    const base = vertices.length / STRIDE;
    for (const p of outline) {
      const [z, y] = shrink(p);
      vertices.push(side * h, y, z, side, 0, 0, ...material.color, material.metal);
    }
    for (let i = 0; i < tri.length; i += 3) {
      if (side > 0) indices.push(base + tri[i], base + tri[i + 1], base + tri[i + 2]);
      else indices.push(base + tri[i], base + tri[i + 2], base + tri[i + 1]);
    }
  }
  const n = outline.length;
  const area = outline.reduce((s, [x, y], i) => s + x * outline[(i + 1) % n][1] - outline[(i + 1) % n][0] * y, 0);
  const sign = area > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % n];
    const dz = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dz, dy) || 1;
    // Outward normal of this edge in the (z, y) plane.
    const nz = (dy / l) * sign;
    const ny = (-dz / l) * sign;
    const sa = shrink(a);
    const sb = shrink(b);
    // Wall (inner part of the thickness) and two bevel strips towards each face.
    const rows: [number, [number, number], [number, number], number][] = [
      [-h + bevel, a, b, 0],
      [h - bevel, a, b, 0],
    ];
    const base = vertices.length / STRIDE;
    for (const [x, pa, pb] of rows) {
      vertices.push(x, pa[1], pa[0], 0, ny, nz, ...material.color, material.metal);
      vertices.push(x, pb[1], pb[0], 0, ny, nz, ...material.color, material.metal);
    }
    indices.push(base, base + 1, base + 3, base, base + 3, base + 2);
    for (const side of [-1, 1]) {
      const bb = vertices.length / STRIDE;
      const nx = side * 0.7071;
      const k = 0.7071;
      vertices.push(side * (h - bevel), a[1], a[0], nx, ny * k, nz * k, ...material.color, material.metal);
      vertices.push(side * (h - bevel), b[1], b[0], nx, ny * k, nz * k, ...material.color, material.metal);
      vertices.push(side * h, sa[1], sa[0], nx, ny * k, nz * k, ...material.color, material.metal);
      vertices.push(side * h, sb[1], sb[0], nx, ny * k, nz * k, ...material.color, material.metal);
      if (side > 0) indices.push(bb, bb + 1, bb + 3, bb, bb + 3, bb + 2);
      else indices.push(bb, bb + 3, bb + 1, bb, bb + 2, bb + 3);
    }
  }
  // Normalise the bevel normals.
  for (let i = 0; i < vertices.length; i += STRIDE) {
    const l = Math.hypot(vertices[i + 3], vertices[i + 4], vertices[i + 5]) || 1;
    vertices[i + 3] /= l;
    vertices[i + 4] /= l;
    vertices[i + 5] /= l;
  }
  return { vertices, indices };
}

// Marked parts (vertex "metal" 0.5) are drawn in a contrasting shade of the piece colour by the renderer.
const DETAIL: Material = { color: [1, 1, 1], metal: 0.5 };

/** Radius of a lathe profile at height y (profiles go upwards). */
function radiusAt(profile: ProfilePoint[], y: number): number {
  for (let i = 1; i < profile.length; i++) {
    const [r0, y0] = profile[i - 1];
    const [r1, y1] = profile[i];
    if ((y >= y0 && y <= y1) || (y <= y0 && y >= y1)) return y1 === y0 ? Math.max(r0, r1) : r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return 0;
}

/**
 * A band lying on a lathe surface along a tilted plane (y = y0 + slope * z):
 * how the bishop's mitre slit reads from every side.
 */
export function slitBand(profile: ProfilePoint[], y0: number, slope: number, width: number, material: Material, segments = 48): Mesh {
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    for (const side of [-1, 1]) {
      // Find where the plane meets the surface in this direction (fixed point on the radius).
      let r = radiusAt(profile, y0);
      for (let k = 0; k < 8; k++) r = radiusAt(profile, y0 + slope * r * cz + side * width);
      const y = y0 + slope * r * cz + side * width;
      const rr = r * 1.012 + 0.002;
      const nl = Math.hypot(1, 0.2);
      vertices.push(rr * cx, y, rr * cz, cx / nl, 0.2 / nl, cz / nl, ...material.color, material.metal);
    }
    if (i > 0) {
      const b = (i - 1) * 2;
      indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  return { vertices, indices };
}

/** A solid piece of a ring (inner and outer radius, height range, angle range): rook battlements. */
export function ringSegment(r0: number, r1: number, y0: number, y1: number, a0: number, a1: number, n: number, material: Material = WHITE): Mesh {
  const vertices: number[] = [];
  const indices: number[] = [];
  const quad = (pts: [number, number, number][], nrm: [number, number, number][]) => {
    const b = vertices.length / STRIDE;
    pts.forEach((p, k) => vertices.push(...p, ...nrm[k], ...material.color, material.metal));
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  for (let i = 0; i < n; i++) {
    const t0 = a0 + ((a1 - a0) * i) / n;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / n;
    const [c0, s0, c1, s1] = [Math.cos(t0), Math.sin(t0), Math.cos(t1), Math.sin(t1)];
    quad([[r1 * c0, y0, r1 * s0], [r1 * c0, y1, r1 * s0], [r1 * c1, y1, r1 * s1], [r1 * c1, y0, r1 * s1]], [[c0, 0, s0], [c0, 0, s0], [c1, 0, s1], [c1, 0, s1]]);
    quad([[r0 * c1, y0, r0 * s1], [r0 * c1, y1, r0 * s1], [r0 * c0, y1, r0 * s0], [r0 * c0, y0, r0 * s0]], [[-c1, 0, -s1], [-c1, 0, -s1], [-c0, 0, -s0], [-c0, 0, -s0]]);
    quad([[r0 * c0, y1, r0 * s0], [r0 * c1, y1, r0 * s1], [r1 * c1, y1, r1 * s1], [r1 * c0, y1, r1 * s0]], [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]]);
  }
  for (const [tk, sgn] of [[a0, -1], [a1, 1]] as const) {
    const [c, sn] = [Math.cos(tk), Math.sin(tk)];
    const nx = -sn * sgn;
    const nz = c * sgn;
    quad([[r0 * c, y0, r0 * sn], [r0 * c, y1, r0 * sn], [r1 * c, y1, r1 * sn], [r1 * c, y0, r1 * sn]], [[nx, 0, nz], [nx, 0, nz], [nx, 0, nz], [nx, 0, nz]]);
  }
  return { vertices, indices };
}

/**
 * Extrudes a side outline ([z, y] points) to a slab with fully rounded edges
 * (a quarter circle of the given radius), so a carved horse head looks soft
 * and solid instead of cut from a board.
 */
export function extrudeRound(outline: [number, number][], thickness: number, radius: number, material: Material = WHITE, steps = 5): Mesh {
  const vertices: number[] = [];
  const indices: number[] = [];
  const n = outline.length;
  const area = outline.reduce((s, [x, y], i) => s + x * outline[(i + 1) % n][1] - outline[(i + 1) % n][0] * y, 0);
  const sign = area > 0 ? 1 : -1;
  // Outward normal at each vertex (average of the two edges), in the (z, y) plane.
  const vn = outline.map((p, i) => {
    const a = outline[(i + n - 1) % n];
    const b = outline[(i + 1) % n];
    const e1 = [p[0] - a[0], p[1] - a[1]];
    const e2 = [b[0] - p[0], b[1] - p[1]];
    const n1 = [e1[1] * sign, -e1[0] * sign].map((v) => v / (Math.hypot(e1[0], e1[1]) || 1));
    const n2 = [e2[1] * sign, -e2[0] * sign].map((v) => v / (Math.hypot(e2[0], e2[1]) || 1));
    const m = [n1[0] + n2[0], n1[1] + n2[1]];
    const l = Math.hypot(m[0], m[1]) || 1;
    return [m[0] / l, m[1] / l] as [number, number];
  });
  const h = thickness / 2;
  // Rings from one face over the rounded side to the other face.
  const rings: number[] = [];
  for (let k = -steps; k <= steps; k++) {
    const phi = (k / steps) * (Math.PI / 2);
    const inset = radius * (1 - Math.cos(phi));
    const x = Math.sign(phi) * (h - radius) + radius * Math.sin(phi);
    const base = vertices.length / STRIDE;
    rings.push(base);
    outline.forEach((p, i) => {
      const [nz, ny] = vn[i];
      vertices.push(x, p[1] - ny * inset, p[0] - nz * inset, Math.sin(phi), ny * Math.cos(phi), nz * Math.cos(phi), ...material.color, material.metal);
    });
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < n; i++) {
      const a = rings[r] + i;
      const b = rings[r] + ((i + 1) % n);
      const c = rings[r + 1] + ((i + 1) % n);
      const d = rings[r + 1] + i;
      if (sign > 0) indices.push(a, b, c, a, c, d);
      else indices.push(a, c, b, a, d, c);
    }
  }
  // Flat caps on both faces, from the fully inset outline.
  const inner = outline.map((p, i) => [p[0] - vn[i][0] * radius, p[1] - vn[i][1] * radius] as [number, number]);
  const tri = triangulate(inner);
  for (const side of [-1, 1]) {
    const base = vertices.length / STRIDE;
    for (const p of inner) vertices.push(side * h, p[1], p[0], side, 0, 0, ...material.color, material.metal);
    for (let i = 0; i < tri.length; i += 3) {
      if (side > 0) indices.push(base + tri[i], base + tri[i + 1], base + tri[i + 2]);
      else indices.push(base + tri[i], base + tri[i + 2], base + tri[i + 1]);
    }
  }
  return { vertices, indices };
}

// ---------------------------------------------------------------- the set
// One family: a heavy rounded foot with a bead, a slim waist drawn as a smooth curve, a ring under the head, and a head
// that names the piece (ball, turret, horse, slit mitre, coronet with pearls, crown with a cross). Heights rise from pawn to king.

/** A smooth curve through the given points (Catmull-Rom), `per` steps between two of them; works for any number of columns. */
export function spline(ctrl: number[][], per = 6): number[][] {
  const out: number[][] = [];
  const at = (i: number) => ctrl[Math.max(0, Math.min(ctrl.length - 1, i))];
  for (let i = 0; i < ctrl.length - 1; i++) {
    for (let s = 0; s < per; s++) {
      const t = s / per;
      out.push(at(i).map((_, c) => {
        const [a, b, d, e] = [at(i - 1)[c], at(i)[c], at(i + 1)[c], at(i + 2)[c]];
        return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t);
      }));
    }
  }
  out.push(ctrl[ctrl.length - 1].slice());
  return out;
}
const curve = (pts: ProfilePoint[], per = 3) => spline(pts, per).map(([r, y]) => [Math.max(0, r), y] as ProfilePoint);

/** The foot every piece stands on: a rounded disc, a step and a bead; ends at height 0.183 with radius 0.8 r. */
function foot(r: number): ProfilePoint[] {
  return [[0, 0], ...arc(r - 0.05, 0.05, 0.05, -90, 90, 5), [r * 0.84, 0.105], [r * 0.84, 0.13], ...arc(r * 0.8, 0.155, 0.028, -70, 90, 4)];
}
/** A rounded ring around the stem at height y, reaching out to radius r. */
const ring = (r: number, y: number, thick = 0.025): ProfilePoint[] => arc(r, y, thick, -90, 90, 4);
const pearls = (count: number, at: number, y: number, r: number): Mesh[] =>
  Array.from({ length: count }, (_, i) => translate(sphere(r, 10), Math.cos((i / count) * Math.PI * 2) * at, y, Math.sin((i / count) * Math.PI * 2) * at));

function pawn(): Mesh {
  return lathe([...foot(0.27), ...curve([[0.19, 0.19], [0.15, 0.25], [0.105, 0.36], [0.08, 0.47], [0.075, 0.52]]), ...ring(0.15, 0.56), [0.09, 0.59], ...arc(0, 0.73, 0.14, -66, 90, 12)], WHITE, 36);
}

function rook(): Mesh {
  const body = lathe(
    [
      ...foot(0.32), ...curve([[0.235, 0.19], [0.2, 0.27], [0.175, 0.42], [0.165, 0.62], [0.17, 0.7]]), ...ring(0.23, 0.745), [0.2, 0.775],
      ...curve([[0.2, 0.78], [0.22, 0.82], [0.27, 0.86]]), [0.28, 0.87], [0.28, 0.93], [0.2, 0.93], [0.2, 0.89], [0, 0.89],
    ],
    WHITE, 36,
  );
  // Battlements: six merlons on the rim with clear gaps.
  const merlons = Array.from({ length: 6 }, (_, i) => ringSegment(0.2, 0.28, 0.93, 1.02, (i / 6) * Math.PI * 2 - 0.36, (i / 6) * Math.PI * 2 + 0.36, 8));
  return merge(body, ...merlons);
}

const BISHOP: ProfilePoint[] = [
  ...foot(0.31), ...curve([[0.22, 0.19], [0.17, 0.28], [0.115, 0.44], [0.085, 0.6], [0.08, 0.68]]), ...ring(0.17, 0.725), [0.1, 0.755],
  ...curve([[0.1, 0.76], [0.15, 0.83], [0.165, 0.9], [0.15, 0.99], [0.1, 1.08], [0.045, 1.14]]), [0, 1.15],
];

function bishop(): Mesh {
  return merge(lathe(BISHOP, WHITE, 36), slitBand(BISHOP, 0.99, 0.75, 0.02, DETAIL), translate(sphere(0.048), 0, 1.165, 0));
}

function queen(): Mesh {
  const body = lathe(
    [
      ...foot(0.35), ...curve([[0.25, 0.19], [0.19, 0.3], [0.13, 0.5], [0.1, 0.72], [0.095, 0.84]]), ...ring(0.2, 0.885), [0.12, 0.915],
      [0.15, 0.93], [0.15, 0.95], [0.115, 0.965], ...curve([[0.115, 0.97], [0.14, 1.05], [0.19, 1.15], [0.235, 1.22]]), [0.24, 1.235],
      ...curve([[0.2, 1.235], [0.16, 1.27], [0.09, 1.31], [0.04, 1.325]]), [0, 1.325],
    ],
    WHITE, 36,
  );
  return merge(body, ...pearls(9, 0.222, 1.245, 0.04), translate(sphere(0.05), 0, 1.345, 0));
}

function king(): Mesh {
  const body = lathe(
    [
      ...foot(0.36), ...curve([[0.26, 0.19], [0.2, 0.3], [0.14, 0.52], [0.11, 0.76], [0.105, 0.88]]), ...ring(0.21, 0.925), [0.13, 0.955],
      [0.16, 0.97], [0.16, 0.99], [0.125, 1.005], ...curve([[0.125, 1.01], [0.15, 1.09], [0.19, 1.18], [0.22, 1.24]]), [0.225, 1.255],
      ...curve([[0.2, 1.27], [0.14, 1.3], [0.07, 1.32], [0.03, 1.325]]), [0, 1.325],
    ],
    WHITE, 36,
  );
  // A plain cross with soft edges, turned so it reads from the front.
  const w = 0.036;
  const cross: [number, number][] = [[-w, 1.3], [w, 1.3], [w, 1.39], [0.1, 1.39], [0.1, 1.455], [w, 1.455], [w, 1.52], [-w, 1.52], [-w, 1.455], [-0.1, 1.455], [-0.1, 1.39], [-w, 1.39]];
  return merge(body, turnQuarter(extrudeRound(cross, 0.075, 0.02)));
}

/**
 * A tube along a bent spine in the (z, y) plane, for the knight: each control row is [z, y, half width across, half depth,
 * ridge]; the ridge is a crest on the outer side of the bend (the mane). The far end closes round, the near end stays open.
 */
export function loft(ctrl: number[][], cols = 24, per = 4): Mesh {
  const rows = spline(ctrl, per);
  const grid: [number, number, number][][] = [];
  const mid: [number, number][] = [];
  const put = (z: number, y: number, a: number, b: number, ridge: number, tz: number, ty: number) => {
    // The cross-section stands across the spine: its "up" is the spine's direction turned a quarter.
    const [nz, ny] = [ty, -tz];
    mid.push([z, y]);
    grid.push(Array.from({ length: cols }, (_, j) => {
      const th = (j / cols) * Math.PI * 2 - Math.PI;
      const out = b * Math.cos(th) + ridge * Math.exp(-((th / 0.32) ** 2));
      return [a * Math.sin(th), y + ny * out, z + nz * out] as [number, number, number];
    }));
  };
  rows.forEach(([z, y, a, b, ridge], i) => {
    const [p, q] = [rows[Math.max(0, i - 1)], rows[Math.min(rows.length - 1, i + 1)]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const [tz, ty] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    if (i < rows.length - 1) return put(z, y, a, b, ridge, tz, ty);
    // The round end: the last section shrinks to a point while moving on by its own depth.
    for (let k = 0; k <= 5; k++) {
      const phi = (k / 5) * (Math.PI / 2);
      put(z + tz * b * Math.sin(phi), y + ty * b * Math.sin(phi), a * Math.cos(phi), b * Math.cos(phi), 0, tz, ty);
    }
  });
  const vertices: number[] = [];
  const indices: number[] = [];
  const n = grid.length;
  grid.forEach((row, i) =>
    row.forEach((p, j) => {
      // Normal from the neighbours on the surface, turned to point away from the spine.
      const u = [0, 1, 2].map((c) => grid[Math.min(n - 1, i + 1)][j][c] - grid[Math.max(0, i - 1)][j][c]);
      const v = [0, 1, 2].map((c) => row[(j + 1) % cols][c] - row[(j + cols - 1) % cols][c]);
      let nor = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      let l = Math.hypot(nor[0], nor[1], nor[2]);
      const away = [p[0], p[1] - mid[i][1], p[2] - mid[i][0]];
      if (l < 1e-9) {
        // The closing point: straight on along the spine.
        nor = [0, mid[i][1] - mid[i - 1][1], mid[i][0] - mid[i - 1][0]];
        l = Math.hypot(nor[0], nor[1], nor[2]) || 1;
      } else if (nor[0] * away[0] + nor[1] * away[1] + nor[2] * away[2] < 0) l = -l;
      vertices.push(p[0], p[1], p[2], nor[0] / l, nor[1] / l, nor[2] / l, 1, 1, 1, 0);
      if (i < n - 1) {
        const [a, b, c, d] = [i * cols + j, i * cols + ((j + 1) % cols), (i + 1) * cols + ((j + 1) % cols), (i + 1) * cols + j];
        indices.push(a, b, c, a, c, d);
      }
    }),
  );
  return { vertices, indices };
}

function knight(): Mesh {
  // The plinth stays open on top: the horse stands in it.
  const base = lathe([...foot(0.32), ...curve([[0.24, 0.19], [0.25, 0.22], [0.215, 0.25], [0.15, 0.265]])], WHITE, 36);
  // Chest and neck rise in an arch, the head turns forward and down to the muzzle (nose toward -z); the crest is the mane.
  const horse = loft([
    [0.01, 0.22, 0.19, 0.215, 0], [0.015, 0.38, 0.165, 0.22, 0.02], [0.06, 0.53, 0.135, 0.195, 0.05], [0.09, 0.68, 0.115, 0.165, 0.06], [0.075, 0.81, 0.108, 0.145, 0.06],
    [0.015, 0.915, 0.11, 0.145, 0.045], [-0.08, 0.94, 0.118, 0.16, 0.01], [-0.17, 0.875, 0.112, 0.155, 0], [-0.24, 0.79, 0.098, 0.13, 0], [-0.29, 0.715, 0.088, 0.108, 0], [-0.31, 0.675, 0.082, 0.098, 0],
  ]);
  const ears = [-1, 1].map((side) => translate(lathe([[0, 0], [0.05, 0], [0.042, 0.07], [0.01, 0.16], [0, 0.16]], WHITE, 12), side * 0.065, 0.99, 0.01));
  const eyes = [-1, 1].map((side) => recolor(translate(sphere(0.026, 10), side * 0.104, 0.925, -0.13), DETAIL));
  const nostrils = [-1, 1].map((side) => recolor(translate(sphere(0.017, 8), side * 0.05, 0.68, -0.385), DETAIL));
  return merge(base, horse, ...ears, ...eyes, ...nostrils);
}

/** Turns a mesh a quarter about the vertical axis: an outline extruded along x then faces the viewer. */
function turnQuarter(mesh: Mesh): Mesh {
  const v = mesh.vertices.slice();
  for (let i = 0; i < v.length; i += STRIDE) {
    for (const o of [0, 3]) {
      const x = v[i + o];
      v[i + o] = v[i + o + 2];
      v[i + o + 2] = -x;
    }
  }
  return { vertices: v, indices: mesh.indices.slice() };
}

function recolor(mesh: Mesh, material: Material): Mesh {
  const vertices = mesh.vertices.slice();
  for (let i = 0; i < vertices.length; i += STRIDE) {
    vertices[i + 6] = material.color[0];
    vertices[i + 7] = material.color[1];
    vertices[i + 8] = material.color[2];
    vertices[i + 9] = material.metal;
  }
  return { vertices, indices: mesh.indices.slice() };
}

const BUILD: Record<PieceSymbol, () => Mesh> = { p: pawn, r: rook, n: knight, b: bishop, q: queen, k: king };
const cache = new Map<PieceSymbol, Mesh>();

export function pieceMesh(type: PieceSymbol): Mesh {
  let m = cache.get(type);
  if (!m) {
    m = BUILD[type]();
    cache.set(type, m);
  }
  return m;
}
