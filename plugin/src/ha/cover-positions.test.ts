import type { HassEntity } from "home-assistant-js-websocket";
import { describe, expect, it, vi } from "vitest";
import { CoverPositions } from "./cover-positions";

const cover = (state: string, position?: number) => ({ entity_id: "cover.a", state, attributes: position === undefined ? {} : { current_position: position } }) as unknown as HassEntity;

describe("CoverPositions", () => {
    it("commands reported as positions are none, the arrival is", () => {
        vi.useFakeTimers();
        try {
            const c = new CoverPositions();
            const settled = vi.fn();
            c.onChange(settled);
            const say = (state: string, p: number) => {
                const e = cover(state, p);
                c.track({ "cover.a": e });
                return c.real(e);
            };
            say("open", 100);
            // A first movement: from now on it is known to say that it moves
            say("closing", 98);
            vi.advanceTimersByTime(3000);
            say("open", 90);
            vi.advanceTimersByTime(5000);
            expect(say("open", 85).attributes.current_position).toBe(90);
            expect(say("closed", 0)).toMatchObject({ state: "open", attributes: { current_position: 90 } });
            expect(c.arriving("cover.a")).toBe(false);
            say("closing", 90);
            vi.advanceTimersByTime(5000);
            const stopped = cover("open", 20);
            c.track({ "cover.a": stopped });
            expect(c.arriving("cover.a")).toBe(true);
            vi.advanceTimersByTime(1700);
            expect(settled).toHaveBeenCalledWith("cover.a");
            expect(c.arriving("cover.a")).toBe(false);
            expect(c.real(stopped)).toBe(stopped);
        } finally {
            vi.useRealTimers();
        }
    });
    it("a target is shared, and given up without news from HA", () => {
        vi.useFakeTimers();
        try {
            const c = new CoverPositions();
            const changed = vi.fn();
            c.onChange(changed);
            c.track({ "cover.a": cover("open", 80) });
            c.aim("cover.a", 20);
            expect(c.ride("cover.a").target).toBe(20);
            expect(changed).toHaveBeenCalledTimes(1);
            vi.advanceTimersByTime(11_000);
            expect(c.ride("cover.a").target).toBeUndefined();
            expect(changed).toHaveBeenCalledTimes(2);
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.useRealTimers();
        }
    });
    it("leaves covers without a position alone", () => {
        const c = new CoverPositions();
        const e = cover("closed");
        c.track({ "cover.a": e });
        expect(c.real(e)).toBe(e);
    });
});
