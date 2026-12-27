import { describe, expect, it } from "vitest";
import { CoverRide } from "./cover-ride";

function ride(position = 20) {
    let now = 1000;
    const r = new CoverRide(() => now);
    const say = (p: number | undefined, state = "open") => r.report({ position: p, state, moving: state === "opening" || state === "closing" });
    say(position);
    return { r, say, wait: (ms: number) => void (now += ms) };
}

describe("CoverRide", () => {
    it("keeps the target until the cover has arrived", () => {
        const { r, say, wait } = ride();
        r.aim(70);
        wait(600);
        say(20, "opening");
        wait(5000);
        say(45, "opening");
        expect(r.target).toBe(70);
        wait(5000);
        say(69, "opening");
        expect(r.target).toBe(70);
        say(69);
        expect(r.target).toBeUndefined();
        wait(300);
        expect(r.position()).toBe(69);
    });
    it("moves on between two reports, not past the target", () => {
        const { r, say, wait } = ride();
        r.aim(50);
        say(20, "opening");
        wait(2000);
        say(30, "opening");
        // Catches up from 20, to be where the next report is expected
        wait(1000);
        expect(r.position()).toBeCloseTo(30, 0);
        wait(1000);
        say(41, "opening");
        expect(r.position()).toBeCloseTo(40, 0);
        wait(4000);
        expect(r.position()).toBe(50);
        expect(r.gliding).toBe(false);
    });
    it("gives up when it never starts, or HA loses the cover", () => {
        const { r, say, wait } = ride();
        r.aim(70);
        wait(9000);
        say(20);
        expect(r.target).toBe(70);
        wait(1000);
        say(20);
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
        wait(3000);
        say(40);
        expect(r.target).toBe(70);
        wait(2000);
        say(40);
        expect(r.target).toBeUndefined();
    });
    it("a turn the other way on the way survives the moment the motor stands", () => {
        const { r, say, wait } = ride();
        r.aim(70);
        say(40, "opening");
        r.aim(10);
        wait(300);
        say(42, "opening");
        wait(500);
        say(43);
        wait(800);
        say(43, "closing");
        wait(5000);
        say(20, "closing");
        expect(r.target).toBe(10);
    });
    it("sent back by a wall switch, the target is unknown", () => {
        const { r, say, wait } = ride();
        r.aim(70);
        say(40, "opening");
        say(40, "closing");
        wait(2100);
        say(30, "closing");
        expect(r.target).toBeUndefined();
    });
    it("a cover that never says it moves arrives by its position", () => {
        const { r, say, wait } = ride();
        r.aim(70);
        wait(1000);
        say(40);
        expect(r.target).toBe(70);
        say(70);
        expect(r.target).toBeUndefined();
    });
});
