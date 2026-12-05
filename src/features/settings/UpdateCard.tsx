import { CloudDownload, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { APP_VERSION } from '../../data/changelog';
import { BUILD_SHA, BUILD_TIME, checkUpdate, installUpdate, setAvailableUpdate, simulateUpdate, takeAutoInstall, updaterAvailable, type PublishedBuild } from '../../data/update';
import { openWhatsNew } from './WhatsNew';
import { Button, SectionTitle } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

type Phase = { k: 'idle' } | { k: 'checking' } | { k: 'downloading'; percent: number } | { k: 'done'; text: string };

/** Versión instalada, novedades y (en Android) actualizar con el APK que GitHub compila en cada push. */
export function UpdateCard() {
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>({ k: 'idle' });
  const [found, setFound] = useState<PublishedBuild | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const canUpdate = updaterAvailable();
  // Opciones de prueba ocultas: 7 toques seguidos en la versión.
  const [taps, setTaps] = useState(0);
  const devMode = taps >= 7;
  const tapVersion = () => {
    const n = taps + 1;
    setTaps(n);
    if (n === 7) toast.show({ title: 'Opciones de prueba activadas' });
    else if (n >= 4 && n < 7) toast.show({ title: `Faltan ${7 - n} toques para las opciones de prueba` });
  };

  // Viniendo del aviso de Inicio: se baja hasta aquí y se empieza a actualizar.
  useEffect(() => {
    if (!canUpdate || !takeAutoInstall()) return;
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run() {
    try {
      setPhase({ k: 'checking' });
      const c = await checkUpdate();
      if (c.state === 'current') {
        setFound(null);
        setAvailableUpdate(null);
        setPhase({ k: 'done', text: 'Ya tienes la última versión.' });
        return;
      }
      if (c.state === 'building') {
        setFound(null);
        setPhase({ k: 'done', text: 'Hay un cambio nuevo en GitHub que todavía se está compilando. Vuelve a probar en unos 5 minutos.' });
        return;
      }
      setFound(c.build);
      setPhase({ k: 'downloading', percent: 0 });
      const status = await installUpdate(c.build, (percent) => setPhase({ k: 'downloading', percent }));
      setPhase({
        k: 'done',
        text:
          status === 'permission'
            ? 'Activa «Permitir de esta fuente» en la pantalla que se ha abierto, vuelve aquí y pulsa otra vez.'
            : 'Descargada. Pulsa «Actualizar» en el aviso de Android; tus datos se conservan.',
      });
    } catch (e) {
      setPhase({ k: 'idle' });
      toast.show({ tone: 'error', title: 'No se pudo actualizar', body: e instanceof Error ? e.message : undefined });
    }
  }

  const busy = phase.k === 'checking' || phase.k === 'downloading';
  return (
    <div ref={ref}>
      <SectionTitle>Versión y novedades</SectionTitle>
      <p className="text-sm text-ink-2 select-none" onClick={tapVersion}>
        Versión <span className="font-semibold tabular-nums">{APP_VERSION}</span>
        {BUILD_SHA && <span className="tabular-nums"> · {BUILD_SHA.slice(0, 7)}</span>}
        {BUILD_TIME && ` · ${when(BUILD_TIME)}`}
      </p>
      <Button size="sm" icon={<Sparkles className="size-4" />} onClick={openWhatsNew} className="mt-3">
        Ver novedades
      </Button>
      {devMode && (
        <div className="mt-4 flex flex-col gap-2 rounded-2xl bg-sand-soft px-4 py-3">
          <p className="text-sm font-semibold">Opciones de prueba</p>
          <p className="text-[0.8125rem] text-ink-2">Simula que hay una versión más nueva en GitHub para ver el aviso. No se publica ni se descarga nada.</p>
          <Button size="sm" icon={<CloudDownload className="size-4" />} onClick={simulateUpdate} className="self-start">
            Simular aviso de actualización
          </Button>
        </div>
      )}
      {canUpdate && <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4">
        <Button variant="primary" icon={<CloudDownload className="size-4" />} loading={busy} onClick={() => void run()} className="self-start">
          {phase.k === 'checking' ? 'Buscando…' : phase.k === 'downloading' ? (phase.percent >= 0 ? `Descargando ${phase.percent} %` : 'Descargando…') : 'Actualizar desde GitHub'}
        </Button>
        {phase.k === 'downloading' && (
          <div className="h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, phase.percent)}>
            <div className="h-full origin-left rounded-full bg-olive transition-transform duration-200" style={{ transform: `scaleX(${Math.max(0, phase.percent) / 100})` }} />
          </div>
        )}
        {found && (
          <p className="text-sm text-ink-2">
            Nueva: <span className="font-semibold">{found.title || found.sha.slice(0, 7)}</span>
            {found.at && ` · ${when(found.at)}`}
            {found.sizeMb > 0 && ` · ${found.sizeMb.toLocaleString('es-ES')} MB`}
          </p>
        )}
        {phase.k === 'done' && (
          <p className="text-sm text-ink-2" role="status">
            {phase.text}
          </p>
        )}
        <p className="text-[0.8125rem] text-ink-3">Descarga la versión del último cambio subido a GitHub y abre el instalador de Android. Cada vez que entras en la app se mira sola y, si hay versión nueva, te avisa.</p>
      </div>}
    </div>
  );
}
