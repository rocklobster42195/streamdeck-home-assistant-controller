// <hac-usage kind="event|message">: how to use the key in Home Assistant, to copy: on one tab for an
// automation (YAML), on the other for the JS Automations add-on. Uses the key's entity while the deck
// is a device in HA (MQTT), otherwise the events on HA's bus. The chosen tab is remembered.
import { escapeHtml, nextRequestId, sd, t } from "@rocklobster42195/streamdeck-kit/pi";
import type { DeckIds } from "../ha-device/decks";
import type { PiPush } from "../pi/protocol";
import { acknowledgedSnippet, messageSnippet, pressSnippet, type Lang } from "../pi/usage-snippets";

const TAB_KEY = "hac-usage-tab";
const TABS: { lang: Lang; label: string }[] = [
    { lang: "yaml", label: "pi.usage_yaml" },
    { lang: "jsa", label: "pi.usage_jsa" },
];

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

function savedTab(): Lang {
    try {
        return localStorage.getItem(TAB_KEY) === "jsa" ? "jsa" : "yaml";
    } catch {
        return "yaml";
    }
}

export class HacUsage extends HTMLElement {
    private offs: (() => void)[] = [];
    private tab = savedTab();
    /** The entities of this deck in HA; undefined while it isn't a device there. */
    private ids: DeckIds | undefined;
    private requestId = 0;
    /** The example copied last, and whether that worked. */
    private copied: { index: number; ok?: boolean } | undefined;

    connectedCallback(): void {
        this.classList.add("hac-usage");
        this.offs.push(
            sd.onSettings(() => this.load()),
            sd.onGlobalSettings(() => this.load()),
            sd.onMessage((msg: PiPush) => {
                if (msg?.event === "deck-ids-result" && msg.requestId === this.requestId) this.ids = msg.ids;
                else if (msg?.event === "copied" && this.copied) this.copied.ok = msg.ok;
                else return;
                this.render();
            }),
        );
        this.addEventListener("click", (e) => this.clicked((e.target as HTMLElement).closest("button")));
        this.load();
    }

    disconnectedCallback(): void {
        for (const off of this.offs) off();
    }

    private clicked(button: HTMLButtonElement | null): void {
        if (!button) return;
        this.copied = undefined;
        if (button.dataset.lang) {
            this.tab = button.dataset.lang as Lang;
            try {
                localStorage.setItem(TAB_KEY, this.tab);
            } catch {
                // Not remembered then
            }
            return this.render();
        }
        const index = Number(button.dataset.copy);
        this.copied = { index };
        sd.sendToPlugin({ event: "copy", text: this.examples()[index].code });
    }

    private get isEvent(): boolean {
        return this.getAttribute("kind") === "event";
    }

    private get name(): string {
        return str((sd.settings as Record<string, unknown>).label);
    }

    private load(): void {
        const g = sd.globalSettings as Record<string, unknown>;
        if (g.haDevice === true && str(g.brokerUrl)) {
            this.requestId = nextRequestId();
            sd.sendToPlugin({ event: "deck-ids", requestId: this.requestId, name: this.name });
        } else this.ids = undefined;
        this.render();
    }

    private examples(): { title: string; code: string; note: string }[] {
        if (this.isEvent) return [{ title: "pi.event_usage", code: pressSnippet(this.tab, this.name, this.ids?.event), note: "pi.event_types" }];
        return [
            { title: "pi.message_usage", code: messageSnippet(this.tab, t("pi.message_example"), this.ids?.notify), note: this.ids ? "pi.message_fields_entity" : "pi.message_fields" },
            { title: "pi.acknowledged_usage", code: acknowledgedSnippet(this.tab, this.ids?.acknowledged), note: "pi.acknowledged_fields" },
        ];
    }

    private render(): void {
        if (this.isEvent && !this.name) {
            this.innerHTML = `<div class="pi-hint">${escapeHtml(t("pi.event_no_name"))}</div>`;
            return;
        }
        const tabs = TABS.map(({ lang, label }) => `<button type="button" role="tab" class="hac-tab" data-lang="${lang}" aria-selected="${lang === this.tab}">${escapeHtml(t(label))}</button>`).join("");
        const examples = this.examples().map(({ title, code, note }, i) => {
            const done = this.copied?.index === i ? this.copied.ok : undefined;
            const copy = done === undefined ? "pi.copy" : done ? "pi.copy_done" : "pi.copy_failed";
            return `
                <div class="pi-label">${escapeHtml(t(title))}</div>
                <pre class="hac-code">${escapeHtml(code)}</pre>
                <button type="button" class="pi-button pi-button-small" data-copy="${i}">${escapeHtml(t(copy))}</button>
                <div class="pi-hint">${escapeHtml(t(note))}</div>`;
        });
        this.innerHTML = `
            <div class="hac-tabs" role="tablist">${tabs}</div>
            ${examples.join("")}
            <div class="pi-hint">${escapeHtml(t(this.ids ? "pi.usage_entity" : "pi.usage_no_entity"))}</div>`;
    }
}

/** <hac-test-message>: shows a message on the deck, without Home Assistant. */
export class HacTestMessage extends HTMLElement {
    connectedCallback(): void {
        this.innerHTML = `<button type="button" class="pi-button">${escapeHtml(t("pi.test_message"))}</button>`;
        this.querySelector("button")!.addEventListener("click", () => sd.sendToPlugin({ event: "test-message" }));
    }
}
