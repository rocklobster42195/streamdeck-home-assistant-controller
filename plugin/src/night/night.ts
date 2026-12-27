// Night mode: HA-C's own keys and dials darker, per Stream Deck (a plugin can't change the deck's
// brightness, and only draws on its own keys). Everything HA-C draws passes through show(), which
// keeps the last picture as drawn, so a new brightness can be applied at once without the actions
// knowing about it. Knows nothing of Stream Deck.
import { dimmed } from "../render/svg";

/** A key's image, or the items of a dial's layout. */
export type Picture = string | undefined | Record<string, unknown>;

type Shown = { deck: string; picture: Picture; send: (p: Picture) => Promise<unknown>; /** Colours were changed, so they have to be set back. */ recoloured: boolean };

const SVG = "data:image/svg+xml;base64,";
const WHITE = "#ffffff";

/** A rectangle over the whole picture, in numbers: Stream Deck takes "100%" for 100 units. */
function cover(root: string): string {
    const box = /\bviewBox="([^"]+)"/.exec(root)?.[1].trim().split(/[\s,]+/);
    const size = (name: string) => new RegExp(`\\s${name}="([\\d.]+)`).exec(root)?.[1] ?? "0";
    const [x, y, w, h] = box?.length === 4 ? box : ["0", "0", size("width"), size("height")];
    return `x="${x}" y="${y}" width="${w}" height="${h}"`;
}

/** The SVG with a dark layer over it, or (on a background that isn't ours) with fainter content. */
function dimSvg(uri: string, level: number, transparent = false): string {
    if (!uri.startsWith(SVG)) return uri;
    const svg = Buffer.from(uri.slice(SVG.length), "base64").toString("utf8");
    const open = svg.indexOf(">") + 1;
    const close = svg.lastIndexOf("</svg>");
    if (!open || close < open) return uri;
    const body = svg.slice(open, close);
    const dark = transparent ? `<g opacity="${level}">${body}</g>` : `${body}<rect ${cover(svg.slice(0, open))} fill="#000" opacity="${Math.round((1 - level) * 100) / 100}"/>`;
    return SVG + Buffer.from(svg.slice(0, open) + dark + svg.slice(close)).toString("base64");
}

/** The picture at a brightness from 0 to 1. */
export function dimPicture(p: Picture, level: number): Picture {
    if (p === undefined) return p;
    if (typeof p === "string") return dimSvg(p, level);
    if ("full-canvas" in p) return { ...p, "full-canvas": typeof p["full-canvas"] === "string" ? dimSvg(p["full-canvas"], level) : p["full-canvas"] };
    // Stream Deck's own bar layout: its texts and bar are coloured one by one
    const ink = dimmed(WHITE, level);
    const bar = p.indicator as { bar_fill_c?: string } | undefined;
    return {
        ...p,
        ...(typeof p.title === "string" ? { title: { value: p.title, color: ink } } : {}),
        ...(typeof p.icon === "string" ? { icon: level < 1 ? dimSvg(p.icon, level, true) : p.icon } : {}),
        ...(p.value && typeof p.value === "object" ? { value: { ...p.value, color: ink } } : {}),
        ...(bar?.bar_fill_c ? { indicator: { ...bar, bar_fill_c: dimmed(bar.bar_fill_c, level) } } : {}),
    };
}

export class Night {
    private readonly levels = new Map<string, number>();
    private readonly shown = new Map<string, Shown>();

    /** `ground`: a key's picture with the background the keys have right now (black or transparent). */
    constructor(private readonly ground: (key: string) => string = (key) => key) {}

    /** Draw on a key or dial, as dark as its deck is right now. */
    show(id: string, deck: string, picture: Picture, send: Shown["send"]): Promise<unknown> {
        const entry: Shown = { deck, picture, send, recoloured: this.shown.get(id)?.recoloured ?? false };
        this.shown.set(id, entry);
        return this.draw(entry);
    }

    /** The key or dial is gone. */
    forget(id: string): void {
        this.shown.delete(id);
    }

    /** A deck's brightness, 0 to 1 (1: day). */
    setLevel(deck: string, level: number): void {
        if ((this.levels.get(deck) ?? 1) === level) return;
        this.levels.set(deck, level);
        for (const entry of this.shown.values()) if (entry.deck === deck) this.draw(entry).catch(() => {});
    }

    /** The keys' background has changed. */
    redrawKeys(): void {
        for (const entry of this.shown.values()) if (typeof entry.picture === "string") this.draw(entry).catch(() => {});
    }

    private draw(entry: Shown): Promise<unknown> {
        const level = this.levels.get(entry.deck) ?? 1;
        // A key is one picture, a dial the items of its layout
        const picture = typeof entry.picture === "string" ? this.ground(entry.picture) : entry.picture;
        const bar = typeof entry.picture === "object" && !("full-canvas" in entry.picture);
        if (level === 1 && !(bar && entry.recoloured)) return entry.send(picture);
        if (bar) entry.recoloured = level < 1;
        return entry.send(dimPicture(picture, level));
    }
}
