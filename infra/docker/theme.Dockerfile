# Immagine che compila il tema di Keycloak (apps/keycloak-theme) con Keycloakify.
# Keycloakify crea un file .jar con Maven, quindi oltre a Node servono Maven e Java.
# Come per api e web, il codice non viene copiato: è montato dal PC.
FROM node:24-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends maven default-jdk-headless \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /workspace
