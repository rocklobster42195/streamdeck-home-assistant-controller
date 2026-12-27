// Where every cover really is, without Stream Deck: Home Assistant's reports without the commands
// some integrations report as positions (see cover-ride.ts). For keys that show a cover's state.
import type { HassEntities, HassEntity } from "home-assistant-js-websocket";
import { CoverRide } from "./cover-ride";

/** A little longer than a doubtful report takes to count. */
const RECHECK_MS = 1600;

const positionOf = (e: HassEntity): number | undefined => (typeof e.attributes.current_position === "number" ? e.attributes.current_position : undefined);

export class CoverPositions {
    private readonly rides = new Map<string, CoverRide>();
    private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
    private readonly listeners: ((id: string) => void)[] = [];

    constructor(private readonly now: () => number = Date.now) {}

    track(entities: HassEntities): void {
        for (const id in entities) if (id.startsWith("cover.")) this.report(entities[id]);
    }

    /** Called when a cover's position turned out to be true without another report. */
    onSettled(listener: (id: string) => void): void {
        this.listeners.push(listener);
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

    private report(e: HassEntity): void {
        const id = e.entity_id;
        let ride = this.rides.get(id);
        if (!ride) this.rides.set(id, (ride = new CoverRide(this.now)));
        const moving = e.state === "opening" || e.state === "closing";
        ride.report({ position: positionOf(e), state: e.state, moving });
        clearTimeout(this.timers.get(id));
        this.timers.delete(id);
        if (!ride.doubtful || moving) return;
        const timer = setTimeout(() => {
            this.report(e);
            for (const l of this.listeners) l(id);
        }, RECHECK_MS);
        this.timers.set(id, timer);
    }
}
