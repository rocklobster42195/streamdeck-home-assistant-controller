// <hac-usage kind="event|message">: how to use the key in Home Assistant, as YAML to copy into an
// automation: the trigger for an Event key (with its name and what it reports), or the action that
// sends a message. Says where the entity is while the deck is shown in HA over MQTT.
import { escapeHtml, sd, t } from "@rocklobster42195/streamdeck-kit/pi";
import { slug } from "../ha-device/slug";
import type { PiPush } from "../pi/protocol";

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

const MESSAGE = (text: string) => `actions:
  - event: ha_c_message
    event_data:
      message: ${JSON.stringify(text)}
      icon: mdi:washing-machine
      color: "#F7A600"`;

const TRIGGER = (name: string) => `triggers:
  - trigger: event
    event_type: ha_c_key_pressed
    event_data:
      key: ${JSON.stringify(name)}
      type: press`;

export class HacUsage extends HTMLElement {
    private offs: (() => void)[] = [];
    private copied: boolean | undefined;

    connectedCallback(): void {
        this.classList.add("hac-usage");
        this.offs.push(
            sd.onSettings(() => this.render()),
            sd.onGlobalSettings(() => this.render()),
            sd.onMessage((msg: PiPush) => {
                if (msg?.event !== "copied") return;
                this.copied = msg.ok;
                this.render();
            }),
        );
        this.addEventListener("click", (e) => {
            if ((e.target as HTMLElement).closest("button")) sd.sendToPlugin({ event: "copy", text: this.snippet() });
        });
        this.render();
    }

    disconnectedCallback(): void {
        for (const off of this.offs) off();
    }

    private get isEvent(): boolean {
        return this.getAttribute("kind") === "event";
    }

    private snippet(): string {
        return this.isEvent ? TRIGGER(str((sd.settings as Record<string, unknown>).label)) : MESSAGE(t("pi.message_example"));
    }

    private render(): void {
        const name = str((sd.settings as Record<string, unknown>).label);
        if (this.isEvent && !name) {
            this.innerHTML = `<div class="pi-hint">${escapeHtml(t("pi.event_no_name"))}</div>`;
            return;
        }
        const g = sd.globalSettings as Record<string, unknown>;
        const asEntity = g.haDevice === true && !!str(g.brokerUrl);
        const entity = this.isEvent ? t(asEntity ? "pi.event_entity" : "pi.event_entity_off", { id: `event.stream_deck_${slug(name)}` }) : t(asEntity ? "pi.message_entity" : "pi.message_entity_off");
        const copy = this.copied === undefined ? "pi.copy" : this.copied ? "pi.copy_done" : "pi.copy_failed";
        this.innerHTML = `
            <div class="pi-hint">${escapeHtml(t(this.isEvent ? "pi.event_usage" : "pi.message_usage"))}</div>
            <pre class="hac-code">${escapeHtml(this.snippet())}</pre>
            <button type="button" class="pi-button pi-button-small">${escapeHtml(t(copy))}</button>
            <div class="pi-hint">${escapeHtml(t(this.isEvent ? "pi.event_types" : "pi.message_fields"))}</div>
            <div class="pi-hint">${escapeHtml(entity)}</div>
            <div class="pi-hint">${escapeHtml(t("pi.needs_admin"))}</div>`;
        this.copied = undefined;
    }
}

/** <hac-test-message>: shows a message on the deck, without Home Assistant. */
export class HacTestMessage extends HTMLElement {
    connectedCallback(): void {
        this.innerHTML = `<button type="button" class="pi-button">${escapeHtml(t("pi.test_message"))}</button>`;
        this.querySelector("button")!.addEventListener("click", () => sd.sendToPlugin({ event: "test-message" }));
    }
}
