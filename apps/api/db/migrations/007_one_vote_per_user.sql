-- Roadmap: ogni utente ha UN solo voto tra le proposte aperte (prima: uno per proposta).
-- Votare un'altra proposta sposta il voto (vedi RoadmapService.vote, che lo fa in una
-- transazione con la riga dell'utente bloccata, così due richieste insieme non creano due voti).
--
-- I voti già dati in più sulle proposte aperte: resta il più recente di ogni utente.
-- I voti sulle proposte chiuse o rilasciate restano: sono risultati ormai fissati.
DELETE FROM votes v
 USING proposals p
 WHERE v.proposal_id = p.id
   AND p.status = 'open'
   AND EXISTS (
         SELECT 1
           FROM votes newer
           JOIN proposals np ON np.id = newer.proposal_id AND np.status = 'open'
          WHERE newer.user_id = v.user_id
            AND (newer.created_at, newer.proposal_id) > (v.created_at, v.proposal_id));
