import { Capacitor } from '@capacitor/core';
import { Camera as NativeCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Camera, Hand, ImageUp, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { fmtKg } from '../../domain/format';
import { DEFAULT_MARKS, photoCalibration, photoKg, windowFraction } from '../../domain/photoLevel';
import { detectLevel, fractionAt, type DetectFailure, type DetectResult } from '../../domain/windowDetect';
import { useStore } from '../../store/store';
import { Dialog } from '../../ui/Dialog';
import { haptic } from '../../ui/haptics';
import { Button, cx, Segmented } from '../../ui/primitives';

type Mark = 'full' | 'surface' | 'empty';
type Marks = Record<Mark, number>;

const KEY = 'pellet-control:photo-marks';
const MARK_STYLE: Record<Mark, { label: string; line: string; tag: string }> = {
  full: { label: 'Visor arriba', line: 'bg-olive', tag: 'bg-olive text-paper' },
  surface: { label: 'Pellet', line: 'bg-amber', tag: 'bg-amber text-ink' },
  empty: { label: 'Visor abajo', line: 'bg-rust', tag: 'bg-rust text-paper' },
};

function loadMarks(): Marks {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const m = JSON.parse(raw) as Partial<Marks>;
      if (typeof m.full === 'number' && typeof m.empty === 'number') return { full: m.full, empty: m.empty, surface: (m.full + m.empty) / 2 };
    }
  } catch {
    /* sin almacenamiento */
  }
  return { ...DEFAULT_MARKS };
}

function saveMarks(m: Marks) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ full: m.full, empty: m.empty }));
  } catch {
    /* sin almacenamiento */
  }
}

const FAILURE: Record<DetectFailure, string> = {
  'no-window': 'No encuentro el visor en la foto. Hazla de frente, con el visor entero y sin nada delante.',
  cropped: 'El visor sale cortado. Aléjate un poco para que se vea entero, de arriba abajo.',
  'no-surface': 'Veo el visor, pero no distingo dónde empiezan los granos. Prueba con más luz o limpiando el cristal. Si la tolva está por debajo del visor, elige el nivel a mano.',
};

/** Lee los píxeles de la foto (ya girada según el móvil) y busca en ellos el visor y el pellet. */
async function readPhoto(url: string): Promise<DetectResult> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.naturalWidth * k));
  c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('sin canvas');
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return detectLevel(ctx.getImageData(0, 0, c.width, c.height));
}

type Analysis = { state: 'working' } | { state: 'done'; result: DetectResult } | { state: 'error' };

/**
 * Mide el nivel de la tolva con una foto. La app busca el visor, endereza la foto y lee dónde llega el pellet.
 * Marcar a mano queda solo como salida si no lo distingue o si el usuario ve que la línea no coincide.
 * La foto no se guarda: solo el porcentaje.
 */
export function PhotoLevelDialog({
  open,
  onClose,
  onResult,
}: {
  open: boolean;
  onClose: () => void;
  /** percent: nivel de la tolva; fraction: posición en el visor (0–1), sirve para calibrar. */
  onResult: (percent: number, fraction: number) => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Nivel con foto"
      description="Haz una foto con el visor entero. La app la endereza y lee el nivel sola. Si hay poca luz, enciende la linterna."
    >
      {open && <PhotoLevel onClose={onClose} onResult={onResult} />}
    </Dialog>
  );
}

const svgPoints = (ps: { x: number; y: number }[]) => ps.map((p) => `${p.x},${p.y}`).join(' ');

function PhotoLevel({ onClose, onResult }: { onClose: () => void; onResult: (percent: number, fraction: number) => void }) {
  const { data } = useStore();
  const cap = data.settings.hopperCapacityKg;
  const [url, setUrl] = useState<string | null>(null);
  const [marks, setMarks] = useState<Marks>(loadMarks);
  const [active, setActive] = useState<Mark>('surface');
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const [err, setErr] = useState('');
  const [analysis, setAnalysis] = useState<Analysis>({ state: 'working' });
  const [manual, setManual] = useState(false);
  useEffect(() => {
    if (!url) return;
    let live = true;
    setAnalysis({ state: 'working' });
    setManual(false);
    // Un respiro para que se pinte «Nivelando la foto…» antes de calcular.
    const t = setTimeout(() => {
      readPhoto(url).then(
        (result) => {
          if (!live) return;
          setAnalysis({ state: 'done', result });
          if (result.ok) haptic.tap();
        },
        () => live && setAnalysis({ state: 'error' }),
      );
    }, 60);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [url]);
  useEffect(() => () => void (url?.startsWith('blob:') && URL.revokeObjectURL(url)), [url]);

  /** En el móvil abre la cámara o la galería del sistema; en el navegador, el selector de archivos. */
  async function open(source: 'camera' | 'gallery') {
    setErr('');
    if (!Capacitor.isNativePlatform()) return (source === 'camera' ? camRef : galRef).current?.click();
    try {
      const photo = await NativeCamera.getPhoto({
        source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
        resultType: CameraResultType.Uri,
        quality: 70,
        width: 1600,
        correctOrientation: true,
        saveToGallery: false,
      });
      if (photo.webPath) {
        setUrl(photo.webPath);
        setActive('surface');
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!/cancel/i.test(msg)) setErr('No se pudo abrir la cámara. Revisa el permiso de cámara de Pellet Control en los ajustes del móvil.');
    }
  }

  const reading = analysis.state === 'done' && analysis.result.ok ? analysis.result.reading : null;
  /** Por qué no hay lectura. Va debajo de la foto, junto al resultado: arriba queda oculto al desplazar el diálogo. */
  const failure =
    analysis.state === 'error' ? 'No se pudo leer la foto. Prueba con otra.' : analysis.state === 'done' && !analysis.result.ok ? FAILURE[analysis.result.reason] : null;
  // Al corregir solo la línea del pellet se conserva la perspectiva; si se mueven los extremos, mandan las marcas.
  const found = reading && { full: (reading.corners[0].y + reading.corners[1].y) / 2, empty: (reading.corners[2].y + reading.corners[3].y) / 2 };
  const fraction = !manual
    ? (reading?.fraction ?? null)
    : reading && found?.full === marks.full && found.empty === marks.empty
      ? fractionAt(reading, marks.surface)
      : windowFraction(marks.full, marks.surface, marks.empty);
  const cal = photoCalibration(data, fraction);
  const res = fraction != null ? photoKg(fraction, cal, cap) : null;
  const percent = res?.percent ?? null;

  function pick(file: File | undefined) {
    if (!file) return;
    setUrl((old) => {
      if (old?.startsWith('blob:')) URL.revokeObjectURL(old);
      return URL.createObjectURL(file);
    });
    setActive('surface');
  }

  /** Pasa a marcar a mano, partiendo de lo que haya encontrado la app. */
  function correct() {
    if (reading && found) setMarks({ ...found, surface: reading.surface[0].y });
    setActive('surface');
    setManual(true);
  }

  function place(e: PointerEvent<HTMLDivElement>) {
    const r = boxRef.current?.getBoundingClientRect();
    if (!r || r.height === 0) return;
    const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    setMarks((m) => ({ ...m, [active]: y }));
  }

  function save() {
    if (percent == null || fraction == null) return;
    if (manual) saveMarks(marks);
    haptic.success();
    onResult(percent, Math.round(fraction * 1000) / 1000);
    onClose();
  }

  return (
    <div className="flex flex-col gap-4">
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ''))} />
      <input ref={galRef} type="file" accept="image/*" hidden onChange={(e) => (pick(e.target.files?.[0]), (e.target.value = ''))} />

      {!url ? (
        <div className="flex flex-col gap-3">
          <Button variant="primary" icon={<Camera className="size-4" />} onClick={() => void open('camera')}>
            Hacer foto
          </Button>
          <Button icon={<ImageUp className="size-4" />} onClick={() => void open('gallery')}>
            Elegir de la galería
          </Button>
          {err && <p className="text-sm text-rust">{err}</p>}
          <p className="text-[0.8125rem] text-ink-3">La foto no se guarda ni se envía: solo se usa para calcular el porcentaje.</p>
        </div>
      ) : (
        <>
          {manual ? (
            <>
              <Segmented<Mark>
                size="sm"
                label="Marca que mueves"
                value={active}
                onChange={setActive}
                options={[
                  { value: 'surface', label: 'Pellet' },
                  { value: 'full', label: 'Visor ↑' },
                  { value: 'empty', label: 'Visor ↓' },
                ]}
              />
              <p className="text-[0.8125rem] text-ink-2">
                {active === 'surface'
                  ? 'Toca o arrastra hasta donde se ven los granos. La franja gris de encima es polvo pegado al visor: no cuenta.'
                  : active === 'full'
                    ? 'Marca el extremo de arriba del visor. Se recuerda para la próxima vez.'
                    : 'Marca el extremo de abajo del visor (no hace falta que la tolva esté vacía). Se recuerda.'}
              </p>
            </>
          ) : failure ? null : (
            <p role="status" className="flex items-center gap-2 text-[0.8125rem] text-ink-2">
              {analysis.state === 'working' ? (
                <>
                  <LoaderCircle className="size-4 shrink-0 animate-spin text-olive" aria-hidden />
                  Nivelando la foto…
                </>
              ) : reading && Math.abs(reading.tilt) >= 1 ? (
                `Foto enderezada (${Math.round(Math.abs(reading.tilt))}°). La línea marca dónde llega el pellet.`
              ) : (
                'La línea marca dónde llega el pellet.'
              )}
            </p>
          )}

          <div
            ref={boxRef}
            className={cx('relative mx-auto w-fit max-w-full overflow-hidden rounded-2xl bg-ink select-none', manual && 'touch-none')}
            onPointerDown={(e) => {
              if (!manual) return;
              dragging.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              place(e);
            }}
            onPointerMove={(e) => dragging.current && place(e)}
            onPointerUp={() => {
              if (!dragging.current) return;
              dragging.current = false;
              haptic.tap();
            }}
            onPointerCancel={() => (dragging.current = false)}
          >
            <img src={url} alt="Foto de la tolva" className="block max-h-[52vh] max-w-full" draggable={false} />
            {/* Lo que ha encontrado la app: contorno del visor, zona con pellet y nivel */}
            {!manual && reading && (
              <svg className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden>
                <polygon points={svgPoints([reading.surface[0], reading.surface[1], reading.corners[2], reading.corners[3]])} className="fill-amber/30" />
                <polygon points={svgPoints(reading.corners)} fill="none" className="stroke-paper" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                <line
                  x1={reading.surface[0].x - 0.04}
                  x2={reading.surface[1].x + 0.04}
                  y1={reading.surface[0].y}
                  y2={reading.surface[1].y}
                  className="stroke-amber"
                  strokeWidth={4}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            )}
            {/* Zona con pellet */}
            {manual && percent != null && (
              <div
                className="pointer-events-none absolute inset-x-0 bg-amber/20"
                style={{ top: `${marks.surface * 100}%`, height: `${Math.max(0, marks.empty - marks.surface) * 100}%` }}
              />
            )}
            {manual && (Object.keys(MARK_STYLE) as Mark[]).map((k) => (
              <div key={k} className="pointer-events-none absolute inset-x-0" style={{ top: `${marks[k] * 100}%` }}>
                <div className={cx('h-0.5 w-full', MARK_STYLE[k].line, active === k ? 'opacity-100' : 'opacity-70')} />
                <span
                  className={cx(
                    'absolute left-2 -translate-y-1/2 rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold shadow-soft',
                    MARK_STYLE[k].tag,
                    active === k && 'ring-2 ring-paper',
                  )}
                >
                  {MARK_STYLE[k].label}
                </span>
              </div>
            ))}
          </div>

          {!manual && failure && (
            <p role="alert" className="text-sm text-rust">
              {failure}
            </p>
          )}
          <div className="flex items-baseline justify-between gap-3">
            <p className="num text-3xl font-bold tracking-[-0.02em]">{percent != null ? `${percent} %` : '—'}</p>
            <p className="text-sm text-ink-2">
              {percent == null ? (manual ? 'Pon «Visor arriba» por encima de «Visor abajo».' : '') : res?.kg != null ? `≈ ${fmtKg(res.kg)} en la tolva` : ''}
            </p>
          </div>
          {fraction != null && fraction > 0.98 && <p className="text-sm text-ink-2">El visor está lleno: puede haber más pellet por encima del que se ve.</p>}
          <p className={cx('rounded-xl px-3 py-2 text-[0.8125rem]', cal.kgPerWindow != null ? 'bg-olive-soft text-olive-strong' : 'bg-sand-soft text-ink-2')}>
            {cal.kgPerWindow != null
              ? `Calibrado con ${cal.pairs} ${cal.pairs === 1 ? 'recarga' : 'recargas'}: el visor abarca unos ${fmtKg(Math.round(cal.kgPerWindow))}.`
              : 'Sin calibrar: se usan las medidas de una Bioclass DX 18. Para afinar, haz una foto antes y otra después de tu próxima recarga (con los sacos apuntados) y la app aprenderá los kg del visor.'}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" icon={<Camera className="size-4" />} onClick={() => void open('camera')}>
              Otra foto
            </Button>
            {!manual && analysis.state !== 'working' && (
              <Button size="sm" variant="ghost" icon={<Hand className="size-4" />} onClick={correct}>
                {reading ? 'Corregir' : 'Marcar a mano'}
              </Button>
            )}
            <div className="ml-auto flex gap-2">
              <Button variant="ghost" onClick={onClose}>
                Cancelar
              </Button>
              <Button variant="primary" onClick={save} disabled={percent == null}>
                Guardar {percent != null ? `${percent} %` : ''}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
