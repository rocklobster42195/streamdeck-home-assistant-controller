import type { HassEntity } from "home-assistant-js-websocket";
import { describe, expect, it, vi } from "vitest";

vi.mock("./ha/connection", () => ({ ha: { entities: {} } }));
vi.mock("./mqtt/connection", () => ({ broker: { value: () => undefined } }));
import { outsideColor, payloadColor, pickedColor, type ColorSourceSettings, type OwnSource } from "./color-source";

const entity = (entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity =>
    ({ entity_id, state, attributes, context: { id: "", parent_id: null, user_id: null }, last_changed: "", last_updated: "" }) as HassEntity;

const entities = [
    entity("sensor.window", "closed", { icon_color: "#59a028", color: "red" }),
    entity("sensor.sleep", "83", { color: "#1AA84B", level_color: "blue" }),
    entity("sensor.navy", "1", { icon_color: "#000080" }),
    entity("sensor.odd", "red", { icon_color: "none", color: 5 }),
    entity("light.desk", "on", { rgb_color: [0, 128, 255] }),
    entity("light.off", "off", { rgb_color: null }),
    entity("input_text.color", "rot"),
];
const topics: Record<string, string> = {
    lamp: '{"state":"ON","color":{"hue":120,"saturation":100}}',
    dark: '{"state":"OFF","color":{"hue":120,"saturation":100}}',
    own: '{"state":"OFF","icon_color":"#ff8800","led":{"ring":"0,0,255"}}',
    plain: "#FF00FF",
};
const color = (s: ColorSourceSettings, own: OwnSource) => outsideColor(s, own, { entity: (id) => entities.find((e) => e.entity_id === id), payload: (t) => topics[t] });

describe("the colour from outside", () => {
    it("is icon_color, else color, else the lamp's light", () => {
        expect(color({}, { entityId: "sensor.window" })).toBe("#59A028");
        expect(color({}, { entityId: "sensor.sleep" })).toBe("#1AA84B");
        expect(color({}, { entityId: "light.desk" })?.toUpperCase()).toBe("#0080FF");
        expect(color({}, { entityId: "light.off" })).toBeUndefined();
        expect(color({}, { entityId: "" })).toBeUndefined();
    });

    it("ignores what isn't a colour, also a state that happens to be one", () => {
        expect(color({}, { entityId: "sensor.odd" })).toBeUndefined();
        expect(color({ colorAttribute: "@state" }, { entityId: "sensor.odd" })).toBe("#FF0000");
    });

    it("comes from another attribute or entity when chosen", () => {
        expect(color({ colorAttribute: "level_color" }, { entityId: "sensor.sleep" })).toBe("#0066FF");
        expect(color({ colorEntityId: "input_text.color" }, { entityId: "sensor.window" })).toBe("#FF0000");
        expect(color({ colorEntityId: "sensor.gone" }, { entityId: "sensor.window" })).toBeUndefined();
        expect(color({ colorEntityId: "input_text.color" }, { stateTopic: "nothing" })).toBe("#FF0000");
    });

    it("comes from a device's JSON, a lamp's only while it is on", () => {
        expect(color({}, { stateTopic: "lamp" })).toBe("#00FF00");
        expect(color({}, { stateTopic: "dark" })).toBeUndefined();
        expect(color({}, { stateTopic: "own" })).toBe("#FF8800");
        expect(color({}, { stateTopic: "plain" })).toBeUndefined();
        expect(color({ colorTopic: "plain" }, { stateTopic: "lamp" })).toBe("#FF00FF");
        expect(color({ colorField: "led.ring" }, { stateTopic: "own" })).toBe("#0000FF");
        expect(payloadColor("21.5")).toBeUndefined();
    });

    it("is made bright enough when it is very dark", () => {
        expect(color({}, { entityId: "sensor.navy" })).toMatch(/^#0000[EF]/);
    });

    it("knows a picked colour from automatic", () => {
        expect(pickedColor("#123456")).toBe("#123456");
        for (const s of [undefined, "", "auto"]) expect(pickedColor(s)).toBeUndefined();
    });
});
