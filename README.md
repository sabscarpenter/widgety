# Widgety

Dashboard personale composta da plugin indipendenti (architettura **Microkernel / Plugin**,
deploy client–server con database).

## Struttura

```
widgety/
├── apps/
│   ├── web/            # Angular – core client: shell, dashboard, store, roadmap, admin, plugin host
│   └── api/            # NestJS – core server: utenti, layout, catalogo, rating, roadmap, dati plugin
├── packages/
│   └── plugin-sdk/     # Il contratto dei plugin + bridge postMessage + mock per i test
├── plugins/            # Un plugin per cartella; dipende SOLO da plugin-sdk
├── infra/
│   ├── docker/         # Immagine di sviluppo (Node 24) usata da api e web
│   ├── postgres/init/  # Script SQL eseguiti alla prima creazione del DB
│   └── keycloak/       # Realm "widgety" importato al primo avvio di Keycloak
├── docs/
└── docker-compose.yml
```

## Requisiti

- Docker Desktop (avviato)
- Node.js 24 LTS sul PC: **facoltativo**, serve solo a VS Code per l'autocompletamento
  (vedi sotto). Tutto il resto gira nei container.

## Avvio

```bash
cp .env.example .env      # solo la prima volta
npm run up                # = docker compose up -d --build
```

Tutto gira in Docker; il codice è montato dal PC nei container, quindi **ogni modifica
salvata in VS Code ricarica automaticamente** API e frontend.

| Servizio | URL | Credenziali |
|---|---|---|
| Frontend Angular | http://localhost:4200 | – |
| API NestJS | http://localhost:3000 | – |
| Keycloak (console admin) | http://localhost:8080/admin | `admin` / `admin` |
| Realm widgety – amministratore | – | `admin` / `admin1234` |
| Realm widgety – utente normale | – | `demo` / `demo1234` |
| PostgreSQL | `localhost:5432`, db `widgety` | `widgety` / `widgety` |

## Comandi

| Comando | Cosa fa |
|---|---|
| `npm run up` | Avvia tutto (ricostruisce l'immagine se è cambiata) |
| `npm run down` | Ferma e rimuove i container. **I dati restano** |
| `npm run logs` / `logs:api` / `logs:web` | Log in tempo reale |
| `npm run restart` | Riavvia solo api e web |
| `npm run reset` | ⚠️ Ferma tutto e **CANCELLA** i volumi: database, utenti Keycloak, node_modules |

## Persistenza

I dati vivono in **volumi Docker** (`postgres-data`, `node_modules`, ...), non dentro i container:
spegnere, riavviare o ricreare i container non li tocca. Si cancellano solo con `npm run reset`
(`docker compose down -v`). Gli utenti di Keycloak sono salvati in Postgres, quindi persistono anch'essi.

> Lo script SQL in `infra/postgres/init` e il realm in `infra/keycloak` vengono applicati
> **solo alla prima inizializzazione**: dopo averli modificati serve `npm run reset`.

## Aggiungere una dipendenza npm

Le dipendenze vengono installate dal servizio `deps` a ogni `npm run up`. Dopo aver modificato
un `package.json`:

```bash
docker compose run --rm deps                                       # installa nei container
# oppure, per aggiungere un pacchetto:
docker compose run --rm deps npm install <pacchetto> -w apps/api
npm run restart
```

## Autocompletamento in VS Code (facoltativo)

I `node_modules` dei container stanno in volumi Docker, invisibili a Windows. Perché VS Code
trovi i tipi (es. `@angular/core`), esegui una volta `npm install` anche sul PC: i due
`node_modules` restano separati e non vanno in conflitto.
