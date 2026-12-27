// From one key picture to the next (grill 2026-12-27): the plate, frame and texts cross-fade, the
// icon moves itself when it is a well-known pair (living.ts), any other zooms through: the old one
// shrinks away, the new one springs in. Works on the finished pictures: the icon is the first large
// path in them, so the key renderers know nothing of it. Knows nothing of Stream Deck or Home
// Assistant, to move into the kit later.
import { FrameTicker } from "@rocklobster42195/streamdeck-kit";
import { livingIcon, livingPosition } from "./living";

const LIVING_MS = 500;
const ZOOM_MS = 350;
const FRAME_MS = 40;
/** Badges and small icons are drawn below this scale (an MDI path is 24 wide). */
const MIN_SCALE = 1.6;

const SVG = "data:image/svg+xml;base64,";

type Icon = { path: string; color: string; opacity: number; x: number; y: number; scale: number };
type Parsed = { open: string; rest: string; icon?: Icon };

const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

/** A picture taken apart: its large icon, and everything else. */
export function takeApart(uri: string): Parsed | undefined {
    if (!uri.startsWith(SVG)) return undefined;
    const svg = Buffer.from(uri.slice(SVG.length), "base64").toString("utf8");
    const start = svg.indexOf(">") + 1;
    const end = svg.lastIndexOf("</svg>");
    if (!start || end < start) return undefined;
    const open = svg.slice(0, start);
    const body = svg.slice(start, end);
    for (const m of body.matchAll(/<path\b[^>]*\/>/g)) {
        const at = /^translate\(([-\d.]+)[ ,]([-\d.]+)\) scale\(([\d.]+)\)$/.exec(attr(m[0], "transform") ?? "");
        const path = attr(m[0], "d");
        if (!at || !path || Number(at[3]) < MIN_SCALE) continue;
        const icon = { path, color: attr(m[0], "fill") ?? "#ffffff", opacity: Number(attr(m[0], "opacity") ?? 1), x: Number(at[1]), y: Number(at[2]), scale: Number(at[3]) };
        return { open, rest: body.slice(0, m.index) + body.slice(m.index + m[0].length), icon };
    }
    return { open, rest: body };
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const n = (v: number) => String(Math.round(v * 1000) / 1000);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
/** Runs a little past the end and comes back. */
const spring = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

function mixColor(a: string, b: string, t: number): string {
    const rgb = (c: string) => /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c)?.slice(1).map((h) => parseInt(h, 16));
    const [x, y] = [rgb(a), rgb(b)];
    if (!x || !y) return t < 0.5 ? a : b;
    return `#${x.map((v, i) => Math.round(mix(v, y[i], t)).toString(16).padStart(2, "0")).join("")}`;
}

const path = (i: Icon, color: string) => `<path d="${i.path}" fill="${color}"/>`;

/** The icon's middle stays where it is while it is drawn smaller or larger. */
function zoomed(i: Icon, factor: number, opacity: number, color: string): string {
    const s = i.scale * factor;
    const shift = 12 * (i.scale - s);
    return opacity <= 0 ? "" : `<g opacity="${n(opacity)}" transform="translate(${n(i.x + shift)} ${n(i.y + shift)}) scale(${n(s)})">${path(i, color)}</g>`;
}

/** How long the way from one picture to the other takes; 0: there is no icon to move. */
export function transitionMs(from: Parsed, to: Parsed): number {
    if (!from.icon || !to.icon) return 0;
    return livingIcon(from.icon.path, to.icon.path) ? LIVING_MS : ZOOM_MS;
}

/**
 * The picture on the way, `p` from 0 (the old one) to 1 (the new one). `bare`: the keys have no ground
 * that would hide the old texts under the new ones, so they fade out themselves.
 */
export function between(from: Parsed, to: Parsed, p: number, bare = false): string {
    const a = from.icon!;
    const b = to.icon!;
    const color = mixColor(a.color, b.color, p);
    const living = livingIcon(a.path, b.path);
    let icon: string;
    if (living) {
        const t = easeOut(p);
        icon = `<g opacity="${n(mix(a.opacity, b.opacity, t))}" transform="translate(${n(mix(a.x, b.x, t))} ${n(mix(a.y, b.y, t))}) scale(${n(mix(a.scale, b.scale, t))})">${living(p, color)}</g>`;
    } else if (a.path === b.path) {
        // The same icon in another colour: it only gives way for a moment
        icon = zoomed(b, 1 - 0.14 * Math.sin(Math.PI * p), mix(a.opacity, b.opacity, p), color);
    } else {
        const leave = clamp(p / 0.4);
        const come = clamp((p - 0.35) / 0.65);
        icon = zoomed(a, 1 - 0.35 * leave, a.opacity * (1 - leave), color) + (come > 0 ? zoomed(b, 0.65 + 0.35 * spring(come), b.opacity * clamp(come * 2.5), color) : "");
    }
    const old = !bare ? from.rest : from.rest === to.rest ? "" : `<g opacity="${n(1 - p)}">${from.rest}</g>`;
    const next = bare && from.rest === to.rest ? to.rest : `<g opacity="${n(p)}">${to.rest}</g>`;
    const svg = `${to.open}${old}${next}${icon}</svg>`;
    return SVG + Buffer.from(svg).toString("base64");
}

/** The picture with its icon as far open as `position` (0–1); unchanged when its icons can't show that. */
export function atPosition(image: string, closed: string, open: string, position: number): string {
    const draw = livingPosition(closed, open);
    const parts = draw && takeApart(image);
    if (!draw || !parts?.icon) return image;
    const { x, y, scale, opacity, color } = parts.icon;
    const place = `opacity="${n(opacity)}" transform="translate(${n(x)} ${n(y)}) scale(${n(scale)})"`;
    // At its ends it is the icon itself, whichever of the two the picture had
    const end = position <= 0 ? closed : position >= 1 ? open : undefined;
    const icon = end ? `<path d="${end}" fill="${color}" ${place}/>` : `<g ${place}>${draw(position, color)}</g>`;
    return SVG + Buffer.from(`${parts.open}${parts.rest}${icon}</svg>`).toString("base64");
}

type Key = {
    /** The picture as it is (or will be) at rest, and the state it shows. */
    image: string;
    state: string | undefined;
    way?: { from: string; since: number; ms: number };
    draw: (image: string) => void;
};

/** The keys on the deck: give it every new picture with its state, it draws it, animated when the state changed. */
export class Transitions {
    /** The user's setting. */
    enabled = true;
    /** The keys' background is transparent. */
    bare = false;
    private readonly keys = new Map<string, Key>();
    private readonly frames = new FrameTicker(FRAME_MS);

    constructor(private readonly now: () => number = Date.now) {}

    /** `state` undefined: a picture without one (offline, a question), which comes and goes at once. */
    show(id: string, image: string, state: string | undefined, draw: (image: string) => void): void {
        const old = this.keys.get(id);
        const key: Key = { image, state, draw, way: old?.way };
        this.keys.set(id, key);
        if (old && this.enabled && state !== undefined && old.state !== undefined && state !== old.state) key.way = this.start(old, image);
        else if (state === undefined || state !== old?.state) key.way = undefined;
        if (!key.way) {
            this.frames.stop(id);
            return draw(image);
        }
        this.frames.run(id, () => this.frame(id));
        this.frame(id);
    }

    /** The next picture comes without a transition (other settings, other icons). */
    cut(id: string): void {
        const key = this.keys.get(id);
        if (key) key.state = undefined;
    }

    forget(id: string): void {
        this.keys.delete(id);
        this.frames.stop(id);
    }

    private start(old: Key, image: string): Key["way"] {
        const now = this.now();
        const p = old.way ? clamp((now - old.way.since) / old.way.ms) : 1;
        // Back before it got there: the same way back from where it is
        const back = old.way && p < 1 && takeApart(old.way.from)?.icon?.path === takeApart(image)?.icon?.path;
        const from = back || p >= 0.5 ? old.image : old.way!.from;
        const [a, b] = [takeApart(from), takeApart(image)];
        const ms = a && b ? transitionMs(a, b) : 0;
        return ms ? { from, ms, since: back ? now - (1 - p) * ms : now } : undefined;
    }

    /** Draws the picture of this moment; false when it has arrived. */
    private frame(id: string): boolean {
        const key = this.keys.get(id);
        if (!key?.way) return false;
        const p = (this.now() - key.way.since) / key.way.ms;
        const [a, b] = [takeApart(key.way.from), takeApart(key.image)];
        if (p < 1 && a?.icon && b?.icon) {
            key.draw(between(a, b, Math.max(0, p), this.bare));
            return true;
        }
        key.way = undefined;
        key.draw(key.image);
        return false;
    }
}
