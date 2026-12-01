# Immagine di SVILUPPO condivisa da api e web.
# Contiene solo Node e gli strumenti di sistema: il codice NON viene copiato qui dentro,
# viene montato dal tuo PC (bind mount) così ogni modifica è visibile subito nel container.
FROM node:24-slim

# openssl, ca-certificates: certificati e strumenti TLS per le connessioni sicure
# procps:  fornisce "ps", usato da "nest start --watch" per chiudere il vecchio processo
#          a ogni riavvio (senza, il processo resta vivo e la porta 3000 risulta occupata)
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates procps \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /workspace
