---
name: update-docs
description: Aggiorna la sezione "Code documentation" (in inglese) del README.md di Widgety in base al codice attuale. Da usare solo quando l'utente lo chiede, dopo un aggiornamento importante.
disable-model-invocation: true
allowed-tools: Read, Glob, Grep, Write, Edit, Bash(git log:*), Bash(git diff:*), Bash(git status:*), Bash(git rev-parse:*), Bash(git ls-files:*)
---

# Aggiorna la documentazione del codice di Widgety

La documentazione è tutta in `README.md`, diviso in due parti:

- **Parte fissa** (dall'inizio fino al commento `<!-- AUTO-DOCS:START ... -->`):
  idea del progetto, architettura, caratteristiche, tech stack, come avviarlo.
  È scritta a mano: **NON modificarla mai.**
- **Parte automatica** (dal commento `<!-- AUTO-DOCS:START ... -->` fino alla fine del file):
  la sezione `## Code documentation`. **È l'unica parte che puoi modificare.**

Non toccare il codice, la configurazione o altri file. Non fare commit.

Se noti che la parte fissa è diventata falsa rispetto al codice (es. una tecnologia
cambiata, un comando che non esiste più), NON correggerla: segnalalo nel riepilogo finale.

Istruzioni aggiuntive dell'utente per questa esecuzione (possono essere vuote): $ARGUMENTS

## 1. Capire cosa è cambiato

1. Cerca alla fine di `README.md` il marcatore `<!-- docs-sync: <hash> -->`.
2. Se esiste, guarda solo cosa è cambiato da quel commit:
   - `git log --oneline <hash>..HEAD`
   - `git diff --stat <hash>..HEAD` e poi i diff dei file rilevanti
   - `git status` per le modifiche non ancora committate (vanno documentate anche quelle)
3. Se il marcatore non esiste (prima esecuzione), analizza tutto il repository:
   `git ls-files`, poi leggi i file chiave (package.json, docker-compose.yml, infra/,
   main/module e moduli di apps/api, config e routes di apps/web, packages/plugin-sdk, plugins/).
4. Ignora: node_modules, dist, lock file, file generati, piccoli cambi di stile.

## 2. Regole di scrittura

- **Lingua: inglese**, tono tecnico ma semplice, frasi brevi.
- Documenta **solo ciò che esiste nel codice**. Non inventare. Ciò che è previsto ma non
  ancora fatto va nella sezione "Status & roadmap" segnato come *Planned*.
- Non ripetere ciò che è già spiegato nella parte fissa: rimanda ad essa con un link
  (es. `[Architecture](#architecture)`) e concentrati su **come il codice la realizza**.
- Ogni componente citato deve avere un link relativo al file o alla cartella
  (es. `[apps/api/src/main.ts](apps/api/src/main.ts)`).
- Diagrammi in **Mermaid** quando aiutano (GitHub li mostra). Aggiornali se le parti cambiano.
- Niente segreti: mai copiare password; per le credenziali rimanda a `.env.example`.
- Se una sottosezione non è cambiata, lasciala com'è (non riscrivere per il gusto di farlo).
- Preferisci tabelle ed elenchi a lunghi paragrafi.

## 3. Struttura della parte automatica

Sotto il commento AUTO-DOCS:START, sempre con queste sottosezioni (`###`) in quest'ordine.
Se una sottosezione non ha ancora contenuto reale, scrivi una riga *Not implemented yet.*

```
## Code documentation
### Project structure
    albero delle cartelle (senza node_modules/dist) con una riga di spiegazione per ciascuna
### Core server (apps/api)
    moduli NestJS, endpoint principali (tabella: metodo, percorso, ruolo richiesto, descrizione),
    servizi, guard, configurazione
### Core client (apps/web)
    pagine/rotte, componenti e servizi principali, plugin host, gestione del login
### Plugin contract & SDK (packages/plugin-sdk)
    manifest, ciclo di vita (mount/unmount), API offerte al plugin, protocollo postMessage,
    mock e contract test
### Plugins (plugins/*)
    tabella dei plugin esistenti (nome, cartella, cosa fa, dati salvati)
    + guida passo-passo "How to add a new plugin"
### Authentication & authorization
    come è implementato: configurazione Keycloak (infra/keycloak), login nel client,
    verifica JWT e controllo ruoli nell'API; diagramma di sequenza Mermaid del login
### Data model
    entità, relazioni e vincoli (dai file SQL in apps/api/db/migrations/); diagramma ER Mermaid
### Runtime & infrastructure
    servizi Docker Compose, immagine di sviluppo, volumi e persistenza, hot reload, variabili .env
### Testing
    come lanciare i test, cosa coprono, contract test, test del plugin che fallisce
### Architecture characteristics in the code
    tabella: AC1..AC11 -> dove/come il codice la realizza (con link) -> come si verifica
    -> stato (Done / Partial / Planned)
### Status & roadmap
    cosa è implementato, cosa è Planned
```

Come ultima riga del file scrivi il marcatore con l'hash attuale
(ottenuto con `git rev-parse --short HEAD`):

`<!-- docs-sync: <hash> -->`

## 4. Al termine

Rispondi all'utente **in italiano** con un breve riepilogo: quali sottosezioni sono cambiate
e perché, ed eventuali incongruenze trovate (codice vs parte fissa del README).
