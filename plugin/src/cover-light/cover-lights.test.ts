import { afterEach, describe, expect, it, vi } from "vitest";
import type { Player } from "@rocklobster42195/streamdeck-kit";
import { CoverLights, sceneId, type CoverLightSettings } from "./cover-lights";
import { lampColor } from "./lamp-color";

function setup(lit: Record<string, string> = {}) {
    let player: Partial<Player> | undefined;
    const fns = new Set<() => void>();
    const calls: [string, string, Record<string, unknown>][] = [];
    const saved: CoverLightSettings[] = [];
    const ha = {
        state: "online",
        entities: Object.fromEntries(Object.entries(lit).map(([id, state]) => [id, { entity_id: id, state, attributes: {} }])),
        callService: async (d: string, s: string, data: Record<string, unknown>) => (calls.push([d, s, data]), true),
        onState: () => () => {},
    };
    const lights = new CoverLights({
        board: { resolve: () => (player ? ({ name: "WZ", playing: true, ...player } as Player) : undefined), onChange: (fn) => (fns.add(fn), () => fns.delete(fn)) },
        ha: ha as never,
        draw: () => {},
        save: (_id, s) => saved.push(s),
    });
    return {
        lights,
        calls,
        saved,
        ha,
        play(p: Partial<Player> | undefined) {
            player = p;
            for (const fn of fns) fn();
        },
    };
}

afterEach(() => vi.useRealTimers());

describe("lamp colour", () => {
    it("keeps the hue, raises a pale saturation; grey becomes warm white", () => {
        expect(lampColor("#3a8dde")).toEqual({ hs_color: [209.6, 73.9] });
        expect(lampColor("#c8b4a0")).toEqual({ hs_color: [30, 60] });
        expect(lampColor("#808080")).toEqual({ color_temp_kelvin: 2700 });
    });
});

describe("CoverLights", () => {
    const settings: CoverLightSettings = { lamps: ["light.a", "light.b"], transition: 3 };

    it("on: own snapshot, then every lamp on in the colour; off: lamps back, never with an effect", async () => {
        vi.useFakeTimers();
        const s = setup({ "light.a": "off", "light.b": "on" });
        // A stale effect attribute (Zigbee2MQTT never reports it) must not come back
        s.ha.entities["light.b"].attributes = { brightness: 254, color_mode: "color_temp", color_temp_kelvin: 2700, effect: "fireplace" };
        s.play({ color: "#ff0000" });
        s.lights.show("KEY1", settings);
        await s.lights.press("KEY1");
        expect(s.saved.at(-1)?.active).toBe(true);
        expect(s.saved.at(-1)?.snapshot).toEqual({ "light.a": { on: false }, "light.b": { on: true, brightness: 254, color_temp_kelvin: 2700 } });
        await vi.advanceTimersByTimeAsync(0);
        expect(s.calls[0]).toEqual(["light", "turn_on", { entity_id: ["light.a", "light.b"], transition: 3, hs_color: [0, 100] }]);
        await s.lights.press("KEY1");
        expect(s.calls.slice(1)).toEqual([
            ["light", "turn_off", { entity_id: "light.a", transition: 3 }],
            ["light", "turn_on", { entity_id: "light.b", transition: 3, brightness: 254, color_temp_kelvin: 2700 }],
        ]);
        expect(s.saved.at(-1)?.active).toBe(false);
        expect(s.saved.at(-1)?.snapshot).toBeUndefined();
    });

    it("off for a key switched on by an older version: HA's scene comes back", async () => {
        const s = setup({ "light.a": "on" });
        s.lights.show("K", { lamps: ["light.a"], transition: 3, active: true });
        await s.lights.press("K");
        expect(s.calls).toEqual([["scene", "turn_on", { entity_id: `scene.${sceneId("K")}`, transition: 3 }]]);
    });

    it("a new colour: settled, only lamps that are on, at most one command per 2 s", async () => {
        vi.useFakeTimers();
        const s = setup({ "light.a": "off", "light.b": "on" });
        s.lights.show("K", { ...settings, active: true, brightness: 40 });
        s.play({ color: "#00ff00" });
        await vi.advanceTimersByTimeAsync(999);
        expect(s.calls).toEqual([]);
        await vi.advanceTimersByTimeAsync(1);
        expect(s.calls).toEqual([["light", "turn_on", { entity_id: ["light.b"], transition: 3, hs_color: [120, 100], brightness_pct: 40 }]]);
        s.play({ color: "#0000ff" });
        await vi.advanceTimersByTimeAsync(1000);
        expect(s.calls).toHaveLength(1);
        await vi.advanceTimersByTimeAsync(1000);
        expect(s.calls.at(-1)?.[2]).toMatchObject({ hs_color: [240, 100] });
    });

    it("a key that was on before a restart follows again before its page shows; active() lists it", async () => {
        vi.useFakeTimers();
        const s = setup({ "light.a": "on" });
        s.lights.restore("K", { lamps: ["light.a"], active: true });
        s.lights.restore("OFF", { lamps: ["light.a"] });
        expect(s.lights.active().map((a) => a.id)).toEqual(["K"]);
        s.play({ color: "#ff0000" });
        await vi.advanceTimersByTimeAsync(1000);
        expect(s.calls).toHaveLength(1);
    });

    it("a key that is on keeps following on another page", async () => {
        vi.useFakeTimers();
        const s = setup({ "light.a": "on" });
        s.lights.show("K", { lamps: ["light.a"], active: true });
        s.lights.hide("K");
        s.play({ color: "#ff0000" });
        await vi.advanceTimersByTimeAsync(1000);
        expect(s.calls).toHaveLength(1);
    });

    it("nothing plays (no colour): the lamps stay; refuses without lamps", async () => {
        vi.useFakeTimers();
        const s = setup({ "light.a": "on" });
        s.lights.show("K", { lamps: ["light.a"], active: true });
        s.play(undefined);
        await vi.advanceTimersByTimeAsync(5000);
        expect(s.calls).toEqual([]);
        s.lights.show("E", {});
        await expect(s.lights.press("E")).rejects.toThrow();
    });
    it("leaves a lamp alone that wasn't reachable when the key went on", async () => {
        vi.useFakeTimers();
        const s = setup({ "light.a": "unavailable", "light.b": "on" });
        s.play({ color: "#3a8dde" });
        s.lights.show("k", settings);
        await s.lights.press("k");
        await vi.advanceTimersByTimeAsync(10);
        s.calls.length = 0;
        await s.lights.press("k");
        expect(s.calls.map((c) => c[2].entity_id)).toEqual(["light.b"]);
    });

    it("remembers a lamp that becomes reachable later before it recolours it", async () => {
        vi.useFakeTimers();
        const s = setup({ "light.a": "unavailable", "light.b": "on" });
        s.play({ color: "#3a8dde" });
        s.lights.show("k", settings);
        await s.lights.press("k");
        await vi.advanceTimersByTimeAsync(10);
        s.ha.entities["light.a"] = { entity_id: "light.a", state: "on", attributes: { brightness: 90 } as never };
        s.play({ color: "#dd2222" });
        await vi.advanceTimersByTimeAsync(5000);
        s.calls.length = 0;
        await s.lights.press("k");
        expect(s.calls).toContainEqual(["light", "turn_on", { entity_id: "light.a", transition: 3, brightness: 90 }]);
    });

    it("puts a lamp back at once that is taken out of the list, and can go off without lamps", async () => {
        vi.useFakeTimers();
        const s = setup({ "light.a": "off", "light.b": "on" });
        s.play({ color: "#3a8dde" });
        s.lights.show("k", settings);
        await s.lights.press("k");
        await vi.advanceTimersByTimeAsync(10);
        s.calls.length = 0;
        s.lights.show("k", { ...s.saved.at(-1)!, lamps: ["light.b"] });
        expect(s.calls).toEqual([["light", "turn_off", { entity_id: "light.a", transition: 3 }]]);
        expect(Object.keys(s.saved.at(-1)!.snapshot!)).toEqual(["light.b"]);
        s.lights.show("k", { ...s.saved.at(-1)!, lamps: [] });
        await s.lights.press("k");
        expect(s.saved.at(-1)!.active).toBe(false);
    });
});
