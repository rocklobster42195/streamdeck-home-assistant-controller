// A cover on its way, as a Slider dial shows it, without Stream Deck: the position asked for stays
// known until the cover has arrived, and the reported positions (every few seconds) become a steady
// movement. Moved by a wall switch, a cover has no target; only its position moves.

/** A cover that hasn't started by then won't (a motor over radio takes its time). */
const START_MS = 10_000;
/** Standing, or going the other way, for this long: somebody else stopped or turned it (turning round takes a moment). */
const GIVE_UP_MS = 2000;
/** How far from the target counts as arrived (motors stop a little early or late). */
const TOLERANCE = 2;
/** How long a position takes to show when it is unknown how fast the cover moves. */
const SETTLE_MS = 300;
/** Reports further apart than this don't tell the speed. */
const MAX_GAP_MS = 6000;

export type CoverReport = { position: number | undefined; /** HA's state: "opening", "closing", "open", … */ state: string; moving: boolean };

export class CoverRide {
    private goal?: { value: number; at: number; moved: boolean; lostSince?: number };
    private last?: { position: number; at: number; moving: boolean };
    /** From where to where the shown position runs right now. */
    private leg?: { from: number; to: number; at: number; ms: number };

    constructor(private readonly now: () => number = Date.now) {}

    /** The dial sent it somewhere. */
    aim(value: number): void {
        this.goal = { value, at: this.now(), moved: false };
    }

    /** Stopped, or Home Assistant refused. */
    drop(): void {
        this.goal = undefined;
    }

    /** What HA says now; call it on every redraw, also without news. */
    report(r: CoverReport): void {
        const { position } = r;
        if (position === undefined) {
            this.goal = this.last = this.leg = undefined;
            return;
        }
        this.follow(position, r.moving);
        this.check(position, r);
    }

    /** Where it was sent, while it is on its way there. */
    get target(): number | undefined {
        return this.goal?.value;
    }

    /** Where it is now, moving on between two reports. */
    position(): number | undefined {
        if (!this.leg) return this.last?.position;
        const t = Math.min(1, (this.now() - this.leg.at) / this.leg.ms);
        return this.leg.from + (this.leg.to - this.leg.from) * t;
    }

    /** The shown position still moves. */
    get gliding(): boolean {
        return !!this.leg && this.now() - this.leg.at < this.leg.ms;
    }

    private follow(position: number, moving: boolean): void {
        const now = this.now();
        const before = this.last;
        if (before && before.position === position && before.moving === moving) return;
        const from = this.position() ?? position;
        const step = before ? position - before.position : 0;
        const gap = before ? now - before.at : Infinity;
        if (!before) this.leg = undefined;
        else if (moving && before.moving && step !== 0 && gap < MAX_GAP_MS) this.leg = { from, to: this.ahead(position, step), at: now, ms: gap };
        else this.leg = { from, to: position, at: now, ms: SETTLE_MS };
        // Starting or stopping without a new position says nothing about the speed
        this.last = { position, moving, at: before && step === 0 && moving ? before.at : now };
    }

    /** Where the next report will find it: as far again, but not past the target or the end. */
    private ahead(position: number, step: number): number {
        let next = Math.min(100, Math.max(0, position + step));
        const goal = this.goal?.value;
        if (goal !== undefined && (goal - position) * step >= 0) next = step > 0 ? Math.min(next, goal) : Math.max(next, goal);
        return next;
    }

    private check(position: number, r: CoverReport): void {
        const goal = this.goal;
        if (!goal) return;
        const now = this.now();
        const there = Math.abs(goal.value - position) <= TOLERANCE;
        if (r.moving) goal.moved = true;
        if (!goal.moved) {
            // Some covers never say that they move: then arriving is all there is to see
            if (there || now - goal.at >= START_MS) this.goal = undefined;
            return;
        }
        if (there && !r.moving) {
            this.goal = undefined;
            return;
        }
        const wrongWay = !there && r.state === (goal.value > position ? "closing" : "opening");
        if (r.moving && !wrongWay) goal.lostSince = undefined;
        else if (now - (goal.lostSince ??= now) >= GIVE_UP_MS) this.goal = undefined;
    }
}
