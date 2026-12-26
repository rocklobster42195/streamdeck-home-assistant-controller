import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LONG_PRESS_MS, LongPress } from "./long-press";

describe("LongPress", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it("a short press acts on release, the long one doesn't run", () => {
        const p = new LongPress();
        const long = vi.fn();
        p.down("a", long);
        vi.advanceTimersByTime(LONG_PRESS_MS - 1);
        expect(p.up("a")).toBe(true);
        vi.advanceTimersByTime(LONG_PRESS_MS);
        expect(long).not.toHaveBeenCalled();
    });
    it("a long press runs while held, and releasing does nothing more", () => {
        const p = new LongPress();
        const long = vi.fn();
        p.down("a", long);
        vi.advanceTimersByTime(LONG_PRESS_MS);
        expect(long).toHaveBeenCalledTimes(1);
        expect(p.up("a")).toBe(false);
    });
    it("a release without a press waiting does nothing; a key that goes away neither", () => {
        const p = new LongPress();
        const long = vi.fn();
        expect(p.up("a")).toBe(false);
        p.down("a", long);
        p.forget("a");
        vi.advanceTimersByTime(LONG_PRESS_MS * 2);
        expect(long).not.toHaveBeenCalled();
    });
});
