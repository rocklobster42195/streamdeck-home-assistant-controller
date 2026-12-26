import { describe, expect, it } from "vitest";
import { pulseAt, renderSwitchKey, type SwitchKeyView } from "./switch-key";

const svg = (uri: string): string => (uri.includes("base64,") ? Buffer.from(uri.split(",")[1], "base64").toString("utf8") : decodeURIComponent(uri));
const view: SwitchKeyView = { state: "off", offline: false, iconOn: "M0 0h1z", iconOff: "M0 0h2z", colorOn: "#3ddc84", label: "Door" };

describe("Switch key colours", () => {
    it("is grey while off without a colour", () => {
        expect(svg(renderSwitchKey(view))).not.toContain("stroke-width=\"3\"");
    });

    it("wears the off colour while off, the on colour while on", () => {
        const off = svg(renderSwitchKey({ ...view, colorOff: "#e30018" }));
        expect(off).toContain('stroke="#e30018"');
        expect(off).not.toContain("#3ddc84");
        const on = svg(renderSwitchKey({ ...view, state: "on", colorOff: "#e30018" }));
        expect(on).toContain('stroke="#3ddc84"');
        expect(on).not.toContain("#e30018");
    });

    it("pulses the icon while the device moves, between a third and full", () => {
        expect([0, 600, 1200].map(pulseAt)).toEqual([1, 0.35, 1]);
        expect(svg(renderSwitchKey({ ...view, pulse: 0.35 }))).toContain('opacity="0.35"');
        expect(svg(renderSwitchKey(view))).not.toContain('opacity="0.35"');
    });

    it("shows no colour while unknown or offline", () => {
        for (const v of [{ state: "unknown" as const }, { offline: true }]) {
            const s = svg(renderSwitchKey({ ...view, colorOff: "#e30018", ...v }));
            expect(s).not.toContain("#e30018");
            expect(s).not.toContain("#3ddc84");
        }
    });
});
