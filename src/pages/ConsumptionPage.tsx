import { Check, CircleDashed, Flame, Gauge, Pencil, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { PageProps } from '../app/App';
import { useRecordActions } from '../features/records/RecordDialogs';
import { ChartCard } from '../features/charts/chartKit';
import { Collapsible, CostChart, DailyChart, Heatmap, MonthlyChart } from '../features/consumption/ConsumptionCharts';
import { consumptionPeriods, consumptionStats, inventoryMethod, statsData } from '../domain/calc';
import { consumptionReport, HDD_BASE_C, loadPeriod, monthName, PERIODS, savePeriod, type ConsumptionReport, type PeriodKey } from '../domain/consumption';
import { fmtDate, fmtDateShort, fmtEur, fmtEurKg, fmtKg, fmtNum } from '../domain/format';
import { useStore } from '../store/store';
import { Badge, Button, Card, EmptyState, PageHeader, Segmented, SectionTitle, cx } from '../ui/primitives';

const days = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`;
const withData = (n: number) => `${days(n)} con datos`;
const kgDay = (v: number) => `${fmtNum(v)} kg/día`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const two = (v: number) => v.toLocaleString('es-ES', { maximumFractionDigits: 2 });

function Metric({ label, value, muted, children, className }: { label: string; value: ReactNode; muted?: boolean; children?: ReactNode; className?: string }) {
  return (
    <Card as="article" className={cx('flex flex-col', className)}>
      <p className="text-sm font-semibold text-ink-2">{label}</p>
      <p className={cx('num mt-2 text-[1.75rem] leading-none font-bold tracking-[-0.03em]', muted && 'text-ink-3')}>{value}</p>
      {children && <div className="mt-2 flex flex-col gap-1 text-[0.8125rem] text-ink-2">{children}</div>}
    </Card>
  );
}

/** Texto del periodo: «Media de diciembre», «Temporada · desde 1 oct 2026»… */
function periodText(r: ConsumptionReport, prefix: 'Media de' | 'Total de') {
  if (r.period.key === 'temporada') return `Temporada · desde ${fmtDate(r.season.start)}`;
  return `${prefix} ${r.period.label}`;
}

function Change({ value }: { value: number }) {
  const up = value > 0;
  const pct = Math.abs(value * 100);
  if (pct < 0.5) return <span className="font-semibold text-ink-2">= igual que los 7 días anteriores</span>;
  // Más consumo en ámbar, menos en verde.
  return (
    <span className={cx('flex items-center gap-1 font-semibold', up ? 'text-amber' : 'text-olive-strong')}>
      {up ? '▲' : '▼'} {fmtNum(pct)} % frente a los 7 días anteriores
    </span>
  );
}

export function ConsumptionPage({ go }: PageProps) {
  const { data } = useStore();
  // Estadísticas desde el último reinicio (el stock y la tolva usan siempre todos los datos)
  const sdata = statsData(data);
  const { openAdd, openEdit } = useRecordActions();
  const [periodKey, setPeriodKey] = useState<PeriodKey>(loadPeriod);
  const r = consumptionReport(sdata, periodKey);
  const stats = consumptionStats(sdata);
  const periods = consumptionPeriods(data).slice().reverse();
  const inv = inventoryMethod(sdata);
  const unknownRefill = data.records.find((x) => x.kind === 'refill' && x.bags == null && x.kg == null);
  const price = r.price?.perKg ?? null;
  const p = r.period;
  const bag = data.settings.bagWeightKg;

  const checks = [
    { ok: !!data.settings.hopperCapacityKg, label: data.settings.hopperCapacityKg ? `Capacidad de tolva: ${fmtKg(data.settings.hopperCapacityKg)}` : 'Capacidad de tolva configurada' },
    { ok: data.records.filter((x) => x.kind === 'level' && !x.approximate).length >= 1, label: 'Lectura de nivel inicial en %' },
    { ok: data.records.filter((x) => x.kind === 'level' && !x.approximate).length >= 2, label: 'Lectura de nivel final en %' },
    { ok: inv.periods.length > 0, label: 'Recargas intermedias con cantidad conocida' },
  ];

  const changePeriod = (v: PeriodKey) => {
    setPeriodKey(v);
    savePeriod(v);
  };

  const mainChart =
    periodKey === 'temporada' ? (
      <ChartCard title="Consumo por mes" subtitle={`Temporada desde el ${fmtDate(r.season.start)}`}>
        <MonthlyChart r={r} />
      </ChartCard>
    ) : (
      <ChartCard title={periodKey === 'mes' ? `Consumo diario de ${monthName(r.month.key)}` : 'Consumo diario de los últimos 30 días'} subtitle="Con la temperatura media exterior">
        <DailyChart rows={periodKey === 'mes' ? r.charts.periodDays : r.charts.days30} />
      </ChartCard>
    );

  return (
    <>
      <PageHeader
        title="Consumo"
        description="Solo cuenta el pellet que la caldera ha quemado de verdad. Nada se deduce de recargas ni de niveles aproximados."
        actions={
          <>
            <Button icon={<Gauge className="size-4" />} onClick={() => openAdd('level')}>
              Lectura de nivel
            </Button>
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => openAdd('consumption')}>
              Registrar consumo
            </Button>
          </>
        }
      />

      <div className="mb-4">
        <Segmented label="Periodo" value={periodKey} onChange={changePeriod} options={PERIODS} />
      </div>

      {/* Tarjetas principales */}
      <section aria-label="Consumo del periodo" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Metric label="Consumo diario" value={p.avg != null ? fmtKg(p.avg) : '—'} muted={p.avg == null}>
          <span>
            {periodText(r, 'Media de')} · {withData(p.covered)}
          </span>
          {periodKey !== 'temporada' && r.season.avg != null && (
            <span className="num">
              {p.avg != null && (
                <>
                  {cap(periodKey === 'mes' ? p.label : 'últimos 30 días')} {kgDay(p.avg)} ·{' '}
                </>
              )}
              temporada <span className="font-semibold text-ink">{kgDay(r.season.avg)}</span>
            </span>
          )}
        </Metric>

        <Metric label="Consumo semanal" value={r.week.last.covered ? fmtKg(r.week.last.kg) : '—'} muted={!r.week.last.covered}>
          <span>Últimos 7 días · {withData(r.week.last.covered)}</span>
          {r.week.change != null && <Change value={r.week.change} />}
          {r.week.bagsPerWeek != null && (
            <span className="num">
              ≈ <span className="font-semibold text-ink">{r.week.bagsPerWeek.toLocaleString('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span> sacos de {bag} kg por
              semana
            </span>
          )}
        </Metric>

        <Metric label={`${cap(monthName(r.month.key))} hasta hoy`} value={r.month.covered ? fmtKg(r.month.kg) : '—'} muted={!r.month.covered}>
          <span className="num">
            {r.month.dayOfMonth} de {r.month.daysInMonth} días · {withData(r.month.covered)}
          </span>
          {r.month.projectionKg != null ? (
            <span className="num">
              Proyección del mes: <span className="font-semibold text-ink">{fmtKg(r.month.projectionKg)}</span>
              {r.month.projectionCost != null && <> · {fmtEur(r.month.projectionCost)}</>}
            </span>
          ) : (
            <span>La proyección del mes sale con el primer día con datos.</span>
          )}
        </Metric>

        <Metric
          label={periodKey === 'temporada' ? 'Esta temporada' : periodKey === 'mes' ? `Total de ${p.label}` : 'Total de los últimos 30 días'}
          value={p.covered ? fmtKg(p.kg) : '—'}
          muted={!p.covered}
        >
          <span>
            {periodKey === 'temporada' ? periodText(r, 'Total de') : `Del ${fmtDateShort(p.from)} al ${fmtDateShort(p.to)}`} · {withData(p.covered)}
          </span>
          {p.covered > 0 && <span className="num">≈ {fmtNum(p.kg / bag)} sacos</span>}
        </Metric>

        <Metric label="Coste diario" value={p.avg != null && price != null ? fmtEur(p.avg * price) : '—'} muted={p.avg == null || price == null} className="sm:col-span-2">
          {price != null ? (
            <>
              <span className="num">
                {periodText(r, 'Total de')}: <span className="font-semibold text-ink">{fmtEur(p.kg * price)}</span>
                {r.month.projectionCost != null && (
                  <>
                    {' '}
                    · proyección de {monthName(r.month.key)}: <span className="font-semibold text-ink">{fmtEur(r.month.projectionCost)}</span>
                  </>
                )}
              </span>
              <span className="num">
                Precio de referencia: {fmtEurKg(price)}/kg ({fmtEur(price * bag)}/saco) ·{' '}
                {r.price!.source === 'temporada' ? 'media ponderada de las compras de esta temporada' : 'aún no hay compras esta temporada: media de todas las compras'}
              </span>
            </>
          ) : (
            <span>Registra una compra para poder calcular el coste.</span>
          )}
        </Metric>
      </section>

      {/* Temporada */}
      <section aria-label="Temporada" className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Metric label="Media mensual de la temporada" value={r.seasonMonthly ? fmtKg(r.seasonMonthly.kg) : '—'} muted={!r.seasonMonthly}>
          <span>{r.seasonMonthly ? `${r.seasonMonthly.months} ${r.seasonMonthly.months === 1 ? 'mes completo' : 'meses completos'}` : 'Sin meses completos aún'}</span>
          {r.seasonMonthly && price != null && <span className="num">≈ {fmtEur(r.seasonMonthly.kg * price)} al mes</span>}
        </Metric>

        <Metric label="Coste de la temporada" value={r.seasonCost ? fmtEur(r.seasonCost.toDate) : '—'} muted={!r.seasonCost}>
          {r.seasonCost ? (
            <>
              <span>Hasta hoy · desde {fmtDate(r.season.start)}</span>
              {r.seasonCost.remainingDays > 0 && (
                <span className="num">
                  Proyección al {fmtDate(r.season.end)}: <span className="font-semibold text-ink">{fmtEur(r.seasonCost.projected)}</span>
                  <span className="block text-ink-3">
                    Quedan {days(r.seasonCost.remainingDays)} a {kgDay(r.seasonCost.rate)} ({r.seasonCost.rateSource === '30d' ? 'media de los últimos 30 días' : 'media de la temporada'})
                  </span>
                </span>
              )}
            </>
          ) : (
            <span>{price == null ? 'Falta una compra para valorar el consumo.' : 'Todavía no hay consumo esta temporada.'}</span>
          )}
        </Metric>

        {r.previous && (
          <Metric label="Frente a la temporada anterior" value={fmtKg(r.season.kg)}>
            <span className="num">
              Esta temporada hasta hoy · la anterior hasta el {fmtDate(r.previous.to)}: <span className="font-semibold text-ink">{fmtKg(r.previous.kg)}</span>
            </span>
            {r.previous.kg > 0 && (
              <span className={cx('num font-semibold', r.season.kg > r.previous.kg ? 'text-amber' : 'text-olive-strong')}>
                {r.season.kg > r.previous.kg ? '▲' : '▼'} {fmtNum(Math.abs((r.season.kg / r.previous.kg - 1) * 100))} %
              </span>
            )}
          </Metric>
        )}

        <Metric label="kg por grado-día" value={r.hdd.period ? two(r.hdd.period.value) : '—'} muted={!r.hdd.period}>
          {r.hdd.period ? (
            <span className="num">
              {periodText(r, 'Media de')} · {withData(r.hdd.period.days)}
              {periodKey !== 'temporada' && r.hdd.season && <> · temporada {two(r.hdd.season.value)}</>}
            </span>
          ) : (
            <span>{r.hdd.hasTemps ? 'Faltan días con consumo y temperatura exterior.' : 'Añade tu localidad en Clima para tener la temperatura exterior.'}</span>
          )}
          <span className="text-ink-3 text-pretty">
            Pellet que se quema por cada grado que la media del día queda por debajo de {HDD_BASE_C} °C. Si baja, la casa gasta menos con el mismo frío.
          </span>
          {!r.hdd.hasTemps && (
            <button type="button" onClick={() => go('clima')} className="self-start font-semibold text-olive-strong hover:underline">
              Ir a Clima
            </button>
          )}
        </Metric>
      </section>

      {/* Gráfica principal del periodo */}
      <div className="mt-4">{mainChart}</div>

      {/* Resto de gráficas */}
      <div className="mt-4 flex flex-col gap-4">
        {periodKey !== 'temporada' && (
          <Collapsible title="Consumo por mes" subtitle="Temporada, con la media mensual y la proyección del mes">
            <MonthlyChart r={r} />
          </Collapsible>
        )}
        {periodKey !== '30d' && (
          <Collapsible title="Últimos 30 días" subtitle="Consumo diario y temperatura exterior">
            <DailyChart rows={r.charts.days30} />
          </Collapsible>
        )}
        <Collapsible title="Coste acumulado de la temporada" subtitle={`Con la proyección hasta el ${fmtDate(r.season.end)}`}>
          <CostChart r={r} />
        </Collapsible>
        <Collapsible title="Calendario de la temporada" subtitle="Cada cuadro es un día; cuanto más oscuro, más pellet">
          <Heatmap r={r} />
        </Collapsible>
      </div>

      {/* Métodos */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex items-start justify-between gap-3">
            <h2 className="flex items-center gap-2 text-[1.0625rem] font-bold tracking-[-0.01em]">
              <Pencil className="size-4 text-olive" aria-hidden /> Método manual
            </h2>
            <Badge tone="olive">Recomendado</Badge>
          </div>
          <p className="mt-2 text-[0.9375rem] text-ink-2">
            Anota kilos o sacos consumidos en un día o en un periodo con «Registrar consumo», arriba. Lo más fiable: contar los sacos que vacías en la tolva cuando el nivel vuelve al
            mismo punto. Un periodo de varios días se reparte a partes iguales entre ellos.
          </p>
        </Card>
        <Card>
          <h2 className="flex items-center gap-2 text-[1.0625rem] font-bold tracking-[-0.01em]">
            <Gauge className="size-4 text-olive" aria-hidden /> Método por inventario
          </h2>
          <p className="mt-2 text-[0.9375rem] text-ink-2">
            Nivel inicial en % → recargas con cantidad → nivel final en %. El consumo sale de la diferencia × capacidad + lo recargado.
          </p>
          <ul className="mt-4 flex flex-col gap-2 text-sm">
            {checks.map((c) => (
              <li key={c.label} className={cx('flex items-center gap-2', c.ok ? 'text-ink' : 'text-ink-2')}>
                {c.ok ? <Check className="size-4 text-olive" aria-hidden /> : <CircleDashed className="size-4 text-ink-3" aria-hidden />}
                {c.label}
              </li>
            ))}
          </ul>
          {inv.blockers.length > 0 && (
            <ul className="mt-3 flex flex-col gap-1 rounded-xl bg-sand-soft px-3 py-2.5 text-[0.8125rem] text-ink-2">
              {inv.blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-4">
        <SectionTitle aside={stats.totalKg > 0 ? <span className="num text-sm text-ink-2">Total {fmtKg(stats.totalKg)}</span> : undefined}>Periodos de consumo</SectionTitle>
        {periods.length ? (
          <ul className="-mx-2 flex flex-col">
            {periods.map((x) => {
              const rec = data.records.find((y) => y.id === x.id);
              const n = Math.max(1, Math.round((new Date(x.end).getTime() - new Date(x.start).getTime()) / 86_400_000) + (x.source === 'manual' ? 1 : 0));
              return (
                <li key={x.id}>
                  <button
                    disabled={!rec}
                    onClick={() => rec && openEdit(rec)}
                    className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left enabled:hover:bg-sand-soft/70"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-soft text-amber">
                      <Flame className="size-[1.125rem]" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{x.start === x.end ? fmtDate(x.start) : `${fmtDate(x.start)} – ${fmtDate(x.end)}`}</span>
                      <span className="line-clamp-2 text-sm text-ink-2">
                        {x.source === 'manual' ? 'Registro manual' : 'Calculado por inventario'}
                        {x.detail && ` · ${x.detail}`}
                      </span>
                    </span>
                    <span className="flex flex-col items-end">
                      <span className="num font-semibold">{fmtKg(x.kg)}</span>
                      <span className="num text-sm text-ink-3">{kgDay(x.kg / n)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            icon={<Flame className="size-5" />}
            title="Todavía no hay consumo confirmado"
            action={
              <Button size="sm" onClick={() => go('configuracion')}>
                Revisar configuración
              </Button>
            }
          >
            {unknownRefill ? `El ${fmtDate(unknownRefill.date)} se introdujeron pellets en la tolva sin anotar la cantidad, así que no se puede saber cuánto se ha quemado. ` : ''}Registra
            cuántos sacos consumes con «Registrar consumo» o haz dos lecturas de nivel en porcentaje con las recargas anotadas.
          </EmptyState>
        )}
      </Card>
    </>
  );
}
