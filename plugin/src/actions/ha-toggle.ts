// Switching a Home Assistant entity from a key: calls the domain's service (light.turn_on, lock.lock,
// cover.open_cover, …), shows the new state at once and goes back if HA doesn't confirm within 3 s.
// A press on a cover that is moving stops it; the next one sends it the other way.
import streamDeck from "@elgato/streamdeck";
import type { HassEntity } from "home-assistant-js-websocket";
import { OptimisticStore } from "@rocklobster42195/streamdeck-kit";
import { ha } from "../ha/connection";
import { CoverPositions } from "../ha/cover-positions";
import { CoverMotion, stoppable } from "../ha/covers";
import { haMoving, haSwitchService, haSwitchState, movesSlowly, opensUp } from "../ha/entities";
import type { SwitchState } from "../mqtt/switch-state";
import { transitions } from "../transition/shared";

const CONFIRM_MS = 3000;

/** Shared by all keys and dials: a cover stopped with one of them goes on from any other. */
export const covers = new CoverMotion();
/** Where they really are, for the keys that show it. */
export const coverPositions = new CoverPositions();
ha.onEntities((entities) => {
    covers.track(entities);
    coverPositions.track(entities);
});

/** For a key: how far a cover is open (0–100, moving on between reports), whether it moves, and whether the picture has to follow; undefined without a position. */
export function coverNow(entityId: string): { position: number; moving: boolean; changing: boolean } | undefined {
    if (!entityId.startsWith("cover.")) return undefined;
    const ride = coverPositions.ride(entityId);
    const position = transitions.enabled ? ride.position() : ride.known;
    if (position === undefined) return undefined;
    const moving = covers.moving(entityId) || ride.arriving;
    // After the last report the position still glides there for a moment
    return { position, moving, changing: moving || (transitions.enabled && ride.gliding) };
}

/** What HA says about the entity; for a cover without the commands some integrations report as its state. */
function entity(id: string): HassEntity | undefined {
    const e = ha.entities[id];
    return e && coverPositions.real(e);
}

export class HaToggle {
    private readonly optimistic = new OptimisticStore<{ state: SwitchState }>();
    private readonly revertTimers = new Map<string, ReturnType<typeof setTimeout>>();

    /** `redraw(id)` is called when an optimistic state runs out. */
    constructor(private readonly redraw: (id: string) => void) {}

    /** The state to show: HA's, or the one just asked for while it is unconfirmed. */
    state(id: string, entityId: string): SwitchState {
        return this.optimistic.apply(id, { state: haSwitchState(entity(entityId)) }).state;
    }

    /** Whether state() is one just asked for that HA hasn't confirmed. */
    pending(id: string, entityId: string): boolean {
        return this.state(id, entityId) !== haSwitchState(entity(entityId));
    }

    /** A lock or cover on its way: HA says so, or it was just asked to and hasn't answered yet. */
    moving(id: string, entityId: string): boolean {
        const e = entity(entityId);
        return haMoving(e) || coverPositions.arriving(entityId) || (movesSlowly(entityId) && this.state(id, entityId) !== haSwitchState(e));
    }

    /** What the next press does. */
    next(id: string, entityId: string): "on" | "off" | "stop" {
        const e = entity(entityId);
        const state = this.state(id, entityId);
        // Just asked to move counts as moving, before HA says so
        const asked = state !== haSwitchState(e);
        if (stoppable(e) && (asked || covers.moving(entityId))) return "stop";
        if (e && !asked && covers.stoppedClosing(e)) return "on";
        return state === "on" ? "off" : "on";
    }

    /** Whether the next press unlocks a lock or opens a garage door or gate (ask first then). */
    opens(id: string, entityId: string): boolean {
        const next = this.next(id, entityId);
        return next !== "stop" && opensUp(entityId, entity(entityId), next === "on");
    }

    /** Switch to the other state, or stop a moving cover; false when the entity can't be switched. `done` tells whether HA took it. */
    press(id: string, entityId: string, done?: (ok: boolean) => void): boolean {
        const next = this.next(id, entityId);
        if (next === "stop") {
            if (!ha.connection) return false;
            streamDeck.logger.info(`[ha] cover.stop_cover ${entityId}`);
            this.optimistic.clear(id);
            coverPositions.aim(entityId, undefined);
            void ha.call("cover", "stop_cover", entityId).then(done);
            return true;
        }
        const turnOn = next === "on";
        const call = haSwitchService(entityId, turnOn);
        if (!call || !ha.connection) return false;
        streamDeck.logger.info(`[ha] ${call.domain}.${call.service} ${entityId}`);
        const cover = call.domain === "cover";
        if (cover) coverPositions.aim(entityId, turnOn ? 100 : 0);
        void ha.call(call.domain, call.service, entityId).then((ok) => {
            done?.(ok);
            if (ok) return;
            if (cover) coverPositions.aim(entityId, undefined);
            this.optimistic.clear(id);
            this.redraw(id);
        });
        this.optimistic.set(id, { state: turnOn ? "on" : "off" }, CONFIRM_MS);
        clearTimeout(this.revertTimers.get(id));
        this.revertTimers.set(
            id,
            setTimeout(() => this.redraw(id), CONFIRM_MS + 50),
        );
        return true;
    }

    forget(id: string): void {
        clearTimeout(this.revertTimers.get(id));
        this.revertTimers.delete(id);
        this.optimistic.clear(id);
    }
}
