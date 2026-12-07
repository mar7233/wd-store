-- Cash-on-delivery orders now wait for the store to confirm them (usually by a phone call) before they count
-- as confirmed. Card orders are unchanged: pending_payment -> confirmed when Paymob reports the payment.
-- The customer (or the WD assistant, after her approval) can still cancel until preparation starts.

-- (A new enum value must be committed before it is used, so it has its own migration.)
alter type order_status add value if not exists 'awaiting_confirmation' before 'confirmed';
