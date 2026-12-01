-- Widgety - schema iniziale del database dell'applicazione (database "widgety").
--
-- Autenticazione, password e ruoli NON sono qui: li gestisce Keycloak nel suo database.
-- Qui salviamo solo i dati dell'app, collegati all'utente tramite l'id di Keycloak ("sub").
--
-- Questo file viene applicato una sola volta da db/migrate.js. Per modificare lo schema
-- NON cambiare questo file: creane uno nuovo (es. 002_add_xxx.sql).

-- Utente dell'app. La riga viene creata al primo accesso (just-in-time provisioning).
CREATE TABLE users (
    id            uuid PRIMARY KEY,                       -- "sub" del token di Keycloak
    display_name  varchar(50) NOT NULL,
    avatar        varchar(32) NOT NULL DEFAULT 'default', -- es. "fox"; le immagini stanno nel frontend
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT users_avatar_format_chk CHECK (avatar ~ '^[a-z0-9-]+$')
);

-- Catalogo dei plugin (plugin registry). id = slug stabile, es. "flashcards".
CREATE TABLE plugins (
    id           varchar(64) PRIMARY KEY,
    name         varchar(100) NOT NULL,
    description  text NOT NULL,
    version      varchar(32) NOT NULL,
    icon         varchar(255),
    entry_url    varchar(255) NOT NULL,          -- bundle caricato a runtime in un iframe sandbox
    enabled      boolean NOT NULL DEFAULT true,  -- se false non compare nello store e non viene caricato
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT plugins_id_format_chk CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

-- Plugin installato sulla dashboard di un utente, con la posizione nella griglia (FR2).
CREATE TABLE installations (
    user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plugin_id     varchar(64) NOT NULL REFERENCES plugins(id) ON DELETE RESTRICT,
    x             integer NOT NULL DEFAULT 0,
    y             integer NOT NULL DEFAULT 0,
    width         integer NOT NULL DEFAULT 2,
    height        integer NOT NULL DEFAULT 2,
    installed_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, plugin_id),
    CONSTRAINT installations_layout_chk CHECK (x >= 0 AND y >= 0 AND width > 0 AND height > 0)
);
CREATE INDEX installations_plugin_id_idx ON installations(plugin_id);

-- Dati di un plugin per un utente (FR5). Il core non interpreta "value": il formato del
-- JSON lo decide il plugin. "key" permette di dividere i dati (es. "deck:spagnolo", "settings").
CREATE TABLE plugin_data (
    user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plugin_id   varchar(64) NOT NULL REFERENCES plugins(id) ON DELETE RESTRICT,
    key         varchar(100) NOT NULL,
    value       jsonb NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, plugin_id, key),
    CONSTRAINT plugin_data_value_size_chk CHECK (octet_length(value::text) <= 102400)  -- max 100 KB
);

-- Valutazione 1-5 stelle. La chiave primaria garantisce una sola valutazione
-- per utente e plugin (FR6, AC7); aggiornarla = modificare la stessa riga.
CREATE TABLE ratings (
    user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plugin_id   varchar(64) NOT NULL REFERENCES plugins(id) ON DELETE RESTRICT,
    stars       smallint NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, plugin_id),
    CONSTRAINT ratings_stars_chk CHECK (stars BETWEEN 1 AND 5)
);
CREATE INDEX ratings_plugin_id_idx ON ratings(plugin_id);

-- Proposta di un plugin futuro nella Roadmap (D5, FR7, FR8).
CREATE TYPE proposal_status AS ENUM ('open', 'closed', 'released');

CREATE TABLE proposals (
    id                  integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title               varchar(100) NOT NULL,
    description         text NOT NULL,
    status              proposal_status NOT NULL DEFAULT 'open',
    released_plugin_id  varchar(64) UNIQUE REFERENCES plugins(id) ON DELETE RESTRICT,
    created_at          timestamptz NOT NULL DEFAULT now(),
    closed_at           timestamptz,
    -- "released" se e solo se la proposta punta al plugin rilasciato
    CONSTRAINT proposals_released_plugin_chk
        CHECK ((status = 'released') = (released_plugin_id IS NOT NULL))
);

-- Voto di un utente per una proposta. La chiave primaria garantisce
-- un solo voto per utente e proposta (FR7, AC7).
CREATE TABLE votes (
    user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    proposal_id  integer NOT NULL REFERENCES proposals(id) ON DELETE CASCADE,
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, proposal_id)
);
CREATE INDEX votes_proposal_id_idx ON votes(proposal_id);
