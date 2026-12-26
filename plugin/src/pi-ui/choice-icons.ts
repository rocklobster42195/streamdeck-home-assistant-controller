// Icons for the <pi-choice data-options='[{"icon":"…"}]'> tiles (24×24 paths): MDI's, and own shapes
// for the looks, drawn as the key and the dial show them.
import { mdiCancel, mdiChartDonut, mdiCircleSlice3, mdiFormatText, mdiGestureTapHold, mdiSend, mdiToggleSwitchOutline } from "@mdi/js";

/** A ring with a gap at the bottom (the same shape as in the Sonos Controller). */
const LOOK_OPEN = "M5.28 18.72A9.5 9.5 0 1 1 18.72 18.72A1.5 1.5 0 0 1 16.6 16.6A6.5 6.5 0 1 0 7.4 16.6A1.5 1.5 0 0 1 5.28 18.72Z";
/** A half circle with the same stroke and round ends. */
const LOOK_HALF = "M2.5 15.5A9.5 9.5 0 0 1 21.5 15.5A1.5 1.5 0 0 1 18.5 15.5A6.5 6.5 0 0 0 5.5 15.5A1.5 1.5 0 0 1 2.5 15.5Z";

/** A horizontal bar in its frame (the same shape as in the Sonos Controller). */
const LOOK_BAR = "M5 8h14a4 4 0 0 1 0 8H5a4 4 0 0 1 0-8zM5 9.5a2.5 2.5 0 0 0 0 5h14a2.5 2.5 0 0 0 0-5zM5 10.75h7a1.25 1.25 0 0 1 0 2.5H5a1.25 1.25 0 0 1 0-2.5z";

export const CHOICE_ICONS: Record<string, string> = {
    text: mdiFormatText,
    half: LOOK_HALF,
    open: LOOK_OPEN,
    ring: mdiChartDonut,
    bar: LOOK_BAR,
    pie: mdiCircleSlice3,
    none: mdiCancel,
    toggle: mdiToggleSwitchOutline,
    send: mdiSend,
    hold: mdiGestureTapHold,
};
