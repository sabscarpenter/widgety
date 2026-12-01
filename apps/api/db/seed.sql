-- Dati iniziali: catalogo dei plugin e proposte della Roadmap.
-- Si può rieseguire senza creare duplicati.
-- Gli utenti NON sono qui: vengono creati al primo accesso a partire da Keycloak.

INSERT INTO plugins (id, name, description, version, icon, entry_url) VALUES
    ('timer',      'Timer',      'A simple countdown timer with Pomodoro presets.', '1.0.0', '/plugins/timer/icon.svg',      '/plugins/timer/index.js'),
    ('flashcards', 'Flashcards', 'Create decks of flashcards and study them.',       '1.0.0', '/plugins/flashcards/icon.svg', '/plugins/flashcards/index.js'),
    ('todo',       'To-do List', 'Keep track of the things you need to do.',         '1.0.0', '/plugins/todo/icon.svg',       '/plugins/todo/index.js'),
    ('text-tools', 'Text Tools', 'Count words, change case and clean up text.',      '1.0.0', '/plugins/text-tools/icon.svg', '/plugins/text-tools/index.js')
ON CONFLICT (id) DO NOTHING;

-- Le proposte non hanno uno slug: le inseriamo solo se la tabella è vuota
INSERT INTO proposals (title, description)
SELECT title, description FROM (VALUES
    ('Habit Tracker', 'Track daily habits and see your streaks.'),
    ('Notes',         'Quick notes with basic formatting.'),
    ('Calendar',      'A monthly calendar with simple events.')
) AS p(title, description)
WHERE NOT EXISTS (SELECT 1 FROM proposals);
