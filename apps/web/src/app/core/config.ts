/** Indirizzi dei servizi usati dalla web app (ambiente di sviluppo in Docker). */
export const APP_CONFIG = {
  apiUrl: 'http://localhost:3000',
  /** Plugin server: da qui il core scarica a runtime i bundle e le icone dei plugin. */
  pluginBaseUrl: 'http://localhost:4300',
  keycloak: {
    url: 'http://localhost:8080',
    realm: 'widgety',
    clientId: 'widgety-web',
  },
} as const;
