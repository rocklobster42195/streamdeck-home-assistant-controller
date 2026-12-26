// Covers, without Stream Deck: which way each one moved last (also from a wall switch), what a press
// does next (stop while it moves, else the other way), and the positions the Multi-state key steps
// through.
import type { HassEntities, HassEntity } from "home-assistant-js-websocket";
import { domainOf, settable } from "./entities";

/** Feature bit of covers that can stop on the way. */
const STOP = 8;
/** A cover that says "opening" for longer than this is stuck saying so. */
const MAX_MOVING_MS = 180_000;
/** How far a reported position may be off a state's (motors stop a little early or late). */
const TOLERANCE = 2;

const position = (e: HassEntity): number | undefined => (typeof e.attributes.current_position === "number" ? e.attributes.current_position : undefined);

export function stoppable(e: HassEntity | undefined): boolean {
    return !!e && domainOf(e.entity_id) === "cover" && (Number(e.attributes.supported_features) & STOP) !== 0;
}

/** Remembers every cover's last movement. */
export class CoverMotion {
    private readonly last = new Map<string, { state: string; since: number; moving: boolean }>();

    track(entities: HassEntities, now = Date.now()): void {
        for (const id in entities) {
            if (!id.startsWith("cover.")) continue;
            const state = entities[id].state;
            const before = this.last.get(id);
            if (state === "opening" || state === "closing") {
                if (!before?.moving || before.state !== state) this.last.set(id, { state, since: now, moving: true });
            } else if (before?.moving) before.moving = false;
        }
    }

    moving(id: string, now = Date.now()): boolean {
        const m = this.last.get(id);
        return !!m?.moving && now - m.since < MAX_MOVING_MS;
    }

    /** It stands partly open after closing: the next press opens it again. */
    stoppedClosing(e: HassEntity): boolean {
        const m = this.last.get(e.entity_id);
        return e.state === "open" && position(e) !== 100 && !!m && !m.moving && m.state === "closing";
    }
}

/** The Multi-state key's states for a cover: open, half way when it can, closed. */
export function coverOptions(e: HassEntity): string[] {
    return settable(e) ? ["open", "50", "closed"] : ["open", "closed"];
}

/** A position in percent ("50"); undefined for "open", "closed" and anything else. */
export function coverPosition(option: string): number | undefined {
    const n = option.trim() === "" ? NaN : Number(option);
    return n >= 0 && n <= 100 ? n : undefined;
}

export function coverCall(option: string): { domain: string; service: string; data: Record<string, unknown> } | undefined {
    if (option === "open" || option === "closed") return { domain: "cover", service: option === "open" ? "open_cover" : "close_cover", data: {} };
    const p = coverPosition(option);
    return p === undefined ? undefined : { domain: "cover", service: "set_cover_position", data: { position: Math.round(p) } };
}

/** Which of the states a cover is in, or on its way to when only the direction is known; -1 for none. */
export function coverIndex(values: string[], e: HassEntity | undefined): number {
    if (!e) return -1;
    if (e.state === "opening") return values.indexOf("open");
    if (e.state === "closing") return values.indexOf("closed");
    const p = position(e);
    // Exactly open or closed first, so that a state of "98" doesn't take over from "open"
    if (e.state === "closed" || (e.state === "open" && (p === undefined || p >= 100 - TOLERANCE))) {
        const i = values.indexOf(e.state);
        if (i >= 0) return i;
    }
    const at = p ?? (e.state === "closed" ? 0 : undefined);
    return at === undefined ? -1 : values.findIndex((v) => Math.abs((coverPosition(v) ?? Infinity) - at) <= TOLERANCE);
}

/** "37 %" for a cover standing part of the way. */
export function coverText(e: HassEntity | undefined): string | undefined {
    const p = e?.state === "open" ? position(e) : undefined;
    return p !== undefined && p < 100 ? `${p} %` : undefined;
}
