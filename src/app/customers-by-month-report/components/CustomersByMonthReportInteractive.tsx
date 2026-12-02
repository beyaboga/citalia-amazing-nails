'use client';

import { useState, useEffect, useCallback } from 'react';
import Icon from '@/components/ui/AppIcon';
import { useSession } from '@/lib/useSession';
import { formatLempiras } from '@/lib/payroll';
import { exportCsv, exportXlsx } from '@/lib/exportTable';
import ReportTable, { type ReportTableColumn } from '@/components/common/ReportTable';

interface Row {
  id: number;
  name: string;
  phone: string | null;
  type: 'NUEVO' | 'RECURRENTE';
  firstVisit: string;
  firstVisitInMonth: string;
  visitsInMonth: number;
  spentInMonth: number;
  attendants: string | null;
  visitsToDate: number;
}

const TYPE_LABELS = { NUEVO: 'Nuevo', RECURRENTE: 'Recurrente' } as const;
const TYPE_CHIPS = {
  NUEVO: 'bg-primary/10 text-primary border-primary/30',
  RECURRENTE: 'bg-success/10 text-success border-success/30',
} as const;

const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const exportButtonClass =
  'h-11 px-5 bg-background border border-border text-foreground rounded-lg font-medium hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 transition-smooth disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2';

const CustomersByMonthReportInteractive = () => {
  const { can, isLoading: sessionLoading } = useSession();
  const canView = can('reports.view');

  const [month, setMonth] = useState(currentMonth());
  const [typeFilter, setTypeFilter] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [totals, setTotals] = useState({ nuevos: 0, recurrentes: 0 });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!month) return;
    setIsLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/reports/customers-by-month?month=${month}`);
      if (!res.ok) throw new Error((await res.json())?.error || 'No se pudo cargar el reporte');
      const data = await res.json();
      setRows(data.rows);
      setTotals(data.totals);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar');
    } finally {
      setIsLoading(false);
    }
  }, [month]);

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

  const visible = typeFilter ? rows.filter((r) => r.type === typeFilter) : rows;

  const columns: ReportTableColumn<Row>[] = [
    { key: 'name', label: 'Cliente', sortable: true },
    { key: 'phone', label: 'Teléfono', render: (r) => r.phone || '—', sortValue: (r) => r.phone ?? '' },
    {
      key: 'type',
      label: 'Tipo',
      sortable: true,
      render: (r) => (
        <span className={`inline-block px-2 py-0.5 rounded-full border text-xs font-medium ${TYPE_CHIPS[r.type]}`}>
          {TYPE_LABELS[r.type]}
        </span>
      ),
    },
    { key: 'attendants', label: 'Atendida por', sortable: true, render: (r) => r.attendants || '—', sortValue: (r) => r.attendants ?? '' },
    { key: 'firstVisit', label: 'Primera visita', nowrap: true, sortable: true },
    { key: 'visitsInMonth', label: 'Visitas en el mes', align: 'right', sortable: true },
    {
      key: 'spentInMonth',
      label: 'Gastado en el mes',
      align: 'right',
      sortable: true,
      render: (r) => formatLempiras(r.spentInMonth),
    },
    { key: 'visitsToDate', label: 'Visitas desde el mes a hoy', align: 'right', sortable: true },
  ];

  const buildExportData = () => ({
    headers: ['Cliente', 'Teléfono', 'Tipo', 'Atendida por', 'Primera visita', 'Visitas en el mes', 'Gastado en el mes', 'Visitas desde el mes a hoy'],
    rows: visible.map((r) => [
      r.name,
      r.phone ?? '',
      TYPE_LABELS[r.type],
      r.attendants ?? '',
      r.firstVisit,
      r.visitsInMonth,
      r.spentInMonth,
      r.visitsToDate,
    ]),
  });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-card rounded-lg p-5 shadow-warm border border-border">
          <p className="caption text-muted-foreground mb-1">Clientes nuevos</p>
          <p className="text-2xl font-heading font-semibold text-primary">{totals.nuevos}</p>
        </div>
        <div className="bg-card rounded-lg p-5 shadow-warm border border-border">
          <p className="caption text-muted-foreground mb-1">Clientes recurrentes</p>
          <p className="text-2xl font-heading font-semibold text-success">{totals.recurrentes}</p>
        </div>
        <div className="bg-card rounded-lg p-5 shadow-warm border border-border">
          <p className="caption text-muted-foreground mb-1">Total de clientes del mes</p>
          <p className="text-2xl font-heading font-semibold text-foreground">{totals.nuevos + totals.recurrentes}</p>
        </div>
      </div>

      <div className="bg-card rounded-lg border border-border p-6 shadow-warm">
        <div className="flex flex-col lg:flex-row lg:items-end gap-4 justify-between">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-md w-full">
            <div>
              <label className="caption text-muted-foreground block mb-1">Mes</label>
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="w-full h-11 px-3 rounded-lg bg-background border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div>
              <label className="caption text-muted-foreground block mb-1">Tipo</label>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="w-full h-11 px-3 rounded-lg bg-background border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="">Todos</option>
                <option value="NUEVO">Nuevos</option>
                <option value="RECURRENTE">Recurrentes</option>
              </select>
            </div>
          </div>
          <div className="flex gap-2 flex-shrink-0">
            <button
              onClick={() => {
                const d = buildExportData();
                exportCsv(`clientes-nuevos-recurrentes_${month}.csv`, d.headers, d.rows);
              }}
              disabled={visible.length === 0}
              className={exportButtonClass}
            >
              <Icon name="ArrowDownTrayIcon" size={18} />
              CSV
            </button>
            <button
              onClick={() => {
                const d = buildExportData();
                exportXlsx(`clientes-nuevos-recurrentes_${month}.xlsx`, d.headers, d.rows);
              }}
              disabled={visible.length === 0}
              className={exportButtonClass}
            >
              <Icon name="ArrowDownTrayIcon" size={18} />
              Excel
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-error/10 border border-error/20 rounded-lg flex items-center gap-2">
          <Icon name="ExclamationCircleIcon" size={20} className="text-error flex-shrink-0" />
          <span className="text-sm text-error font-medium">{error}</span>
        </div>
      )}

      {isLoading ? (
        <div className="bg-card rounded-lg border border-border p-12 flex items-center justify-center text-muted-foreground">
          <Icon name="ArrowPathIcon" size={24} className="animate-spin" />
        </div>
      ) : (
        <ReportTable
          columns={columns}
          rows={visible}
          searchKeys={['name', 'phone', 'attendants']}
          emptyMessage="No hubo clientes con visitas en este mes."
        />
      )}
    </div>
  );
};

export default CustomersByMonthReportInteractive;
