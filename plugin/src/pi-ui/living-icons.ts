// <hac-living-icons>: the icons that move themselves (transition/living.ts) as tiles above the icon
// pickers. A click sets both icons of the pair, on and off; pointing at one plays it.
import { escapeHtml, sd, t } from "@rocklobster42195/streamdeck-kit/pi";
import { LIVING_CHOICES, livingIcon } from "../transition/living";

const PLAY_MS = 700;

const svg = (body: string) => `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">${body}</svg>`;

export class HacLivingIcons extends HTMLElement {
    private off: (() => void) | undefined;

    connectedCallback(): void {
        this.innerHTML = `
            <div class="hac-sub">${escapeHtml(t("pi.living_icons"))}</div>
            <div class="pi-icon-grid" style="padding-top: 6px">${LIVING_CHOICES.map((c, i) => `<button type="button" class="pi-icon-tile" data-i="${i}" title="${escapeHtml(t(`pi.living_${c.id}`))}" aria-label="${escapeHtml(t(`pi.living_${c.id}`))}">${svg(`<path fill="currentColor" d="${c.on.path}"/>`)}</button>`).join("")}</div>
            <div class="pi-hint hac-sub-hint">${escapeHtml(t("pi.living_icons_hint"))}</div>`;
        this.querySelectorAll<HTMLButtonElement>(".pi-icon-tile").forEach((b) => {
            b.addEventListener("click", () => this.choose(Number(b.dataset.i)));
            b.addEventListener("pointerenter", () => this.play(b));
        });
        this.off = sd.onSettings(() => this.mark());
        this.mark();
    }

    disconnectedCallback(): void {
        this.off?.();
    }

    /** The names for on and off. A lock's "on" is locked, so there the closed icon belongs to on. */
    private names(i: number): [string, string] {
        const c = LIVING_CHOICES[i];
        const lock = sd.settings.source !== "mqtt" && String(sd.settings.entityId ?? "").startsWith("lock.");
        return lock ? [c.off.name, c.on.name] : [c.on.name, c.off.name];
    }

    private choose(i: number): void {
        const [on, off] = this.names(i);
        sd.setSettings({ iconOn: on, iconOff: off });
        this.mark();
    }

    private mark(): void {
        this.querySelectorAll<HTMLButtonElement>(".pi-icon-tile").forEach((b) => {
            const [on, off] = this.names(Number(b.dataset.i));
            b.setAttribute("aria-pressed", String(sd.settings.iconOn === on && sd.settings.iconOff === off));
        });
    }

    private play(b: HTMLButtonElement): void {
        const c = LIVING_CHOICES[Number(b.dataset.i)];
        const draw = livingIcon(c.off.path, c.on.path);
        if (!draw || b.dataset.playing) return;
        b.dataset.playing = "1";
        const start = performance.now();
        const step = (now: number) => {
            const p = Math.max(0, (now - start) / PLAY_MS);
            b.innerHTML = svg(p < 1 ? draw(p, "currentColor") : `<path fill="currentColor" d="${c.on.path}"/>`);
            if (p < 1) requestAnimationFrame(step);
            else delete b.dataset.playing;
        };
        requestAnimationFrame(step);
    }
}
