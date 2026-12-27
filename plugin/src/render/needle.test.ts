import { describe, expect, it } from "vitest";
import { Needle } from "./needle";

function needle() {
    let now = 1000;
    const n = new Needle(() => now);
    return { n, wait: (ms: number) => void (now += ms) };
}
const lamp = { of: "light.a", span: 100 };

describe("Needle", () => {
    it("starts on the value and glides to the next", () => {
        const { n, wait } = needle();
        expect(n.at(20, lamp)).toBe(20);
        expect(n.at(80, lamp)).toBe(20);
        wait(100);
        const on = n.at(80, lamp)!;
        expect(on).toBeGreaterThan(20);
        expect(on).toBeLessThan(80);
        expect(n.moving).toBe(true);
        wait(200);
        expect(n.at(80, lamp)).toBe(80);
        expect(n.moving).toBe(false);
    });
    it("jumps while the user turns, for another entity, and after no value", () => {
        const { n } = needle();
        n.at(20, lamp);
        expect(n.at(25, { ...lamp, jump: true })).toBe(25);
        expect(n.at(90, { ...lamp, of: "light.b" })).toBe(90);
        n.at(undefined, lamp);
        expect(n.at(10, lamp)).toBe(10);
    });
    it("catches up with a value that moves by itself, then stays on it", () => {
        const { n, wait } = needle();
        n.at(100, lamp);
        let shown = n.at(40, { ...lamp, follow: true })!;
        expect(shown).toBe(100);
        for (let v = 40; v < 45; v += 0.5) {
            wait(40);
            shown = n.at(v, { ...lamp, follow: true })!;
        }
        expect(shown).toBe(44.5);
    });
});
