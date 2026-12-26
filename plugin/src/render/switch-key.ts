// The Switch key in the family's look (the kit's key style, as MA-C): the state's icon large;
// on: in its colour on a tinted plate with a rounded frame, off: grey, or the same way in a colour of
// its own (a door that isn't locked). The name as a bold caption
// under the icon, an optional value line ("42 W") under that. Unknown state: grey with a question
// mark; offline: dimmed with a cloud badge; nothing set up: a hint.
import { KEY_ICON, KEY_TIERS, keyActiveFrame, keyActivePlate, keyCaption, keyIcon, keyLabel, keyOfflineBadge, keySvg } from "@rocklobster42195/streamdeck-kit";
import { mdiHelpCircleOutline, mdiLightbulbOnOutline } from "@mdi/js";
import type { SwitchState } from "../mqtt/switch-state";
import { BG, icon, lines, SIZE, svgUri } from "./svg";

export type SwitchKeyView = {
    state: SwitchState;
    offline: boolean;
    /** MDI paths for on and off. */
    iconOn: string;
    iconOff: string;
    colorOn: string;
    /** Colour while off; without one the key is grey. */
    colorOff?: string;
    label?: string;
    /** On its way there (a lock's motor runs): the icon's opacity right now, see pulseAt(). */
    pulse?: number;
    /** Value line with its unit, e.g. "42 W". */
    value?: string;
    /** Names in the key's colour instead of white (an option in the settings window). */
    colorCaption?: boolean;
};

const OFF_INK = KEY_TIERS.off;
const PULSE_MS = 1200;

/** The icon's opacity `ms` after the movement began: from full down to a third and back, over and over. */
export function pulseAt(ms: number): number {
    return Math.round((0.675 + 0.325 * Math.cos((2 * Math.PI * ms) / PULSE_MS)) * 100) / 100;
}

export function renderSwitchKey(v: SwitchKeyView): string {
    // The state's colour; none: grey (off without a colour, unknown, offline)
    const color = v.offline ? undefined : v.state === "on" ? v.colorOn : v.state === "off" ? v.colorOff : undefined;
    const label = v.label?.trim();
    const value = v.value?.trim();
    const ink = v.offline ? KEY_TIERS.unavailable : (color ?? OFF_INK);
    const path = v.state === "on" ? v.iconOn : v.iconOff;
    // Names white (readable on every colour) or in the key's colour; grey without a colour
    const text = v.offline ? KEY_TIERS.unavailable : color ? (v.colorCaption ? color : "#FFFFFF") : v.colorCaption ? OFF_INK : "#c8c8cc";
    const parts: string[] = [];
    if (color) parts.push(keyActivePlate(color));
    if (label && value) {
        // Two lines: a smaller icon, the name and the value under it
        parts.push(keyIcon(path, KEY_ICON.twoLines, ink, v.pulse));
        parts.push(keyCaption(label, text, { y: 98, max: 20, min: 13 }));
        parts.push(keyCaption(value, text, { y: 128, max: 24, min: 14 }));
    } else if (label || value) {
        const l = keyLabel((label || value)!, text);
        parts.push(keyIcon(path, l.place, ink, v.pulse), l.svg);
    } else parts.push(keyIcon(path, KEY_ICON.full, ink, v.pulse));
    if (v.state === "unknown" && !v.offline) parts.push(icon(mdiHelpCircleOutline, SIZE - 42, 8, 32, "#c8c8cc"));
    if (v.offline) parts.push(keyOfflineBadge());
    if (color) parts.push(keyActiveFrame(color));
    return keySvg(parts, BG);
}

/** Not set up yet, or no broker: an icon and a short text. */
export function renderKeyHint(text: string, path = mdiLightbulbOnOutline, warn = false): string {
    return svgUri([`<rect width="${SIZE}" height="${SIZE}" fill="${BG}"/>`, icon(path, 48, 22, 48, warn ? "#ff6b6b" : OFF_INK), ...lines(text, 96, 16, "#c8c8cc", 2, 400)]);
}
