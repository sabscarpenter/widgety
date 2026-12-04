import { useEffect, useState } from "react";
import type { I18n } from "./i18n";
import type { KcContext } from "./KcContext";

/**
 * Keycloak answers a locked login (too many wrong passwords) with the same
 * "invalid username or password" of a wrong password, even when the password is right.
 * So after a failed login the page asks the API (GET /login-lock) whether the account
 * is locked and until when: `null` if not locked, or if the API does not answer.
 */
export function useLoginLock(kcContext: KcContext): Date | null {
    const username = kcContext.pageId === "login.ftl" && kcContext.message?.type === "error" ? kcContext.login.username : undefined;
    const apiUrl = kcContext.properties.WIDGETY_API_URL;
    const [until, setUntil] = useState<Date | null>(null);

    useEffect(() => {
        if (!username || !apiUrl) return;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        fetch(`${apiUrl.replace(/\/$/, "")}/login-lock?${new URLSearchParams({ username })}`, { signal: controller.signal })
            .then(response => (response.ok ? (response.json() as Promise<{ lockedUntil: string | null }>) : null))
            .then(answer => {
                const end = answer?.lockedUntil ? new Date(answer.lockedUntil) : null;
                setUntil(end && end.getTime() > Date.now() ? end : null);
            })
            .catch(() => setUntil(null))
            .finally(() => clearTimeout(timer));
        return () => controller.abort();
    }, [username, apiUrl]);

    return until;
}

/** "LOGIN LOCKED" box with the time the lock ends and a countdown. */
export function LoginLockNotice(props: { until: Date; i18n: I18n }) {
    const { until, i18n } = props;
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        const tick = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(tick);
    }, []);

    const left = Math.max(0, Math.ceil((until.getTime() - now) / 1000));
    const at = until.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    return (
        <div className="wg-alert wg-alert-error wg-lock" role="alert">
            <span className="wg-alert-icon" aria-hidden="true">
                !
            </span>
            {left > 0 ? (
                <span>
                    <strong className="wg-lock-title">{i18n.msgStr("wgLockedTitle")}</strong>
                    <span className="wg-lock-time">
                        {i18n.msgStr("wgLockedUntil", at)} <span className="wg-lock-left">({duration(left)})</span>
                    </span>
                    {i18n.msgStr("wgLockedText")}
                </span>
            ) : (
                <span>{i18n.msgStr("wgLockedOver")}</span>
            )}
        </div>
    );
}

/** 5400 -> "1 h 30 min", 892 -> "14 min 52 s", 40 -> "40 s". */
function duration(seconds: number): string {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (h > 0) return `${h} h ${m} min`;
    if (m > 0) return `${m} min ${s} s`;
    return `${s} s`;
}
