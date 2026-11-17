import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requirePermission } from '@/lib/auth';
import { getAvailableReferralReward } from '@/lib/referrals';

type RouteContext = { params: Promise<{ id: string }> };

/**
 * GET /api/appointments/[id]/referral-reward — descuento por referencia que el cliente
 * de la cita tiene disponible para este cobro (o null si no tiene / ya lo canjeó).
 */
export async function GET(_request: Request, context: RouteContext) {
  const auth = await requirePermission('payments.charge');
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { id } = await context.params;
  const appointmentId = Number(id);
  if (!Number.isInteger(appointmentId)) {
    return NextResponse.json({ error: 'Identificador inválido' }, { status: 400 });
  }

  return NextResponse.json(await getAvailableReferralReward(pool, appointmentId));
}
