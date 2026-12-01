import { useMemo } from "react";

/**
 * Simplified version of the web app's background (apps/web retro-background):
 * night sky, stars, striped sun, scrolling red grid, katakana, scanlines.
 */
export function RetroBackground() {
    // Same "random" stars at every render
    const stars = useMemo(() => {
        let seed = 7;
        const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
        return Array.from({ length: 70 }, () => ({
            left: rand() * 100,
            top: rand() * 58,
            size: rand() < 0.8 ? 2 : 3,
            delay: rand() * 4,
            duration: 2 + rand() * 4
        }));
    }, []);

    return (
        <div className="wg-bg" aria-hidden="true">
            <div className="wg-sky" />
            <div className="wg-stars">
                {stars.map((s, i) => (
                    <span
                        key={i}
                        className="wg-star"
                        style={{
                            left: `${s.left}%`,
                            top: `${s.top}%`,
                            width: s.size,
                            height: s.size,
                            animationDelay: `${s.delay}s`,
                            animationDuration: `${s.duration}s`
                        }}
                    />
                ))}
            </div>
            <div className="wg-sun" />
            <div className="wg-floor">
                <div className="wg-grid" />
            </div>
            <div className="wg-horizon" />
            <div className="wg-kanji">ウィジェッティ</div>
            <div className="wg-scanlines" />
            <div className="wg-vignette" />
        </div>
    );
}
