// The Slider dial's "bar" look: Stream Deck's own layout $B1 (title, icon, value, bar), the look of
// Elgato's dials. No picture of ours: the touch strip's own background shows through, and there is no
// room for a Panorama slice. The volume dials' version of it is in the kit (render/volume-bar.ts).
import { halfArcPosition, measureArialWidth, zoneColor } from "@rocklobster42195/streamdeck-kit";
import { mdiCloudOffOutline, mdiKnob } from "@mdi/js";
import type { SliderView } from "./slider-dial";

/** The layout the feedback belongs to (set it with `setFeedbackLayout`). */
export const BAR_LAYOUT = "$B1";

export type SliderBarFeedback = {
    title: string;
    icon: string;
    value: { value: string; font: { size: number; weight: number } };
    indicator: { value: number; bar_fill_c: string };
};

const WHITE = "#ffffff";
const GREY = "#7a7a80";
const ALERT = "#ff6b6b";
/** The bar's dimmed fill, as Elgato's own dials. */
const BAR_DIM = "#454545";
/** The value's place in $B1 is 108 px wide. */
const VALUE_WIDTH = 104;

function picture(path: string, color: string): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="-3 -3 30 30"><path fill="${color}" d="${path}"/></svg>`;
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

function fitSize(s: string): number {
    let size = 24;
    while (size > 12 && measureArialWidth(s, size, true) > VALUE_WIDTH) size--;
    return size;
}

/** "42%"; a thermostat "19,4 → 21,5 °C" (measured, then set), and only the setpoint while turning. */
function valueText(v: Omit<SliderView, "look">): string {
    if (v.offline) return "—";
    if (v.off) return v.offText;
    const unit = v.unit?.trim();
    const set = v.setpointText ?? "–";
    const number = v.actualText !== undefined && !v.adjusting ? `${v.actualText} → ${set}` : set;
    // "42%" without a space, as the other plugins' volume dials beside it
    return unit ? `${number}${unit === "%" ? "" : " "}${unit}` : number;
}

export function renderSliderBar(v: Omit<SliderView, "look">): SliderBarFeedback {
    const dim = v.offline || v.off;
    const value = valueText(v);
    const label = v.label?.trim() ?? "";
    // A thermostat's mode has its place behind the name
    const mode = v.actualText !== undefined && !dim ? v.status : undefined;
    return {
        title: [label, mode].filter(Boolean).join(" · "),
        icon: v.offline ? picture(mdiCloudOffOutline, ALERT) : picture(v.icon ?? mdiKnob, v.off ? GREY : WHITE),
        value: { value, font: { size: fitSize(value), weight: 600 } },
        indicator: {
            value: v.setpoint === undefined || dim ? 0 : Math.round(halfArcPosition(v.setpoint, v.min, v.max) * 100),
            bar_fill_c: v.setpoint === undefined || dim ? BAR_DIM : zoneColor(v.setpoint, v.zones),
        },
    };
}
