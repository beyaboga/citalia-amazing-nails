'use client';

import { useState, useEffect, useCallback } from 'react';
import Icon from '@/components/ui/AppIcon';
import { useSession } from '@/lib/useSession';
import { formatLempiras } from '@/lib/payroll';
import { exportCsv, exportXlsx } from '@/lib/exportTable';
import ReportTable, { type ReportTableColumn } from '@/components/common/ReportTable';

interface Cohort {
  month: string;
  nuevas: number;
  ticketPrimera: number;
  volvieron: number;
  pctVolvio: number;
  diasHastaSegunda: number | null;
  visitasProm: number;
  gastoProm: number;
}

interface NotReturnedRow {
  id: number;
  name: string;
  phone: string | null;
  firstVisit: string;
  daysSince: number;
  firstTicket: number;
  services: string | null;
  attendants: string | null;
}

interface TechnicianRow {
  attendants: string;
  nuevas: number;
  ticketPrimera: number;
  volvieron: number;
  pctVolvio: number;
  gastoProm: number;
}

interface RetentionData {
  days: number;
  cohorts: Cohort[];
  byTechnician: TechnicianRow[];
  notReturned: NotReturnedRow[];
  summary: { count: number; avgFirstTicket: number };
}

const MONTH_NAMES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const monthLabel = (ym: string) => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

const exportButtonClass =
  'h-11 px-5 bg-background border border-border text-foreground rounded-lg font-medium hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 transition-smooth disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2';

const thClass = 'px-4 py-3 text-right caption font-semibold text-muted-foreground uppercase tracking-wider';

const RetentionReportInteractive = () => {
  const { can, isLoading: sessionLoading } = useSession();
  const canView = can('reports.view');

  const [days, setDays] = useState('60');
  const [data, setData] = useState<RetentionData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/reports/retention?days=${days}`);
      if (!res.ok) throw new Error((await res.json())?.error || 'No se pudo cargar el reporte');
      setData(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar');
    } finally {
      setIsLoading(false);
    }
  }, [days]);

  useEffect(() => {
    if (canView) load();
  }, [canView, load]);

  if (!sessionLoading && !canView) {
    return (
      <div className="bg-card rounded-lg border border-border p-12 text-center">
        <Icon name="LockClosedIcon" size={48} className="text-muted-foreground mx-auto mb-4" />
        <h3 className="font-heading text-lg font-semibold text-foreground mb-2">Sin acceso</h3>
        <p className="caption text-muted-foreground">No tiene permiso para ver reportes.</p>
      </div>
    );
  }

  const columns: ReportTableColumn<NotReturnedRow>[] = [
    { key: 'name', label: 'Clienta', sortable: true },
    { key: 'phone', label: 'Teléfono', render: (r) => r.phone || 'Sin teléfono', sortValue: (r) => r.phone ?? '' },
    { key: 'firstVisit', label: 'Única visita', nowrap: true, sortable: true },
    { key: 'daysSince', label: 'Días sin volver', align: 'right', sortable: true },
    { key: 'services', label: 'Servicio', render: (r) => r.services || '—', sortValue: (r) => r.services ?? '' },
    { key: 'attendants', label: 'Atendida por', sortable: true, render: (r) => r.attendants || '—', sortValue: (r) => r.attendants ?? '' },
    { key: 'firstTicket', label: 'Gastó', align: 'right', sortable: true, render: (r) => formatLempiras(r.firstTicket) },
  ];

  const notReturned = data?.notReturned ?? [];

  const buildExportData = () => ({
    headers: ['Clienta', 'Teléfono', 'Única visita', 'Días sin volver', 'Servicio', 'Atendida por', 'Gastó'],
    rows: notReturned.map((r) => [
      r.name, r.phone ?? '', r.firstVisit, r.daysSince, r.services ?? '', r.attendants ?? '', r.firstTicket,
    ]),
  });

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-4 bg-error/10 border border-error/20 rounded-lg flex items-center gap-2">
          <Icon name="ExclamationCircleIcon" size={20} className="text-error flex-shrink-0" />
          <span className="text-sm text-error font-medium">{error}</span>
        </div>
      )}

      {/* Cuadro de retención por cohorte */}
      <div className="bg-card rounded-lg border border-border shadow-warm overflow-hidden">
        <div className="p-6 pb-4">
          <h3 className="text-xl font-heading font-semibold text-foreground mb-1">Retención por mes de llegada</h3>
          <p className="caption text-muted-foreground">
            Clientas cuya primera visita fue ese mes, últimos 6 meses. Las cohortes de los últimos dos meses
            todavía no han tenido tiempo de volver (la segunda visita suele tardar de 3 a 4 semanas), así que su
            porcentaje irá subiendo.
          </p>
        </div>
        {isLoading && !data ? (
          <div className="p-12 flex items-center justify-center text-muted-foreground">
            <Icon name="ArrowPathIcon" size={24} className="animate-spin" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-4 py-3 text-left caption font-semibold text-muted-foreground uppercase tracking-wider">Llegaron en</th>
                  <th className={thClass}>Nuevas</th>
                  <th className={thClass}>Ticket 1ª visita</th>
                  <th className={thClass}>Volvieron</th>
                  <th className={thClass}>% volvió</th>
                  <th className={thClass}>Días hasta 2ª visita</th>
                  <th className={thClass}>Visitas prom.</th>
                  <th className={thClass}>Gasto prom.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(data?.cohorts ?? []).map((c) => (
                  <tr key={c.month} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-medium text-foreground">{monthLabel(c.month)}</td>
                    <td className="px-4 py-3 text-right text-foreground">{c.nuevas}</td>
                    <td className="px-4 py-3 text-right text-foreground">{formatLempiras(c.ticketPrimera)}</td>
                    <td className="px-4 py-3 text-right text-foreground">{c.volvieron}</td>
                    <td className="px-4 py-3 text-right font-semibold text-foreground">{c.pctVolvio}%</td>
                    <td className="px-4 py-3 text-right text-foreground">{c.diasHastaSegunda ?? '—'}</td>
                    <td className="px-4 py-3 text-right text-foreground">{c.visitasProm}</td>
                    <td className="px-4 py-3 text-right text-foreground">{formatLempiras(c.gastoProm)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Retención según la técnica que atendió la primera visita */}
      <div className="bg-card rounded-lg border border-border shadow-warm overflow-hidden">
        <div className="p-6 pb-4">
          <h3 className="text-xl font-heading font-semibold text-foreground mb-1">Retención según quién la atendió la primera vez</h3>
          <p className="caption text-muted-foreground">
            Solo clientas nuevas cuya primera visita fue hace más de 60 días (últimos 6 meses), para comparar de
            forma justa. Con pocas clientas por técnica, las diferencias pueden ser casualidad.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="px-4 py-3 text-left caption font-semibold text-muted-foreground uppercase tracking-wider">Atendida por</th>
                <th className={thClass}>Nuevas</th>
                <th className={thClass}>Ticket 1ª visita</th>
                <th className={thClass}>Volvieron</th>
                <th className={thClass}>% volvió</th>
                <th className={thClass}>Gasto prom.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(data?.byTechnician ?? []).map((t) => (
                <tr key={t.attendants} className="hover:bg-muted/20">
                  <td className="px-4 py-3 font-medium text-foreground">{t.attendants}</td>
                  <td className="px-4 py-3 text-right text-foreground">{t.nuevas}</td>
                  <td className="px-4 py-3 text-right text-foreground">{formatLempiras(t.ticketPrimera)}</td>
                  <td className="px-4 py-3 text-right text-foreground">{t.volvieron}</td>
                  <td className="px-4 py-3 text-right font-semibold text-foreground">{t.pctVolvio}%</td>
                  <td className="px-4 py-3 text-right text-foreground">{formatLempiras(t.gastoProm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Lista de clientas que no volvieron */}
      <div className="bg-card rounded-lg border border-border p-6 shadow-warm">
        <div className="flex flex-col lg:flex-row lg:items-end gap-4 justify-between">
          <div>
            <h3 className="text-xl font-heading font-semibold text-foreground mb-1">Clientas nuevas que no volvieron</h3>
            <p className="caption text-muted-foreground max-w-2xl">
              Vinieron una sola vez en los últimos 6 meses, hace más del tiempo elegido, y no tienen una cita
              agendada. Es la lista para contactarlas.
            </p>
          </div>
          <div className="flex gap-2 flex-shrink-0 items-end">
            <div>
              <label className="caption text-muted-foreground block mb-1">Sin volver hace más de</label>
              <select
                value={days}
                onChange={(e) => setDays(e.target.value)}
                className="h-11 px-3 rounded-lg bg-background border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="30">30 días</option>
                <option value="45">45 días</option>
                <option value="60">60 días</option>
                <option value="90">90 días</option>
              </select>
            </div>
            <button
              onClick={() => {
                const d = buildExportData();
                exportCsv(`clientas-no-volvieron_${days}d.csv`, d.headers, d.rows);
              }}
              disabled={notReturned.length === 0}
              className={exportButtonClass}
            >
              <Icon name="ArrowDownTrayIcon" size={18} />
              CSV
            </button>
            <button
              onClick={() => {
                const d = buildExportData();
                exportXlsx(`clientas-no-volvieron_${days}d.xlsx`, d.headers, d.rows);
              }}
              disabled={notReturned.length === 0}
              className={exportButtonClass}
            >
              <Icon name="ArrowDownTrayIcon" size={18} />
              Excel
            </button>
          </div>
        </div>

        {data && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 max-w-xl">
            <div className="bg-background rounded-lg p-4 border border-border">
              <p className="caption text-muted-foreground mb-1">Clientas que no volvieron</p>
              <p className="text-2xl font-heading font-semibold text-foreground">{data.summary.count}</p>
            </div>
            <div className="bg-background rounded-lg p-4 border border-border">
              <p className="caption text-muted-foreground mb-1">Gasto promedio de su visita</p>
              <p className="text-2xl font-heading font-semibold text-foreground">{formatLempiras(data.summary.avgFirstTicket)}</p>
            </div>
          </div>
        )}
      </div>

      {isLoading && data ? (
        <div className="bg-card rounded-lg border border-border p-12 flex items-center justify-center text-muted-foreground">
          <Icon name="ArrowPathIcon" size={24} className="animate-spin" />
        </div>
      ) : (
        <ReportTable
          columns={columns}
          rows={notReturned}
          searchKeys={['name', 'phone', 'services', 'attendants']}
          emptyMessage="Todas las clientas nuevas de este período ya volvieron o tienen cita agendada."
        />
      )}
    </div>
  );
};

export default RetentionReportInteractive;
