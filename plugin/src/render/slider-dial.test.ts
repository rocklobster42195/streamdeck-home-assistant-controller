import { describe, expect, it } from "vitest";
import { renderSliderDial, type SliderView } from "./slider-dial";

const svg = (uri: string) => (uri.includes(";base64,") ? Buffer.from(uri.split(";base64,")[1], "base64").toString("utf8") : decodeURIComponent(uri)).replace(/<\/?tspan[^>]*>/g, "");
/** The texts with their size, largest first. */
const texts = (v: SliderView) => [...svg(renderSliderDial(v)).matchAll(/<text[^>]*?(?:font-size="(\d+)"[^>]*)?>([^<]*)</g)].map((m) => m[2]);
const LOOKS = ["open", "half", "ring", "pie"] as const;
const bath: SliderView = { look: "open", setpoint: 21.5, setpointText: "21,5", actual: 19.4, actualText: "19,4", unit: "°C", label: "Bath", min: 5, max: 30, zones: [{ from: 0, color: "#F7A600" }], off: false, offText: "Off", offline: false, adjusting: false };
const blind: SliderView = { ...bath, setpoint: 70, setpointText: "70", actual: undefined, actualText: undefined, under: 32.4, underText: "32", unit: "%", label: "Blind", icon: "M0 0h24v24z", min: 0, max: 100, pulse: 0.5 };

describe("Slider dial", () => {
    it.each(LOOKS)("%s: a thermostat's large number is the setpoint, turning or not", (look) => {
        for (const adjusting of [false, true]) {
            const picture = svg(renderSliderDial({ ...bath, look, adjusting }));
            const size = (t: string) => Number(new RegExp(`font-size="(\\d+)"[^>]*>${t}`).exec(svgRaw({ ...bath, look, adjusting }))?.[1]);
            expect(size("21")).toBeGreaterThan(size("19"));
            expect(picture).not.toContain("→");
        }
    });
    it.each(LOOKS)("%s: a cover on its way shows the target and where it is", (look) => {
        const t = texts({ ...blind, look });
        expect(t.some((x) => x.startsWith("70"))).toBe(true);
        expect(t).toContain("32 %");
    });
    it.each(LOOKS)("%s: a cover moved elsewhere pulses, also with a name", (look) => {
        expect(svg(renderSliderDial({ ...blind, look, under: undefined, underText: undefined }))).toContain('<g opacity="0.5">');
    });
    it.each(["open", "ring", "pie"] as const)("%s: fills up to where the device is, the handle is on what is set", (look) => {
        const at = (v: Partial<SliderView>) => {
            const s = svg(renderSliderDial({ ...blind, look, underText: "x", setpointText: "x", ...v }));
            const knob = /<circle [^>]*r="6.5"[^>]*>/.exec(s)?.[0];
            return { knob, rest: s.replace(knob ?? "", "") };
        };
        const a = at({});
        const target = at({ setpoint: 90 });
        const position = at({ under: 60 });
        expect(a.knob).toBeDefined();
        expect(target.knob).not.toBe(a.knob);
        expect(target.rest).toBe(a.rest);
        expect(position.knob).toBe(a.knob);
        expect(position.rest).not.toBe(a.rest);
    });
    it("draws the gauge where it glides, the number stays", () => {
        const still = renderSliderDial({ ...blind, under: undefined });
        const gliding = renderSliderDial({ ...blind, under: undefined, drawnSetpoint: 40, drawnFill: 40 });
        expect(gliding).not.toBe(still);
        expect(texts({ ...blind, under: undefined, drawnSetpoint: 40 })).toEqual(texts({ ...blind, under: undefined }));
    });
});

function svgRaw(v: SliderView): string {
    const uri = renderSliderDial(v);
    return uri.includes(";base64,") ? Buffer.from(uri.split(";base64,")[1], "base64").toString("utf8") : decodeURIComponent(uri);
}
