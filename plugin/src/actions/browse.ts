// Choosing one of several states on one key: short presses go through them without switching
// anything, holding the key selects the one shown. Without that the key goes back by itself.
// Knows nothing of Stream Deck, to move into the kit later (grill 2026-12-27).
import { LONG_PRESS_MS } from "./long-press";

/** Without a press for this long the key shows the real state again. */
export const BROWSE_MS = 5000;
/** A short press doesn't start filling the frame. */
const FILL_FROM_MS = 120;

type Entry = { index: number; at: number; heldSince?: number };

export class Browse {
    private readonly entries = new Map<string, Entry>();

    constructor(private readonly now: () => number = Date.now) {}

    /** The state looked at; undefined when the key shows the real one. */
    at(id: string): number | undefined {
        const e = this.entries.get(id);
        if (!e) return undefined;
        if (e.heldSince === undefined && this.now() - e.at >= BROWSE_MS) {
            this.entries.delete(id);
            return undefined;
        }
        return e.index;
    }

    show(id: string, index: number): void {
        this.entries.set(id, { index, at: this.now() });
    }

    /** The key went down: from now on it counts as held. */
    down(id: string): void {
        const e = this.entries.get(id);
        if (e && this.at(id) !== undefined) e.heldSince = this.now();
    }

    up(id: string): void {
        const e = this.entries.get(id);
        if (!e || e.heldSince === undefined) return;
        e.heldSince = undefined;
        e.at = this.now();
    }

    /** How much of the time to hold is over (0–1). */
    held(id: string): number {
        const since = this.entries.get(id)?.heldSince;
        return since === undefined ? 0 : Math.max(0, Math.min(1, (this.now() - since - FILL_FROM_MS) / (LONG_PRESS_MS - FILL_FROM_MS)));
    }

    end(id: string): void {
        this.entries.delete(id);
    }
}
