import type { HassEntity } from "home-assistant-js-websocket";
import { describe, expect, it } from "vitest";
import { coverCall, coverIndex, CoverMotion, coverOptions, coverText, stoppable } from "./covers";

const cover = (state: string, a: Record<string, unknown> = {}): HassEntity => ({ entity_id: "cover.blind", state, attributes: { supported_features: 15, ...a }, last_changed: "", last_updated: "", context: { id: "", user_id: null, parent_id: null } });
const all = (e: HassEntity) => ({ [e.entity_id]: e });

describe("CoverMotion", () => {
    it("knows a moving cover, also when a wall switch started it", () => {
        const m = new CoverMotion();
        m.track(all(cover("closed")), 0);
        expect(m.moving("cover.blind", 0)).toBe(false);
        m.track(all(cover("opening")), 1000);
        m.track(all(cover("opening", { current_position: 20 })), 5000);
        expect(m.moving("cover.blind", 6000)).toBe(true);
        m.track(all(cover("open")), 7000);
        expect(m.moving("cover.blind", 7000)).toBe(false);
    });
    it("gives up on a cover that stays 'opening', so it can be switched again", () => {
        const m = new CoverMotion();
        m.track(all(cover("opening")), 0);
        m.track(all(cover("opening")), 170_000);
        expect(m.moving("cover.blind", 170_000)).toBe(true);
        expect(m.moving("cover.blind", 181_000)).toBe(false);
    });
    it("turns round after a stop while closing", () => {
        const m = new CoverMotion();
        m.track(all(cover("closing")), 0);
        const half = cover("open", { current_position: 40 });
        m.track(all(half), 1000);
        expect(m.stoppedClosing(half)).toBe(true);
        expect(m.stoppedClosing(cover("open", { current_position: 100 }))).toBe(false);
        m.track(all(cover("opening")), 2000);
        m.track(all(half), 3000);
        expect(m.stoppedClosing(half)).toBe(false);
    });
});

describe("covers on the Multi-state key", () => {
    it("offers a half way position only where one can be set", () => {
        expect(coverOptions(cover("open"))).toEqual(["open", "50", "closed"]);
        expect(coverOptions(cover("open", { supported_features: 11 }))).toEqual(["open", "closed"]);
    });
    it("calls the service for a state", () => {
        expect(coverCall("open")).toEqual({ domain: "cover", service: "open_cover", data: {} });
        expect(coverCall("closed")).toEqual({ domain: "cover", service: "close_cover", data: {} });
        expect(coverCall("30")).toEqual({ domain: "cover", service: "set_cover_position", data: { position: 30 } });
        expect(coverCall("150")).toBeUndefined();
        expect(coverCall("stop")).toBeUndefined();
    });
    it("finds the state a cover is in", () => {
        const v = ["open", "50", "closed"];
        expect(coverIndex(v, cover("open", { current_position: 100 }))).toBe(0);
        expect(coverIndex(v, cover("open"))).toBe(0);
        expect(coverIndex(v, cover("open", { current_position: 51 }))).toBe(1);
        expect(coverIndex(v, cover("open", { current_position: 37 }))).toBe(-1);
        expect(coverIndex(v, cover("closed", { current_position: 0 }))).toBe(2);
        expect(coverIndex(v, cover("closing", { current_position: 60 }))).toBe(2);
        expect(coverIndex(["100", "0"], cover("closed"))).toBe(1);
        expect(coverIndex(v, cover("unavailable"))).toBe(-1);
    });
    it("names a position in between", () => {
        expect(coverText(cover("open", { current_position: 37 }))).toBe("37 %");
        expect(coverText(cover("closed", { current_position: 0 }))).toBeUndefined();
    });
    it("only covers with the stop feature stop", () => {
        expect(stoppable(cover("opening"))).toBe(true);
        expect(stoppable(cover("opening", { supported_features: 3 }))).toBe(false);
        expect(stoppable(undefined)).toBe(false);
    });
});
