import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requirePermission } from '@/lib/auth';

/**
 * GET /api/reports/customers-by-month?month=YYYY-MM — detalle de los clientes que
 * visitaron el salón en el mes, marcados como nuevos o recurrentes. Misma definición
 * que el gráfico del dashboard: "nuevo" = su PRIMERA visita calificada cae en ese mes;
 * "recurrente" = vino en el mes pero su primera visita fue antes. Ver [[customers-report]].
 */
export async function GET(request: Request) {
  const auth = await requirePermission('reports.view');
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { searchParams } = new URL(request.url);
  const month = searchParams.get('month') ?? '';
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return NextResponse.json({ error: 'Mes inválido (use AAAA-MM)' }, { status: 400 });
  }
  const monthStart = `${month}-01`;

  const { rows } = await pool.query(
    `WITH first_visit AS (
       SELECT customer_id, MIN(visit_date) AS first_visit_date
         FROM customer_category_visits GROUP BY customer_id
     ),
     in_month AS (
       SELECT v.customer_id,
              COUNT(DISTINCT v.appointment_id)::int AS visits,
              COALESCE(SUM(v.amount_paid), 0)::float8 AS spent,
              MIN(v.visit_date) AS first_in_month,
              string_agg(DISTINCT u.name, ', ' ORDER BY u.name) AS attendants
         FROM customer_category_visits v
         LEFT JOIN users u ON u.id = v.employee_id
        WHERE v.visit_date >= $1::date AND v.visit_date < ($1::date + interval '1 month')
        GROUP BY v.customer_id
     ),
     -- Visitas desde el inicio del mes elegido hasta hoy (sin tope superior), para ver
     -- cuánto han vuelto desde entonces sin importar el mes filtrado.
     visits_to_date AS (
       SELECT customer_id, COUNT(DISTINCT appointment_id)::int AS visits
         FROM customer_category_visits
        WHERE visit_date >= $1::date
        GROUP BY customer_id
     )
     SELECT c.id, c.name, c.phone,
            CASE WHEN fv.first_visit_date >= $1::date THEN 'NUEVO' ELSE 'RECURRENTE' END AS type,
            to_char(fv.first_visit_date, 'YYYY-MM-DD') AS "firstVisit",
            to_char(im.first_in_month, 'YYYY-MM-DD') AS "firstVisitInMonth",
            im.visits AS "visitsInMonth", im.spent AS "spentInMonth", im.attendants,
            COALESCE(vt.visits, 0) AS "visitsToDate"
       FROM in_month im
       JOIN first_visit fv ON fv.customer_id = im.customer_id
       LEFT JOIN visits_to_date vt ON vt.customer_id = im.customer_id
       JOIN customers c ON c.id = im.customer_id
      ORDER BY (fv.first_visit_date >= $1::date) DESC, c.name`,
    [monthStart]
  );

  return NextResponse.json({
    rows,
    totals: {
      nuevos: rows.filter((r) => r.type === 'NUEVO').length,
      recurrentes: rows.filter((r) => r.type === 'RECURRENTE').length,
    },
  });
}
