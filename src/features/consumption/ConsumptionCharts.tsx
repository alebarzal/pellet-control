import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ConsumptionReport } from '../../domain/consumption';
import { fromIso } from '../../domain/dates';
import { fmtDate, fmtDateShort, fmtEur, fmtInt, fmtKg, fmtMonth, fmtNum } from '../../domain/format';
import { cx } from '../../ui/primitives';
import { axisProps, C, ChartTooltip, gridProps, Legend, ProjectedPattern } from '../charts/chartKit';

const H = 'h-[220px] sm:h-[260px]';
const fmtC = (v: number) => `${v.toLocaleString('es-ES', { maximumFractionDigits: 1 })} °C`;
const CURRENT = '#8c9a5c';

/** Mensaje cuando una gráfica no tiene datos. */
export function ChartEmpty({ children }: { children: ReactNode }) {
  return (
    <div className={cx(H, 'grid place-items-center rounded-2xl border border-dashed border-line bg-sand-soft/50 px-6 text-center text-sm text-ink-2 text-pretty')}>
      <p>{children}</p>
    </div>
  );
}

/** Sección plegable para las gráficas secundarias. */
export function Collapsible({ title, subtitle, children, defaultOpen = false }: { title: string; subtitle?: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-3xl bg-surface shadow-soft ring-1 ring-line/70">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 rounded-3xl px-5 py-4 text-left sm:px-6"
      >
        <span className="min-w-0">
          <span className="block text-[1.0625rem] font-bold tracking-[-0.01em]">{title}</span>
          {subtitle && <span className="mt-0.5 block text-sm text-ink-2">{subtitle}</span>}
        </span>
        <ChevronDown className={cx('size-5 shrink-0 text-ink-2 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
      </button>
      {open && <div className="px-5 pb-5 sm:px-6 sm:pb-6">{children}</div>}
    </section>
  );
}

/* ───────────── 1. Barras por mes ───────────── */

export function MonthlyChart({ r }: { r: ConsumptionReport }) {
  const rows = r.charts.months;
  if (!rows.some((m) => m.kg > 0)) return <ChartEmpty>Todavía no hay consumo esta temporada.</ChartEmpty>;
  const hasProj = rows.some((m) => m.projected > 0);
  return (
    <>
      <div className={H}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
            <defs>
              <ProjectedPattern id="proj-month" />
            </defs>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="month" tickFormatter={(m: string) => fmtMonth(m).split(' ')[0]} {...axisProps} />
            <YAxis {...axisProps} width={56} tickFormatter={(v: number) => `${fmtInt(v)} kg`} />
            <Tooltip
              cursor={{ fill: '#f1ecdf' }}
              content={<ChartTooltip labelFormat={(m) => fmtMonth(m, true)} valueFormat={(v) => fmtKg(v)} />}
            />
            <Bar dataKey="kg" name="Consumo" stackId="m" fill={C.forest} maxBarSize={44}>
              {rows.map((m) => (
                <Cell key={m.month} fill={m.current ? CURRENT : C.forest} />
              ))}
            </Bar>
            <Bar dataKey="projected" name="Proyección" stackId="m" fill="url(#proj-month)" radius={[6, 6, 0, 0]} maxBarSize={44} />
            {r.charts.monthlyAvg != null && (
              <ReferenceLine y={r.charts.monthlyAvg} stroke={C.amber} strokeDasharray="5 4" strokeWidth={1.5} ifOverflow="extendDomain" />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3">
        <Legend
          items={[
            { label: 'Meses cerrados', color: C.forest },
            { label: 'Mes en curso', color: CURRENT },
            ...(hasProj ? [{ label: 'Proyección del mes', color: C.projected, dashed: true }] : []),
            ...(r.charts.monthlyAvg != null ? [{ label: `Media mensual · ${fmtKg(r.charts.monthlyAvg)}`, color: C.amber }] : []),
          ]}
        />
      </div>
    </>
  );
}

/* ───────────── 2. Diario con temperatura ───────────── */

export function DailyChart({ rows }: { rows: ConsumptionReport['charts']['days30'] }) {
  if (!rows.some((d) => d.kg != null)) return <ChartEmpty>No hay consumo registrado en estos días.</ChartEmpty>;
  const hasTemp = rows.some((d) => d.temp != null);
  return (
    <>
      <div className={H}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: hasTemp ? -4 : 4, left: -8, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis dataKey="date" tickFormatter={(d: string) => fmtDateShort(d)} minTickGap={24} {...axisProps} />
            <YAxis yAxisId="kg" {...axisProps} width={52} tickFormatter={(v: number) => `${fmtInt(v)} kg`} />
            {hasTemp && <YAxis yAxisId="t" orientation="right" {...axisProps} width={40} tickFormatter={(v: number) => `${fmtInt(v)}°`} />}
            <Tooltip
              cursor={{ fill: '#f1ecdf' }}
              content={<ChartTooltip labelFormat={(d) => fmtDate(d)} valueFormat={(v, k) => (k === 'temp' ? fmtC(v) : fmtKg(v))} />}
            />
            <Bar yAxisId="kg" dataKey="kg" name="Consumo" fill={C.forest} radius={[4, 4, 0, 0]} maxBarSize={22} />
            {hasTemp && <Line yAxisId="t" dataKey="temp" name="Temp. exterior" stroke={C.amber} strokeWidth={2} dot={false} connectNulls />}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3">
        <Legend items={[{ label: 'kg al día', color: C.forest }, ...(hasTemp ? [{ label: 'Temperatura media exterior', color: C.amber }] : [])]} />
      </div>
      {!hasTemp && <p className="mt-2 text-[0.8125rem] text-ink-3">Añade tu localidad en Clima para ver la temperatura exterior.</p>}
    </>
  );
}

/* ───────────── 3. Coste acumulado ───────────── */

export function CostChart({ r }: { r: ConsumptionReport }) {
  const rows = r.charts.cost;
  if (!r.price) return <ChartEmpty>Registra una compra para poder valorar el consumo en euros.</ChartEmpty>;
  if (!rows.some((d) => (d.real ?? 0) > 0)) return <ChartEmpty>Todavía no hay consumo esta temporada.</ChartEmpty>;
  const hasProj = rows.some((d) => d.projected != null && d.real == null);
  return (
    <>
      <div className={H}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
            <CartesianGrid {...gridProps} />
            <XAxis
              dataKey="date"
              tickFormatter={(d: string) => fromIso(d).toLocaleDateString('es-ES', { month: 'short' })}
              ticks={rows.filter((d) => d.date.endsWith('-01')).map((d) => d.date)}
              {...axisProps}
            />
            <YAxis {...axisProps} width={60} tickFormatter={(v: number) => `${fmtInt(v)} €`} />
            <Tooltip content={<ChartTooltip labelFormat={(d) => fmtDate(d)} valueFormat={(v) => fmtEur(v)} />} />
            <Line dataKey="real" name="Coste real" stroke={C.olive} strokeWidth={2.5} dot={false} isAnimationActive={false} />
            <Line dataKey="projected" name="Proyección" stroke={C.olive} strokeWidth={2} strokeDasharray="6 5" dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3">
        <Legend items={[{ label: 'Hasta hoy', color: C.olive }, ...(hasProj ? [{ label: 'Proyección hasta el fin de temporada', color: C.olive, dashed: true }] : [])]} />
      </div>
    </>
  );
}

/* ───────────── 4. Calendario de calor ───────────── */

const SCALE = ['#e3e7cb', '#c3cd95', '#98a75f', '#6b7a36', '#3f4c26'];
const DOW = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

export function Heatmap({ r }: { r: ConsumptionReport }) {
  const days = r.charts.heatmap;
  const max = Math.max(0, ...days.map((d) => d.kg ?? 0));
  if (max <= 0) return <ChartEmpty>Todavía no hay consumo esta temporada.</ChartEmpty>;
  // Columnas = semanas (de lunes a domingo).
  const lead = (fromIso(days[0].date).getDay() + 6) % 7;
  const cells: (typeof days[number] | null)[] = [...Array<null>(lead).fill(null), ...days];
  const weeks: (typeof cells)[] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const level = (kg: number) => Math.min(SCALE.length - 1, Math.floor((kg / max) * SCALE.length));
  return (
    <>
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <div className="flex gap-[3px] pt-4" role="img" aria-label="Consumo diario de la temporada en forma de calendario">
          <div className="mr-1 grid grid-rows-7 gap-[3px] text-[0.625rem] leading-none font-semibold text-ink-3">
            {DOW.map((d) => (
              <span key={d} className="grid h-3.5 place-items-center">
                {d}
              </span>
            ))}
          </div>
          {weeks.map((w, i) => {
            const firstOfMonth = w.find((c) => c && c.date.endsWith('-01'));
            return (
              <div key={i} className="relative grid grid-rows-7 gap-[3px] pt-0">
                {firstOfMonth && (
                  <span className="absolute -top-4 left-0 text-[0.625rem] font-semibold whitespace-nowrap text-ink-3">
                    {fromIso(firstOfMonth.date).toLocaleDateString('es-ES', { month: 'short' })}
                  </span>
                )}
                {w.map((c, j) =>
                  c ? (
                    <span
                      key={c.date}
                      title={`${fmtDate(c.date)}: ${c.kg != null ? fmtKg(c.kg) : c.future ? 'aún no ha llegado' : 'sin datos'}`}
                      className={cx('size-3.5 rounded-[3px]', c.kg == null && (c.future ? 'bg-sand-soft/60' : 'bg-sand'))}
                      style={c.kg != null ? { background: SCALE[level(c.kg)] } : undefined}
                    />
                  ) : (
                    <span key={`e${j}`} className="size-3.5" />
                  ),
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[0.8125rem] text-ink-2">
        <span className="flex items-center gap-1.5">
          Menos
          {SCALE.map((c) => (
            <span key={c} className="size-3 rounded-[3px]" style={{ background: c }} />
          ))}
          Más · hasta {fmtNum(max)} kg/día
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-3 rounded-[3px] bg-sand" /> Sin datos
        </span>
      </div>
    </>
  );
}
