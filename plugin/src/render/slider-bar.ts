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

function picture(path: string, color: string, opacity = 1): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="-3 -3 30 30"><path fill="${color}"${opacity < 1 ? ` opacity="${opacity}"` : ""} d="${path}"/></svg>`;
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

function fitSize(s: string): number {
    let size = 24;
    while (size > 12 && measureArialWidth(s, size, true) > VALUE_WIDTH) size--;
    return size;
}

/** "42%"; a thermostat "19,4 → 21,5 °C" (measured, then set), a cover on its way "40 → 70%"; only what is set while turning. */
function valueText(v: Omit<SliderView, "look">): string {
    if (v.offline) return "—";
    if (v.off) return v.offText;
    const unit = v.unit?.trim();
    const set = v.setpointText ?? "–";
    const second = v.actualText ?? v.underText;
    const number = second !== undefined && !v.adjusting ? `${second} → ${set}` : set;
    // "42%" without a space, as the other plugins' volume dials beside it
    return unit ? `${number}${unit === "%" ? "" : " "}${unit}` : number;
}

/** The bar has no handle: it shows what is set while the user turns, then where the device is. */
export function barValue(v: Omit<SliderView, "look">): number | undefined {
    return v.adjusting ? v.setpoint : (v.actual ?? v.under ?? v.setpoint);
}

export function renderSliderBar(v: Omit<SliderView, "look">): SliderBarFeedback {
    const dim = v.offline || v.off;
    const value = valueText(v);
    const drawn = barValue(v) === undefined ? undefined : (v.drawnFill ?? barValue(v));
    const label = v.label?.trim() ?? "";
    // A thermostat's mode has its place behind the name
    const mode = v.actualText !== undefined && !dim ? v.status : undefined;
    return {
        title: [label, mode].filter(Boolean).join(" · "),
        icon: v.offline ? picture(mdiCloudOffOutline, ALERT) : picture(v.icon ?? mdiKnob, v.off ? GREY : WHITE, v.pulse),
        value: { value, font: { size: fitSize(value), weight: 600 } },
        indicator: {
            value: drawn === undefined || dim ? 0 : Math.round(halfArcPosition(drawn, v.min, v.max) * 100),
            bar_fill_c: drawn === undefined || dim ? BAR_DIM : zoneColor(drawn, v.zones),
        },
    };
}
