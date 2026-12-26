// The Switch key's two colours are named after what the device's states mean: "Locked" and "Unlocked"
// for a lock, "Open" and "Closed" for a cover, "Colour when on" and "off" for everything else.
import { sd, t } from "@rocklobster42195/streamdeck-kit/pi";

export function initStateLabels(): void {
    const fields = document.querySelectorAll<HTMLElement>("[data-state-color]");
    if (!fields.length) return;
    const apply = () => {
        const s = sd.settings as { source?: string; entityId?: string };
        const domain = s.source === "ha" ? (s.entityId ?? "").split(".")[0] : "";
        const suffix = domain === "lock" || domain === "cover" ? `_${domain}` : "";
        fields.forEach((el) => {
            const label = el.querySelector(".pi-label");
            if (label) label.textContent = t(`pi.color_${el.dataset.stateColor}${suffix}`);
        });
    };
    sd.onSettings(apply);
    apply();
}
