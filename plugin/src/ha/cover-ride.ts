// A cover on its way, as a Slider dial shows it, without Stream Deck: the position asked for stays
// known until the cover has arrived, and what HA reports becomes a steady movement. That takes some
// care, as integrations differ (Homematic does all of this): they report the position asked for
// first, as if the cover were there already, then the real one, and then maybe nothing until it has
// arrived. So a report that can't be true yet has to last before it counts, and in between the
// position moves on at the speed this cover had before. Moved by a wall switch, it has no target.

/** A cover that hasn't started by then won't (a motor over radio takes its time). */
const START_MS = 10_000;
/** Standing, or going the other way, for this long: somebody else stopped or turned it (turning round takes seconds over radio). */
const GIVE_UP_MS = 5000;
/** How far from the target counts as arrived (motors stop a little early or late). */
const TOLERANCE = 2;
/** The shown position takes this long to get over a correction. */
const SETTLE_MS = 400;
/** A doubtful report counts when nothing else has come for this long. */
const DOUBT_MS = 1500;
/** Reports this near to where the cover should be are believed at once. */
const NEAR = 10;
/** A report of a value sent this recently may be only its echo. */
const ECHO_MS = 20_000;

export type CoverReport = { position: number | undefined; /** HA's state: "opening", "closing", "open", … */ state: string; moving: boolean };

/** How fast a cover moves, in % per second; learned from its movements. */
export type CoverSpeed = { up?: number; down?: number };
/** Until it is known: half a minute from end to end. */
const USUAL_SPEED = 3.3;
/** No cover is this much faster than expected: a report further on is a command, not a position. */
const TOO_FAST = 3;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class CoverRide {
    private goal?: { value: number; at: number; moved: boolean; lostSince?: number };
    /** The last position believed. */
    private trusted?: number;
    private raw?: number;
    private doubt?: { position: number; at: number };
    /** Where the cover should be: from `p` at `at`, up (1), down (-1) or standing (0). */
    private model = { p: 0, at: 0, way: 0 };
    /** What the shown position still is off after a correction. */
    private off = { by: 0, at: 0 };
    /** The movement the speed is measured on. */
    private run?: { p: number; at: number; way: number };
    /** It says when it moves: then a position that changes while it stands is a command. */
    private saysMoving = false;
    private readonly sent = new Map<number, number>();

    constructor(
        private readonly now: () => number = Date.now,
        private readonly speed: CoverSpeed = {},
    ) {}

    /** The dial sent it somewhere. */
    aim(value: number): void {
        const now = this.now();
        this.goal = { value, at: now, moved: false };
        for (const [v, at] of this.sent) if (now - at > ECHO_MS) this.sent.delete(v);
        this.sent.set(Math.round(value), now);
    }

    /** Stopped, or Home Assistant refused. */
    drop(): void {
        this.goal = undefined;
    }

    /** What HA says now; call it on every redraw, also without news. */
    report(r: CoverReport): void {
        const { position } = r;
        if (position === undefined) {
            this.goal = this.trusted = this.raw = this.doubt = this.run = undefined;
            return;
        }
        const now = this.now();
        if (this.trusted === undefined) {
            this.trusted = this.raw = position;
            this.model = { p: position, at: now, way: 0 };
            this.off = { by: 0, at: 0 };
        }
        this.saysMoving ||= r.moving;
        // It stands for a while: what comes now has nothing to do with the last movement
        if (!r.moving && !this.model.way && !this.doubt && now - this.model.at >= DOUBT_MS) this.run = undefined;
        this.move(!r.moving ? 0 : r.state === "opening" ? 1 : -1);
        if (position !== this.raw) {
            this.raw = position;
            const echo = now - (this.sent.get(Math.round(position)) ?? -Infinity) < ECHO_MS;
            const near = Math.abs(position - this.expected()) <= (echo ? NEAR / 2 : NEAR) || (!echo && this.reachable(position));
            // Standing where it was sent to is an echo before it moved, and the arrival after
            const beforeStart = !r.moving && !this.goal?.moved && !this.run && (echo || this.saysMoving);
            if (near && !beforeStart) this.believe(position, now);
            else this.doubt = { position, at: now };
        }
        // While it moves, it stays doubtful however long it lasts: some say nothing else until they arrive
        if (this.doubt && r.moving) this.doubt.at = now;
        else if (this.doubt && now - this.doubt.at >= DOUBT_MS) this.believe(this.doubt.position, this.doubt.at);
        this.check(r);
    }

    /** Where it was sent, while it is on its way there. */
    get target(): number | undefined {
        return this.goal?.value;
    }

    /** The last position known for sure. */
    get known(): number | undefined {
        return this.trusted;
    }

    /** The last report may be only a command. */
    get doubtful(): boolean {
        return !!this.doubt;
    }

    /** It has stopped, but where is not certain yet. */
    get arriving(): boolean {
        return !!this.doubt && !!this.run && !this.model.way;
    }

    /** Where it is now, moving on between two reports. */
    position(): number | undefined {
        if (this.trusted === undefined) return undefined;
        const left = 1 - Math.min(1, (this.now() - this.off.at) / SETTLE_MS);
        return clamp(this.expected() + this.off.by * left, 0, 100);
    }

    /** The shown position may still change without news from HA. */
    get gliding(): boolean {
        return !!this.doubt || (this.off.by !== 0 && this.now() - this.off.at < SETTLE_MS);
    }

    private expected(): number {
        const { p, at, way } = this.model;
        if (!way) return p;
        const there = p + way * this.pace(way) * ((this.now() - at) / 1000);
        // Not past the target, nor the end
        const goal = this.goal?.value;
        const end = goal !== undefined && (goal - p) * way >= 0 ? goal : way > 0 ? 100 : 0;
        return way > 0 ? Math.min(there, end) : Math.max(there, end);
    }

    private pace(way: number): number {
        return (way > 0 ? this.speed.up : this.speed.down) ?? USUAL_SPEED;
    }

    /** Whether it can have got there since it started moving. */
    private reachable(position: number): boolean {
        const { run } = this;
        if (!run) return false;
        const way = (position - run.p) * run.way;
        return way >= 0 && way <= NEAR + TOO_FAST * this.pace(run.way) * ((this.now() - run.at) / 1000);
    }

    private move(way: number): void {
        if (way === this.model.way) return;
        const now = this.now();
        const p = this.expected();
        this.model = { p, at: now, way };
        if (way) this.run = { p, at: now, way };
    }

    private believe(position: number, at: number): void {
        const shown = this.position()!;
        this.learn(position, at);
        this.trusted = position;
        this.doubt = undefined;
        this.model = { p: position, at, way: this.model.way };
        this.off = { by: shown - this.expected(), at: this.now() };
        if (!this.model.way) this.run = undefined;
    }

    private learn(position: number, at: number): void {
        const { run } = this;
        if (!run) return;
        const way = (position - run.p) * run.way;
        const s = (at - run.at) / 1000;
        if (way < 10 || s < 2) return;
        const dir = run.way > 0 ? "up" : "down";
        // At its ends a motor runs on for a while: only good enough as long as nothing better is known
        if ((position <= 0 || position >= 100) && this.speed[dir] !== undefined) return;
        this.speed[dir] = clamp(way / s, 0.3, 30);
    }

    private check(r: CoverReport): void {
        const goal = this.goal;
        if (!goal) return;
        const now = this.now();
        const there = !this.doubt && Math.abs(goal.value - this.trusted!) <= TOLERANCE;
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
        const wrongWay = Math.abs(goal.value - this.expected()) > TOLERANCE && r.state === (goal.value > this.expected() ? "closing" : "opening");
        if (r.moving && !wrongWay) goal.lostSince = undefined;
        else if (now - (goal.lostSince ??= now) >= GIVE_UP_MS) this.goal = undefined;
    }
}
