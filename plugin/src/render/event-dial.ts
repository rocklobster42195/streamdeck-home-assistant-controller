// The Event dial's display (200×100): icon and name, and for a moment what it just reported.
import { dialOfflineBadge, KEY_TIERS, mdi, stripImage, text } from "@rocklobster42195/streamdeck-kit";

export function renderEventDial(v: { icon: string; color: string; label?: string; offline: boolean; last?: string }): string {
    const ink = v.offline ? KEY_TIERS.unavailable : v.color;
    const parts = [mdi(v.icon, 16, 26, 48, ink)];
    if (v.label) parts.push(text(78, v.last ? 46 : 57, v.label, { size: 18, color: v.offline ? ink : "#ffffff", weight: "bold", maxWidth: 116 }));
    if (v.last) parts.push(text(78, v.label ? 70 : 57, v.last, { size: 15, color: ink, maxWidth: 116 }));
    if (v.offline) parts.push(dialOfflineBadge());
    return stripImage(parts);
}
