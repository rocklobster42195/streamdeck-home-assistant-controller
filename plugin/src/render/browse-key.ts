// A key that shows a state to choose, not the one it is in: the state's icon, name and colour with a
// pulsing frame; the dot of the real state is filled, the shown one's has a ring. While the key is
// held the frame fills once round, and the state is selected when it is full.
import { KEY_SIZE, keyCaption, keyIcon, keySvg } from "@rocklobster42195/streamdeck-kit";

export type BrowseKeyView = {
    /** The state shown, and the real one (-1: none of them). */
    index: number;
    current: number;
    count: number;
    icon: string;
    color: string;
    text: string;
    /** The frame's opacity right now (0–1, see pulseAt). */
    pulse: number;
    /** How much of the time to hold is over (0–1). */
    held: number;
};

const INSET = 5;
const RADIUS = 14;
const SIDE = KEY_SIZE - 2 * INSET;
const STRAIGHT = SIDE - 2 * RADIUS;
const LENGTH = 4 * STRAIGHT + 2 * Math.PI * RADIUS;
/** The frame clockwise from the middle of the top edge. */
const FRAME = `M${KEY_SIZE / 2} ${INSET}h${STRAIGHT / 2}a${RADIUS} ${RADIUS} 0 0 1 ${RADIUS} ${RADIUS}v${STRAIGHT}a${RADIUS} ${RADIUS} 0 0 1 ${-RADIUS} ${RADIUS}h${-STRAIGHT}a${RADIUS} ${RADIUS} 0 0 1 ${-RADIUS} ${-RADIUS}v${-STRAIGHT}a${RADIUS} ${RADIUS} 0 0 1 ${RADIUS} ${-RADIUS}z`;

export function renderBrowseKey(v: BrowseKeyView): string {
    const frame = (opacity: number, extra = "") => `<path d="${FRAME}" fill="none" stroke="${v.color}" stroke-width="5" opacity="${opacity}"${extra}/>`;
    const parts = [keyIcon(v.icon, { size: 72, x: 36, y: 10 }, v.color), keyCaption(v.text, "#FFFFFF", { y: 104, max: 22, min: 13 })];
    if (v.held > 0) parts.push(frame(0.25), frame(1, ` stroke-dasharray="${(v.held * LENGTH).toFixed(1)} ${LENGTH.toFixed(1)}"`));
    else parts.push(frame(v.pulse));
    const n = Math.min(v.count, 8);
    const gap = 14;
    const x0 = KEY_SIZE / 2 - ((n - 1) * gap) / 2;
    for (let i = 0; i < n; i++) {
        const x = x0 + i * gap;
        parts.push(`<circle cx="${x}" cy="121" r="3.5" fill="${i === v.current ? "#ffffff" : "#4a4a50"}"/>`);
        if (i === v.index) parts.push(`<circle cx="${x}" cy="121" r="6" fill="none" stroke="${v.color}" stroke-width="2"/>`);
    }
    return keySvg(parts);
}
