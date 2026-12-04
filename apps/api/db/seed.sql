-- Dati iniziali: catalogo dei plugin e proposte della Roadmap.
-- Si può rieseguire senza creare duplicati: i plugin già presenti vengono aggiornati.
-- Gli utenti NON sono qui: vengono creati al primo accesso a partire da Keycloak.
--
-- I valori dei plugin sono quelli del loro plugin.json (plugins/<id>/plugin.json).
-- entry_url e icon sono relativi al plugin server (APP_CONFIG.pluginBaseUrl nella web app).

INSERT INTO plugins (id, name, description, version, icon, entry_url) VALUES
    ('timer', 'Timer',
     'A countdown timer with three presets (5, 15 and 30 minutes) or any length you like. It keeps running even if you close the dashboard, and when time is up a Japanese voice tells you (pick a phrase, a random one, or just a beep). Voice: VOICEVOX:四国めたん.',
     '1.4.0', '/plugins/timer/icon.svg', '/plugins/timer/index.js'),
    ('flashcards', 'Flashcards',
     'Create decks of flashcards and study them: flip each card, mark the ones you know and repeat the others until you get them all.',
     '1.0.1', '/plugins/flashcards/icon.svg', '/plugins/flashcards/index.js'),
    ('todo', 'To-do List',
     'Keep track of the things you need to do: add tasks, tick them off, filter them and clear the finished ones.',
     '1.0.1', '/plugins/todo/icon.svg', '/plugins/todo/index.js'),
    ('blackjack', 'Blackjack',
     'Pixel blackjack with real casino rules: 6 decks, blackjack pays 3:2, double, split, insurance and surrender, plus the Perfect Pairs and 21+3 side bets. Start with 100 chips, bet from 10 to 10,000 and beat your best score.',
     '1.0.0', '/plugins/blackjack/icon.svg', '/plugins/blackjack/index.js'),
    ('baccarat', 'Baccarat',
     'Pixel Punto Banco with the real drawing rules: bet on Player, Banker or Tie, plus the Player Pair and Banker Pair side bets (no commission: a Banker win with 6 pays 1:2). Start with 100 chips, bet from 10 to 10,000 or go all in, and beat your best score.',
     '1.0.0', '/plugins/baccarat/icon.svg', '/plugins/baccarat/index.js'),
    ('minesweeper', 'Minesweeper',
     'The classic mine-sweeping puzzle in pixels: three levels, a safe first click, flags, quick-open on numbers and your best time for every level.',
     '1.1.0', '/plugins/minesweeper/icon.svg', '/plugins/minesweeper/index.js'),
    ('penguin-hop', 'Penguin Hop',
     'A risky casino game: bet, then help the penguin hop across 8 ice floes. Every safe hop raises the multiplier, but a floe can break at any time: cash out before it does! Three levels, from x2.2 to x114.',
     '1.0.0', '/plugins/penguin-hop/icon.svg', '/plugins/penguin-hop/index.js'),
    ('pixel-pet', 'Pixel Pet',
     'Adopt a little pixel friend (a fish in its aquarium, a bunny in a meadow or a chick in its nest) and take care of it: feed it, play with it and keep its home clean. Its needs go down in real time, even when the dashboard is closed.',
     '1.0.0', '/plugins/pixel-pet/icon.svg', '/plugins/pixel-pet/index.js')
ON CONFLICT (id) DO UPDATE SET
    name        = EXCLUDED.name,
    description = EXCLUDED.description,
    version     = EXCLUDED.version,
    icon        = EXCLUDED.icon,
    entry_url   = EXCLUDED.entry_url,
    updated_at  = now();

-- Plugin che usano internet (ctx.net.fetch): allowed_hosts = "permissions.hosts" del plugin.json
INSERT INTO plugins (id, name, description, version, icon, entry_url, allowed_hosts) VALUES
    ('trains', 'Trains',
     'Italian train times: choose the departure and arrival stations, a day and a time, and see every train (Frecciarossa, Intercity, Regionale) with its times, duration, changes, availability and lowest price. Data: Trenitalia (lefrecce.it). For information only: tickets are bought on the Trenitalia website.',
     '1.0.0', '/plugins/trains/icon.svg', '/plugins/trains/index.js', ARRAY['www.lefrecce.it']),
    ('anime-manga', 'Anime & Manga',
     'Your anime and manga lists: search the AniList database, add what you want to watch or read, then mark it as watched or read. Two lists for each, always with you on the dashboard. Data: AniList (anilist.co).',
     '1.0.0', '/plugins/anime-manga/icon.svg', '/plugins/anime-manga/index.js', ARRAY['graphql.anilist.co'])
ON CONFLICT (id) DO UPDATE SET
    name          = EXCLUDED.name,
    description   = EXCLUDED.description,
    version       = EXCLUDED.version,
    icon          = EXCLUDED.icon,
    entry_url     = EXCLUDED.entry_url,
    allowed_hosts = EXCLUDED.allowed_hosts,
    updated_at    = now();

-- Le proposte non hanno uno slug: le inseriamo solo se la tabella è vuota
INSERT INTO proposals (title, description)
SELECT title, description FROM (VALUES
    ('Anime & Manga List', 'Lists of the anime to watch and the manga to read, and of the ones already seen or read, with the AniList database.'),
    ('Notes',         'Quick notes with basic formatting.'),
    ('Calendar',      'A monthly calendar with simple events.')
) AS p(title, description)
WHERE NOT EXISTS (SELECT 1 FROM proposals);

-- "Habit Tracker" è diventata "Anime & Manga List" (nei database creati prima del cambio)
UPDATE proposals
   SET title = 'Anime & Manga List',
       description = 'Lists of the anime to watch and the manga to read, and of the ones already seen or read, with the AniList database.'
 WHERE title = 'Habit Tracker';

-- ...ed è stata realizzata: la proposta è rilasciata come il plugin "anime-manga" dello store
UPDATE proposals
   SET status = 'released', released_plugin_id = 'anime-manga', closed_at = COALESCE(closed_at, now())
 WHERE title = 'Anime & Manga List'
   AND status <> 'released'
   AND NOT EXISTS (SELECT 1 FROM proposals WHERE released_plugin_id = 'anime-manga');
