#!/bin/sh
# Aggiorna un realm "widgety" GIÀ importato con le impostazioni aggiunte dopo
# (Keycloak importa widgety-realm.json solo al primo avvio, se il realm non esiste ancora):
#   - il ruolo "main-admin", dato all'utente "admin" (l'admin principale);
#   - il client riservato "widgety-api", con il service account che gestisce gli utenti;
#   - la politica delle password e il blocco dopo troppi tentativi sbagliati;
#   - niente email sugli account (l'email serve solo a mandare le credenziali).
# Le impostazioni devono restare uguali a quelle di widgety-realm.json.
# Si può rieseguire: quello che c'è già non viene toccato.
#
# Uso (dalla cartella del progetto, con Keycloak avviato):
#   docker compose exec keycloak sh /opt/keycloak/data/import/update-realm.sh
#   (da Git Bash: MSYS_NO_PATHCONV=1 davanti)
set -e
KC=/opt/keycloak/bin/kcadm.sh
SECRET="${KEYCLOAK_API_CLIENT_SECRET:-widgety-api-dev-secret}"

$KC config credentials --server http://localhost:8080 --realm master \
  --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" >/dev/null

# ---------- pannello admin ----------
if ! $KC get roles/main-admin -r widgety >/dev/null 2>&1; then
  $KC create roles -r widgety -s name=main-admin \
    -s 'description=Amministratore principale (precaricato): non può essere sospeso né eliminato'
  echo "ruolo main-admin creato"
fi
$KC add-roles -r widgety --uusername admin --rolename main-admin
echo "main-admin -> admin"

if ! $KC get clients -r widgety -q clientId=widgety-api --fields clientId | grep -q widgety-api; then
  $KC create clients -r widgety -s clientId=widgety-api -s 'name=Widgety API (gestione utenti dal pannello admin)' \
    -s enabled=true -s publicClient=false -s clientAuthenticatorType=client-secret -s "secret=$SECRET" \
    -s standardFlowEnabled=false -s directAccessGrantsEnabled=false -s serviceAccountsEnabled=true
  echo "client widgety-api creato"
fi
$KC add-roles -r widgety --uusername service-account-widgety-api --cclientid realm-management \
  --rolename view-users --rolename query-users --rolename manage-users --rolename view-realm
echo "permessi di gestione utenti -> service-account-widgety-api"

# ---------- password e tentativi ----------
# Password: 8-64 caratteri, maiuscola, minuscola, cifra, simbolo, senza lo username,
# diversa dalle ultime 3. Vale per le password nuove: quelle esistenti restano valide.
# Tentativi: dopo 3 password sbagliate il login è bloccato 15 minuti; ogni altro errore
# allunga il blocco di 15 minuti (30, 45...), al massimo 1 giorno. I conteggi si azzerano
# con un login riuscito o dopo 1 giorno senza errori.
$KC update realms/widgety \
  -s 'passwordPolicy=length(8) and maxLength(64) and upperCase(1) and lowerCase(1) and digits(1) and specialChars(1) and notContainsUsername and passwordHistory(3)' \
  -s bruteForceProtected=true -s permanentLockout=false -s bruteForceStrategy=LINEAR \
  -s failureFactor=3 -s waitIncrementSeconds=900 -s maxFailureWaitSeconds=86400 -s maxDeltaTimeSeconds=86400 \
  -s quickLoginCheckMilliSeconds=1000 -s minimumQuickLoginWaitSeconds=60
echo "politica password e blocco tentativi aggiornati"

# ---------- niente email sugli account ----------
$KC get users -r widgety --fields id,username,email --format csv --noquotes | while IFS=, read -r id username email; do
  if [ -n "$email" ]; then
    $KC update "users/$id" -r widgety -s 'email=""' -s emailVerified=false
    echo "email tolta da $username"
  fi
done
