import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Gestures } from "./gestures";

describe("Gestures", () => {
    let out: string[];
    let g: Gestures;
    beforeEach(() => {
        vi.useFakeTimers();
        out = [];
        g = new Gestures((x) => out.push(x));
    });
    afterEach(() => vi.useRealTimers());
    const tap = (double = true) => (g.down(), vi.advanceTimersByTime(80), g.up(double));

    it("a single press waits for a second one, unless doubles are off", () => {
        tap();
        expect(out).toEqual([]);
        vi.advanceTimersByTime(300);
        expect(out).toEqual(["press"]);
        tap(false);
        expect(out).toEqual(["press", "press"]);
    });

    it("two quick presses are one double press, a third starts anew", () => {
        tap();
        tap();
        expect(out).toEqual(["double_press"]);
        tap();
        vi.advanceTimersByTime(300);
        expect(out).toEqual(["double_press", "press"]);
    });

    it("a long press counts while still held, letting go adds nothing", () => {
        g.down();
        vi.advanceTimersByTime(500);
        expect(out).toEqual(["long_press"]);
        g.up(true);
        vi.advanceTimersByTime(1000);
        expect(out).toEqual(["long_press"]);
    });

    it("short, then held: both are reported", () => {
        tap();
        g.down();
        vi.advanceTimersByTime(600);
        expect(out).toEqual(["press", "long_press"]);
    });

    it("a cancelled push reports nothing", () => {
        g.down();
        g.cancel();
        g.up(true);
        vi.advanceTimersByTime(1000);
        expect(out).toEqual([]);
    });
});
