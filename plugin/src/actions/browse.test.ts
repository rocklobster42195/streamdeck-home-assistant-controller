import { describe, expect, it } from "vitest";
import { Browse } from "./browse";

function browse() {
    let now = 1000;
    return { b: new Browse(() => now), wait: (ms: number) => void (now += ms) };
}

describe("Browse", () => {
    it("shows a state until nothing is pressed for 5 seconds", () => {
        const { b, wait } = browse();
        expect(b.at("k")).toBeUndefined();
        b.show("k", 1);
        wait(4000);
        b.show("k", 2);
        wait(4000);
        expect(b.at("k")).toBe(2);
        wait(1000);
        expect(b.at("k")).toBeUndefined();
    });
    it("doesn't go back while the key is held, and fills the frame after a moment", () => {
        const { b, wait } = browse();
        b.show("k", 1);
        wait(4900);
        b.down("k");
        wait(100);
        expect(b.held("k")).toBe(0);
        wait(210);
        expect(b.held("k")).toBeCloseTo(0.5);
        wait(190);
        expect(b.held("k")).toBe(1);
        expect(b.at("k")).toBe(1);
        b.up("k");
        expect(b.held("k")).toBe(0);
        wait(4900);
        expect(b.at("k")).toBe(1);
    });
    it("a key that is only held isn't browsing", () => {
        const { b } = browse();
        b.down("k");
        expect(b.at("k")).toBeUndefined();
        expect(b.held("k")).toBe(0);
    });
});
