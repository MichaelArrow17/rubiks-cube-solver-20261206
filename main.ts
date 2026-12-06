// Rubik's Cube solver for make.fun rubiks-cube-solver-01-run-20261206.
//
// Kociemba two-phase, written from scratch for this entry (own code; the
// coordinate/table structure is the standard published Kociemba scheme).
// Phase 1 drives the cube into G1 = <U,D,R2,F2,L2,B2> (edge/corner
// orientation + E-slice solved); phase 2 solves inside G1.
//
// What makes this stronger than the house baseline (two-phase 1.0.0,
// which stops at its FIRST solution, ~21-22 moves):
//   - phase-1 pruning is the max of THREE tables (slice+flip, slice+twist,
//     flip+twist), where the baseline effectively uses one;
//   - phase-2 pruning is the max of FOUR tables: the two slice+parity
//     tables plus the full corner-permutation (40320) and full UD-edge
//     permutation (40320) distance tables, so phase-2 calls cost far fewer
//     nodes and many more G1 states are tried per unit of work;
//   - the search keeps improving until a fixed WORK budget (node count)
//     is spent, so it typically lands several moves shorter than the
//     baseline's first solution;
//   - phase-2 moves are ordered by the pruning distance they leave, so
//     short completions surface first and tighten the bound fast;
//   - the work budget is spent across all 10 instances (worst first),
//     with a cheap first-solution pass so every instance is answered even
//     if the improvement budget runs out.
// Determinism: the budget is counted in search nodes, never in wall-clock
// time; there is no randomness and no clock read anywhere, so two runs on
// the same set write byte-identical outputs.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- cube model
// Faces U,R,F,D,L,B. Corners URF,UFL,ULB,UBR,DFR,DLF,DBL,DRB (0..7);
// edges UR,UF,UL,UB,DR,DF,DL,DB,FR,FL,BL,BR (0..11). A face turn is a
// cubie permutation plus orientation deltas (Kociemba's standard data).

const FACES = 'URFDLB';
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // U
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // R
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] }, // F
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // D
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }, // L
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] }, // B
];

// Facelet indices (0-based) of each cubie in Kociemba's 54-letter string.
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export class Cube {
  constructor(o) {
    this.cp = o ? o.cp.slice() : [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = o ? o.co.slice() : [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = o ? o.ep.slice() : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = o ? o.eo.slice() : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  cornerMultiply(m) {
    const cp = new Array(8);
    const co = new Array(8);
    for (let to = 0; to < 8; to++) {
      const from = m.cp[to];
      cp[to] = this.cp[from];
      co[to] = (this.co[from] + m.co[to]) % 3;
    }
    this.cp = cp;
    this.co = co;
    return this;
  }
  edgeMultiply(m) {
    const ep = new Array(12);
    const eo = new Array(12);
    for (let to = 0; to < 12; to++) {
      const from = m.ep[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + m.eo[to]) % 2;
    }
    this.ep = ep;
    this.eo = eo;
    return this;
  }
  // Move number m = face*3 + power (0 quarter, 1 half, 2 counter-quarter).
  turn(m) {
    const face = BASIC[(m / 3) | 0];
    for (let k = 0; k <= m % 3; k++) this.cornerMultiply(face).edgeMultiply(face);
    return this;
  }
  apply(moves) {
    for (const m of moves) this.turn(m);
    return this;
  }
  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + this.co[i]) % 3]] = CORNER_COLOR[this.cp[i]][n];
    for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + this.eo[i]) % 2]] = EDGE_COLOR[this.ep[i]][n];
    return out.join('');
  }
  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const c = new Cube();
    const seenC = new Set();
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
      const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
      const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j);
      c.cp[i] = j;
      c.co[i] = ori;
    }
    const seenE = new Set();
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_FACELET[i][0]];
      const b = s[EDGE_FACELET[i][1]];
      let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
      let o = 0;
      if (j < 0) {
        j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
        o = 1;
      }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j);
      c.ep[i] = j;
      c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ---------------------------------------------------------------- combinatorics
const Cnk = (n, k) => {
  if (k < 0 || k > n) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) s = (s * i) / j;
  return s;
};
const factorial = (n) => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};

// Lehmer code of `pieces` (values lo..lo+k-1, in order of appearance).
function lehmerRank(pieces, lo) {
  const k = pieces.length;
  const used = new Array(k).fill(false);
  let b = 0;
  for (let i = 0; i < k; i++) {
    let smaller = 0;
    for (let v = 0; v < pieces[i] - lo; v++) if (!used[v]) smaller++;
    used[pieces[i] - lo] = true;
    b = b * (k - i) + smaller;
  }
  return b;
}
function lehmerUnrank(b, lo, k) {
  const avail = [];
  for (let v = 0; v < k; v++) avail.push(lo + v);
  const out = new Array(k);
  for (let i = 0; i < k; i++) {
    const f = factorial(k - 1 - i);
    const idx = (b / f) | 0;
    b %= f;
    out[i] = avail[idx];
    avail.splice(idx, 1);
  }
  return out;
}

// Co-lex combination rank of sorted `positions` (k of nPos). With fromEnd
// the rank counts positions from the far end instead, which makes the
// E-slice-solved states rank 0 -- the numbering the phase-2 tables need.
function comboRank(positions, nPos, fromEnd) {
  const k = positions.length;
  let a = 0;
  if (fromEnd) {
    for (let i = 0; i < k; i++) a += Cnk(nPos - 1 - positions[k - 1 - i], i + 1);
  } else {
    for (let i = 0; i < k; i++) a += Cnk(positions[i], i + 1);
  }
  return a;
}
function comboUnrank(a, k, nPos, fromEnd) {
  const rev = new Array(k);
  for (let i = k - 1; i >= 0; i--) {
    let p = i;
    while (Cnk(p + 1, i + 1) <= a) p++;
    rev[i] = p;
    a -= Cnk(p, i + 1);
  }
  if (!fromEnd) return rev;
  const out = new Array(k);
  for (let i = 0; i < k; i++) out[i] = nPos - 1 - rev[k - 1 - i];
  return out;
}

// ---------------------------------------------------------------- coordinates
// A permutation coordinate tracks pieces lo..hi among nPos positions:
// index = comboRank * k! + lehmerRank.
function makePermCoord(isCorner, lo, hi, fromEnd, size) {
  const k = hi - lo + 1;
  const nPos = isCorner ? 8 : 12;
  const maxB = factorial(k);
  const name = isCorner ? 'cp' : 'ep';
  return {
    size,
    get(cube) {
      const perm = cube[name];
      const positions = [];
      const pieces = [];
      for (let j = 0; j < nPos; j++) {
        if (perm[j] >= lo && perm[j] <= hi) {
          positions.push(j);
          pieces.push(perm[j]);
        }
      }
      return comboRank(positions, nPos, fromEnd) * maxB + lehmerRank(pieces, lo);
    },
    set(cube, index) {
      const b = index % maxB;
      const a = (index / maxB) | 0;
      const pieces = lehmerUnrank(b, lo, k);
      const positions = comboUnrank(a, k, nPos, fromEnd);
      const perm = cube[name];
      for (let i = 0; i < nPos; i++) perm[i] = -1;
      for (let i = 0; i < k; i++) perm[positions[i]] = pieces[i];
      return cube;
    },
  };
}

const TWIST = {
  size: 2187,
  get(cube) {
    let v = 0;
    for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
    return v;
  },
  set(cube, twist) {
    let parity = 0;
    for (let i = 6; i >= 0; i--) {
      const ori = twist % 3;
      twist = (twist / 3) | 0;
      cube.co[i] = ori;
      parity += ori;
    }
    cube.co[7] = (3 - (parity % 3)) % 3;
    return cube;
  },
};
const FLIP = {
  size: 2048,
  get(cube) {
    let v = 0;
    for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
    return v;
  },
  set(cube, flip) {
    let parity = 0;
    for (let i = 10; i >= 0; i--) {
      const ori = flip % 2;
      flip = (flip / 2) | 0;
      cube.eo[i] = ori;
      parity += ori;
    }
    cube.eo[11] = (2 - (parity % 2)) % 2;
    return cube;
  },
};
const COORD = {
  twist: TWIST,
  flip: FLIP,
  URFtoDLF: makePermCoord(true, 0, 5, false, 20160),
  URtoUL: makePermCoord(false, 0, 2, false, 1320),
  UBtoDF: makePermCoord(false, 3, 5, false, 1320),
  URtoDF: makePermCoord(false, 0, 5, false, 20160),
  FRtoBR: makePermCoord(false, 8, 11, true, 11880),
};

// S67: positions of the two DL/DB edges (pieces 6,7) among the 12 edge
// positions, plus which of the two sits at the lower position. 66 combos
// x 2 orders = 132 states. Together with URtoDF (positions + order of
// pieces 0..5) it determines the full UD-edge permutation on a G1 state,
// which is how the phase-2 edge-permutation coordinate is recovered
// without a cube replay at every G1 state.
const S67 = {
  size: 132,
  get(cube) {
    let p = -1;
    let q = -1;
    for (let j = 0; j < 12; j++) {
      if (cube.ep[j] === 6) p = j;
      if (cube.ep[j] === 7) q = j;
    }
    const lo = p < q ? p : q;
    const hi = p < q ? q : p;
    const order = p < q ? 0 : 1; // 0: piece 6 at the lower position
    return (lo + (hi * (hi - 1)) / 2) * 2 + order;
  },
  set(cube, index) {
    const order = index % 2;
    let c = (index / 2) | 0;
    let hi = 1;
    while ((hi * (hi + 1)) / 2 <= c) hi++;
    const lo = c - (hi * (hi - 1)) / 2;
    const ep = cube.ep;
    for (let i = 0; i < 12; i++) ep[i] = -1;
    ep[lo] = order === 0 ? 6 : 7;
    ep[hi] = order === 0 ? 7 : 6;
    let v = 0;
    const rest = [0, 1, 2, 3, 4, 5, 8, 9, 10, 11];
    for (let i = 0; i < 12; i++) if (ep[i] === -1) ep[i] = rest[v++];
    return cube;
  },
};

const cornerParity = (cube) => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

// Full corner permutation (Lehmer rank of cp, 40320) and full UD-edge
// permutation (Lehmer rank of ep[0..7] on G1 states, 40320).
const cornerPermOf = (cube) => lehmerRank(cube.cp, 0);
const edgePermUDOf = (cube) => lehmerRank(cube.ep.slice(0, 8), 0);

// ---------------------------------------------------------------- tables
const N_TWIST = 2187;
const N_FLIP = 2048;
const N_FRtoBR = 11880;
const N_SLICE1 = 495;
const N_SLICE2 = 24;
const N_URFtoDLF = 20160;
const N_URtoDF = 20160;
const N_CP = 40320; // full corner permutation
const N_EPUD = 40320; // full UD-edge permutation (G1 states)

const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16]; // U,U2,U',R2,F2,D,D2,D',L2,B2
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
const GIDX = new Int8Array(18).fill(-1); // move number -> index in MOVES2
for (let k = 0; k < MOVES2.length; k++) GIDX[MOVES2[k]] = k;

// Moves allowed after a move of face f (no face twice running, opposite
// faces only in the order U D, R L, F B, so UD and DU are not both tried).
const NEXT1 = [];
const NEXT2 = [];
for (let last = 0; last < 7; last++) {
  const a1 = [];
  for (let f = 0; f < 6; f++) if (last === 6 || (f !== last && f !== last - 3)) for (let p = 0; p < 3; p++) a1.push(f * 3 + p);
  NEXT1.push(a1);
  NEXT2.push(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3)));
}

const T = {};

function moveTable(isCorner, coord, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  const apply = isCorner ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < size; i++) {
    coord.set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        cube[apply](BASIC[j]);
        table[i * 18 + j * 3 + k] = coord.get(cube);
      }
      cube[apply](BASIC[j]); // fourth turn restores the coordinate
    }
  }
  return table;
}

// Lehmer rank of the first n entries of arr (values lo..lo+n-1).
function lehmerRankN(arr, n, lo) {
  const used = new Array(n).fill(false);
  let b = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let v = 0; v < arr[i] - lo; v++) if (!used[v]) smaller++;
    used[arr[i] - lo] = true;
    b = b * (n - i) + smaller;
  }
  return b;
}

// Full corner-permutation move table (40320 x 18), built by direct
// permutation composition (no cube objects): newP[to] = oldP[face.cp[to]].
function cornerPermTable() {
  const table = new Int32Array(N_CP * 18);
  const P = new Array(8);
  const tmp = new Array(8);
  for (let r = 0; r < N_CP; r++) {
    const pieces = lehmerUnrank(r, 0, 8);
    for (let m = 0; m < 18; m++) {
      for (let i = 0; i < 8; i++) P[i] = pieces[i];
      const face = BASIC[(m / 3) | 0];
      for (let t = 0; t <= m % 3; t++) {
        for (let i = 0; i < 8; i++) tmp[i] = P[i];
        for (let to = 0; to < 8; to++) P[to] = tmp[face.cp[to]];
      }
      table[r * 18 + m] = lehmerRankN(P, 8, 0);
    }
  }
  return table;
}

// Full UD-edge-permutation move table under G1 moves only (40320 x 10).
// Applied to the full 12-edge array (E edges start solved); G1 moves
// preserve the UD/E split, so the first 8 entries stay a permutation
// of pieces 0..7.
function edgePermUDTable() {
  const table = new Int32Array(N_EPUD * 10);
  const E = new Array(12);
  const tmp = new Array(12);
  for (let r = 0; r < N_EPUD; r++) {
    const pieces = lehmerUnrank(r, 0, 8);
    for (let k = 0; k < 10; k++) {
      for (let i = 0; i < 8; i++) E[i] = pieces[i];
      for (let i = 8; i < 12; i++) E[i] = i;
      const m = MOVES2[k];
      const face = BASIC[(m / 3) | 0];
      for (let t = 0; t <= m % 3; t++) {
        for (let i = 0; i < 12; i++) tmp[i] = E[i];
        for (let to = 0; to < 12; to++) E[to] = tmp[face.ep[to]];
      }
      table[r * 10 + k] = lehmerRankN(E, 8, 0);
    }
  }
  return table;
}

// Breadth-first pruning table: table[i] = fewest `moves` to reach 0.
function pruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = new Int32Array(size);
  queue[0] = 0;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const i = queue[head++];
    const d = table[i] + 1;
    for (let k = 0; k < moves.length; k++) {
      const j = next(i, moves[k]);
      if (table[j] === 255) {
        table[j] = d;
        queue[tail++] = j;
      }
    }
  }
  return table;
}

export function initTables() {
  if (T.ready) return T;
  T.twist = moveTable(true, COORD.twist, N_TWIST);
  T.flip = moveTable(false, COORD.flip, N_FLIP);
  T.FRtoBR = moveTable(false, COORD.FRtoBR, N_FRtoBR);
  T.URFtoDLF = moveTable(true, COORD.URFtoDLF, N_URFtoDLF);
  T.URtoDF = moveTable(false, COORD.URtoDF, N_URtoDF);
  T.URtoUL = moveTable(false, COORD.URtoUL, 1320);
  T.UBtoDF = moveTable(false, COORD.UBtoDF, 1320);
  T.S67 = moveTable(false, S67, S67.size);
  T.cornerPerm = cornerPermTable();
  T.edgePermUD = edgePermUDTable();
  // Merge URtoUL x UBtoDF into URtoDF (valid on G1 states, where both
  // coordinates are < 336: the tracked edges all sit in UD positions).
  T.merge = new Int32Array(336 * 336);
  const a = new Cube();
  const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let bad = false;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            bad = true;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      T.merge[x * 336 + y] = bad ? -1 : COORD.URtoDF.get(b);
    }
  }
  const all = Array.from({ length: 18 }, (_, m) => m);
  T.sliceTwist = pruningTable(N_SLICE1 * N_TWIST, all, (i, m) => {
    const slice = i % N_SLICE1;
    const twist = (i / N_SLICE1) | 0;
    return T.twist[twist * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceFlip = pruningTable(N_SLICE1 * N_FLIP, all, (i, m) => {
    const slice = i % N_SLICE1;
    const flip = (i / N_SLICE1) | 0;
    return T.flip[flip * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  // Combined orientation table: distance to solve flip AND twist together.
  T.flipTwist = pruningTable(N_FLIP * N_TWIST, all, (i, m) => {
    const flip = (i / N_TWIST) | 0;
    const twist = i % N_TWIST;
    return T.flip[flip * 18 + m] * N_TWIST + T.twist[twist * 18 + m];
  });
  T.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (T.URFtoDLF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + (parity ^ (m % 3 === 1 ? 0 : 1));
  });
  T.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (T.URtoDF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + (parity ^ (m % 3 === 1 ? 0 : 1));
  });
  // Full-permutation phase-2 tables (G1 moves only).
  T.cornerPermPrun = pruningTable(N_CP, MOVES2, (i, m) => T.cornerPerm[i * 18 + m]);
  T.edgePermUDPrun = pruningTable(N_EPUD, MOVES2, (i, m) => T.edgePermUD[i * 10 + GIDX[m]]);
  T.ready = true;
  return T;
}

// Recover the full UD-edge permutation (Lehmer rank of ep[0..7]) of a G1
// state from its URtoDF coordinate (pieces 0..5) and its S67 coordinate
// (pieces 6,7). On a G1 state the UD edges 0..7 sit exactly in the UD
// positions 0..7.
function edgePermUDFrom(urtodf, s67) {
  const combo = (urtodf / 720) | 0;
  const leh = urtodf % 720;
  const pos56 = comboUnrank(combo, 6, 12, false);
  const pieces56 = lehmerUnrank(leh, 0, 6);
  const order = s67 % 2;
  const c = (s67 / 2) | 0;
  let hi = 1;
  while ((hi * (hi + 1)) / 2 <= c) hi++;
  const lo = c - (hi * (hi - 1)) / 2;
  const epUD = new Array(8);
  for (let j = 0; j < 6; j++) epUD[pos56[j]] = pieces56[j];
  epUD[lo] = order === 0 ? 6 : 7;
  epUD[hi] = order === 0 ? 7 : 6;
  return lehmerRankN(epUD, 8, 0);
}

// ---------------------------------------------------------------- search
// Two-phase search for one cube. Returns {moves, nodes}: the best solution
// found of at most maxLength moves within `nodes` search nodes (moves null
// when none fits). With `first` it stops at the first solution found;
// otherwise it keeps improving until the node budget is spent.
//
// Structure: phase-1 depths ascending; every phase-1 solution reaching G1
// gets a phase-2 search from its lower bound upward while the total stays
// under the best length found. Each phase-2 attempt is capped in nodes
// (PHASE2_CALL_CAP) so one hard G1 state cannot eat the budget that
// should try many G1 states -- the short solutions live at G1 states
// whose phase 2 is easy. Phase-2 moves are ordered by the pruning
// distance they leave, so short completions surface first and tighten
// the bound. Next coordinates are computed once per candidate move and
// reused by the recursive call.
const PHASE2_CALL_CAP = 150000;

export function solve(cube, { maxLength = 22, nodes = Infinity, first = false, debug = false, maxD1 = Infinity } = {}) {
  initTables();
  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);
  const stats = debug ? { phase1Nodes: 0, phase2Calls: 0, phase2Nodes: 0, g1States: 0, maxD1: 0, bestByD1: {} } : null;

  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;
  let callNodes = 0; // nodes spent inside the current phase-2 attempt
  let callCapped = false;

  const dist1 = (flip, twist, slice) => {
    const a = T.sliceFlip[N_SLICE1 * flip + slice];
    const b = T.sliceTwist[N_SLICE1 * twist + slice];
    const c = T.flipTwist[flip * N_TWIST + twist];
    let m = a > b ? a : b;
    return c > m ? c : m;
  };
  const dist2 = (urtodf, urftodlf, frtobr, parity, cpPerm, edPermUD) => {
    const a = T.sliceURtoDFParity[(N_SLICE2 * urtodf + frtobr) * 2 + parity];
    const b = T.sliceURFtoDLFParity[(N_SLICE2 * urftodlf + frtobr) * 2 + parity];
    const c = T.cornerPermPrun[cpPerm];
    const d = T.edgePermUDPrun[edPermUD];
    let m = a > b ? a : b;
    if (c > m) m = c;
    if (d > m) m = d;
    return m;
  };
  // Scratch per depth for phase-2 move ordering (ordered by the pruning
  // distance the move leaves).
  const ordMove = [];
  const ordH = [];
  const ordUrtodf = [];
  const ordUrftodlf = [];
  const ordFrtobr = [];
  const ordCp = [];
  const ordEd = [];
  const ordParity = [];
  for (let d = 0; d < 24; d++) {
    ordMove.push(new Int8Array(10));
    ordH.push(new Int8Array(10));
    ordUrtodf.push(new Int32Array(10));
    ordUrftodlf.push(new Int32Array(10));
    ordFrtobr.push(new Int32Array(10));
    ordCp.push(new Int32Array(10));
    ordEd.push(new Int32Array(10));
    ordParity.push(new Int8Array(10));
  }

  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, cpPerm, edPermUD, last) {
    if (++spent > nodes) {
      stop = true;
      return false;
    }
    if (stats) stats.phase2Nodes++;
    if (++callNodes > PHASE2_CALL_CAP) {
      callCapped = true;
      return false;
    }
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity, cpPerm, edPermUD) === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity, cpPerm, edPermUD) > togo) return false;
    const cand = NEXT2[last];
    const om = ordMove[depth];
    const oh = ordH[depth];
    const ou = ordUrtodf[depth];
    const of = ordUrftodlf[depth];
    const ob = ordFrtobr[depth];
    const oc = ordCp[depth];
    const oe = ordEd[depth];
    const op = ordParity[depth];
    let n = 0;
    for (let k = 0; k < cand.length; k++) {
      const m = cand[k];
      const nu = T.URtoDF[urtodf * 18 + m];
      const nf = T.URFtoDLF[urftodlf * 18 + m];
      const nb = T.FRtoBR[frtobr * 18 + m];
      const nc = T.cornerPerm[cpPerm * 18 + m];
      const ne = T.edgePermUD[edPermUD * 10 + GIDX[m]];
      const np = parity ^ (m % 3 === 1 ? 0 : 1);
      const h = dist2(nu, nf, nb, np, nc, ne);
      let p = n++;
      while (p > 0 && oh[p - 1] > h) {
        om[p] = om[p - 1];
        oh[p] = oh[p - 1];
        ou[p] = ou[p - 1];
        of[p] = of[p - 1];
        ob[p] = ob[p - 1];
        oc[p] = oc[p - 1];
        oe[p] = oe[p - 1];
        op[p] = op[p - 1];
        p--;
      }
      om[p] = m;
      oh[p] = h;
      ou[p] = nu;
      of[p] = nf;
      ob[p] = nb;
      oc[p] = nc;
      oe[p] = ne;
      op[p] = np;
    }
    for (let k = 0; k < n; k++) {
      const m = om[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, ou[k], of[k], ob[k], op[k], oc[k], oe[k], (m / 3) | 0)) return true;
      if (stop || callCapped) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    if (stats) {
      stats.phase2Calls++;
      if (d1 > stats.maxD1) stats.maxD1 = d1;
    }
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    let s67 = S67.get(cube);
    let cpPerm = cornerPermOf(cube);
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = T.URFtoDLF[urftodlf * 18 + m];
      frtobr = T.FRtoBR[frtobr * 18 + m];
      parity ^= m % 3 === 1 ? 0 : 1;
      urtoul = T.URtoUL[urtoul * 18 + m];
      ubtodf = T.UBtoDF[ubtodf * 18 + m];
      s67 = T.S67[s67 * 18 + m];
      cpPerm = T.cornerPerm[cpPerm * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    if (urtodf < 0) return; // inconsistent merge; cannot happen on G1 states
    const edPermUD = edgePermUDFrom(urtodf, s67);
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity, cpPerm, edPermUD);
    callNodes = 0;
    callCapped = false;
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, cpPerm, edPermUD, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (stats) {
          stats.bestByD1[d1] = bestLen;
        }
        if (first) stop = true;
        return;
      }
      if (stop || callCapped) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) {
      stop = true;
      return;
    }
    if (stats) stats.phase1Nodes++;
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, T.flip[flip * 18 + m], T.twist[twist * 18 + m], (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && d1 <= maxD1 && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  const out = { moves: best, nodes: Math.min(spent, nodes) };
  if (stats) {
    stats.bestLen = bestLen;
    out.stats = stats;
  }
  return out;
}

// ---------------------------------------------------------------- 3-axis x 2-sided variants
// A two-phase search is tied to one U/D axis and one direction. Trying the
// 3 axes (U/D; F/B via rotX; R/L via rotZ) and both the cube and its
// inverse gives 6 independent searches; the best of the 6 is typically
// 1-2 moves shorter than any single one (practice set: single-axis 19.7
// avg / 666k -> best-of-6 18.9 avg / 711k). Rotations are facelet
// permutations derived from 3D coordinates and verified: order 4,
// roundtrip on scrambled cubes, move mapping, end-to-end solve+replay.
const _idx = (f, r, c) => f * 9 + r * 3 + c;
function _buildPerm(kind) {
  const p = new Array(54);
  const set = (f0, r0, c0, f1, r1, c1) => { p[_idx(f0, r0, c0)] = _idx(f1, r1, c1); };
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    if (kind === 'x') {
      set(0, r, c, 5, 2 - r, 2 - c); set(5, r, c, 3, 2 - r, 2 - c);
      set(3, r, c, 2, r, c); set(2, r, c, 0, r, c);
      set(1, r, c, 1, c, 2 - r); set(4, r, c, 4, 2 - c, r);
    } else {
      set(0, r, c, 1, c, 2 - r); set(1, r, c, 3, c, 2 - r);
      set(3, r, c, 4, c, 2 - r); set(4, r, c, 0, c, 2 - r);
      set(2, r, c, 2, c, 2 - r); set(5, r, c, 5, 2 - c, r);
    }
  }
  return p;
}
const PERM_X = _buildPerm('x');
const PERM_Z = _buildPerm('z');
const LETTER_X = { U: 'B', R: 'R', F: 'U', D: 'F', L: 'L', B: 'D' };
const LETTER_Z = { U: 'R', R: 'D', F: 'F', D: 'L', L: 'U', B: 'B' };
function _rotateStr(s, p) { const o = new Array(54); for (let i = 0; i < 54; i++) o[p[i]] = s[i]; return o.join(''); }
function _relabelStr(s, m) { return [...s].map((ch) => m[ch]).join(''); }
// kind: '0' = identity, 'x' = F/B axis vertical, 'z' = R/L axis vertical.
function _transform(s, kind) {
  if (kind === 'x') return _relabelStr(_rotateStr(s, PERM_X), LETTER_X);
  if (kind === 'z') return _relabelStr(_rotateStr(s, PERM_Z), LETTER_Z);
  return s;
}
const MAP_X = [6, 7, 8, 3, 4, 5, 9, 10, 11, 15, 16, 17, 12, 13, 14, 0, 1, 2];
const MAP_Z = [12, 13, 14, 0, 1, 2, 6, 7, 8, 3, 4, 5, 9, 10, 11, 15, 16, 17];
function _mapMove(m, kind) { return kind === 'x' ? MAP_X[m] : kind === 'z' ? MAP_Z[m] : m; }
function inverseCube(c) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { cp[c.cp[i]] = i; co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[c.ep[i]] = i; eo[c.ep[i]] = c.eo[i]; }
  return new Cube({ cp, co, ep, eo });
}
const _invMoves = (moves) => moves.slice().reverse().map((m) => ((m / 3) | 0) * 3 + (2 - (m % 3)));
// Solve one variant (axis kind, optionally the inverse cube) and return
// {moves, nodes} with the solution mapped back to the original frame
// (moves null when none fits within the budget).
function solveVariant(cube, kind, inv, opts) {
  const target = Cube.fromFacelets(_transform(cube.toFacelets(), kind));
  const t2 = inv ? inverseCube(target) : target;
  const r = solve(t2, opts);
  if (!r.moves) return { moves: null, nodes: r.nodes };
  let moves = r.moves;
  if (inv) moves = _invMoves(moves);
  return { moves: moves.map((m) => _mapMove(m, kind)), nodes: r.nodes };
}
const VARIANTS = [];
for (const kind of ['0', 'x', 'z']) for (const inv of [false, true]) VARIANTS.push({ kind, inv });

// ---------------------------------------------------------------- driver
// Work budget for the whole set, in search nodes. Table generation is
// one-off (~seconds); the search below is sized to finish well inside the
// 60 s wall on one CPU with margin for a slower grading container.
// Pass 2 gives each cube ~30M nodes split over its 6 variants (~5M each),
// the level the best-of-6 saturates at (20M/variant measured identical).
const PASS1_NODES = 500000;
const TOTAL_IMPROVE_NODES = 450000000;

function main() {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  initTables();
  const ids = readdirSync(I).sort();
  const items = [];
  for (const id of ids) {
    const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
    if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
    items.push({ id, cube, moves: null, len: 99 });
  }
  // Pass 1: a first solution for every instance from every variant, so
  // all 10 are answered even if the improvement budget runs out.
  let spentTotal = 0;
  for (const it of items) {
    for (const v of VARIANTS) {
      let cap = PASS1_NODES;
      let r = solveVariant(it.cube, v.kind, v.inv, { maxLength: 22, nodes: cap, first: true });
      while (r.moves === null && cap < PASS1_NODES * 100) {
        cap *= 10;
        r = solveVariant(it.cube, v.kind, v.inv, { maxLength: 22, nodes: cap, first: true });
      }
      spentTotal += r.nodes;
      if (r.moves !== null && r.moves.length < it.len) {
        it.moves = r.moves;
        it.len = r.moves.length;
      }
    }
  }
  // Pass 2: improve, worst solutions first, sharing the remaining budget
  // across the 6 variants of each cube.
  const order = items.slice().sort((a, b) => b.len - a.len || (a.id < b.id ? -1 : 1));
  let remaining = TOTAL_IMPROVE_NODES;
  for (let i = 0; i < order.length && remaining > 0; i++) {
    const it = order[i];
    const left = order.length - i;
    const cap = Math.min(remaining, Math.floor((remaining / left) * 1.5));
    if (it.len <= 14 || cap <= 0) continue;
    const perVariant = Math.max(1, Math.floor(cap / VARIANTS.length));
    for (const v of VARIANTS) {
      if (remaining <= 0) break;
      const r = solveVariant(it.cube, v.kind, v.inv, { maxLength: it.len - 1, nodes: Math.min(perVariant, remaining), first: false });
      remaining -= r.nodes;
      if (r.moves !== null && r.moves.length < it.len) {
        it.moves = r.moves;
        it.len = r.moves.length;
      }
    }
  }
  // Write every answer, verifying it solves the cube first (a wrong
  // solution and an empty one both score 0; the check guards the format).
  for (const it of items) {
    let text = '\n';
    if (it.moves !== null) {
      const check = new Cube(it.cube);
      check.apply(it.moves);
      if (check.isSolved()) text = it.moves.map(moveName).join(' ') + '\n';
    }
    mkdirSync(join(O, it.id), { recursive: true });
    writeFileSync(join(O, it.id, 'solution.txt'), text);
  }
}

// Test-only exports (inert for the entry): coordinate helpers and tables.
export const __test = { COORD, S67, cornerPermOf, edgePermUDOf, edgePermUDFrom, T };

// Run the driver only when executed as the entry (node /bot/main.ts);
// importing this file (tests) must not run it.
if (process.argv[1] && process.argv[1].endsWith('main.ts')) main();
