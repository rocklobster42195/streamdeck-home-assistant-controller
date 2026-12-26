import { describe, expect, it } from "vitest";
import { anyFilled } from "./filled";

const LINE2 = "ha:secondAttribute,ha:secondEntityId,mqtt:secondTopic";

describe("anyFilled", () => {
    it("is true once one setting of the key's source is filled in", () => {
        expect(anyFilled(LINE2, { source: "ha" })).toBe(false);
        expect(anyFilled(LINE2, { source: "ha", secondAttribute: "@state" })).toBe(true);
        expect(anyFilled(LINE2, { source: "ha", secondEntityId: "sensor.a" })).toBe(true);
        expect(anyFilled(LINE2, { source: "ha", secondEntityId: "  " })).toBe(false);
    });
    it("ignores what is left over from the other source", () => {
        expect(anyFilled(LINE2, { source: "ha", secondTopic: "a/b" })).toBe(false);
        expect(anyFilled(LINE2, { secondTopic: "a/b" })).toBe(true);
        expect(anyFilled(LINE2, { source: "mqtt", secondAttribute: "humidity" })).toBe(false);
    });
});
