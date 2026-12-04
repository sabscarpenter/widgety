-- Utenti sospesi da un amministratore (pannello admin).
--
-- Il login lo blocca Keycloak (utente disattivato); questa colonna serve all'API per
-- rifiutare SUBITO anche i token già emessi prima della sospensione (durano fino a 5 minuti).
ALTER TABLE users ADD COLUMN suspended_at timestamptz;
