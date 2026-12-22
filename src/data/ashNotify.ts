import { useSyncExternalStore } from 'react';
import { DEFAULT_ASH_NOTIFY_PCT } from '../domain/ash';

/** Notificación del cenicero: si se quiere y a qué porcentaje. Es cosa de cada móvil; no se comparte con el hogar. */
export interface AshNotify {
  on: boolean;
  /** Porcentaje lleno con el que avisar (10–100). */
  percent: number;
}

const KEY = 'pellet-control:ash-notify';
const listeners = new Set<() => void>();

export function parseAshNotify(raw: string | null): AshNotify {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<AshNotify> | null;
    const p = v?.percent;
    return { on: v?.on === true, percent: typeof p === 'number' && p >= 10 && p <= 100 ? p : DEFAULT_ASH_NOTIFY_PCT };
  } catch {
    return { on: false, percent: DEFAULT_ASH_NOTIFY_PCT };
  }
}

function load(): AshNotify {
  try {
    return parseAshNotify(localStorage.getItem(KEY));
  } catch {
    return parseAshNotify(null);
  }
}

let current: AshNotify | undefined;

export function useAshNotify(): AshNotify {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => (current ??= load()),
  );
}

export function setAshNotify(patch: Partial<AshNotify>) {
  current = { ...(current ??= load()), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* sin almacenamiento: vale para esta sesión */
  }
  listeners.forEach((l) => l());
}
