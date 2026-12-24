import { describe, expect, it } from 'vitest';
import { detectLevel, fractionAt, type Pixels } from './windowDetect';

/** Foto sintética del visor: chapa gris, junta negra con extremos redondos, granos abajo y polvo liso encima. */
function photo(o: { level: number; tilt?: number; keystone?: number; light?: number; tint?: [number, number, number]; dust?: boolean; window?: boolean; scale?: number; gasket?: boolean; strips?: boolean; pellet?: [number, number, number] }): Pixels {
  const width = 450;
  const height = 800;
  const { level, tilt = 0, keystone = 0, light = 1, tint = [1, 1, 1], dust = false, window = true, scale = 640, gasket = true, strips = false, pellet = [150, 108, 74] } = o;
  const data = new Uint8ClampedArray(width * height * 4);
  const a = (tilt * Math.PI) / 180;
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const grain = Array.from({ length: 64 * 512 }, rnd);
  const W = 0.054 / 0.564;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const dx = (x - width / 2) / scale;
      const dy = (height / 2 - y) / scale;
      // Coordenadas en el visor (alto = 1), con giro y perspectiva.
      let u = dx * Math.cos(a) - dy * Math.sin(a);
      let v = dx * Math.sin(a) + dy * Math.cos(a);
      const z = 1 / (1 - keystone * v);
      u *= z;
      v = v * z + 0.5;
      const r = W / 2;
      const d = Math.hypot(u, v < r ? v - r : v > 1 - r ? v - 1 + r : 0);
      let c = [80, 86, 90];
      // Lateral de la caldera: rendija negra, canto claro y junta de la puerta, de arriba abajo de la foto.
      if (strips) {
        const s = x - y * 0.06;
        if (s < 8) c = [12, 13, 14];
        else if (s < 40) c = [104, 110, 116];
        else if (s < 43) c = [40, 43, 45];
        else if (x + y * 0.06 > 440) c = [150, 146, 138];
        else if (Math.abs(x + y * 0.06 - 405) < 1.5) c = [40, 43, 45];
      }
      if (window && d < r) {
        if (gasket && d > r - 0.0071) c = [32, 34, 36];
        else if ((v - 0.0071) / (1 - 0.0142) < level) {
          const g = 0.65 + 0.6 * grain[(Math.floor((u + 1) * 250) % 64) + 64 * Math.floor(v * 250)];
          c = pellet.map((v) => v * g);
        } else c = dust && v < level + 0.15 ? [150, 148, 144] : [48, 51, 54];
      }
      const i = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) data[i + k] = c[k] * light * tint[k] + (rnd() - 0.5) * 6;
      data[i + 3] = 255;
    }
  return { data, width, height };
}

function level(p: Pixels) {
  const r = detectLevel(p);
  if (!r.ok) throw new Error(r.reason);
  return r.reading;
}

describe('nivel leído de la foto sin marcar nada', () => {
  it('foto recta', () => {
    for (const l of [0.1, 0.45, 0.9]) expect(Math.abs(level(photo({ level: l })).fraction - l)).toBeLessThan(0.015);
  });

  it('endereza la foto torcida y corrige la perspectiva', () => {
    const r = level(photo({ level: 0.6, tilt: 9, keystone: 0.25 }));
    expect(Math.abs(r.fraction - 0.6)).toBeLessThan(0.015);
    expect(Math.abs(r.tilt)).toBeGreaterThan(7);
    // Al corregir a mano se parte del mismo valor.
    expect(fractionAt(r, r.surface[0].y)).toBeCloseTo(r.fraction, 5);
    expect(Math.abs(level(photo({ level: 0.3, tilt: -7, keystone: -0.25 })).fraction - 0.3)).toBeLessThan(0.015);
  });

  it('no cuenta el polvo pegado al cristal, tampoco con luz cálida o escasa', () => {
    expect(Math.abs(level(photo({ level: 0.5, dust: true })).fraction - 0.5)).toBeLessThan(0.015);
    expect(Math.abs(level(photo({ level: 0.5, dust: true, tint: [1.15, 1, 0.75] })).fraction - 0.5)).toBeLessThan(0.015);
    expect(Math.abs(level(photo({ level: 0.7, light: 0.5 })).fraction - 0.7)).toBeLessThan(0.015);
  });

  it('no confunde los bordes de la chapa con el visor, aunque no se vea la junta negra', () => {
    for (const l of [0.09, 0.4, 0.8]) expect(Math.abs(level(photo({ level: l, strips: true, gasket: false })).fraction - l)).toBeLessThan(0.02);
    expect(detectLevel(photo({ level: 0.5, strips: true, window: false }))).toEqual({ ok: false, reason: 'no-window' });
  });

  it('tolva casi llena con granos tan claros como la chapa', () => {
    for (const l of [0.6, 0.8, 0.92])
      expect(Math.abs(level(photo({ level: l, strips: true, gasket: false, pellet: [112, 84, 56] })).fraction - l)).toBeLessThan(0.02);
  });

  it('tolva por encima del visor: lleno', () => {
    expect(level(photo({ level: 1.1 })).fraction).toBeGreaterThan(0.98);
  });

  it('si no lo ve claro, lo dice y no se inventa un nivel', () => {
    expect(detectLevel(photo({ level: 0.5, window: false }))).toEqual({ ok: false, reason: 'no-window' });
    expect(detectLevel(photo({ level: 0 }))).toEqual({ ok: false, reason: 'no-surface' });
    expect(detectLevel(photo({ level: 0.5, scale: 1000 })).ok).toBe(false);
  });
});
