/**
 * Lee el nivel de pellet en una foto del visor de la tolva sin marcar nada a mano.
 *
 * 1. Busca una mancha alargada rodeada de chapa, por brillo y por color (los granos brillan casi como la chapa,
 *    pero no son grises). Si no aparece entera, busca parejas de bordes largos con las proporciones del visor y se
 *    queda con la que está cerrada por arriba y por abajo: los bordes de la puerta siguen de largo, los del visor no.
 * 2. Con el ancho del visor arriba y abajo deshace el giro y la perspectiva de la foto.
 * 3. Recorre el visor ya enderezado y busca dónde empiezan los granos (color madera y textura). La franja
 *    gris de polvo pegada al cristal no cuenta.
 *
 * Si algo no está claro devuelve el motivo: nunca se inventa un nivel.
 */
export interface Pixels {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export type DetectFailure = 'no-window' | 'cropped' | 'no-surface';

export interface WindowReading {
  /** Nivel dentro del visor: 0 = abajo, 1 = arriba. */
  fraction: number;
  /** Esquinas del visor en la foto (0–1): arriba izq., arriba der., abajo der., abajo izq. */
  corners: [Point, Point, Point, Point];
  /** Línea del pellet en la foto (0–1), de izquierda a derecha. */
  surface: [Point, Point];
  /** Giro de la foto que se ha corregido, en grados. */
  tilt: number;
}

export type DetectResult = { ok: true; reading: WindowReading } | { ok: false; reason: DetectFailure };

/** Visor medido en la caldera real (y en caldera.glb): 54 × 564 mm por fuera; el cristal empieza 4 mm más adentro. */
const ASPECT = 0.564 / 0.054;
const GLASS_INSET = 0.004 / 0.564;
/** Alto al que se busca el visor y alto al que se mide. */
const SEARCH_SIZE = 480;
const MEASURE_SIZE = 1400;
const MAX_SLOPE = 0.27; // ≈ 15° de giro
const ROWS = 400;

/** Color real de la chapa que rodea el visor (sRGB, relativo al verde): sirve para corregir el tono de la luz. */
const PANEL_R = 0.93;
const PANEL_B = 1.04;

function shrink(img: Pixels, maxSide: number): Pixels {
  const k = Math.min(1, maxSide / Math.max(img.width, img.height));
  if (k === 1) return img;
  const width = Math.max(1, Math.round(img.width * k));
  const height = Math.max(1, Math.round(img.height * k));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor((y * img.height) / height);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.height) / height));
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor((x * img.width) / width);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.width) / width));
      let r = 0;
      let g = 0;
      let b = 0;
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * img.width + xx) * 4;
          r += img.data[i];
          g += img.data[i + 1];
          b += img.data[i + 2];
        }
      const n = (y1 - y0) * (x1 - x0);
      const o = (y * width + x) * 4;
      data[o] = r / n;
      data[o + 1] = g / n;
      data[o + 2] = b / n;
      data[o + 3] = 255;
    }
  }
  return { data, width, height };
}

function luma({ data, width, height }: Pixels): Float32Array {
  const l = new Float32Array(width * height);
  for (let i = 0; i < l.length; i++) l[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  return l;
}

/** Contraste relativo entre dos zonas (−1 a 1): vale igual con mucha o con poca luz. */
const contrast = (a: number, b: number) => (b - a) / (a + b + 12);

interface Line {
  /** x en la fila central y pendiente dx/dy. */
  x: number;
  slope: number;
  score: number;
}

/** Tramo contiguo con más puntos (Kadane). */
function bestRun(n: number, value: (i: number) => number) {
  let best = 0;
  let from = 0;
  let to = -1;
  let sum = 0;
  let start = 0;
  for (let i = 0; i < n; i++) {
    sum += value(i);
    if (sum <= 0) {
      sum = 0;
      start = i + 1;
    } else if (sum > best) {
      best = sum;
      from = start;
      to = i;
    }
  }
  return { score: best, from, to };
}

/** Penalización por fila: un borde tiene que verse en más de esta parte de su recorrido. */
const EDGE_BIAS = 0.35;

function strongestLines(edge: Float32Array, w: number, h: number, sign: 1 | -1): Line[] {
  const step = 2 / h;
  const found: Line[] = [];
  const mid = h / 2;
  for (let slope = -MAX_SLOPE; slope <= MAX_SLOPE; slope += step) {
    for (let x = 1; x < w - 1; x++) {
      const { score } = bestRun(h, (y) => {
        const xx = Math.round(x + slope * (y - mid));
        return (xx < 0 || xx >= w ? 0 : edge[y * w + xx] * sign) - EDGE_BIAS;
      });
      if (score > h * 0.08) found.push({ x, slope, score });
    }
  }
  found.sort((a, b) => b.score - a.score);
  const kept: Line[] = [];
  for (const l of found) {
    if (kept.length >= 70) break;
    if (!kept.some((k) => Math.abs(k.x - l.x) <= 2 && Math.abs(k.slope - l.slope) < 0.02)) kept.push(l);
  }
  return kept;
}

interface Quad {
  left: { x: number; slope: number };
  right: { x: number; slope: number };
  mid: number;
  top: number;
  bottom: number;
}

const at = (l: { x: number; slope: number }, y: number, mid: number) => l.x + l.slope * (y - mid);

/** Candidatos que se comprueban con detalle. */
const MAX_CANDIDATES = 24;

/**
 * Posibles visores, del más al menos probable. Con `anySign` valen también los bordes que se aclaran hacia dentro:
 * con la tolva llena los granos son más claros que la chapa y puede que la junta negra no se vea.
 */
function findQuads(img: Pixels, anySign: boolean): Quad[] {
  const { width: w, height: h } = img;
  const l = luma(img);
  const edge = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const e = Math.max(-1, Math.min(1, contrast(l[i - 1], l[i + 1]) / 0.16));
      edge[i] = anySign ? Math.abs(e) : e;
    }
  const inward = anySign ? 1 : -1;
  const lefts = strongestLines(edge, w, h, inward);
  const rights = anySign ? lefts : strongestLines(edge, w, h, 1);
  const mid = h / 2;
  const found: (Quad & { score: number })[] = [];
  for (const a of lefts)
    for (const b of rights) {
      const run = bestRun(h, (y) => {
        const xa = Math.round(at(a, y, mid));
        const xb = Math.round(at(b, y, mid));
        if (xb - xa < 4 || xa < 0 || xb >= w) return -1;
        return Math.min(inward * edge[y * w + xa], edge[y * w + xb]) - EDGE_BIAS * 0.6;
      });
      const len = run.to - run.from;
      if (len < h * 0.2) continue;
      const wt = at(b, run.from, mid) - at(a, run.from, mid);
      const wb = at(b, run.to, mid) - at(a, run.to, mid);
      if (wt < 4 || wb < 4 || wt / wb > 1.7 || wb / wt > 1.7) continue;
      const off = Math.log(len / ((wt + wb) / 2) / ASPECT);
      if (Math.abs(off) > 0.42) continue;
      const score = run.score * Math.exp(-((off / 0.25) ** 2) / 2);
      if (score <= h * 0.06) continue;
      // El visor está en medio de la chapa: a los dos lados tiene que haber la misma luz (descarta esquinas y laterales).
      let outL = 0;
      let outR = 0;
      for (let i = 1; i < 12; i++) {
        const y = Math.round(run.from + (len * i) / 12);
        const gap = Math.max(2, ((wt + wb) / 2) * 0.35);
        outL += l[y * w + Math.max(0, Math.round(at(a, y, mid) - gap))];
        outR += l[y * w + Math.min(w - 1, Math.round(at(b, y, mid) + gap))];
      }
      if (Math.abs(contrast(outL / 11, outR / 11)) > 0.2) continue;
      found.push({ left: a, right: b, mid, top: run.from, bottom: run.to, score });
    }
  found.sort((a, b) => b.score - a.score);
  const kept: Quad[] = [];
  const near = (p: Quad, q: Quad, y: number) =>
    Math.abs(at(p.left, y, mid) - at(q.left, y, mid)) < 3 && Math.abs(at(p.right, y, mid) - at(q.right, y, mid)) < 3;
  for (const q of found) {
    if (kept.length >= MAX_CANDIDATES) break;
    if (!kept.some((p) => near(p, q, q.top) && near(p, q, q.bottom))) kept.push(q);
  }
  return kept;
}

/** Manchas alargadas que no son chapa y tienen chapa alrededor: con la tolva vacía, a medias o llena. */
function findBlobs(img: Pixels): Quad[] {
  const { data, width: w, height: h } = img;
  const l = luma(img);
  const tint = new Float32Array(w * h);
  for (let i = 0; i < tint.length; i++) tint[i] = (data[i * 4] - data[i * 4 + 2]) / (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2] + 30);
  // La chapa de referencia es la mediana de alrededor en la misma fila: el visor ocupa menos de la mitad.
  const reach = Math.round(Math.min(w, h) * 0.16);
  const mask = new Uint8Array(w * h);
  const around = (v: Float32Array, x: number, y: number) => {
    const s: number[] = [];
    for (let d = -reach; d <= reach; d += 3) if (x + d >= 0 && x + d < w) s.push(v[y * w + x + d]);
    return s.sort((a, b) => a - b)[s.length >> 1];
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (Math.abs(contrast(around(l, x, y), l[i])) > 0.12 || Math.abs(tint[i] - around(tint, x, y)) > 0.04) mask[i] = 1;
    }
  // Rellena los huecos de un punto entre los granos.
  const solid = Uint8Array.from(mask);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!mask[i] && ((mask[i - 1] && mask[i + 1]) || (mask[i - w] && mask[i + w]))) solid[i] = 1;
    }
  const mid = h / 2;
  const seen = new Uint8Array(w * h);
  const found: (Quad & { area: number })[] = [];
  const stack: number[] = [];
  for (let start = 0; start < seen.length; start++) {
    if (!solid[start] || seen[start]) continue;
    const from = new Int32Array(h).fill(w);
    const to = new Int32Array(h).fill(-1);
    let area = 0;
    let top = h;
    let bottom = 0;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      area++;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      from[y] = Math.min(from[y], x);
      to[y] = Math.max(to[y], x);
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (j >= 0 && j < seen.length && solid[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
    }
    const len = bottom - top + 1;
    if (len < h * 0.15 || Math.abs(Math.log((len * len) / area / ASPECT)) > 0.6) continue;
    const lefts: Point[] = [];
    const rights: Point[] = [];
    for (let y = Math.round(top + len * 0.08); y <= bottom - len * 0.08; y++) {
      lefts.push({ x: from[y], y });
      rights.push({ x: to[y], y });
    }
    const left = fitLine(lefts, mid);
    const right = fitLine(rights, mid);
    if (!left || !right || Math.abs(left.slope) > MAX_SLOPE || Math.abs(right.slope) > MAX_SLOPE) continue;
    const cy = (top + bottom) / 2;
    // Maciza: ocupa casi todo el hueco entre sus dos lados.
    if (area < 0.75 * len * (at(right, cy, mid) - at(left, cy, mid) + 1)) continue;
    found.push({ left, right, mid, top, bottom, area });
  }
  return found.sort((a, b) => b.area - a.area);
}

function sampler(img: Pixels) {
  const { data, width, height } = img;
  return (x: number, y: number, c: number) => {
    const cx = Math.max(0, Math.min(width - 1.001, x));
    const cy = Math.max(0, Math.min(height - 1.001, y));
    const x0 = Math.floor(cx);
    const y0 = Math.floor(cy);
    const fx = cx - x0;
    const fy = cy - y0;
    const i = (y0 * width + x0) * 4 + c;
    const row = width * 4;
    return (data[i] * (1 - fx) + data[i + 4] * fx) * (1 - fy) + (data[i + row] * (1 - fx) + data[i + row + 4] * fx) * fy;
  };
}

/** Recta x = f(y) por mínimos cuadrados, descartando dos veces los puntos que se salen. */
function fitLine(points: Point[], mid: number) {
  let pts = points;
  let line = { x: 0, slope: 0 };
  for (let pass = 0; pass < 3; pass++) {
    const n = pts.length;
    if (n < 12) return null;
    let sy = 0;
    let sx = 0;
    for (const p of pts) {
      sy += p.y - mid;
      sx += p.x;
    }
    let syy = 0;
    let sxy = 0;
    for (const p of pts) {
      syy += (p.y - mid - sy / n) ** 2;
      sxy += (p.y - mid - sy / n) * (p.x - sx / n);
    }
    const slope = sxy / syy;
    line = { slope, x: sx / n - (slope * sy) / n };
    const errs = pts.map((p) => Math.abs(p.x - at(line, p.y, mid)));
    const limit = Math.max(0.6, 2.2 * [...errs].sort((a, b) => a - b)[Math.floor(n / 2)]);
    pts = pts.filter((_, i) => errs[i] <= limit);
  }
  return line;
}

/** Por manchas, por bordes que se oscurecen hacia dentro o por bordes de cualquier signo. */
type SearchMode = 'blob' | 'dark' | 'any';

/** Ajusta los cuatro bordes con más resolución. Null si no está cerrado por los dos extremos: no es el visor. */
function refine(img: Pixels, q: Quad, k: number, mode: SearchMode): Quad | null {
  const px = sampler(img);
  const lum = (x: number, y: number) => 0.299 * px(x, y, 0) + 0.587 * px(x, y, 1) + 0.114 * px(x, y, 2);
  const mid = q.mid * k;
  let left = { x: (q.left.x + 0.5) * k, slope: q.left.slope };
  let right = { x: (q.right.x + 0.5) * k, slope: q.right.slope };
  let top = q.top * k;
  let bottom = q.bottom * k;
  const reach = 2.5 * k;
  const side = (line: { x: number; slope: number }, sign: 1 | -1) => {
    const pts: Point[] = [];
    // Sin los extremos: ahí la junta es redondeada.
    const a = top + (bottom - top) * 0.08;
    const b = bottom - (bottom - top) * 0.08;
    for (let i = 0; i < 160; i++) {
      const y = a + ((b - a) * i) / 159;
      const x = at(line, y, mid);
      let bestV = 0.05;
      let bestX = NaN;
      for (let d = -reach; d <= reach; d += 0.5) {
        const c = contrast(lum(x + d - 1, y), lum(x + d + 1, y));
        const v = mode === 'dark' ? sign * c : Math.abs(c);
        if (v > bestV) {
          bestV = v;
          bestX = x + d;
        }
      }
      if (!Number.isNaN(bestX)) pts.push({ x: bestX, y });
    }
    return fitLine(pts, mid) ?? line;
  };
  /** Lado de una mancha: de fuera adentro, donde deja de verse la chapa. */
  const blobSide = (line: { x: number; slope: number }, out: 1 | -1) => {
    const pts: Point[] = [];
    const a = top + (bottom - top) * 0.08;
    const b = bottom - (bottom - top) * 0.08;
    const patch = (x: number, y: number) => {
      const s = [0, 0, 0];
      for (let j = -6; j <= 6; j++) for (let c = 0; c < 3; c++) s[c] += px(x + line.slope * j, y + j, c);
      const sum = s[0] + s[1] + s[2];
      return { l: (0.299 * s[0] + 0.587 * s[1] + 0.114 * s[2]) / 13, c: (s[0] - s[2]) / (sum + 390) };
    };
    for (let i = 0; i < 160; i++) {
      const y = a + ((b - a) * i) / 159;
      const x = at(line, y, mid);
      const ref = [1.5, 2, 2.5].map((m) => patch(x + out * m * reach, y));
      const l = (ref[0].l + ref[1].l + ref[2].l) / 3;
      const c = (ref[0].c + ref[1].c + ref[2].c) / 3;
      // Tiene que seguir sin ser chapa unos puntos más adentro: un punto suelto es ruido.
      let run = 0;
      for (let d = reach; d >= -reach; d -= 0.5) {
        const p = patch(x + out * d, y);
        run = Math.abs(contrast(l, p.l)) / 0.12 + Math.abs(p.c - c) / 0.04 > 1 ? run + 1 : 0;
        if (run === 5) {
          pts.push({ x: x + out * (d + 2), y });
          break;
        }
      }
    }
    return fitLine(pts, mid) ?? line;
  };
  left = mode === 'blob' ? blobSide(left, -1) : side(left, -1);
  right = mode === 'blob' ? blobSide(right, 1) : side(right, 1);

  const width = (y: number) => at(right, y, mid) - at(left, y, mid);
  const w = width((top + bottom) / 2);
  if (!(w > 3)) return null;
  /**
   * Luz y tono medios a una altura entre dos posiciones (0 = borde izquierdo, 1 = derecho). Promedia unas filas:
   * con poca luz el ruido de una sola fila se confunde con el borde.
   */
  const tone = (y: number, from: number, to: number, rows: number) => {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let j = -rows; j <= rows; j++) {
      const a = at(left, y + j, mid);
      const ww = width(y + j);
      for (let i = 0; i < 9; i++) {
        const x = a + ww * (from + ((to - from) * i) / 8);
        r += px(x, y + j, 0);
        g += px(x, y + j, 1);
        b += px(x, y + j, 2);
      }
    }
    const n = 9 * (2 * rows + 1);
    return { l: (0.299 * r + 0.587 * g + 0.114 * b) / n, c: (r - b) / (r + g + b + 30 * n) };
  };
  /** En esa fila, entre los dos bordes se ve la misma chapa que a los lados. */
  const isPanel = (y: number) => {
    const m = tone(y, 0.34, 0.66, 2);
    const p = tone(y, -0.5, -0.25, 6);
    const s = tone(y, 1.25, 1.5, 6);
    return Math.abs(contrast((p.l + s.l) / 2, m.l)) < 0.09 && Math.abs(m.c - (p.c + s.c) / 2) < 0.05;
  };
  /** Cuánto se marca un borde lateral en un tramo (0 = nada). Se promedia a lo largo para que el ruido no cuente. */
  const edgeAlong = (line: { x: number; slope: number }, from: number, to: number) => {
    const n = 14;
    let best = 0;
    for (let d = -3; d <= 3; d++) {
      let s = 0;
      for (let i = 0; i < n; i++) {
        const y = from + ((to - from) * i) / (n - 1);
        const x = at(line, y, mid) + d;
        s += contrast(lum(x - 2, y), lum(x + 2, y)) / n;
      }
      best = Math.max(best, Math.abs(s));
    }
    return best;
  };
  /** Extremo del visor: lo último que no es chapa, con chapa lisa detrás y sin que sigan los bordes laterales. */
  const end = (y0: number, out: 1 | -1) => {
    const limit = out > 0 ? img.height - 1 : 0;
    for (let d = 1.2 * w; d >= -0.8 * w; d -= 0.5) {
      const y = y0 + out * d;
      const room = Math.min(0.5 * w, out * (limit - y));
      if (room < 0.12 * w || isPanel(y)) continue;
      let clean = true;
      for (let s = Math.max(2, 0.04 * w); clean && s <= room; s += 1) clean = isPanel(y + out * s);
      if (!clean) continue;
      const a = y + out * 0.08 * w;
      const b = y + out * room;
      if (Math.max(edgeAlong(left, a, b), edgeAlong(right, a, b)) > 0.09) continue;
      return y;
    }
    return null;
  };
  const t = end(top, -1);
  const b = end(bottom, 1);
  if (t == null || b == null) return null;
  return { left, right, mid, top: t, bottom: b };
}

/** El visor toca el borde de la foto: dos lados claros que se salen por arriba o por abajo. */
const isCropped = (q: Quad, h: number) => q.top <= h * 0.01 || q.bottom >= h * 0.985;

/** Color y textura de cada fila del visor enderezado, de abajo (0) a arriba. */
function rowFeatures(img: Pixels, q: Quad, along: (v: number) => number) {
  const px = sampler(img);
  // Tono de la luz, medido en la chapa de los lados.
  const panel: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i <= 60; i++) {
    const y = along(0.05 + (0.9 * i) / 60);
    const a = at(q.left, y, q.mid);
    const b = at(q.right, y, q.mid);
    const w = b - a;
    for (const x of [a - w * 0.55, a - w * 0.35, b + w * 0.35, b + w * 0.55]) {
      if (x < 0 || x > img.width - 1) continue;
      for (let c = 0; c < 3; c++) panel[c].push(px(x, y, c));
    }
  }
  const median = (v: number[]) => (v.length ? v.sort((m, n) => m - n)[v.length >> 1] : 1);
  const [pr, pg, pb] = panel.map(median);
  const gain = (v: number) => Math.max(0.6, Math.min(1.7, v));
  const gr = gain((PANEL_R * pg) / Math.max(1, pr));
  const gb = gain((PANEL_B * pg) / Math.max(1, pb));

  const COLS = 25;
  const wood = new Float32Array(ROWS);
  const texture = new Float32Array(ROWS);
  const light = new Float32Array(ROWS);
  let prev: Float32Array | null = null;
  for (let r = 0; r < ROWS; r++) {
    const y = along(GLASS_INSET * 2 + ((1 - GLASS_INSET * 4) * (r + 0.5)) / ROWS);
    const a = at(q.left, y, q.mid);
    const b = at(q.right, y, q.mid);
    const lum = new Float32Array(COLS);
    let chroma = 0;
    let mean = 0;
    for (let c = 0; c < COLS; c++) {
      const x = a + (b - a) * (0.24 + (0.52 * c) / (COLS - 1));
      const R = px(x, y, 0) * gr;
      const G = px(x, y, 1);
      const B = px(x, y, 2) * gb;
      lum[c] = (R + G + B) / 3;
      mean += lum[c] / COLS;
      chroma += (R - B) / (R + G + B + 30) / COLS;
    }
    let diff = 0;
    for (let c = 1; c < COLS; c++) diff += Math.abs(lum[c] - lum[c - 1]) + (prev ? Math.abs(lum[c] - prev[c]) : 0);
    wood[r] = chroma;
    light[r] = mean;
    texture[r] = diff / (2 * (COLS - 1)) / (mean + 15);
    prev = lum;
  }
  return { wood, texture, light };
}

/** Los granos tienen al menos este tono madera; el polvo, la chapa y el hueco vacío quedan por debajo. */
const WOOD = 0.07;
/** Textura mínima de los granos: el polvo pegado al cristal es liso. */
const GRAIN = 0.022;

/**
 * Si la foto se hace desde arriba, sobre el borde del pellet se ve también su superficie hacia el fondo de la
 * tolva: mismo color, pero de golpe más oscura. El nivel es el borde pegado al cristal, no el fondo.
 */
function frontEdge(light: Float32Array, cut: number): number {
  const span = Math.max(5, Math.round(light.length * 0.02));
  const mean = (a: number, b: number) => {
    let s = 0;
    for (let i = a; i < b; i++) s += light[i];
    return s / Math.max(1, b - a);
  };
  let best = 1.22;
  let edge = cut;
  for (let k = 3; k <= cut - 4; k++) {
    const above = mean(k, Math.min(cut, k + span)) + 2;
    const jump = (mean(Math.max(0, k - span), k) + 2) / above;
    // Todo lo de encima sigue oscuro: una mancha o una sombra suelta no es el borde.
    if (jump > best && (mean(0, k) + 2) / (mean(k, cut) + 2) > 1.2) {
      best = jump;
      edge = k;
    }
  }
  return edge;
}

/** Fracción del visor con pellet, o null si no se distingue. */
function findSurface(wood: Float32Array, texture: Float32Array, light: Float32Array): number | null {
  const n = wood.length;
  const f = Float32Array.from(wood, (w, i) => w / 0.08 + Math.min(0.25, texture[i]) / 0.12);
  const acc = (v: Float32Array) => {
    const s = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) s[i + 1] = s[i] + v[i];
    return (a: number, b: number) => (s[b] - s[a]) / Math.max(1, b - a);
  };
  const meanF = acc(f);
  const meanW = acc(wood);
  // Corte que mejor separa «granos abajo» de «sin granos arriba».
  let best = 0;
  let cut = -1;
  for (let k = 4; k <= n - 4; k++) {
    const d = meanF(0, k) - meanF(k, n);
    const s = d > 0 ? ((k * (n - k)) / n) * d * d : 0;
    if (s > best) {
      best = s;
      cut = k;
    }
  }
  const near = Math.round(n * 0.08);
  const meanT = acc(texture);
  /** Justo debajo de k se ven granos: tono madera y textura (una capa lisa de polvo no la tiene). */
  const grains = (k: number) => meanW(Math.max(0, k - near), k) > WOOD * 0.8 && meanT(Math.max(0, k - near), k) > GRAIN;
  if (cut > 0) {
    const above = meanW(cut, Math.min(n, cut + near));
    const below = meanW(Math.max(0, cut - near), cut);
    const jump = meanF(Math.max(0, cut - near), cut) - meanF(cut, Math.min(n, cut + near));
    const edge = frontEdge(light, cut);
    const clear = above < below * 0.65 && jump > 0.6;
    if ((clear || edge < cut) && grains(edge)) return edge / n;
  }
  // Sin corte claro: o está lleno de granos, o no se distinguen (una tolva «vacía» no se da por buena sin verla).
  let woody = 0;
  for (const w of wood) if (w > WOOD) woody++;
  if (woody > n * 0.93 && meanT(0, n) > GRAIN) {
    const edge = frontEdge(light, n);
    return grains(edge) ? edge / n : null;
  }
  return null;
}

/** Nivel que corresponde a una altura de la foto (0 = arriba, 1 = abajo), con la perspectiva ya corregida. */
export function fractionAt({ corners: [tl, tr, br, bl] }: Pick<WindowReading, 'corners'>, y: number): number {
  const top = (tl.y + tr.y) / 2;
  const bottom = (bl.y + br.y) / 2;
  const wt = tr.x - tl.x;
  const wb = br.x - bl.x;
  const u = (bottom - y) / (bottom - top);
  const v = (u * wt) / ((1 - u) * wb + u * wt);
  return Math.max(0, Math.min(1, (v - GLASS_INSET) / (1 - 2 * GLASS_INSET)));
}

/** De los candidatos, el primero que de verdad es un visor (proporciones y extremos cerrados). */
function findWindow(small: Pixels, big: Pixels): Quad | DetectFailure {
  let cropped = false;
  for (const mode of ['blob', 'dark', 'any'] as const) {
    const quads = mode === 'blob' ? findBlobs(small) : findQuads(small, mode === 'any');
    // Una mancha puede salir incompleta con muy poca luz: solo vale si tiene de verdad las proporciones del visor.
    const tolerance = mode === 'blob' ? 0.15 : 0.42;
    for (const c of quads) {
      const q = refine(big, c, big.height / small.height, mode);
      if (!q) continue;
      const wt = at(q.right, q.top, q.mid) - at(q.left, q.top, q.mid);
      const wb = at(q.right, q.bottom, q.mid) - at(q.left, q.bottom, q.mid);
      if (wt > 3 && wb > 3 && Math.abs(Math.log((q.bottom - q.top) / ((wt + wb) / 2) / ASPECT)) <= tolerance) return q;
    }
    if (mode === 'dark') cropped = quads.length > 0 && isCropped(quads[0], small.height);
  }
  return cropped ? 'cropped' : 'no-window';
}

export function detectLevel(photo: Pixels): DetectResult {
  const small = shrink(photo, SEARCH_SIZE);
  const big = shrink(photo, MEASURE_SIZE);
  const q = findWindow(small, big);
  if (typeof q === 'string') return { ok: false, reason: q };
  const { width: W, height: H } = big;
  const wt = at(q.right, q.top, q.mid) - at(q.left, q.top, q.mid);
  const wb = at(q.right, q.bottom, q.mid) - at(q.left, q.bottom, q.mid);

  // Altura real v (0 = abajo) → fila de la foto. El extremo que se ve más estrecho está más lejos.
  const along = (v: number) => q.bottom - (q.bottom - q.top) * ((v * wb) / (v * wb + (1 - v) * wt));
  const { wood, texture, light } = rowFeatures(big, q, along);
  const fraction = findSurface(wood, texture, light);
  if (fraction == null) return { ok: false, reason: 'no-surface' };

  const point = (l: { x: number; slope: number }, y: number): Point => ({ x: at(l, y, q.mid) / W, y: y / H });
  const ys = along(GLASS_INSET + (1 - 2 * GLASS_INSET) * fraction);
  return {
    ok: true,
    reading: {
      fraction,
      corners: [point(q.left, q.top), point(q.right, q.top), point(q.right, q.bottom), point(q.left, q.bottom)],
      surface: [point(q.left, ys), point(q.right, ys)],
      tilt: (Math.atan((q.left.slope + q.right.slope) / 2) * 180) / Math.PI,
    },
  };
}
