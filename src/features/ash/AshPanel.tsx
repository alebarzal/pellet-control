import { Archive } from 'lucide-react';
import { ASH_WARN_FILL, type AshState } from '../../domain/ash';
import { todayIso, toIso } from '../../domain/dates';
import { fmtDate, fmtInt, fmtNum } from '../../domain/format';
import { useStore } from '../../store/store';
import { haptic } from '../../ui/haptics';
import { Button, cx } from '../../ui/primitives';
import { useToast } from '../../ui/Toast';

const METHOD: Record<NonNullable<AshState['method']>, string> = {
  tolva: 'con el nivel de la tolva y las recargas',
  media: 'con tu consumo medio',
  recargas: 'con el pellet echado en la tolva',
};

const kg1 = (v: number) => `${v.toLocaleString('es-ES', { maximumFractionDigits: 1 })} kg`;
const litres = (v: number) => `${fmtInt(v)} L`;

/** Color según lo lleno que está: como la caldera, que avisa desde el 75 %. */
export function ashTone(fill: number | null) {
  if (fill == null || fill < ASH_WARN_FILL) return { bar: 'bg-olive', text: 'text-ink' };
  if (fill < 1) return { bar: 'bg-amber', text: 'text-amber' };
  return { bar: 'bg-rust', text: 'text-rust' };
}

/** Botón «Lo he vaciado hoy»: apunta el vaciado y deja deshacerlo. */
export function useEmptyAsh() {
  const { addRecord, deleteRecord } = useStore();
  const toast = useToast();
  return () => {
    const rec = addRecord({ kind: 'ash', date: todayIso(), notes: '' });
    haptic.success();
    toast.show({
      title: 'Cenicero vaciado',
      body: 'La ceniza vuelve a contar desde cero. Ponlo también a 0 en la caldera.',
      action: { label: 'Deshacer', onClick: () => void deleteRecord(rec.id) },
    });
  };
}

/** Contenido de la tarjeta «Cenicero» de Inicio. */
export function AshPanel({ ash }: { ash: AshState }) {
  const markEmpty = useEmptyAsh();
  const tone = ashTone(ash.fill);
  const pct = ash.fill != null ? Math.round(ash.fill * 100) : null;
  const emptiedToday = ash.emptied?.date === todayIso();

  if (!ash.emptied)
    return (
      <div>
        <p className="text-[1.0625rem] font-semibold text-ink-3">Sin vaciado registrado</p>
        <p className="mt-1 text-[0.8125rem] text-ink-2 text-pretty">
          Apunta cuándo vacías el cenicero y la app irá contando la ceniza con el pellet que quema la caldera. Se llena con unos {fmtInt(ash.alertKg)} kg de pellet.
        </p>
        <Button size="sm" variant="primary" icon={<Archive className="size-4" />} onClick={markEmpty} className="mt-3">
          Lo he vaciado hoy
        </Button>
      </div>
    );

  return (
    <div>
      {pct != null ? (
        <>
          <p className={cx('num text-[2rem] leading-none font-bold tracking-[-0.03em]', tone.text)}>
            {fmtInt(pct)}
            <span className="ml-1.5 text-base font-semibold tracking-normal text-ink-2">% lleno</span>
          </p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-sand" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, pct)} aria-label="Llenado del cenicero">
            <div className={cx('h-full rounded-full transition-[width] duration-700', tone.bar)} style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
          <p className="num mt-2 text-[0.9375rem] text-ink-2">
            ≈ <span className="font-semibold text-ink">{kg1(ash.ashKg ?? 0)}</span> de ceniza ({litres(ash.ashLitres ?? 0)}) de unos {kg1(ash.capacityAshKg)}
          </p>
          <p className="num mt-0.5 text-[0.9375rem] text-ink-2">
            {fmtInt(ash.burnedKg ?? 0)} de {fmtInt(ash.alertKg)} kg de pellet quemados
          </p>
          {ash.fill != null && ash.fill >= 1 ? (
            <p className="mt-2 text-[0.8125rem] font-semibold text-rust">Toca vaciarlo: la caldera ya habrá dado el aviso E-43.</p>
          ) : ash.fullAt != null ? (
            <p className={cx('mt-2 text-[0.8125rem]', ash.fill != null && ash.fill >= ASH_WARN_FILL ? 'font-semibold text-amber' : 'text-ink-2')}>
              Lleno hacia el {fmtDate(toIso(new Date(ash.fullAt)))}
              {ash.dailyKg != null && <> · a {fmtNum(Math.round(ash.dailyKg * 10) / 10)} kg de pellet al día</>}
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-[0.8125rem] text-ink-2 text-pretty">
          Vaciado el {fmtDate(ash.emptied.date)}. Para contar la ceniza faltan datos de consumo: una lectura de la tolva, recargas con cantidad o unos días de consumo.
        </p>
      )}
      {!emptiedToday && (
        <Button size="sm" icon={<Archive className="size-4" />} onClick={markEmpty} className="mt-3">
          Lo he vaciado hoy
        </Button>
      )}
    </div>
  );
}

/** Pie de la tarjeta: de dónde salen las cifras. */
export function ashFooter(ash: AshState): string | undefined {
  if (!ash.emptied) return `Domusa Bioclass iC DX: avisa a los ${fmtInt(ash.alertKg)} kg de pellet`;
  const parts = [`Vaciado el ${fmtDate(ash.emptied.date)}`];
  if (ash.method) parts.push(`calculado ${METHOD[ash.method]}`);
  parts.push(`${fmtNum(ash.ashPct)} % de cenizas ${ash.ashPctBrand ? `(ficha de ${ash.ashPctBrand})` : '(pellet A1 normal)'}`);
  return parts.join(' · ');
}
