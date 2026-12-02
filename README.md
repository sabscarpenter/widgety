# Widgety

**Widgety** is a web application that gives each user a personal, customizable dashboard made of
small, independent tools called **widgets**, or **plugins**, such as a timer, flashcards, a to-do
list or text tools.

Users pick widgets from an integrated **Plugin Store**, arrange them on their dashboard, and rate
them. A **Roadmap** section lists proposed future plugins: users vote for them, and the votes decide
what gets built next. The platform is built around a minimal core, so **new widgets can be added
without modifying the core or the existing widgets**.

## Key features

- **Personal dashboard** – add, remove and rearrange widgets; the layout is saved across sessions and devices.
- **Plugin Store** – browse plugins, see description, version, average rating and installs; install or uninstall.
- **Isolated plugins** – each plugin keeps its own data, and a crashing plugin never breaks the dashboard.
- **Ratings** – 1 to 5 stars per installed plugin, one rating per user (updatable).
- **Roadmap voting** – one vote per proposal per user, with live results.
- **Roles** – guests (browse only), registered users, administrators (catalog, roadmap, moderation, users).

## Architecture

Widgety combines two architectural views:

- **Logical structure – Microkernel / Plugin architecture.** A minimal **core system** provides only
  the services every widget needs (users, dashboard layout, Plugin Store, Roadmap, data
  persistence, plugin registry). Every feature specific to a widget lives in an independent
  **plugin**. Plugins do not know about each other and talk to the core only through a stable
  **plugin contract**.
- **Physical deployment – client–server with a database.** The core is split between an Angular
  client running in the browser and a NestJS API server backed by PostgreSQL. Authentication is
  delegated to Keycloak. Most plugin logic runs entirely in the browser; the server only stores data.

```mermaid
flowchart LR
  subgraph Browser
    Web["Core client<br/>(Angular)"]
    subgraph Sandboxed iframes
      P1["Plugin: Timer"]
      P2["Plugin: To-do"]
      P3["Plugin: ..."]
    end
    P1 & P2 & P3 <-- "postMessage<br/>(plugin contract)" --> Web
  end
  Web -- "OIDC login<br/>(Auth Code + PKCE)" --> KC["Keycloak"]
  Web -- "REST + JWT" --> API["Core server<br/>(NestJS)"]
  API -- "verifies tokens" --> KC
  API --> DB[("PostgreSQL")]
  KC --> DB
```

### Core building blocks

| Block                           | Role                                                                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Core client**           | Application shell, dashboard, Plugin Store, Roadmap and admin pages; hosts and loads plugins.                                        |
| **Core server**           | REST API: user profiles, layouts, catalog, ratings, votes, per-plugin data storage; enforces roles.                                  |
| **Plugin registry**       | Keeps track of available plugins and their metadata (manifest) and loads those installed by each user.                               |
| **Plugin contract / SDK** | The only interface between core and plugins: how a plugin describes itself, mounts into the dashboard and reads/writes its own data. |
| **Plugins**               | Independent widgets, each in its own folder with its own code, tests and data.                                                       |

### Key design decisions

- **Plugins run in sandboxed iframes** (`sandbox="allow-scripts allow-forms"`, no same-origin) with a
  Content-Security-Policy that blocks every network request (`connect-src 'none'`). A plugin cannot
  read the user's session or call the API directly: it asks the core via `postMessage`, and the
  core stores its data scoped to *(user, plugin)*. This gives real **fault isolation** (a crash stays
  inside its iframe) and **data isolation** between plugins.
- **Plugins are loaded at runtime** from their manifest and bundle URL; the core never imports
  plugin code. Adding a plugin means adding a folder under `plugins/` and registering it – no
  change to the core.
- **Authentication via Keycloak** (OpenID Connect, Authorization Code flow with PKCE). Roles
  (`user`, `admin`) live in Keycloak; the API validates the JWT and checks roles on every
  protected endpoint.
- **Community rules enforced by the database** – unique constraints guarantee one rating per
  user per plugin and one vote per user per proposal.

### Architecture characteristics

|      | Characteristic  | Priority | Meaning for Widgety                                                 |
| ---- | --------------- | -------- | ------------------------------------------------------------------- |
| AC1  | Extensibility   | Top 3    | New plugins with 0 changes to the core or to other plugins          |
| AC2  | Modularity      | Top 3    | Plugins depend only on the contract, never on each other            |
| AC3  | Fault isolation | Top 3    | A failing plugin never affects the dashboard or other plugins       |
| AC4  | Maintainability | High     | A change to a plugin touches only its own folder                    |
| AC5  | Testability     | High     | Core and plugins testable separately; shared contract tests         |
| AC6  | Security        | High     | Authentication, role-based authorization, per-plugin data isolation |
| AC7  | Data integrity  | Medium   | No duplicate ratings/votes; consistent average ratings              |
| AC8  | Usability       | Medium   | Simple dashboard and store; install a plugin in a few clicks        |
| AC9  | Performance     | Low      | Dashboard loads in about 3 s                                        |
| AC10 | Scalability     | Low      | Designed for up to 10,000 registered users                          |
| AC11 | Availability    | Low      | About 99% uptime, daily database backup                             |

How each characteristic is implemented in the code is described in
[Code documentation](#code-documentation).

## Tech stack

| Area           | Technology                                                |
| -------------- | --------------------------------------------------------- |
| Client         | Angular 22 and TypeScript                                |
| Server         | NestJS 12 on Node.js 24 and TypeScript                    |
| Database       | PostgreSQL 17 (plain SQL with `pg`)                    |
| Authentication | Keycloak 26 (OpenID Connect)                              |
| Plugins        | TypeScript bundles loaded at runtime in sandboxed iframes |
| Testing        | Vitest (unit), Playwright (end-to-end – *planned*)     |
| Infrastructure | Docker, Docker Compose                                    |

## Getting started

### Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (running)

### Run

```bash
cp .env.example .env         # first time only
docker compose up -d --build
```

The first start takes a minute or two. The source code is mounted into the containers, so saved
changes reload the API and the web app automatically.

| Service                | URL                                      |
| ---------------------- | ---------------------------------------- |
| Web app                | http://localhost:4200                    |
| API                    | http://localhost:3000                    |
| Keycloak admin console | http://localhost:8080/admin              |
| Plugin server          | http://localhost:4300/plugins            |
| PostgreSQL             | `localhost:5433`, database `widgety` |

### Common commands

| Command                                                        | Description                                                                      |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `docker compose up -d --build`                               | Start all services                                                               |
| `docker compose down`                                        | Stop all services – **data is kept**                                      |
| `docker compose logs -f [service]`                           | Follow logs (`api`, `web`, `keycloak`, `postgres`)                       |
| `docker compose restart api web`                             | Restart API and web app                                                          |
| `docker compose down -v`                                     | ⚠️ Stop and **delete all data** (database, Keycloak users, dependencies) |
| `docker compose run --rm deps npm install <pkg> -w apps/api` | Add a dependency to a workspace (runs inside a container)                        |

Data lives in Docker volumes, so it survives restarts and `down`; only `down -v` deletes it.

<!-- AUTO-DOCS:START
  Everything below this line is maintained by the /update-docs command
  (.claude/skills/update-docs/SKILL.md). Edit the sections above by hand.
-->

## Code documentation

*Not generated yet – run `/update-docs` in Claude Code.*
