// The Message key: a message as a small icon in its colour with the text under it, on a tinted plate
// with a frame; new ones flash (plate and ink swapped). Several: a count in the corner. Without a
// message a quiet grey icon.
import { KEY_ICON, KEY_TIERS, escapeXml, keyActiveFrame, keyActivePlate, keyIcon, keyLabel, keyOfflineBadge, keySvg, measureArialWidth, wrap } from "@rocklobster42195/streamdeck-kit";
import { FONT, SIZE } from "./svg";

export type MessageKeyView = {
    message?: { text: string; title?: string; count: number; flash: boolean };
    icon: string;
    color: string;
    label?: string;
    offline: boolean;
};

const FLASH_MS = 3000;
const BLINK_MS = 300;

/** Whether the key is lit `ms` after a message came; undefined once the flashing is over. */
export function flashAt(ms: number): boolean | undefined {
    return ms >= FLASH_MS ? undefined : Math.floor(ms / BLINK_MS) % 2 === 0;
}

const INK = "#111111";
const WIDTH = SIZE - 20;

/** The largest size at which the text fits into the lines; cut with "…" at the smallest. */
function fit(text: string, maxLines: number): { size: number; lines: string[] } {
    for (let size = 22; size > 15; size--) {
        const l = wrap(text, WIDTH, size, maxLines);
        if (l.join(" ") === text && l.every((x) => measureArialWidth(x, size, true) <= WIDTH)) return { size, lines: l };
    }
    return { size: 15, lines: wrap(text, WIDTH, 15, maxLines) };
}

export function renderMessageKey(v: MessageKeyView): string {
    const m = v.message;
    if (!m) {
        const ink = v.offline ? KEY_TIERS.unavailable : KEY_TIERS.off;
        const l = v.label ? keyLabel(v.label, ink) : undefined;
        return keySvg([keyIcon(v.icon, l?.place ?? KEY_ICON.full, ink), l?.svg ?? "", v.offline ? keyOfflineBadge() : ""]);
    }
    const ink = m.flash ? INK : v.color;
    const text = m.flash ? INK : "#ffffff";
    const line = (s: string, y: number, size: number, fill: string) =>
        `<text x="${SIZE / 2}" y="${y}" ${FONT} font-size="${size}" font-weight="700" fill="${fill}" text-anchor="middle">${escapeXml(s)}</text>`;
    const title = m.title ? wrap(m.title, WIDTH, 16, 1)[0] : undefined;
    const body = fit(m.text, title ? 2 : 3);
    const parts = [
        m.flash ? `<rect width="${SIZE}" height="${SIZE}" fill="${v.color}"/>` : keyActivePlate(v.color),
        keyIcon(v.icon, { size: 44, x: 50, y: 10 }, ink),
        title ? line(title, 74, 16, ink) : "",
        ...body.lines.map((s, i) => {
            // The lines sit in the middle of what is left under the icon (and title)
            const top = title ? 80 : 58;
            const height = body.lines.length * (body.size + 3);
            return line(s, Math.round(top + (134 - top - height) / 2 + body.size + i * (body.size + 3)), body.size, text);
        }),
        m.flash ? "" : keyActiveFrame(v.color),
    ];
    if (m.count > 1) parts.push(`<circle cx="120" cy="24" r="14" fill="${m.flash ? INK : v.color}"/>`, `<text x="120" y="30" ${FONT} font-size="17" font-weight="700" fill="${m.flash ? v.color : INK}" text-anchor="middle">${m.count}</text>`);
    return keySvg(parts);
}
