-- Stage 2: durable Flutterwave checkout initialization/recovery state.
-- An ambiguous provider timeout must not be mistaken for a fresh checkout attempt.
ALTER TABLE payment_orders DROP CONSTRAINT IF EXISTS payment_orders_status_check;
ALTER TABLE payment_orders
  ADD CONSTRAINT payment_orders_status_check
  CHECK (status IN (
    'created','checkout_initializing','checkout_pending','checkout_review',
    'provider_confirmed','settled','ledger_posted','reconciled',
    'cancelled','refunded','disputed'
  ));
