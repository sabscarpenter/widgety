import { Suspense, lazy } from "react";
import type { ClassKey } from "keycloakify/login";
import DefaultPage from "keycloakify/login/DefaultPage";
import type { KcContext } from "./KcContext";
import { useI18n } from "./i18n";
import Template from "./Template";
import "./main.css";

const UserProfileFormFields = lazy(() => import("keycloakify/login/UserProfileFormFields"));
const Register = lazy(() => import("./pages/Register"));
const LoginUpdatePassword = lazy(() => import("./pages/LoginUpdatePassword"));

/** Registration asks the password twice. */
const doMakeUserConfirmPassword = true;

/**
 * Every Keycloak page (login, errors, expired session...) uses Keycloakify's default page
 * with OUR Template and OUR CSS (main.css); the sign-up and the new-password pages are our own
 * (pages/Register.tsx, pages/LoginUpdatePassword.tsx: they show the rules of the password).
 * Keycloak's own CSS (Patternfly) is turned off with doUseDefaultCss={false}.
 */
export default function KcPage(props: { kcContext: KcContext }) {
    const { kcContext } = props;
    const { i18n } = useI18n({ kcContext });

    return (
        <Suspense>
            {kcContext.pageId === "register.ftl" ? (
                <Register
                    kcContext={kcContext}
                    i18n={i18n}
                    classes={classes}
                    Template={Template}
                    doUseDefaultCss={false}
                    UserProfileFormFields={UserProfileFormFields}
                    doMakeUserConfirmPassword={doMakeUserConfirmPassword}
                />
            ) : kcContext.pageId === "login-update-password.ftl" ? (
                <LoginUpdatePassword kcContext={kcContext} i18n={i18n} classes={classes} Template={Template} doUseDefaultCss={false} />
            ) : (
                <DefaultPage
                    kcContext={kcContext}
                    i18n={i18n}
                    classes={classes}
                    Template={Template}
                    doUseDefaultCss={false}
                    UserProfileFormFields={UserProfileFormFields}
                    doMakeUserConfirmPassword={doMakeUserConfirmPassword}
                />
            )}
        </Suspense>
    );
}

/**
 * Elements always get their class key as class name (e.g. "kcInputClass"):
 * main.css styles those directly, so no mapping is needed here.
 */
const classes = {} satisfies { [key in ClassKey]?: string };
