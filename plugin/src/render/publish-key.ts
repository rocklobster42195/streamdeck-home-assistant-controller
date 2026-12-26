// The Trigger key (formerly Publish): its icon in its colour and the name below. Armed (waiting for the confirming
// second press): filled with the colour and "Press again". Offline: dimmed with a cloud badge.
import { KEY_ICON, KEY_TIERS, keyIcon, keyLabel, keyOfflineBadge } from "@rocklobster42195/streamdeck-kit";
import { renderArmedKey } from "./armed-key";
import { BG, SIZE, svgUri } from "./svg";

export type PublishKeyView = {
    icon: string;
    color: string;
    label?: string;
    armed: boolean;
    /** Text while armed ("Press again"). */
    armedText: string;
    offline: boolean;
    /** The name in the key's colour instead of white. */
    colorCaption?: boolean;
};

export function renderPublishKey(v: PublishKeyView): string {
    if (v.armed) return renderArmedKey(v.icon, v.color, v.armedText);
    const label = v.label?.trim();
    const parts = [`<rect width="${SIZE}" height="${SIZE}" fill="${BG}"/>`];
    // The family's look (the kit's key style): the icon large, the name as a bold caption under it
    const ink = v.offline ? KEY_TIERS.unavailable : v.color;
    if (label) {
        const l = keyLabel(label, v.offline ? ink : v.colorCaption ? v.color : "#FFFFFF");
        parts.push(keyIcon(v.icon, l.place, ink), l.svg);
    } else parts.push(keyIcon(v.icon, KEY_ICON.full, ink));
    if (v.offline) parts.push(keyOfflineBadge());
    return svgUri(parts);
}
