-- La dashboard passa da 4 a 6 slot: 1-2-3 nella prima riga, 4-5-6 nella seconda (slot 0-5).

ALTER TABLE installations DROP CONSTRAINT installations_slot_chk;
ALTER TABLE installations ADD CONSTRAINT installations_slot_chk CHECK (slot BETWEEN 0 AND 5);
