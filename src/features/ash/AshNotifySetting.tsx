import { BellRing } from 'lucide-react';
import { setAshNotify, useAshNotify } from '../../data/ashNotify';
import { backgroundAvailable, requestNotifications, testAshNotification } from '../../data/background';
import { ashAlertKg, lastAshEmpty } from '../../domain/ash';
import { fmtInt } from '../../domain/format';
import { useStore } from '../../store/store';
import { Button, cx, SectionTitle } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';

/** Notificación del móvil cuando el cenicero llega al porcentaje elegido. */
export function AshNotifySetting() {
  const { data } = useStore();
  const { on, percent } = useAshNotify();
  const toast = useToast();

  async function toggle() {
    if (!on && !(await requestNotifications())) {
      toast.show({ tone: 'error', title: 'Sin permiso para notificaciones', body: 'Actívalo en Ajustes de Android → Aplicaciones → Pellet Control → Notificaciones.' });
      return;
    }
    setAshNotify({ on: !on });
  }

  return (
    <div className="flex flex-col gap-3">
      <SectionTitle>Aviso del cenicero</SectionTitle>
      <p className="text-sm text-ink-2">Te avisa una vez, también con la app cerrada, cuando el cenicero llega al porcentaje que elijas. Al apuntar un vaciado vuelve a contar.</p>
      {backgroundAvailable() ? (
        <button
          type="button"
          role="switch"
          aria-checked={on}
          onClick={() => void toggle()}
          className="flex items-center justify-between gap-3 rounded-xl bg-surface px-3.5 py-3 text-left ring-1 ring-line transition-transform duration-150 active:scale-[0.99]"
        >
          <span className="font-semibold">Notificarme en el móvil</span>
          <span className={cx('relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200', on ? 'bg-olive' : 'bg-line')}>
            <span className={cx('absolute top-0.5 left-0.5 size-5 rounded-full bg-surface shadow-soft transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]', on && 'translate-x-5')} />
          </span>
        </button>
      ) : (
        <p className="text-sm text-ink-3">La notificación con la app cerrada está disponible en la app Android.</p>
      )}
      <label className="flex flex-col gap-1.5">
        <span className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-semibold">Avisar al llegar al</span>
          <span className="num text-lg font-bold">{percent} %</span>
        </span>
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={percent}
          onChange={(e) => setAshNotify({ percent: Number(e.target.value) })}
          aria-valuetext={`${percent} %`}
          className="h-8 w-full accent-olive"
        />
        <span className="text-[0.8125rem] text-ink-3">Son unos {fmtInt((ashAlertKg(data) * percent) / 100)} kg de pellet quemados desde el último vaciado.</span>
      </label>
      {!lastAshEmpty(data) && <p className="rounded-xl bg-sand-soft px-3 py-2 text-[0.8125rem] text-ink-2">Para empezar a contar, apunta en Inicio cuándo vaciaste el cenicero por última vez.</p>}
      {on && backgroundAvailable() && (
        <Button size="sm" className="self-start" icon={<BellRing className="size-4" />} onClick={() => void testAshNotification(percent)}>
          Enviar aviso de prueba
        </Button>
      )}
    </div>
  );
}
