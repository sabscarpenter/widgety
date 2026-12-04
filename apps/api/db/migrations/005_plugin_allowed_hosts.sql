-- Accesso a internet dei plugin (ctx.net.fetch): ogni plugin può contattare solo i siti
-- elencati qui (presi dai "permissions.hosts" del suo plugin.json). Lista vuota = nessun accesso.

ALTER TABLE plugins ADD COLUMN allowed_hosts text[] NOT NULL DEFAULT '{}';
