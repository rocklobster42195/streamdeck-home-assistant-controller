// <hac-secret name="haToken" label="pi.ha_token" [hint="…"]>: a token or password. It is never written
// to a setting: it goes to the plugin as a message, which stores it encrypted (see ../secret.ts).
// The field itself stays empty and says that one is saved; typing a new one replaces it, clearing
// it after typing removes it.
import { escapeHtml, sd, t } from "@rocklobster42195/streamdeck-kit/pi";
import type { SecretName } from "../connections";
import type { PiPush } from "../pi/protocol";

export class HacSecret extends HTMLElement {
    private offs: (() => void)[] = [];
    private state = { set: false, encrypted: false };

    connectedCallback(): void {
        this.classList.add("pi-field");
        const name = this.getAttribute("name") as SecretName;
        const hint = this.getAttribute("hint");
        this.innerHTML = `<label>
            <span class="pi-field-label">${escapeHtml(t(this.getAttribute("label") ?? ""))}</span>
            <span class="pi-input-row"><input class="pi-input" type="password" autocomplete="new-password" spellcheck="false"/></span>
            ${hint ? `<span class="pi-hint">${escapeHtml(t(hint))}</span>` : ""}
            <span class="pi-hint hac-secret-note"></span>
        </label>`;
        const input = this.querySelector("input")!;
        let typed = false;
        input.addEventListener("input", () => (typed = true));
        const commit = () => {
            if (!typed) return;
            typed = false;
            const value = input.value;
            input.value = "";
            // The answer comes as secrets; until then show what is expected
            this.state = { set: value !== "", encrypted: this.state.encrypted };
            this.render();
            sd.sendToPlugin({ event: "secret", name, value });
        };
        input.addEventListener("change", commit);
        input.addEventListener("keydown", (e) => e.key === "Enter" && commit());
        this.offs.push(
            sd.onMessage((msg: PiPush) => {
                if (msg?.event !== "secrets") return;
                this.state = msg.secrets[name];
                this.render();
            }),
        );
        this.render();
    }

    disconnectedCallback(): void {
        for (const off of this.offs) off();
    }

    private render(): void {
        const input = this.querySelector("input")!;
        input.placeholder = this.state.set ? t("pi.secret_saved") : "";
        const note = this.state.set && !this.state.encrypted ? t("pi.secret_plain") : t("pi.secret_hint");
        this.querySelector(".hac-secret-note")!.textContent = note;
    }
}
