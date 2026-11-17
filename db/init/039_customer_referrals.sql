-- Referidos entre clientes + descuento por referencia.
--
-- Diseño:
--   * customers.referred_by_customer_id: quién refirió a este cliente (se elige en
--     "¿Cómo nos conoció?" al marcar la etiqueta "Referencia de otro cliente").
--   * customer_referral_rewards: un premio por cada cliente referido, a favor de quien
--     lo refirió. Cada premio es un descuento (10%) de UN SOLO USO: al cobrarle una
--     cita al cliente que refirió se marca como canjeado y no vuelve a ofrecerse.
--     `referred_customer_id` es UNIQUE: un cliente referido genera un premio una
--     única vez, aunque después se quite y se vuelva a poner la referencia.
--   * El premio se mantiene solo con un trigger sobre customers (igual que el resto
--     de datos derivados del sistema), no desde el código de la API.
--   * Al canjearse, el descuento se guarda como una fila más de appointment_discounts
--     (tipo REFERRAL), así el cobro, el recibo y el prorrateo de comisiones (018) lo
--     toman en cuenta sin cambios.

ALTER TABLE customers
  ADD COLUMN referred_by_customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL;

ALTER TABLE customers
  ADD CONSTRAINT customers_not_self_referred
  CHECK (referred_by_customer_id IS NULL OR referred_by_customer_id <> id);

CREATE INDEX idx_customers_referred_by ON customers(referred_by_customer_id);

INSERT INTO customer_tags (name) VALUES ('Referencia de otro cliente')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE customer_referral_rewards (
  id SERIAL PRIMARY KEY,
  referrer_customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  referred_customer_id INTEGER NOT NULL UNIQUE REFERENCES customers(id) ON DELETE CASCADE,
  discount_percentage NUMERIC(5, 2) NOT NULL DEFAULT 10
    CHECK (discount_percentage > 0 AND discount_percentage <= 100),
  redeemed_at TIMESTAMPTZ,
  redeemed_appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
  redeemed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (referrer_customer_id <> referred_customer_id)
);

CREATE INDEX idx_referral_rewards_referrer_pending
  ON customer_referral_rewards(referrer_customer_id)
  WHERE redeemed_at IS NULL;

-- Mantiene el premio al día cuando cambia quién refirió a un cliente.
--   * Se asigna un referente  -> se crea el premio (o se reasigna si aún no se canjeó).
--   * Se quita el referente   -> se elimina el premio solo si aún no se canjeó.
--   * Un premio ya canjeado nunca se toca: no se regenera ni se reasigna.
CREATE OR REPLACE FUNCTION sync_customer_referral_reward() RETURNS trigger AS $$
BEGIN
  IF NEW.referred_by_customer_id IS NULL THEN
    DELETE FROM customer_referral_rewards
     WHERE referred_customer_id = NEW.id AND redeemed_at IS NULL;
  ELSE
    INSERT INTO customer_referral_rewards (referrer_customer_id, referred_customer_id)
    VALUES (NEW.referred_by_customer_id, NEW.id)
    ON CONFLICT (referred_customer_id) DO UPDATE
      SET referrer_customer_id = EXCLUDED.referrer_customer_id
      WHERE customer_referral_rewards.redeemed_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_customers_referral_reward
  AFTER INSERT OR UPDATE OF referred_by_customer_id ON customers
  FOR EACH ROW EXECUTE FUNCTION sync_customer_referral_reward();

-- Descuento por referencia como tercer tipo de descuento de una cita.
ALTER TABLE appointment_discounts DROP CONSTRAINT appointment_discounts_discount_type_check;
ALTER TABLE appointment_discounts
  ADD CONSTRAINT appointment_discounts_discount_type_check
  CHECK (discount_type IN ('CODE', 'MANUAL', 'REFERRAL'));

ALTER TABLE appointment_discounts
  ADD COLUMN referral_reward_id INTEGER REFERENCES customer_referral_rewards(id) ON DELETE SET NULL;
