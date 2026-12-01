/** Indirizzi dei servizi usati dalla web app (ambiente di sviluppo in Docker). */
export const APP_CONFIG = {
  apiUrl: 'http://localhost:3000',
  keycloak: {
    url: 'http://localhost:8080',
    realm: 'widgety',
    clientId: 'widgety-web',
  },
} as const;
