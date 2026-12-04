import { useState } from "react";
import type { JSX } from "keycloakify/tools/JSX";
import type { LazyOrNot } from "keycloakify/tools/LazyOrNot";
import { getKcClsx } from "keycloakify/login/lib/kcClsx";
import type { UserProfileFormFieldsProps } from "keycloakify/login/UserProfileFormFieldsProps";
import type { PageProps } from "keycloakify/login/pages/PageProps";
import type { KcContext } from "../KcContext";
import type { I18n } from "../i18n";
import { PasswordRules } from "../PasswordRules";

type RegisterProps = PageProps<Extract<KcContext, { pageId: "register.ftl" }>, I18n> & {
    UserProfileFormFields: LazyOrNot<(props: UserProfileFormFieldsProps) => JSX.Element>;
    doMakeUserConfirmPassword: boolean;
};

/**
 * Sign-up page (register.ftl), simplified from keycloakify/login/pages/Register.tsx.
 * The fields come from Keycloak's user profile (username, password, confirm password); no email.
 * Under the password: its rules, lit while typing (Keycloak checks them anyway).
 * Below the form: "ALREADY HAVE AN ACCOUNT?" + LOGIN button, mirroring the login page.
 * (No reCAPTCHA or terms of service: they are not enabled in the realm.)
 */
export default function Register(props: RegisterProps) {
    const { kcContext, i18n, doUseDefaultCss, Template, classes, UserProfileFormFields, doMakeUserConfirmPassword } = props;

    const { kcClsx } = getKcClsx({ doUseDefaultCss, classes });
    const { messageHeader, url, messagesPerField } = kcContext;
    const { msg, msgStr, advancedMsg } = i18n;

    const [isFormSubmittable, setIsFormSubmittable] = useState(false);
    // the username, for the rule "not the username" (the password comes with AfterField)
    const [username, setUsername] = useState("");

    return (
        <Template
            kcContext={kcContext}
            i18n={i18n}
            doUseDefaultCss={doUseDefaultCss}
            classes={classes}
            headerNode={messageHeader !== undefined ? advancedMsg(messageHeader) : msg("registerTitle")}
            displayMessage={messagesPerField.exists("global")}
            displayRequiredFields
            displayInfo
            infoNode={
                <div id="kc-registration">
                    <span>
                        {msg("wgHaveAccount")} <a href={url.loginUrl}>{msg("doLogIn")}</a>
                    </span>
                </div>
            }
        >
            <form
                id="kc-register-form"
                className={kcClsx("kcFormClass")}
                action={url.registrationAction}
                method="post"
                onInput={event => {
                    const input = event.target as HTMLInputElement;
                    if (input.name === "username") setUsername(input.value);
                }}
            >
                <UserProfileFormFields
                    kcContext={kcContext}
                    i18n={i18n}
                    kcClsx={kcClsx}
                    onIsFormSubmittableValueChange={setIsFormSubmittable}
                    doMakeUserConfirmPassword={doMakeUserConfirmPassword}
                    AfterField={({ attribute, valueOrValues }) =>
                        attribute.name === "password" ? (
                            <PasswordRules password={typeof valueOrValues === "string" ? valueOrValues : ""} username={username} />
                        ) : null
                    }
                />
                <div id="kc-form-buttons" className={kcClsx("kcFormGroupClass")}>
                    <input
                        disabled={!isFormSubmittable}
                        className={kcClsx("kcButtonClass", "kcButtonPrimaryClass", "kcButtonBlockClass", "kcButtonLargeClass")}
                        type="submit"
                        value={msgStr("doRegister")}
                    />
                </div>
            </form>
        </Template>
    );
}
