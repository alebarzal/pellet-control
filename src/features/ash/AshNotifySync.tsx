import { useEffect } from 'react';
import { useAshNotify } from '../../data/ashNotify';
import { setAshCheckBackground } from '../../data/background';
import { ashNotifyPlan, ashState } from '../../domain/ash';
import { hopperModel } from '../../domain/hopperModel';
import { useStore } from '../../store/store';

/** Le deja dicho al móvil cuánto pellet falta por quemar para avisar del cenicero con la app cerrada. */
export function AshNotifySync() {
  const { data } = useStore();
  const { on, percent } = useAshNotify();
  useEffect(() => {
    const push = () => {
      const now = Date.now();
      const plan = on ? ashNotifyPlan(ashState(data, now), hopperModel(data, now), percent) : null;
      void setAshCheckBackground(plan).catch(() => {});
    };
    push();
    // Al salir de la app, se vuelve a calcular con lo quemado hasta ese momento.
    const onVis = () => {
      if (document.visibilityState === 'hidden') push();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [data, on, percent]);
  return null;
}
