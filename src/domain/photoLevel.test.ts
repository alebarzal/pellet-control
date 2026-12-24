import { describe, expect, it } from 'vitest';
import { photoKg, photoPercent, windowFraction, windowFractionOf, windowKg } from './photoLevel';

describe('nivel por foto', () => {
  it('posición en el visor', () => {
    expect(windowFraction(0.2, 0.5, 0.8)).toBe(0.5);
    expect(photoPercent(0.2, 0.2, 0.8)).toBe(100);
  });

  it('del visor a la tolva entera, con los datos de fábrica del depósito de 240 kg', () => {
    // Con el pellet al 79 % del visor quedan 45 cm libres hasta la tapa: dos tercios de la tolva.
    expect(photoKg(0.7925, 240)).toEqual({ kg: 158, percent: 66 });
    expect(photoKg(0.1, 240)).toEqual({ kg: 88, percent: 37 });
    // Debajo del visor hay pellet y por encima todavía cabe.
    expect(photoKg(0, 240).percent).toBe(33);
    expect(photoKg(1, 240).percent).toBe(75);
    expect(Math.round(windowKg(240))).toBe(101);
    expect(photoKg(0.7925, null)).toEqual({ kg: null, percent: 66 });
  });

  it('del nivel de la tolva a la altura del pellet en el visor', () => {
    for (const f of [0.1, 0.5, 0.8]) expect(Math.abs(windowFractionOf(photoKg(f, 240).percent) - f)).toBeLessThan(0.02);
    expect(windowFractionOf(100)).toBe(1);
    expect(windowFractionOf(10)).toBe(0);
  });
});
