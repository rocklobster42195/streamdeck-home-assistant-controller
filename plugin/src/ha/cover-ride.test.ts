import { describe, expect, it } from "vitest";
import { CoverRide, type CoverSpeed } from "./cover-ride";

function ride(position = 20, speed: CoverSpeed = {}) {
    let now = 1000;
    let last = { p: position as number | undefined, state: "open" };
    const r = new CoverRide(() => now, speed);
    const say = (p: number | undefined, state = "open") => {
        last = { p, state };
        r.report({ position: p, state, moving: state === "opening" || state === "closing" });
    };
    say(position);
    /** Time passes, the dial redraws ten times a second. */
    const wait = (ms: number, each?: () => void) => {
        for (let t = 0; t < ms; t += 100) {
            now += 100;
            say(last.p, last.state);
            each?.();
        }
    };
    return { r, say, wait, speed };
}

/**
 * Homematic HM-LC-Bl1PBU-FM as Home Assistant recorded it, in ms: "aim" is the dial's command, the
 * others are reports. It echoes every command as the position before it says where it really is.
 */
type Line = [number, "aim" | "open" | "opening" | "closing", number];
const DOWN: Line[] = [[0, "aim", 95], [10, "open", 95], [160, "aim", 80], [170, "open", 80], [180, "closing", 80], [320, "aim", 65], [330, "closing", 65], [480, "aim", 50], [490, "closing", 50], [670, "closing", 98], [16480, "open", 50]];
const TURNED: Line[] = [[0, "aim", 80], [10, "open", 80], [150, "aim", 50], [170, "closing", 85], [310, "aim", 45], [4430, "open", 80], [7340, "open", 45], [7500, "closing", 45], [7670, "closing", 80], [19000, "open", 45]];

function replay(start: number, lines: Line[], speed: CoverSpeed = {}) {
    const { r, say, wait } = ride(start, speed);
    const shown: number[] = [];
    const targets: (number | undefined)[] = [];
    let at = 0;
    for (const [ms, what, value] of lines) {
        wait(Math.round((ms - at) / 100) * 100, () => {
            shown.push(r.position()!);
            targets.push(r.target);
        });
        at = Math.max(at, Math.round(ms / 100) * 100);
        if (what === "aim") r.aim(value);
        else say(value, what);
    }
    wait(3000, () => shown.push(r.position()!));
    const jump = Math.max(...shown.slice(1).map((v, i) => Math.abs(v - shown[i])));
    return { r, shown, targets, jump, speed };
}

describe("CoverRide", () => {
    it("a real Homematic blind: echoes of the commands are no positions, and it moves on steadily", () => {
        const { r, shown, targets, jump, speed } = replay(100, DOWN);
        expect(targets.slice(6).every((t) => t === 50)).toBe(true);
        expect(jump).toBeLessThan(2);
        expect(shown[10]).toBeGreaterThan(90);
        expect(shown[80]).toBeGreaterThan(65);
        expect(shown[80]).toBeLessThan(85);
        expect(r.target).toBeUndefined();
        expect(r.position()).toBe(50);
        expect(speed.down).toBeCloseTo(3.1, 1);
    });
    it("a real Homematic blind sent down while it goes up: the target survives, nothing jumps", () => {
        const { r, shown, targets, jump } = replay(85, TURNED);
        expect(targets.slice(6).every((t) => t === 45)).toBe(true);
        expect(jump).toBeLessThan(4);
        expect(Math.min(...shown.slice(0, 74))).toBeGreaterThan(65);
        expect(r.target).toBeUndefined();
        expect(r.position()).toBe(45);
    });
    it("the same blinds moved from elsewhere: the dial doesn't know the commands, but they are still no positions", () => {
        for (const [start, lines, end] of [[100, DOWN, 50], [85, TURNED, 45]] as const) {
            const { r, shown, jump } = replay(start, lines.filter(([, what]) => what !== "aim"));
            expect(jump).toBeLessThan(4);
            expect(shown[30]).toBeGreaterThan(70);
            expect(r.position()).toBe(end);
        }
    });
    it("stopped by the user where it should be: that is believed at once, also when it was sent there", () => {
        const { r, say, wait } = ride(75);
        r.aim(100);
        say(100);
        expect(r.known).toBe(75);
        say(75, "opening");
        wait(9000);
        r.drop();
        wait(500);
        say(100);
        expect(r.known).toBe(100);
        expect(r.arriving).toBe(false);
    });
    it("knows the speed the next time", () => {
        const { speed } = replay(100, DOWN.map(([ms, w, v]) => [ms === 16480 ? 5480 : ms, w, v]));
        expect(speed.down).toBeGreaterThan(9);
        const { r, say, wait } = ride(100, speed);
        r.aim(0);
        say(100, "closing");
        wait(3000);
        expect(r.position()).toBeLessThan(75);
    });
    it("stops at the target until the cover says so", () => {
        const { r, say, wait } = ride();
        r.aim(50);
        say(20, "opening");
        wait(15_000);
        expect(r.position()).toBe(50);
        expect(r.target).toBe(50);
    });
    it("follows regular reports", () => {
        const { r, say, wait } = ride();
        r.aim(70);
        for (const p of [20, 30, 40, 50, 60]) {
            say(p, "opening");
            wait(1000);
            expect(Math.abs(r.position()! - p)).toBeLessThan(8);
            wait(1000);
        }
    });
    it("gives up when it never starts, or HA loses the cover", () => {
        const { r, say, wait } = ride();
        r.aim(70);
        wait(9000);
        expect(r.target).toBe(70);
        wait(1000);
        expect(r.target).toBeUndefined();
        r.aim(70);
        say(undefined, "unavailable");
        expect(r.target).toBeUndefined();
        expect(r.position()).toBeUndefined();
    });
    it("gives up when somebody else stops it on the way", () => {
        const { r, say, wait } = ride();
        r.aim(70);
        say(20, "opening");
        wait(5000);
        say(37);
        wait(4000);
        expect(r.target).toBe(70);
        wait(1500);
        expect(r.target).toBeUndefined();
        expect(r.position()).toBe(37);
    });
    it("sent back by a wall switch, the target is unknown", () => {
        const { r, say, wait } = ride();
        r.aim(70);
        say(40, "opening");
        say(40, "closing");
        wait(5100);
        expect(r.target).toBeUndefined();
    });
    it("a cover that never says it moves arrives by its position", () => {
        const { r, say, wait } = ride();
        r.aim(70);
        wait(3000);
        say(40);
        wait(2000);
        expect(r.target).toBe(70);
        say(70);
        wait(1600);
        expect(r.target).toBeUndefined();
    });
});
