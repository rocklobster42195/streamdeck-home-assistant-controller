// Well-known icons that move themselves from one state to the other: a lock's shackle swings open,
// a garage door rolls up, a bulb grows its rays. Each is drawn in the MDI icon's own 24 × 24 grid and
// starts and ends as (nearly) the MDI icon, which takes over when it stands still. Only shapes Stream
// Deck's SVG renderer (Qt) is sure to know: no clip paths, masks, filters or percentages.
import {
    mdiDoorClosed,
    mdiDoorOpen,
    mdiFan,
    mdiFanOff,
    mdiGarage,
    mdiGarageOpen,
    mdiLightbulb,
    mdiLightbulbOn,
    mdiLightbulbOnOutline,
    mdiLightbulbOutline,
    mdiLock,
    mdiLockOpen,
    mdiLockOpenVariant,
    mdiToggleSwitch,
    mdiToggleSwitchOff,
    mdiToggleSwitchOffOutline,
    mdiToggleSwitchVariant,
    mdiToggleSwitchVariantOff,
    mdiWindowClosedVariant,
    mdiWindowOpenVariant,
    mdiWindowShutter,
    mdiWindowShutterOpen,
} from "@mdi/js";

/** The icon at `v`, from 0 (off, closed) to 1 (on, open), in the colour `c`. */
type Draw = (v: number, c: string) => string;

const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** Progress within a part of the way. */
const part = (v: number, a: number, b: number) => clamp((v - a) / (b - a));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const n = (v: number) => String(Math.round(v * 1000) / 1000);

const fill = (d: string, c: string, extra = "") => `<path d="${d}" fill="${c}"${extra}/>`;
const rect = (x: number, y: number, w: number, h: number, c: string) => (w > 0 && h > 0 ? `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${c}"/>` : "");
const alpha = (o: number) => ` opacity="${n(o)}"`;
const round = (x: number, y: number, w: number, h: number, r: number) =>
    `M${n(x + r)} ${n(y)}h${n(w - 2 * r)}a${n(r)} ${n(r)} 0 0 1 ${n(r)} ${n(r)}v${n(h - 2 * r)}a${n(r)} ${n(r)} 0 0 1 ${n(-r)} ${n(r)}h${n(2 * r - w)}a${n(r)} ${n(r)} 0 0 1 ${n(-r)} ${n(-r)}v${n(2 * r - h)}a${n(r)} ${n(r)} 0 0 1 ${n(r)} ${n(-r)}z`;
const HOLES = ' fill-rule="evenodd"';

/** An icon's separate shapes ("M…" each). */
const shapes = (d: string) => d.split(/(?=M)/);

const RAYS = [
    [12, 4, 12, 1],
    [17.7, 6.3, 19.8, 4.2],
    [20, 12, 23, 12],
    [4, 12, 1, 12],
    [6.3, 6.3, 4.2, 4.2],
];

/** The bulb moves down a little and lights up, then its rays grow. `lit`: the lit icon without its rays. */
function lamp(dark: string, lit: string): Draw {
    // The dark bulb is 14 wide and starts at y = 2, the lit one is 12 wide and starts at y = 6
    const ratio = 12 / 14;
    return (v, c) => {
        const q = easeInOut(part(v, 0, 0.6));
        const top = mix(2, 6, q);
        const size = mix(1, ratio, q);
        const [d, from, scale] = q < 0.5 ? [dark, 2, size] : [lit, 6, size / ratio];
        const grow = part(v, 0.35, 1);
        const rays = grow > 0 ? RAYS.map(([x, y, x2, y2]) => `<line x1="${x}" y1="${y}" x2="${n(mix(x, x2, grow))}" y2="${n(mix(y, y2, grow))}" stroke="${c}" stroke-width="2"/>`).join("") : "";
        const glow = Math.sin(Math.PI * v) * 0.45;
        return `<circle cx="12" cy="${n(top + 6 * size)}" r="${n(5 * size)}" fill="${c}"${alpha(glow)}/><g transform="translate(${n(12 - 12 * scale)} ${n(top - from * scale)}) scale(${n(scale)})">${fill(d, c)}</g>${rays}`;
    };
}

const LOCK_BODY = `${round(4, 8, 16, 14, 2)}M12 13a2 2 0 1 0 0 4a2 2 0 0 0 0-4z`;

/** The shackle jumps up, then swings round its right leg, as on "lock-open-variant". */
const lockSwing: Draw = (v, c) => {
    const swing = easeInOut(part(v, 0.3, 1));
    const lift = 2 * easeInOut(part(v, 0, 0.35)) * (1 - part(v, 0.65, 1));
    // Never quite edge-on, or it would vanish for a moment
    const turn = 1 - 2 * swing;
    const sx = Math.abs(turn) < 0.12 ? (turn < 0 ? -0.12 : 0.12) : turn;
    return `<g transform="translate(${n(-2 * swing)} 0)"><g transform="translate(${n(16 - 16 * sx)} 0) scale(${n(sx)} 1)"><path d="M8 ${n(8 - lift)}V${n(6 - lift)}a4 4 0 0 1 8 0V8" fill="none" stroke="${c}" stroke-width="2"/></g>${fill(LOCK_BODY, c, HOLES)}</g>`;
};

/** The shackle's left leg comes out, as on "lock-open". */
const lockLift: Draw = (v, c) => {
    const lift = 1.6 * Math.sin(Math.PI * part(v, 0, 0.8));
    return `<path d="M8 ${n(mix(8, 6, easeInOut(v)) - lift)}V${n(6 - lift)}a4 4 0 0 1 8 0V8" fill="none" stroke="${c}" stroke-width="2"/>${fill(LOCK_BODY, c, HOLES)}`;
};

/** Slats roll up behind the first one, the lowest first. */
function slats(frame: string, y0: number, count: number): Draw {
    return (v, c) => {
        const up = easeInOut(v) * 3 * (count - 1);
        let s = fill(frame, c);
        for (let i = 0; i < count; i++) s += rect(8, Math.min(y0 + 3 * i, Math.max(y0, y0 + 3 * (count - 1) - up)), 8, 2, c);
        return s;
    };
}

const fan: Draw = (v, c) => {
    const slash = part(v, 0, 0.3);
    const line = slash < 1 ? `<line x1="${n(mix(2.64, 19.4, slash))}" y1="${n(mix(4.64, 21.4, slash))}" x2="19.4" y2="21.4" stroke="${c}" stroke-width="1.8"/>` : "";
    return `<g transform="rotate(${n(540 * easeInOut(v))} 12 12)">${fill(mdiFan, c)}</g>${line}`;
};

const spin: Draw = (v, c) => `<g transform="rotate(${n(540 * easeInOut(v))} 12 12)">${fill(mdiFan, c)}</g>`;

/** A switch: the knob slides over while the body fills. `knob(t)` is its outline on the way. */
function toggle(body: (t: number) => string, inner: (grow: number) => string, knob: (t: number) => string): Draw {
    return (v, c) => {
        const at = knob(easeInOut(v));
        // The filling reaches a little under the frame, or a fine seam shows between them
        return `${fill(body(v) + inner(0), c, HOLES)}${fill(inner(0.3) + at, c, HOLES + alpha(v))}${fill(at, c, alpha(1 - v))}`;
    };
}

const circle = (x: number, y: number, r: number) => `M${n(x - r)} ${n(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const rocker = toggle(() => round(5, 1, 14, 22, 2), (g) => round(7 - g, 3 - g, 10 + 2 * g, 18 + 2 * g, 1), (t) => round(8, mix(16, 4, t), 8, 4, 1));
const pill = toggle((t) => round(1 + t, 6 + t, 22 - 2 * t, 12 - 2 * t, 6 - t), (g) => round(3 - g, 8 - g, 18 + 2 * g, 8 + 2 * g, 4 + g), (t) => circle(mix(7, 17, t), 12, 3));
/** Both states filled: only the knob slides. */
const pillFilled: Draw = (v, c) => fill(round(2, 7, 20, 10, 5) + circle(mix(7, 17, easeInOut(v)), 12, 3), c, HOLES);

/** The leaf swings from the opening on the right to the wall on the left. */
const door: Draw = (v, c) => {
    const swing = easeInOut(v);
    // How much of the leaf is seen: all of it, edge-on, all of it again on the other side
    const seen = 1 - 2 * swing;
    const frame = `${fill("M12 3H19C20.11 3 21 3.89 21 5V19H22V21H2V19H10V5C10 3.89 10.89 3 12 3M12 5V19H19V5H12Z", c, HOLES)}`;
    if (seen > 0) return `${frame}${seen < 1 ? rect(12 + 7 * seen - 0.6, 5, 0.6, 14, c) : ""}${rect(12 + 4 * seen, 11, 2 * seen, 2, c)}`;
    const w = -seen;
    return `${frame}${fill(`M10 5H${n(10 - 7 * w)}V19H10zM${n(10 - 5 * w)} 11h${n(2 * w)}v2h${n(-2 * w)}z`, c, HOLES)}`;
};

/** Both casements open, the bar in the middle parts. */
const windowOpens: Draw = (v, c) => {
    const o = easeInOut(v);
    const left = mix(11, 7, o);
    const wide = mix(1, 2, o);
    const right = 24 - left - wide;
    const frame = fill("M21 20V2H3V20H1V23H23V20H21M5 4H19V20H5Z", c, HOLES);
    return `${frame}${rect(left, 4, wide, 16, c)}${rect(right, 4, wide, 16, c)}${rect(5, 11, left - 5, 2, c)}${rect(right + wide, 11, 19 - right - wide, 2, c)}`;
};

const lamps = lamp(mdiLightbulbOutline, shapes(mdiLightbulbOnOutline).slice(5).join(""));

/** [off or closed, on or open, how it gets there] */
const LIVING: readonly [string, string, Draw][] = [
    [mdiLightbulbOutline, mdiLightbulbOnOutline, lamps],
    [mdiLightbulb, mdiLightbulbOn, lamp(mdiLightbulb, shapes(mdiLightbulbOn).slice(0, 2).join(""))],
    [mdiLock, mdiLockOpenVariant, lockSwing],
    [mdiLock, mdiLockOpen, lockLift],
    [mdiGarage, mdiGarageOpen, slats("M19 20H17V11H7V20H5V9L12 5L19 9Z", 12, 3)],
    [mdiWindowShutter, mdiWindowShutterOpen, slats("M3 4H21V8H19V20H17V8H7V20H5V8H3Z", 9, 4)],
    [mdiFanOff, mdiFan, fan],
    [mdiFan, mdiFan, spin],
    [mdiToggleSwitchVariantOff, mdiToggleSwitchVariant, rocker],
    [mdiToggleSwitchOffOutline, mdiToggleSwitch, pill],
    [mdiToggleSwitchOff, mdiToggleSwitch, pillFilled],
    [mdiDoorClosed, mdiDoorOpen, door],
    [mdiWindowClosedVariant, mdiWindowOpenVariant, windowOpens],
];

/** The pairs to offer in the settings, by the icons' names. */
export const LIVING_CHOICES = [
    { id: "lamp", off: { name: "mdiLightbulbOutline", path: mdiLightbulbOutline }, on: { name: "mdiLightbulbOnOutline", path: mdiLightbulbOnOutline } },
    { id: "lamp_filled", off: { name: "mdiLightbulb", path: mdiLightbulb }, on: { name: "mdiLightbulbOn", path: mdiLightbulbOn } },
    { id: "switch", off: { name: "mdiToggleSwitchVariantOff", path: mdiToggleSwitchVariantOff }, on: { name: "mdiToggleSwitchVariant", path: mdiToggleSwitchVariant } },
    { id: "toggle", off: { name: "mdiToggleSwitchOffOutline", path: mdiToggleSwitchOffOutline }, on: { name: "mdiToggleSwitch", path: mdiToggleSwitch } },
    { id: "fan", off: { name: "mdiFanOff", path: mdiFanOff }, on: { name: "mdiFan", path: mdiFan } },
    { id: "lock", off: { name: "mdiLock", path: mdiLock }, on: { name: "mdiLockOpenVariant", path: mdiLockOpenVariant } },
    { id: "garage", off: { name: "mdiGarage", path: mdiGarage }, on: { name: "mdiGarageOpen", path: mdiGarageOpen } },
    { id: "shutter", off: { name: "mdiWindowShutter", path: mdiWindowShutter }, on: { name: "mdiWindowShutterOpen", path: mdiWindowShutterOpen } },
    { id: "door", off: { name: "mdiDoorClosed", path: mdiDoorClosed }, on: { name: "mdiDoorOpen", path: mdiDoorOpen } },
    { id: "window", off: { name: "mdiWindowClosedVariant", path: mdiWindowClosedVariant }, on: { name: "mdiWindowOpenVariant", path: mdiWindowOpenVariant } },
] as const;

/** The off icon that belongs to an on icon, so that choosing only the lit bulb is enough. */
export function livingOff(on: string | undefined): string | undefined {
    return LIVING.find(([off, o]) => o === on && off !== on)?.[0];
}

/** Pairs that show how far something is open. */
const POSITIONS = new Set([mdiGarageOpen, mdiWindowShutterOpen, mdiDoorOpen, mdiWindowOpenVariant]);
/** The way back through easeInOut: a position is no movement, half open looks half open. */
const uneased = (p: number) => (p < 0.5 ? Math.cbrt(p / 4) : 1 - Math.cbrt(2 * (1 - p)) / 2);

/** An icon that shows how far it is open, `v` from 0 to 1; undefined when the two are no such pair. */
export function livingPosition(closed: string, open: string): Draw | undefined {
    const draw = POSITIONS.has(open) ? LIVING.find(([off, on]) => off === closed && on === open)?.[2] : undefined;
    return draw && ((v, c) => draw(uneased(clamp(v)), c));
}

/** How one icon turns into the other, `p` from 0 to 1; undefined when they aren't a pair that knows how. */
export function livingIcon(from: string, to: string): Draw | undefined {
    for (const [off, on, draw] of LIVING) {
        if (from === off && to === on) return draw;
        if (from === on && to === off) return (p, c) => draw(1 - p, c);
    }
    return undefined;
}
