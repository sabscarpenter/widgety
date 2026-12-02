-- La dashboard ha 4 slot fissi (FR2) invece di una griglia libera.
-- Ogni plugin installato sta in uno slot (0-3) oppure in nessuno (NULL = installato ma non mostrato).
-- La posizione libera (x, y, width, height) non serve più.

ALTER TABLE installations DROP CONSTRAINT installations_layout_chk;
ALTER TABLE installations DROP COLUMN x, DROP COLUMN y, DROP COLUMN width, DROP COLUMN height;

ALTER TABLE installations ADD COLUMN slot smallint;
ALTER TABLE installations ADD CONSTRAINT installations_slot_chk CHECK (slot BETWEEN 0 AND 3);

-- Un solo plugin per slot (i NULL possono ripetersi). Dato che ogni plugin è una sola riga,
-- un plugin non può nemmeno stare in due slot insieme.
ALTER TABLE installations ADD CONSTRAINT installations_user_slot_key UNIQUE (user_id, slot);
