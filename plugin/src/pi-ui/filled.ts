// data-show-filled="ha:secondAttribute,ha:secondEntityId,mqtt:secondTopic": shows an element only
// once one of these settings is filled in, each counting only for keys on that source. The details
// of an optional line (its unit, its colour ranges) stay away until the line is chosen.
import { sd } from "@rocklobster42195/streamdeck-kit/pi";
import { anyFilled } from "../pi/filled";

export function initFilledVisibility(): void {
    const apply = () =>
        document.querySelectorAll<HTMLElement>("[data-show-filled]").forEach((el) => {
            el.hidden = !anyFilled(el.dataset.showFilled ?? "", sd.settings as Record<string, unknown>);
        });
    sd.onSettings(apply);
    apply();
}
