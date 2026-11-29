// 3D surroundings for the studio board, built from boxes, turned shapes and extruded outlines like the pieces: a floating
// space with a halo, a stage with an LED wall, a cosy wooden table, a synthwave arena, a tournament hall and a library.
// Pure geometry (no WebGL), so the shapes can be tested; the renderer adds light, the light pool and distance haze.
//
// Light that a part gives off itself rides in the vertex alpha (unused by environments otherwise): alpha 1 + s makes the
// vertex glow with strength s in its own colour (windows, screens), alpha 5 + s the same but flickering softly (candles,
// bulbs, motes; s below 4), alpha 9 marks the sky dome (never hazed).
import { box, lathe, merge, STRIDE, type Material, type Mesh, type ProfilePoint } from "../three/mesh";
import type { Environment } from "./model";
import { extrude, translate } from "./pieces";

export interface EnvPart {
  mesh: Mesh;
  /** Light the part gives off itself (linear RGB), for lamps and neon. */
  glow?: [number, number, number];
  gloss?: number;
  /** Shaded with wood grain (floors, tables, shelves). */
  wood?: boolean;
}

export interface EnvLine {
  /** A glowing line on the floor: start and end (x, z) and its height. */
  a: [number, number];
  b: [number, number];
  y: number;
  width: number;
}

export interface EnvScene {
  parts: EnvPart[];
  lines: EnvLine[];
  /** Where the haze starts and where it covers everything (distance from the board's centre). */
  fog: [number, number];
  /** Haze colour; without it the video background colour. */
  fogColor?: string;
  /** Colour of the room's indirect light and reflections. */
  ambient?: string;
  /** Pool of light around the board: radius and strength. */
  spot?: [number, number];
  /** Colour of the floor lines (default: the accent). */
  lineColor?: string;
}

/** Bottom of the board's plinth: everything the board stands on has its top here. */
export const BOARD_FOOT = -0.44;

type RGB = [number, number, number];
const lin = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((c) => Math.pow(c, 2.2)) as RGB;
};
const mat = (hex: string, metal = 0): Material => ({ color: lin(hex), metal });
/** A material that glows in its own colour with the given strength; `flicker` lets it breathe (candles, bulbs, motes). */
const glow = (hex: string, strength = 1.5, flicker = false): Material => ({ color: lin(hex), metal: (flicker ? 5 : 1) + Math.min(flicker ? 3.9 : 7.9, strength) });
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** Recolours every vertex by position (linear RGB) and sets its alpha mark. */
function paint(mesh: Mesh, colour: (x: number, y: number, z: number) => RGB, alpha: number): Mesh {
  const v = mesh.vertices.slice();
  for (let i = 0; i < v.length; i += STRIDE) {
    const c = colour(v[i], v[i + 1], v[i + 2]);
    v[i + 6] = c[0];
    v[i + 7] = c[1];
    v[i + 8] = c[2];
    v[i + 9] = alpha;
  }
  return { vertices: v, indices: mesh.indices.slice() };
}

/** Turns a mesh about the vertical axis (positions and normals). */
function turnY(mesh: Mesh, angle: number): Mesh {
  const v = mesh.vertices.slice();
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  for (let i = 0; i < v.length; i += STRIDE) {
    for (const o of [0, 3]) {
      const x = v[i + o];
      const z = v[i + o + 2];
      v[i + o] = x * c + z * s;
      v[i + o + 2] = -x * s + z * c;
    }
  }
  return { vertices: v, indices: mesh.indices.slice() };
}

/** Merges many meshes into as few parts as the 16-bit index buffers allow. */
function chunks(meshes: Mesh[], extra: Omit<EnvPart, "mesh"> = {}): EnvPart[] {
  const out: EnvPart[] = [];
  let cur: Mesh[] = [];
  let count = 0;
  for (const m of meshes) {
    const n = m.vertices.length / STRIDE;
    if (count + n > 60000 && cur.length) {
      out.push({ mesh: merge(...cur), ...extra });
      cur = [];
      count = 0;
    }
    cur.push(m);
    count += n;
  }
  if (cur.length) out.push({ mesh: merge(...cur), ...extra });
  return out;
}

/**
 * The sky: a dome around everything whose colour is a gradient by height (bottom, horizon, top), with an optional
 * soft glow towards one direction (the light source) and slow bands for depth.
 */
function dome(radius: number, bottom: string, horizon: string, top: string, sun?: { dir: [number, number]; colour: string; strength: number }, bands = 0): Mesh {
  const profile: ProfilePoint[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = -Math.PI / 2 + (i / 24) * Math.PI;
    profile.push([Math.max(0, Math.cos(a) * radius), Math.sin(a) * radius]);
  }
  const [b, h, tp] = [lin(bottom), lin(horizon), lin(top)];
  const sc = sun ? lin(sun.colour) : null;
  return paint(
    lathe(profile, mat("#000000"), 72),
    (x, y, z) => {
      const d = y / radius;
      let c = d < 0 ? mix(h, b, smooth(0, 0.18, -d)) : mix(h, tp, smooth(0, 0.7, d));
      if (sc && sun) {
        const l = Math.hypot(x, y, z) || 1;
        const k = Math.max(0, (x * sun.dir[0] + z * sun.dir[1]) / l);
        c = mix(c, sc, Math.pow(k, 6) * sun.strength * (1 - smooth(0.0, 0.35, Math.abs(d))));
      }
      if (bands) {
        const ang = Math.atan2(z, x);
        const w = 0.5 + 0.5 * Math.sin(ang * 3 + d * 5) * Math.sin(ang * 2.0 - d * 3 + 1.3);
        c = mix(c, h, bands * w * (1 - smooth(0.0, 0.8, Math.abs(d))));
      }
      return c;
    },
    9,
  );
}

/** A turned column with base and capital. */
function column(x: number, z: number, y0: number, height: number, r: number, m: Material): Mesh {
  const p: ProfilePoint[] = [
    [0, y0],
    [r * 1.5, y0],
    [r * 1.5, y0 + 0.5],
    [r * 1.25, y0 + 0.7],
    [r, y0 + 1.0],
    [r * 0.92, y0 + height - 1.0],
    [r * 1.2, y0 + height - 0.7],
    [r * 1.5, y0 + height - 0.4],
    [r * 1.5, y0 + height],
    [0, y0 + height],
  ];
  return translate(lathe(p, m, 20), x, 0, z);
}

/** A torus-like glowing ring lying flat (a thin lathe band). */
function ring(radius: number, y: number, width: number, m: Material, segments = 96): Mesh {
  return lathe(
    [
      [radius - width, y],
      [radius, y + width * 0.6],
      [radius + width, y],
      [radius, y - width * 0.6],
      [radius - width, y],
    ],
    m,
    segments,
  );
}

/** A slab outline ([u, y] points) standing on the wall at z (facing +z), u along x. */
function wallSlab(outline: [number, number][], z: number, thickness: number, m: Material): Mesh {
  // extrude() builds along x with the outline in (z, y); turning by 90° puts the outline's z on x.
  return translate(turnY(extrude(outline, thickness, m, 0.02), Math.PI / 2), 0, 0, z);
}

/** Outline of an arched window: a rectangle with a half circle on top. */
function archOutline(cx: number, y0: number, w: number, h: number, inset = 0): [number, number][] {
  const r = w / 2 - inset;
  const pts: [number, number][] = [
    [cx - r, y0 + inset],
    [cx + r, y0 + inset],
  ];
  const spring = y0 + h - w / 2;
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI;
    pts.push([cx + Math.cos(a) * r, spring + Math.sin(a) * r]);
  }
  return pts;
}

/** A room seen from inside: floor, four walls and a ceiling. */
function room(size: number, height: number, floorY: number, wall: Material, ceiling: Material): Mesh[] {
  const h = size / 2;
  const tk = 0.4;
  return [
    box([0, floorY + height + tk / 2, 0], [size, tk, size], ceiling),
    box([0, floorY + height / 2, -h], [size, height, tk], wall),
    box([0, floorY + height / 2, h], [size, height, tk], wall),
    box([-h, floorY + height / 2, 0], [tk, height, size], wall),
    box([h, floorY + height / 2, 0], [tk, height, size], wall),
  ];
}

/** Turned table legs at the four corners. */
function legs(sx: number, sz: number, top: number, floorY: number, m: Material): Mesh[] {
  const h = top - floorY - 0.5;
  const p: ProfilePoint[] = [
    [0, 0],
    [0.45, 0],
    [0.45, 0.4],
    [0.3, 0.8],
    [0.38, h * 0.45],
    [0.26, h * 0.55],
    [0.3, h - 0.9],
    [0.45, h - 0.6],
    [0.45, h],
    [0, h],
  ];
  return [-1, 1].flatMap((x) => [-1, 1].map((z) => translate(lathe(p, m, 16), x * sx, floorY, z * sz)));
}

// ---------- the scenes ----------

/** Floating in space: a deep sky with slow colour bands, glowing halo rings under the board and drifting light motes. */
function space(accent: string): EnvScene {
  const top = BOARD_FOOT;
  const r = rng(7);
  const acc = lin(accent);
  const accHex = accent;
  const motes: Mesh[] = [];
  for (let i = 0; i < 220; i++) {
    const a = r() * Math.PI * 2;
    const d = 16 + r() * 44;
    const y = -14 + r() * 34;
    const s = 0.035 + r() * 0.08;
    const tone = r();
    // Round motes: a square speck reads as a pixel error when the camera comes close.
    motes.push(translate(lathe(arcProfile(s), { color: tone > 0.6 ? acc : tone > 0.3 ? lin("#cfd8ff") : lin("#ffffff"), metal: 5 + 1.2 + r() * 2.6 }, 8), Math.cos(a) * d, y, Math.sin(a) * d));
  }
  // A faint disc of light far below, as if the board hovered over a lit floor in the dark.
  const pool = paint(
    lathe(
      [
        [0, top - 12],
        [20, top - 12],
      ],
      mat("#000000"),
      72,
    ),
    (x, _y, z) => mix(lin("#020309"), mix(acc, lin("#1b2347"), 0.6), 0.2 * Math.pow(Math.max(0, 1 - Math.hypot(x, z) / 20), 3)),
    2,
  );
  return {
    parts: [
      { mesh: dome(85, "#010207", "#121836", "#05071a", { dir: [-0.6, -0.8], colour: accHex, strength: 0.35 }, 0.15) },
      { mesh: pool },
      { mesh: merge(ring(6.6, top - 0.55, 0.05, glow(accent, 3)), ring(7.6, top - 1.1, 0.035, glow(accent, 1.6)), ring(9.2, top - 2.0, 0.025, glow("#cfd8ff", 1.2))) },
      ...chunks(motes),
    ],
    lines: [],
    fog: [40, 84],
    fogColor: "#05071a",
    ambient: "#20264a",
    spot: [10, 1],
  };
}

/** A TV stage: a stepped podium with glowing rings, a curved LED wall behind and light columns. */
function podium(accent: string): EnvScene {
  const top = BOARD_FOOT;
  const stone = mat("#1a1d27");
  const step: ProfilePoint[] = [
    [0, top],
    [7.1, top],
    [7.25, top - 0.08],
    [7.25, top - 0.55],
    [8.4, top - 0.6],
    [8.55, top - 0.7],
    [8.55, top - 1.15],
    [0, top - 1.15],
  ];
  const acc = lin(accent);
  // The LED wall: a curved screen with vertical light strips, brightest in the middle, in the accent colour.
  const wall = paint(
    lathe(
      [
        [30, top - 1.2],
        [30, top + 16],
      ],
      mat("#000000"),
      144,
    ),
    (x, y, z) => {
      const ang = Math.atan2(x, -z);
      const strip = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.cos(ang * 24), 6);
      const fade = smooth(top + 16, top + 2, y) * (0.45 + 0.55 * Math.cos(ang * 0.5) ** 2);
      return mix(lin("#05060b"), mix(acc, lin("#ffffff"), 0.15), strip * fade);
    },
    2.4,
  );
  const columns: Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    columns.push(box([Math.cos(a) * 22, top + 6, Math.sin(a) * 22], [0.3, 13, 0.3], glow("#dfe6ff", 2)));
  }
  return {
    parts: [
      { mesh: dome(90, "#020206", "#0c0e18", "#020206") },
      { mesh: lathe(step, stone, 96), gloss: 0.9 },
      { mesh: box([0, top - 1.2, 0], [140, 0.1, 140], mat("#07080c")), gloss: 0.8 },
      { mesh: merge(ring(7.3, top - 0.25, 0.05, glow(accent, 3)), ring(8.6, top - 0.8, 0.045, glow("#ffffff", 2))) },
      { mesh: wall },
      { mesh: merge(...columns) },
    ],
    lines: [],
    fog: [26, 70],
    fogColor: "#05060b",
    ambient: "#262a3a",
    spot: [9, 1.3],
  };
}

/** A cosy study: wooden table with clock, mug and books, a rug, a window with evening light and a pendant lamp. */
function table(): EnvScene {
  const top = BOARD_FOOT;
  const floorY = top - 7.6;
  const wood = mat("#7a4a2a");
  const dark = mat("#3a2414");
  // Chess clock: dark case, two white faces, two buttons (one lit).
  const cx = 6.6;
  const cz = -1.2;
  const clock = merge(
    box([cx, top + 0.6, cz], [1.2, 1.2, 3.0], mat("#16171c")),
    box([cx - 0.61, top + 0.7, cz - 0.7], [0.04, 0.7, 1.0], mat("#f2f0ea")),
    box([cx - 0.61, top + 0.7, cz + 0.7], [0.04, 0.7, 1.0], mat("#f2f0ea")),
    box([cx, top + 1.27, cz + 0.7], [0.35, 0.16, 0.35], mat("#16171c")),
    box([cx, top + 1.3, cz - 0.7], [0.35, 0.2, 0.35], glow("#ff6a3a", 1.6, true)),
  );
  const mug = merge(
    lathe(
      [
        [0, top],
        [0.48, top],
        [0.5, top + 0.05],
        [0.5, top + 1.05],
        [0.44, top + 1.05],
        [0.44, top + 0.18],
        [0, top + 0.18],
      ],
      mat("#e9e6df"),
      40,
    ),
    box([0.62, top + 0.55, 0], [0.14, 0.55, 0.12], mat("#e9e6df")),
    lathe(
      [
        [0, top + 0.86],
        [0.44, top + 0.86],
      ],
      mat("#2b1a10"),
      40,
    ),
  );
  const books = merge(
    box([-6.2, top + 0.2, -3.0], [2.6, 0.4, 1.8], mat("#6b2a24")),
    box([-6.1, top + 0.58, -3.05], [2.4, 0.36, 1.7], mat("#24405e")),
    box([-6.25, top + 0.9, -2.95], [2.2, 0.28, 1.6], mat("#c9b48a")),
  );
  // Window in the back wall: evening sky with a warm glow low down, split by mullions.
  const back = -40;
  const sky = paint(
    box([0, floorY + 13, back + 0.25], [22, 16, 0.1], mat("#000000")),
    (_x, y) => mix(lin("#ffb46b"), lin("#3a4f8a"), smooth(floorY + 6, floorY + 21, y)),
    2.2,
  );
  const mullions = merge(
    box([0, floorY + 13, back + 0.4], [0.4, 16.4, 0.3], dark),
    box([0, floorY + 13, back + 0.4], [22.4, 0.4, 0.3], dark),
    box([0, floorY + 4.8, back + 0.5], [23.4, 0.5, 0.8], dark),
    box([0, floorY + 21.2, back + 0.4], [22.8, 0.4, 0.4], dark),
    box([-11.2, floorY + 13, back + 0.4], [0.4, 16.4, 0.4], dark),
    box([11.2, floorY + 13, back + 0.4], [0.4, 16.4, 0.4], dark),
  );
  // Picture frames on the side walls and a pendant lamp over the board.
  const frames = [-1, 1].map((sd) => merge(box([sd * 39.8, floorY + 12, -8], [0.3, 7, 10], dark), box([sd * 39.6, floorY + 12, -8], [0.2, 6, 9], mat(sd < 0 ? "#3d5a3b" : "#7a3a2a"))));
  const lampY = floorY + 24;
  const lamp = merge(
    box([0, lampY + 11, 0], [0.08, 22, 0.08], mat("#111111")),
    lathe(
      [
        [0.2, lampY + 1.2],
        [2.2, lampY],
        [2.3, lampY - 0.2],
        [0.2, lampY + 1.0],
      ],
      mat("#1d3a2a"),
      40,
    ),
  );
  const bulb = translate(lathe(arcProfile(0.5), glow("#ffd59a", 3, true), 20), 0, lampY + 0.2, 0);
  const rug = merge(box([0, floorY + 0.03, 0], [26, 0.06, 18], mat("#6a2420")), box([0, floorY + 0.05, 0], [23, 0.06, 15], mat("#8a3a2a")), box([0, floorY + 0.07, 0], [19, 0.06, 11], mat("#5a1c1a")));
  return {
    parts: [
      { mesh: box([0, top - 0.25, 0], [18, 0.5, 13], wood), gloss: 0.8, wood: true },
      { mesh: merge(...legs(8.0, 5.4, top, floorY, dark)), wood: true },
      { mesh: clock, gloss: 0.9 },
      { mesh: translate(mug, -6.3, 0, 3.2), gloss: 1 },
      { mesh: books, gloss: 0.3 },
      { mesh: box([0, floorY - 0.2, 0], [80, 0.4, 80], mat("#5a3a22")), gloss: 0.5, wood: true },
      { mesh: rug, gloss: 0.1 },
      { mesh: merge(...room(80, 46, floorY, mat("#4a3a30"), mat("#2a201a"))), gloss: 0.1 },
      { mesh: merge(sky, mullions, ...frames), gloss: 0.4 },
      { mesh: translate(merge(lamp, bulb), -7, 0, -6), gloss: 0.6 },
    ],
    lines: [],
    fog: [34, 70],
    fogColor: "#1e1712",
    ambient: "#4a382a",
    spot: [10, 1.25],
  };
}

const arcProfile = (r: number): ProfilePoint[] => {
  const out: ProfilePoint[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * Math.PI;
    out.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r]);
  }
  return out;
};

/** Synthwave arena: glowing grid to the horizon, a striped sun over dark mountains, light pillars. */
function neon(accent: string): EnvScene {
  const top = BOARD_FOOT;
  const lines: EnvLine[] = [];
  for (let i = -16; i <= 16; i++) {
    lines.push({ a: [i * 2.5, -70], b: [i * 2.5, 40], y: top + 0.01, width: 0.05 });
    lines.push({ a: [-40, i * 2.5 - 30], b: [40, i * 2.5 - 30], y: top + 0.01, width: 0.05 });
  }
  const pillars: Mesh[] = [];
  const pink: Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const p = box([Math.cos(a) * 26, top + 5, Math.sin(a) * 26], [0.35, 10, 0.35], mat("#ffffff"));
    (i % 2 ? pink : pillars).push(p);
  }
  // Sun: a disc of horizontal bars, yellow at the top to pink at the bottom, cut by gaps that widen downwards.
  const sun: Mesh[] = [];
  const R = 16;
  const sunY = top + 9;
  for (let k = 0; k < 18; k++) {
    const y0 = sunY + R - (k / 18) * 2 * R;
    const gap = k > 8 ? (k - 8) * 0.14 : 0;
    const hgt = (2 * R) / 18 - gap;
    if (hgt <= 0.05) continue;
    const yc = y0 - hgt / 2;
    const half = Math.sqrt(Math.max(0, R * R - (yc - sunY) ** 2));
    if (half < 0.3) continue;
    sun.push(paint(box([0, yc, -78], [half * 2, hgt, 0.2], mat("#000000")), (_x, y) => mix(lin("#ff3fa4"), lin("#ffd23f"), smooth(sunY - R, sunY + R, y)), 2.6));
  }
  // Dark mountain ridge in front of the sun.
  const ridge: [number, number][] = [[-80, top - 0.5]];
  const r = rng(3);
  for (let u = -80; u <= 80; u += 8) ridge.push([u, top + 2 + r() * 7 + (Math.abs(u) > 30 ? 4 : 0)]);
  ridge.push([80, top - 0.5]);
  const mountains = wallSlab(ridge, -66, 2, mat("#0d0820"));
  return {
    parts: [
      { mesh: dome(88, "#05020c", "#ff3d8b", "#120531", undefined, 0) },
      { mesh: box([0, top - 0.05, 0], [200, 0.1, 200], mat("#06030f")), gloss: 1 },
      { mesh: merge(...sun) },
      { mesh: mountains, gloss: 0.2 },
      { mesh: merge(...pillars), glow: lin(accent).map((v) => v * 2.5) as RGB },
      { mesh: merge(...pink), glow: [1.6, 0.25, 1.1] },
    ],
    lines,
    fog: [20, 76],
    fogColor: "#2a0a3a",
    ambient: "#3a1a4a",
    spot: [10, 1],
    lineColor: "#ff3fd0",
  };
}

/** Tournament hall: rows of boards, chairs, hanging banners, a big results screen and rows of ceiling lights. */
function hall(): EnvScene {
  const top = BOARD_FOOT;
  const floorY = top - 7.6;
  const r = rng(5);
  const tables: Mesh[] = [];
  const boards: Mesh[] = [];
  const chairs: Mesh[] = [];
  for (let row = -2; row <= 2; row++) {
    for (let col = -2; col <= 2; col++) {
      const x = col * 22;
      const z = row * 16;
      if (Math.hypot(x, z) < 20) continue;
      tables.push(box([x, top - 0.25, z], [14, 0.5, 9], mat("#2f3a52")), box([x, (top + floorY) / 2, z], [12, top - floorY - 0.5, 0.4], mat("#1c2233")));
      boards.push(box([x, top + 0.05, z], [8.4, 0.2, 8.4], mat(r() > 0.5 ? "#3b4252" : "#56483a")));
      for (const side of [-1, 1]) chairs.push(box([x, floorY + 2.4, z + side * 7], [3.4, 4.8, 3.2], mat("#1a1f2c")), box([x, floorY + 6.2, z + side * 8.4], [3.4, 4, 0.4], mat("#1a1f2c")));
    }
  }
  const lamps: Mesh[] = [];
  for (let i = -3; i <= 3; i++) lamps.push(box([i * 16, floorY + 44, 0], [10, 0.2, 60], glow("#fff6e6", 1.4)));
  // Banners in club colours hanging from the ceiling along the side walls.
  const banners: Mesh[] = [];
  const colours = ["#8a1c2a", "#1c3a8a", "#e0b23a", "#1c6a4a"];
  for (let i = -2; i <= 2; i++) for (const sd of [-1, 1]) banners.push(box([sd * 62, floorY + 26, i * 20], [0.2, 16, 6], mat(colours[(i + 2 + (sd > 0 ? 1 : 0)) % 4])));
  // Results screen: dark panel with rows of light.
  const screen = paint(box([0, floorY + 18, -64.6], [40, 18, 0.2], mat("#000000")), (x, y) => {
    const row = Math.abs(((y - floorY) * 0.9) % 2 - 1) < 0.45 ? 1 : 0;
    return mix(lin("#06142e"), lin("#5aa0ff"), row * 0.35 + 0.08 * Math.sin(x));
  }, 2);
  return {
    parts: [
      { mesh: box([0, top - 0.25, 0], [16, 0.5, 11], mat("#2f3a52")), gloss: 0.6 },
      { mesh: box([0, (top + floorY) / 2, 0], [14, top - floorY - 0.5, 0.4], mat("#1c2233")) },
      { mesh: merge(...tables), gloss: 0.5 },
      { mesh: merge(...boards) },
      { mesh: merge(...chairs) },
      { mesh: box([0, floorY - 0.2, 0], [130, 0.4, 130], mat("#6a4a30")), gloss: 0.7, wood: true },
      { mesh: box([0, floorY + 0.03, 0], [8, 0.06, 130], mat("#7a1c24")), gloss: 0.1 },
      { mesh: merge(...room(130, 46, floorY, mat("#a8a294"), mat("#c9c5bc"))), gloss: 0.2 },
      { mesh: merge(...banners), gloss: 0.1 },
      { mesh: merge(...lamps, screen) },
    ],
    lines: [],
    fog: [30, 90],
    fogColor: "#6e6a62",
    ambient: "#7a7466",
    spot: [12, 1.1],
  };
}

/** A grand library: shelves to the ceiling, a tall arched window with moonlight, columns, a chandelier and a rug. */
function library(): EnvScene {
  const top = BOARD_FOOT;
  const floorY = top - 7.6;
  const r = rng(11);
  const spines = ["#7a2f2a", "#2f4a6b", "#3d5a3b", "#8a6a35", "#4a3466", "#1f1f24", "#9b8a6a", "#5c2a2a"];
  const shelfWood = mat("#3a2414");
  const shelves: Mesh[] = [];
  const books: Mesh[] = [];
  const dist = 34;
  // Shelf walls on the left, right and front; the back wall (behind the board as seen from White) holds the window.
  for (let wall = 0; wall < 4; wall++) {
    for (let k = -5; k <= 5; k++) {
      const along = k * 6.4;
      if (wall === 0 && Math.abs(along) < 11) continue;
      const pos = (u: number, y: number, d: number): [number, number, number] => {
        const [x, z] = wall === 0 ? [u, -d] : wall === 1 ? [u, d] : wall === 2 ? [-d, u] : [d, u];
        return [x, y, z];
      };
      const sizeShelf: [number, number, number] = wall < 2 ? [6.0, 0.3, 2.4] : [2.4, 0.3, 6.0];
      const sizeSide: [number, number, number] = wall < 2 ? [0.3, 35, 2.6] : [2.6, 35, 0.3];
      shelves.push(box(pos(along + 3.1, floorY + 17.5, dist), sizeSide, shelfWood));
      for (let level = 0; level < 10; level++) {
        const y = floorY + 0.8 + level * 3.5;
        shelves.push(box(pos(along, y, dist), sizeShelf, shelfWood));
        let u = along - 2.8;
        while (u < along + 2.7) {
          const w = 0.22 + r() * 0.3;
          const h = 2.0 + r() * 1.1;
          if (r() < 0.05) {
            u += w * 2;
            continue;
          }
          const size: [number, number, number] = wall < 2 ? [w, h, 1.8] : [1.8, h, w];
          books.push(box(pos(u + w / 2, y + 0.15 + h / 2, dist - 0.1), size, mat(spines[Math.floor(r() * spines.length)])));
          u += w + 0.02;
        }
      }
    }
  }
  // The arched window: a moonlit pane (brighter at the top), dark tracery and a deep frame.
  const winW = 16;
  const winH = 30;
  const pane = paint(wallSlab(archOutline(0, floorY + 3, winW, winH), -dist - 0.6, 0.1, mat("#000000")), (_x, y) => mix(lin("#1d2c55"), lin("#a9c4ff"), smooth(floorY + 3, floorY + 33, y)), 1.9);
  const frame = wallSlab(archOutline(0, floorY + 2.4, winW + 1.6, winH + 1.2), -dist - 0.3, 0.5, shelfWood);
  const tracery = merge(
    box([0, floorY + 3 + (winH - winW / 2) / 2, -dist - 0.45], [0.3, winH - winW / 2, 0.3], shelfWood),
    box([-winW / 4, floorY + 3 + (winH - winW / 2) / 2, -dist - 0.45], [0.2, winH - winW / 2, 0.25], shelfWood),
    box([winW / 4, floorY + 3 + (winH - winW / 2) / 2, -dist - 0.45], [0.2, winH - winW / 2, 0.25], shelfWood),
    box([0, floorY + 12, -dist - 0.45], [winW, 0.25, 0.25], shelfWood),
    box([0, floorY + 21, -dist - 0.45], [winW, 0.25, 0.25], shelfWood),
    box([0, floorY + 3 + winH - winW / 2, -dist - 0.45], [winW, 0.3, 0.3], shelfWood),
  );
  // Columns in the corners and beside the window.
  const stone = mat("#5a4a3c");
  const cols = [
    column(-11, -dist + 1.2, floorY, 44, 1.0, stone),
    column(11, -dist + 1.2, floorY, 44, 1.0, stone),
    column(-dist + 1.4, -dist + 1.4, floorY, 44, 1.1, stone),
    column(dist - 1.4, -dist + 1.4, floorY, 44, 1.1, stone),
    column(-dist + 1.4, dist - 1.4, floorY, 44, 1.1, stone),
    column(dist - 1.4, dist - 1.4, floorY, 44, 1.1, stone),
  ];
  // Chandelier: a brass ring with candle lights, hanging over the table.
  const chY = floorY + 24;
  const brass = mat("#b08d57", 1);
  const candles: Mesh[] = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    candles.push(translate(lathe(arcProfile(0.22), glow("#ffcf8a", 3.2, true), 12), Math.cos(a) * 3.2, chY + 0.6, Math.sin(a) * 3.2));
  }
  const chandelier = merge(ring(3.2, chY, 0.14, brass, 48), ring(1.6, chY - 0.8, 0.1, brass, 32), box([0, chY + 11, 0], [0.1, 22, 0.1], brass));
  // Sconces on the side walls.
  const sconces: Mesh[] = [];
  for (const sd of [-1, 1]) for (const z of [-19.2, -6.4, 6.4, 19.2]) sconces.push(box([sd * (dist - 1.4), floorY + 13, z + 3.2], [0.5, 0.8, 0.5], glow("#ffbf73", 2.2, true)));
  // Rug with a border, a wooden floor and a ceiling with beams.
  const rug = merge(box([0, floorY + 0.03, 0], [26, 0.06, 19], mat("#4a1414")), box([0, floorY + 0.05, 0], [24, 0.06, 17], mat("#8a6a35")), box([0, floorY + 0.07, 0], [23, 0.06, 16], mat("#5c1a1a")), box([0, floorY + 0.09, 0], [14, 0.06, 8], mat("#1f3a2c")));
  const beams: Mesh[] = [];
  for (let i = -3; i <= 3; i++) beams.push(box([i * 10, floorY + 44.6, 0], [0.9, 1.0, 2 * dist], shelfWood), box([0, floorY + 44.6, i * 10], [2 * dist, 1.0, 0.9], shelfWood));
  // Green banker's lamp on the table.
  const lampBase = lathe(
    [
      [0, top],
      [0.7, top],
      [0.7, top + 0.15],
      [0.12, top + 0.25],
      [0.08, top + 1.9],
      [0, top + 1.9],
    ],
    brass,
    32,
  );
  const shade = box([0.9, top + 2.0, 0], [2.2, 0.5, 0.9], mat("#1d5a3a"));
  const bulb = box([0.9, top + 1.72, 0], [1.8, 0.06, 0.6], glow("#ffe2a8", 3));
  return {
    parts: [
      { mesh: box([0, top - 0.25, 0], [17, 0.5, 12], mat("#5a341c")), gloss: 0.9, wood: true },
      { mesh: merge(...legs(7.6, 5.2, top, floorY, mat("#3a2010"))), wood: true },
      { mesh: merge(...shelves, ...beams), wood: true },
      ...chunks(books, { gloss: 0.2 }),
      { mesh: box([0, floorY - 0.2, 0], [2 * dist + 2, 0.4, 2 * dist + 2], mat("#4a2c18")), gloss: 0.7, wood: true },
      { mesh: rug, gloss: 0.05 },
      { mesh: merge(...room(2 * dist + 1.4, 46, floorY, mat("#2e2018"), mat("#1a110b"))), gloss: 0.1 },
      { mesh: merge(frame, tracery, ...cols), gloss: 0.3 },
      { mesh: pane },
      { mesh: merge(chandelier, ...candles, ...sconces), gloss: 0.8 },
      { mesh: translate(merge(lampBase, shade, bulb), -6.4, 0, -3), gloss: 1 },
    ],
    lines: [],
    fog: [40, 80],
    fogColor: "#1a120c",
    ambient: "#3a2a1e",
    spot: [10, 1.3],
  };
}

export function environment(id: Environment, accent: string): EnvScene {
  switch (id) {
    case "podium":
      return podium(accent);
    case "table":
      return table();
    case "neon":
      return neon(accent);
    case "hall":
      return hall();
    case "library":
      return library();
    default:
      return space(accent);
  }
}
