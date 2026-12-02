import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requirePermission } from '@/lib/auth';

/**
 * GET /api/reports/retention?days=60 — retención de clientas nuevas.
 *
 * - `cohorts`: por mes de PRIMERA visita (últimos 6 meses), cuántas clientas nuevas
 *   llegaron, ticket de su primera visita, cuántas volvieron, días hasta la 2ª visita,
 *   visitas y gasto promedio. Las cohortes recientes aún no han tenido tiempo de volver.
 * - `notReturned`: clientas nuevas (primera visita en esos 6 meses) con UNA sola visita
 *   y de eso hace más de `days` días, sin cita futura agendada. Es la lista para llamar.
 *
 * Fuente: customer_category_visits (visita calificada = completada o pagada), misma
 * definición que el resto de reportes de clientes. Ver [[customers-report]].
 */
export async function GET(request: Request) {
  const auth = await requirePermission('reports.view');
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { searchParams } = new URL(request.url);
  const days = Math.min(365, Math.max(7, Number(searchParams.get('days')) || 60));

  const base = `
    WITH today AS (SELECT (now() AT TIME ZONE 'America/Tegucigalpa')::date AS d),
    appt AS (
      SELECT customer_id, appointment_id, MIN(visit_date) AS d, SUM(amount_paid) AS amt
        FROM customer_category_visits GROUP BY customer_id, appointment_id
    ),
    ranked AS (
      SELECT *, ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY d, appointment_id) AS rn FROM appt
    ),
    cust AS (
      SELECT customer_id,
             MIN(d) AS first_d,
             MAX(amt) FILTER (WHERE rn = 1) AS first_ticket,
             MAX(appointment_id) FILTER (WHERE rn = 1) AS first_appointment_id,
             COUNT(*) AS visits,
             SUM(amt) AS total,
             MIN(d) FILTER (WHERE rn = 2) AS second_d
        FROM ranked GROUP BY customer_id
    ),
    window_start AS (
      SELECT (date_trunc('month', (SELECT d FROM today)) - interval '5 months')::date AS d
    )`;

  const [cohorts, notReturned, byTechnician] = await Promise.all([
    pool.query(
      `${base}
       SELECT to_char(date_trunc('month', first_d), 'YYYY-MM') AS month,
              COUNT(*)::int AS nuevas,
              ROUND(AVG(first_ticket), 0)::float8 AS "ticketPrimera",
              COUNT(*) FILTER (WHERE visits >= 2)::int AS volvieron,
              ROUND(100.0 * COUNT(*) FILTER (WHERE visits >= 2) / COUNT(*), 0)::int AS "pctVolvio",
              ROUND(AVG(second_d - first_d) FILTER (WHERE second_d IS NOT NULL), 0)::int AS "diasHastaSegunda",
              ROUND(AVG(visits), 1)::float8 AS "visitasProm",
              ROUND(AVG(total), 0)::float8 AS "gastoProm"
         FROM cust
        WHERE first_d >= (SELECT d FROM window_start)
        GROUP BY 1 ORDER BY 1`
    ),
    pool.query(
      `${base}
       SELECT c.id, c.name, c.phone,
              to_char(cu.first_d, 'YYYY-MM-DD') AS "firstVisit",
              ((SELECT d FROM today) - cu.first_d)::int AS "daysSince",
              COALESCE(cu.first_ticket, 0)::float8 AS "firstTicket",
              sv.services, tech.attendants
         FROM cust cu
         JOIN customers c ON c.id = cu.customer_id
         LEFT JOIN LATERAL (
           SELECT string_agg(DISTINCT s.name, ', ' ORDER BY s.name) AS services
             FROM appointment_services aps JOIN services s ON s.id = aps.service_id
            WHERE aps.appointment_id = cu.first_appointment_id
         ) sv ON true
         LEFT JOIN LATERAL (
           SELECT string_agg(DISTINCT u.name, ', ' ORDER BY u.name) AS attendants
             FROM customer_category_visits v JOIN users u ON u.id = v.employee_id
            WHERE v.appointment_id = cu.first_appointment_id
         ) tech ON true
        WHERE cu.visits = 1
          AND cu.first_d >= (SELECT d FROM window_start)
          AND cu.first_d <= (SELECT d FROM today) - $1::int
          AND NOT EXISTS (
            SELECT 1 FROM appointments fa
             WHERE fa.customer_id = cu.customer_id
               AND fa.appointment_date >= (SELECT d FROM today)
               AND fa.status::text IN ('pending', 'confirmed', 'in_progress')
          )
        ORDER BY cu.first_d DESC, c.name`,
      [days]
    ),
    // Retención según quién atendió la PRIMERA visita. Solo clientas con primera visita
    // de hace más de 60 días, para comparar técnicas de forma justa (las más recientes
    // aún no han tenido tiempo de volver).
    pool.query(
      `${base}
       SELECT COALESCE(tech.attendants, 'Sin técnica') AS attendants,
              COUNT(*)::int AS nuevas,
              ROUND(AVG(cu.first_ticket), 0)::float8 AS "ticketPrimera",
              COUNT(*) FILTER (WHERE cu.visits >= 2)::int AS volvieron,
              ROUND(100.0 * COUNT(*) FILTER (WHERE cu.visits >= 2) / COUNT(*), 0)::int AS "pctVolvio",
              ROUND(AVG(cu.total), 0)::float8 AS "gastoProm"
         FROM cust cu
         LEFT JOIN LATERAL (
           SELECT string_agg(DISTINCT u.name, ', ' ORDER BY u.name) AS attendants
             FROM customer_category_visits v JOIN users u ON u.id = v.employee_id
            WHERE v.appointment_id = cu.first_appointment_id
         ) tech ON true
        WHERE cu.first_d >= (SELECT d FROM window_start)
          AND cu.first_d <= (SELECT d FROM today) - 60
        GROUP BY 1 ORDER BY nuevas DESC`
    ),
  ]);

  const rows = notReturned.rows;
  return NextResponse.json({
    days,
    cohorts: cohorts.rows,
    byTechnician: byTechnician.rows,
    notReturned: rows,
    summary: {
      count: rows.length,
      avgFirstTicket: rows.length
        ? Math.round(rows.reduce((a, r) => a + r.firstTicket, 0) / rows.length)
        : 0,
    },
  });
}
