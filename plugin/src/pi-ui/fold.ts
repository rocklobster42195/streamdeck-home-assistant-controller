// <hac-fold title="pi.advanced" [connections]>…</hac-fold>: a section of the settings window that is
// folded away until it is needed. A click in the window's menu, or opening the window at its id
// (#connections), unfolds it. With `connections` it also unfolds by itself, once, while nothing is
// set up or a connection that is set up doesn't work.
// Define it before the kit's components: it moves its children when it is built.
import { sd, t } from "@rocklobster42195/streamdeck-kit/pi";
import type { ConnectionStatus, HaStatus, PiPush } from "../pi/protocol";

const BROKEN = new Set(["offline", "denied", "invalid"]);

export class HacFold extends HTMLElement {
    private details: HTMLDetailsElement | undefined;
    private ha: HaStatus["state"] | undefined;
    private mqtt: ConnectionStatus["state"] | undefined;

    connectedCallback(): void {
        if (this.details) return;
        const title = this.getAttribute("title") ?? "";
        this.removeAttribute("title"); // avoid the native tooltip
        this.dataset.windowSection = title;
        this.details = document.createElement("details");
        this.details.className = "pi-card hac-fold";
        const summary = document.createElement("summary");
        summary.textContent = t(title);
        const body = document.createElement("div");
        body.className = "hac-fold-body";
        body.append(...Array.from(this.childNodes));
        this.details.append(summary, body);
        this.append(this.details);
        if (this.id && location.hash === `#${this.id}`) this.details.open = true;
        if (this.hasAttribute("connections")) this.watchConnections();
    }

    unfold(): void {
        if (this.details) this.details.open = true;
    }

    private watchConnections(): void {
        const off = sd.onMessage((msg: PiPush) => {
            if (msg?.event === "ha-status") this.ha = msg.status.state;
            else if (msg?.event === "status") this.mqtt = msg.status.state;
            else return;
            const nothing = this.ha === "unconfigured" && this.mqtt === "unconfigured";
            if (!nothing && !BROKEN.has(this.ha ?? "") && !BROKEN.has(this.mqtt ?? "")) return;
            this.unfold();
            off();
        });
    }
}

/** The window's menu (the kit's) scrolls to a section; a folded one opens first. */
export function initFolds(): void {
    document.addEventListener(
        "click",
        (e) => {
            const id = (e.target as HTMLElement).closest<HTMLElement>(".pi-window-nav a")?.dataset.id;
            const el = id ? document.getElementById(id) : null;
            if (el instanceof HacFold) el.unfold();
        },
        true,
    );
}
