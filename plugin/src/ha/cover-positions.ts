// Where every cover is and where it was sent, without Stream Deck: one CoverRide per cover (see
// cover-ride.ts), shared by all keys and dials, so that a dial knows the target of a key's press and
// neither takes a command for a position.
import type { HassEntities, HassEntity } from "home-assistant-js-websocket";
import { CoverRide } from "./cover-ride";

const POLL_MS = 200;

const positionOf = (e: HassEntity): number | undefined => (typeof e.attributes.current_position === "number" ? e.attributes.current_position : undefined);

export class CoverPositions {
    private readonly rides = new Map<string, CoverRide>();
    private readonly entities = new Map<string, HassEntity>();
    private readonly listeners: ((id: string) => void)[] = [];
    private timer?: ReturnType<typeof setInterval>;

    constructor(private readonly now: () => number = Date.now) {}

    track(entities: HassEntities): void {
        for (const id in entities) {
            if (!id.startsWith("cover.") || this.entities.get(id) === entities[id]) continue;
            this.entities.set(id, entities[id]);
            this.report(id);
        }
        this.poll();
    }

    /** Called when something changed without a report from HA: a new target, one given up, a position that turned out to be true. */
    onChange(listener: (id: string) => void): void {
        this.listeners.push(listener);
    }

    ride(id: string): CoverRide {
        let ride = this.rides.get(id);
        if (!ride) this.rides.set(id, (ride = new CoverRide(this.now)));
        return ride;
    }

    /** A key or dial sent it to a position; undefined: stopped it, or HA refused. */
    aim(id: string, position: number | undefined): void {
        // Without a position there is no way to tell when it has arrived
        if (position !== undefined && this.ride(id).known === undefined) return;
        if (position === undefined) this.ride(id).drop();
        else this.ride(id).aim(position);
        this.changed(id);
        this.poll();
    }

    /** It has stopped, but where is not certain yet. */
    arriving(id: string): boolean {
        return this.rides.get(id)?.arriving ?? false;
    }

    /** The entity as it really is: a position that is only a command is replaced by the last true one. */
    real(e: HassEntity): HassEntity {
        const ride = this.rides.get(e.entity_id);
        if (!ride || ride.known === undefined || !ride.doubtful) return e;
        const standing = e.state === "open" || e.state === "closed";
        return { ...e, state: standing ? (ride.known === 0 ? "closed" : "open") : e.state, attributes: { ...e.attributes, current_position: ride.known } };
    }

    private report(id: string): void {
        const e = this.entities.get(id)!;
        this.ride(id).report({ position: positionOf(e), state: e.state, moving: e.state === "opening" || e.state === "closing" });
    }

    private changed(id: string): void {
        for (const l of this.listeners) l(id);
    }

    /** While something is open (a target, a doubtful report), time alone can settle it. */
    private poll(): void {
        const open = () => [...this.rides].filter(([, r]) => r.target !== undefined || r.doubtful);
        if (this.timer || !open().length) return;
        this.timer = setInterval(() => {
            for (const [id, ride] of open()) {
                if (!this.entities.has(id)) continue;
                const { target, doubtful } = ride;
                this.report(id);
                if (ride.target !== target || ride.doubtful !== doubtful) this.changed(id);
            }
            if (open().length) return;
            clearInterval(this.timer);
            this.timer = undefined;
        }, POLL_MS);
    }
}
