-- Eseguito solo alla prima inizializzazione del volume di Postgres.
-- Il database "widgety" (app) viene creato da POSTGRES_DB;
-- qui creiamo un database separato per Keycloak, così i dati di autenticazione
-- non si mescolano con quelli dell'applicazione.
CREATE DATABASE keycloak;
