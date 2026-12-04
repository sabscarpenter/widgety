import { i18nBuilder } from "keycloakify/login";
import type { ThemeName } from "../kc.gen";

/**
 * Texts of the login pages. Keycloak's defaults are kept, except the ones below,
 * rewritten in the Widgety style (same words used by the web app).
 * @see https://docs.keycloakify.dev/features/i18n
 */
const { useI18n, ofTypeI18n } = i18nBuilder
    .withThemeName<ThemeName>()
    .withCustomTranslations({
        en: {
            loginAccountTitle: "LOGIN",
            registerTitle: "SIGN UP",
            doLogIn: "LOGIN",
            doRegister: "SIGN UP",
            noAccount: "NEW HERE?",
            backToLogin: "BACK TO LOGIN",
            username: "Username",
            usernameOrEmail: "Username or email",
            rememberMe: "Remember me",
            wgBackToApp: "BACK TO WIDGETY",
            wgHaveAccount: "ALREADY HAVE AN ACCOUNT?",
            wgLoginSubtitle: "Log in to install plugins, rate them and vote on the roadmap.",
            wgRegisterSubtitle: "Create your account and build your own dashboard.",
            // shown for a wrong password AND for a locked login (Keycloak does not tell which):
            // so whoever is locked out knows why the right password does not work
            invalidUserMessage:
                "Invalid username or password. After 3 wrong passwords the login is locked for 15 minutes, longer if it goes on.",
            // the login is locked: LoginLockNotice.tsx
            wgLockedTitle: "LOGIN LOCKED: TOO MANY WRONG PASSWORDS",
            wgLockedUntil: "You can try again at {0}",
            wgLockedText: "Until then the login is refused, even with the right password.",
            wgLockedOver: "The lock is over: you can try again now.",
            updatePasswordTitle: "NEW PASSWORD",
            logoutOtherSessions: "Log out from the other devices"
        }
    })
    .build();

type I18n = typeof ofTypeI18n;

export { useI18n, type I18n };
