-- Allow an independently settled canonical payment to be recorded in the GSC order event stream.
ALTER TABLE jerry_gsc_commerce_order_events
  DROP CONSTRAINT IF EXISTS jerry_gsc_commerce_order_events_event_type_check;

ALTER TABLE jerry_gsc_commerce_order_events
  ADD CONSTRAINT jerry_gsc_commerce_order_events_event_type_check
  CHECK (event_type IN ('created','proposal_approved','payment_linked','payment_settled',
                        'fulfillment_started','delivered','accepted','cancelled','refunded'));
