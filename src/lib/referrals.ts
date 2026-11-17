/**
 * Referidos entre clientes y su descuento por referencia (migración 039).
 *
 * Cada cliente referido genera UN premio de un solo uso a favor de quien lo refirió
 * (`customer_referral_rewards`, mantenido por trigger). Aquí vive la única lógica de
 * consulta y canje, compartida por el cobro individual y el combinado.
 */

interface Queryable {
  query: (text: string, params?: any[]) => Promise<{ rows: any[]; rowCount: number | null }>;
}

/** Etiqueta de "¿Cómo nos conoció?" que despliega el selector de cliente referente. */
export const REFERRAL_TAG = 'Referencia de otro cliente';

export const REFERRAL_DISCOUNT_NAME = 'Descuento por referencia';

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface ReferralRewardInfo {
  rewardId: number;
  percentage: number;
  referredCustomerName: string;
  /** Premios sin canjear del cliente, incluido este. */
  pendingCount: number;
}

/**
 * Premio por referencia disponible para cobrar esta cita (el más antiguo sin canjear
 * del cliente de la cita), o null si no tiene, o si la cita ya lleva uno aplicado.
 */
export async function getAvailableReferralReward(
  db: Queryable,
  appointmentId: number
): Promise<ReferralRewardInfo | null> {
  const { rows } = await db.query(
    `SELECT r.id AS "rewardId",
            r.discount_percentage::float8 AS percentage,
            referred.name AS "referredCustomerName",
            COUNT(*) OVER ()::int AS "pendingCount"
       FROM appointments a
       JOIN customer_referral_rewards r ON r.referrer_customer_id = a.customer_id
       JOIN customers referred ON referred.id = r.referred_customer_id
      WHERE a.id = $1
        AND r.redeemed_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM appointment_discounts d
           WHERE d.appointment_id = a.id AND d.discount_type = 'REFERRAL'
        )
      ORDER BY r.created_at, r.id
      LIMIT 1`,
    [appointmentId]
  );
  return rows[0] ?? null;
}

/**
 * Canjea un premio por referencia en la cita: lo guarda como descuento de la cita
 * (tipo REFERRAL) y lo marca como usado. Debe llamarse DENTRO de la transacción del
 * cobro y ANTES de sumar los descuentos / insertar el pago, para que el total y las
 * comisiones ya lo incluyan. Devuelve el monto descontado (0 si no había premio).
 *
 * El porcentaje se aplica sobre lo que queda después de los demás descuentos.
 */
export async function redeemReferralReward(
  db: Queryable,
  input: { appointmentId: number; customerId: number; userId: number }
): Promise<number> {
  const { appointmentId, customerId, userId } = input;

  // Una cita lleva como máximo un descuento por referencia.
  const { rows: already } = await db.query(
    `SELECT 1 FROM appointment_discounts WHERE appointment_id = $1 AND discount_type = 'REFERRAL'`,
    [appointmentId]
  );
  if (already.length > 0) return 0;

  // El bloqueo evita que dos cobros simultáneos canjeen el mismo premio.
  const { rows: rewardRows } = await db.query(
    `SELECT r.id, r.discount_percentage::float8 AS percentage, referred.name AS "referredName"
       FROM customer_referral_rewards r
       JOIN customers referred ON referred.id = r.referred_customer_id
      WHERE r.referrer_customer_id = $1 AND r.redeemed_at IS NULL
      ORDER BY r.created_at, r.id
      LIMIT 1
      FOR UPDATE OF r SKIP LOCKED`,
    [customerId]
  );
  const reward = rewardRows[0];
  if (!reward) return 0;

  const { rows: totals } = await db.query(
    `SELECT
       (SELECT COALESCE(SUM(price_at_booking), 0) FROM appointment_services WHERE appointment_id = $1)::float8 AS subtotal,
       (SELECT COALESCE(SUM(discount_amount), 0) FROM appointment_discounts WHERE appointment_id = $1)::float8 AS discounts`,
    [appointmentId]
  );
  const base = round2(totals[0].subtotal - totals[0].discounts);
  const amount = round2((base * reward.percentage) / 100);
  if (amount <= 0) return 0;

  await db.query(
    `INSERT INTO appointment_discounts (
       appointment_id, discount_type, discount_name, reason, value_type,
       discount_value, discount_amount, original_total, final_total, applied_by, referral_reward_id
     ) VALUES ($1,'REFERRAL',$2,$3,'percentage',$4,$5,$6,$7,$8,$9)`,
    [
      appointmentId,
      REFERRAL_DISCOUNT_NAME,
      `Refirió a ${reward.referredName}`,
      reward.percentage,
      amount,
      base,
      round2(base - amount),
      userId,
      reward.id,
    ]
  );

  await db.query(
    `UPDATE customer_referral_rewards
        SET redeemed_at = now(), redeemed_appointment_id = $1, redeemed_by = $2
      WHERE id = $3`,
    [appointmentId, userId, reward.id]
  );

  return amount;
}
