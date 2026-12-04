import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { keycloakify } from "keycloakify/vite-plugin";

// Builds the Widgety theme for Keycloak's login pages.
// `npm run build-keycloak-theme` produces dist_keycloak/widgety-theme.jar,
// which Keycloak loads from /opt/keycloak/providers (see docker-compose.yml).
export default defineConfig({
    plugins: [
        react(),
        keycloakify({
            themeName: "widgety",
            accountThemeImplementation: "none",
            // Read by Keycloak from its environment when it starts (docker-compose.yml):
            // the login page asks the API whether an account is locked (LoginLockNotice.tsx)
            environmentVariables: [{ name: "WIDGETY_API_URL", default: "http://localhost:3000" }],
            // We run Keycloak 26: only one jar is needed, with a fixed name
            keycloakVersionTargets: {
                "22-to-25": false,
                "all-other-versions": "widgety-theme.jar"
            }
        })
    ]
});
