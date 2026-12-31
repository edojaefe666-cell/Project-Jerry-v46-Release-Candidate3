-- Enable the productized-service offer type already supported by the GSC policy and API.
ALTER TABLE jerry_gsc_commerce_offers
  DROP CONSTRAINT IF EXISTS jerry_gsc_commerce_offers_offer_type_check;

ALTER TABLE jerry_gsc_commerce_offers
  ADD CONSTRAINT jerry_gsc_commerce_offers_offer_type_check
  CHECK (offer_type IN ('digital_product','software','productized_service'));
