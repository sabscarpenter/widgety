import { useEffect } from "react";
import { kcSanitize } from "keycloakify/lib/kcSanitize";
import { getKcClsx } from "keycloakify/login/lib/kcClsx";
import type { TemplateProps } from "keycloakify/login/TemplateProps";
import { useInitialize } from "keycloakify/login/Template.useInitialize";
import { useSetClassName } from "keycloakify/tools/useSetClassName";
import type { I18n } from "./i18n";
import type { KcContext } from "./KcContext";
import { LoginLockNotice, useLoginLock } from "./LoginLockNotice";
import { RetroBackground } from "./RetroBackground";

/** Japanese subtitle shown under the title of each page. */
const JP_BY_PAGE: Partial<Record<KcContext["pageId"], string>> = {
    "login.ftl": "ログイン",
    "register.ftl": "とうろく",
    "login-reset-password.ftl": "パスワード",
    "login-update-password.ftl": "パスワード",
    "login-update-profile.ftl": "プロフィール",
    "logout-confirm.ftl": "ログアウト",
    "error.ftl": "エラー",
    "info.ftl": "おしらせ",
    "login-page-expired.ftl": "じかんぎれ"
};

/**
 * Frame shared by all the Keycloak pages: retro background, Widgety logo and a
 * pixel-bordered card (same look as the web app's sidebar and login panel).
 * Based on keycloakify/login/Template.tsx, with the same features.
 */
export default function Template(props: TemplateProps<KcContext, I18n>) {
    const {
        displayInfo = false,
        displayMessage = true,
        displayRequiredFields = false,
        headerNode,
        socialProvidersNode = null,
        infoNode = null,
        documentTitle,
        bodyClassName,
        kcContext,
        i18n,
        doUseDefaultCss,
        classes,
        children
    } = props;

    const { kcClsx } = getKcClsx({ doUseDefaultCss, classes });
    const { msg, msgStr, currentLanguage, enabledLanguages } = i18n;
    const { realm, auth, url, message, isAppInitiatedAction, client, pageId } = kcContext;

    useEffect(() => {
        document.title = documentTitle ?? `${msgStr("loginAccountTitle")} · ${realm.displayName || realm.name}`;
    }, []);

    useSetClassName({ qualifiedName: "html", className: kcClsx("kcHtmlClass") });
    useSetClassName({ qualifiedName: "body", className: bodyClassName ?? kcClsx("kcBodyClass") });

    const { isReadyToRender } = useInitialize({ kcContext, doUseDefaultCss });
    // after a failed login: is the account locked by too many wrong passwords?
    const lockedUntil = useLoginLock(kcContext);
    if (!isReadyToRender) return null;

    const subtitle =
        pageId === "login.ftl" ? msg("wgLoginSubtitle") : pageId === "register.ftl" ? msg("wgRegisterSubtitle") : null;

    // Address of the web app (client "Home URL" in Keycloak), used by the "back" link
    const appUrl = (client as { baseUrl?: string }).baseUrl;

    const showUsername = auth !== undefined && auth.showUsername && !auth.showResetCredentials;

    return (
        <>
            <RetroBackground />

            <main className="wg-page">
                <div className="wg-brand">
                    <span className="wg-brand-text" data-text="WIDGETY">
                        WIDGETY
                    </span>
                    <span className="wg-brand-jp">ウィジェッティ</span>
                </div>

                <div className="wg-frame">
                    <div className={`wg-card ${kcClsx("kcFormCardClass")}`}>
                        <header className="wg-head">
                            {showUsername ? (
                                <div id="kc-username" className="wg-username">
                                    <span className="wg-label">USER</span>
                                    <span id="kc-attempted-username">{auth.attemptedUsername}</span>
                                    <a id="reset-login" href={url.loginRestartFlowUrl} title={msgStr("restartLoginTooltip")}>
                                        {msg("restartLoginTooltip")}
                                    </a>
                                </div>
                            ) : (
                                <h1 id="kc-page-title" className="wg-title">
                                    {headerNode}
                                </h1>
                            )}
                            <span className="wg-jp">{JP_BY_PAGE[pageId] ?? "ウィジェッティ"}</span>
                            {subtitle && (
                                <p className="wg-subtitle">
                                    {subtitle}
                                    <span className="wg-cursor" aria-hidden="true" />
                                </p>
                            )}
                            {displayRequiredFields && (
                                <p className="wg-required">
                                    <span className="required">*</span> {msg("requiredFields")}
                                </p>
                            )}
                        </header>

                        {enabledLanguages.length > 1 && (
                            <nav id="kc-locale" className="wg-locale" aria-label={msgStr("languages")}>
                                {enabledLanguages.map(({ languageTag, label, href }) => (
                                    <a key={languageTag} href={href} aria-current={label === currentLanguage.label ? "true" : undefined}>
                                        {label}
                                    </a>
                                ))}
                            </nav>
                        )}

                        <div id="kc-content" className={lockedUntil ? "wg-locked" : undefined}>
                            {lockedUntil && <LoginLockNotice until={lockedUntil} i18n={i18n} />}

                            {/* App-initiated actions should not see warnings about completing the action during login */}
                            {displayMessage && message !== undefined && (message.type !== "warning" || !isAppInitiatedAction) && (
                                <div className={`wg-alert wg-alert-${message.type} ${kcClsx("kcAlertClass")}`} role="alert">
                                    <span className="wg-alert-icon" aria-hidden="true">
                                        {message.type === "success" ? "✓" : "!"}
                                    </span>
                                    <span
                                        className={kcClsx("kcAlertTitleClass")}
                                        dangerouslySetInnerHTML={{ __html: kcSanitize(message.summary) }}
                                    />
                                </div>
                            )}

                            {children}

                            {auth !== undefined && auth.showTryAnotherWayLink && (
                                <form id="kc-select-try-another-way-form" action={url.loginAction} method="post">
                                    <input type="hidden" name="tryAnotherWay" value="on" />
                                    <button type="submit" className="wg-link-button" id="try-another-way">
                                        {msg("doTryAnotherWay")}
                                    </button>
                                </form>
                            )}

                            {socialProvidersNode}

                            {displayInfo && (
                                <div id="kc-info" className={kcClsx("kcSignUpClass")}>
                                    <div id="kc-info-wrapper" className={kcClsx("kcInfoAreaWrapperClass")}>
                                        {infoNode}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {appUrl && (
                    <a className="wg-back" href={appUrl}>
                        {msg("wgBackToApp")}
                    </a>
                )}
            </main>
        </>
    );
}
