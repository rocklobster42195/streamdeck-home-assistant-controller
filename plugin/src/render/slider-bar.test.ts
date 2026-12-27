import { describe, expect, it } from "vitest";
import { renderSliderBar } from "./slider-bar";

const view = { setpoint: 42, setpointText: "42", unit: "%", label: "Desk", min: 0, max: 100, zones: [{ from: 0, color: "#F7A600" }, { from: 80, color: "#ff0000" }], off: false, offText: "Off", offline: false, adjusting: false };

describe("renderSliderBar", () => {
    it("shows name, value with unit and the bar in the value's colour", () => {
        const f = renderSliderBar(view);
        expect(f.title).toBe("Desk");
        expect(f.value.value).toBe("42%");
        expect(f.indicator).toEqual({ value: 42, bar_fill_c: "#F7A600" });
        expect(renderSliderBar({ ...view, setpoint: 90 }).indicator.bar_fill_c).toBe("#ff0000");
    });
    it("fills between the range's ends, not from zero", () => {
        expect(renderSliderBar({ ...view, setpoint: 20, min: 15, max: 25 }).indicator.value).toBe(50);
    });
    it("a thermostat shows both temperatures and its mode, while turning only the setpoint", () => {
        const t = { ...view, setpoint: 21.5, setpointText: "21,5", actual: 19.4, actualText: "19,4", unit: "°C", min: 5, max: 30, status: "Heizen" };
        const f = renderSliderBar(t);
        expect(f.title).toBe("Desk · Heizen");
        expect(f.value.value).toBe("19,4 → 21,5 °C");
        expect(f.value.font.size).toBeLessThan(24);
        // The bar: the room temperature, while turning the setpoint
        expect(f.indicator.value).toBe(58);
        expect(renderSliderBar({ ...t, adjusting: true }).indicator.value).toBe(66);
        expect(renderSliderBar({ ...t, adjusting: true }).value).toEqual({ value: "21,5 °C", font: { size: 24, weight: 600 } });
    });
    it("off and offline empty the bar", () => {
        expect(renderSliderBar({ ...view, off: true })).toMatchObject({ value: { value: "Off" }, indicator: { value: 0 } });
        expect(renderSliderBar({ ...view, offline: true })).toMatchObject({ value: { value: "—" }, indicator: { value: 0 } });
        expect(renderSliderBar({ ...view, setpoint: undefined, setpointText: undefined })).toMatchObject({ value: { value: "–%" }, indicator: { value: 0 } });
    });
});
