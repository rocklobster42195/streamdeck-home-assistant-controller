// Message key: shows messages Home Assistant sends to the deck ("The washing machine is done"),
// newest first; a new one flashes, a press acknowledges it and tells Home Assistant so. They arrive as the event `ha_c_message`
// over the WebSocket connection, or through the deck's notify entity over MQTT (see ha-device/decks.ts).
import streamDeck, { action, type DidReceiveSettingsEvent, type KeyAction, type KeyDownEvent, SingletonAction, type TitleParametersDidChangeEvent, type WillAppearEvent, type WillDisappearEvent } from "@elgato/streamdeck";
import type { JsonObject } from "@elgato/utils";
import { FrameTicker } from "@rocklobster42195/streamdeck-kit";
import { piBridge } from "@rocklobster42195/streamdeck-kit/bridge";
import { mdiPath } from "@rocklobster42195/streamdeck-kit/mdi";
import { mdiMessageBadgeOutline, mdiMessageOutline } from "@mdi/js";
import { mdiName } from "../discovery/ha-config";
import { deckKey, type Deck } from "../ha-device/decks";
import { deckEntities } from "../ha-device/device";
import { ha } from "../ha/connection";
import { MessageBoard, parseMessage, readMessage, type Incoming, type Message } from "../messages/messages";
import { broker } from "../mqtt/connection";
import { showKey } from "../night/screen";
import { flashAt, renderMessageKey } from "../render/message-key";
import { ACCENT } from "../render/svg";
import { renderKeyHint } from "../render/switch-key";
import { deckOf } from "./deck";

export const MESSAGE_EVENT = "ha_c_message";
export const ACKNOWLEDGED_EVENT = "ha_c_message_acknowledged";

type Settings = JsonObject & {
    label?: string;
    icon?: string;
    color?: string;
    /** How long a message stays, in minutes; 0: until the key is pressed. */
    minutes?: number;
};

type Instance = {
    id: string;
    action: KeyAction<Settings>;
    deck: Deck;
    settings: Settings;
    title?: string;
    lastImage?: string;
    /** The message shown, and since when: it flashes at first. */
    shown?: { id: number; since: number };
    expiry?: ReturnType<typeof setTimeout>;
};

/** The longest a timer can wait; it then looks again. */
const MAX_WAIT_MS = 24 * 60 * 60 * 1000;

@action({ UUID: "de.boriskemper.ha-controller.message" })
export class MessageKey extends SingletonAction<Settings> {
    private readonly instances = new Map<string, Instance>();
    /** The newest message each key has shown, also while its page is gone. */
    private readonly newest = new Map<string, number>();
    private readonly ticker = new FrameTicker(100);
    private readonly board = new MessageBoard((deck) => {
        for (const inst of this.instances.values()) if (deckKey(inst.deck.id) === deck) this.render(inst);
    });

    constructor() {
        super();
        const all = () => {
            for (const inst of this.instances.values()) this.render(inst);
        };
        ha.onState(all);
        broker.onState(all);
        ha.onEvent(MESSAGE_EVENT, (data) => this.fromEvent(data));
        deckEntities.onNotify = (deck, payload) => this.add([deck], parseMessage(payload));
        // "Show a test message" in the settings
        piBridge.handle("test-message", (_msg, id) => {
            const inst = this.instances.get(id);
            if (inst) this.add([deckKey(inst.deck.id)], { text: streamDeck.i18n.t("key.test_message"), icon: "mdi:hand-wave" });
        });
    }

    /** `deck` in the event names the deck; without it the message goes to all. */
    private fromEvent(data: Record<string, unknown>): void {
        const wanted = typeof data.deck === "string" ? data.deck.trim().toLowerCase() : "";
        const decks = [...streamDeck.devices].map((d) => deckOf(d)).filter((d) => !wanted || d.name.toLowerCase() === wanted);
        if (!decks.length) {
            streamDeck.logger.warn(`[message] no Stream Deck is called "${wanted}"`);
            return;
        }
        this.add(decks.map((d) => deckKey(d.id)), readMessage(data));
    }

    private add(decks: string[], m: Incoming): void {
        streamDeck.logger.info(`[message] ${m.text ? "new message" : "cleared"}${m.tag ? ` (${m.tag})` : ""}`);
        for (const deck of decks) this.board.add(deck, m);
    }

    override onWillAppear(ev: WillAppearEvent<Settings>): void {
        if (!ev.action.isKey()) return;
        const inst: Instance = { id: ev.action.id, action: ev.action, deck: deckOf(ev.action.device), settings: ev.payload.settings };
        this.instances.set(inst.id, inst);
        deckEntities.showMessages(inst.deck);
        this.render(inst);
    }

    override onWillDisappear(ev: WillDisappearEvent<Settings>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        clearTimeout(inst.expiry);
        this.ticker.stop(inst.id);
        this.instances.delete(inst.id);
    }

    override onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        inst.settings = ev.payload.settings;
        this.render(inst);
    }

    override onTitleParametersDidChange(ev: TitleParametersDidChangeEvent<Settings>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        inst.title = ev.payload.title?.trim() || undefined;
        this.render(inst);
    }

    /** Acknowledges the message shown; the one before it comes back. */
    override onKeyDown(ev: KeyDownEvent<Settings>): void {
        const inst = this.instances.get(ev.action.id);
        const m = inst?.shown && this.board.acknowledge(deckKey(inst.deck.id), inst.shown.id);
        if (!inst || !m) return;
        // The message is gone either way; HA hears of it when it can
        const data = { message: m.text, ...(m.title ? { title: m.title } : {}), ...(m.tag ? { tag: m.tag } : {}) };
        deckEntities.reportAcknowledged(inst.deck, data);
        void ha.fireEvent(ACKNOWLEDGED_EVENT, { ...data, deck: inst.deck.name });
    }

    private render(inst: Instance): void {
        const deck = deckKey(inst.deck.id);
        const seconds = (Number(inst.settings.minutes) || 0) * 60;
        const list = this.board.visible(deck, seconds);
        const top = list[0];
        if (top?.id !== inst.shown?.id) {
            // One this key has shown before (a page change, or it was under an acknowledged one) doesn't flash again
            const newest = this.newest.get(inst.id) ?? 0;
            inst.shown = top && { id: top.id, since: top.id <= newest ? 0 : Date.now() };
            if (top && top.id > newest) this.newest.set(inst.id, top.id);
        }
        clearTimeout(inst.expiry);
        const next = this.board.nextExpiry(deck, seconds);
        if (next !== undefined) inst.expiry = setTimeout(() => this.render(inst), Math.min(MAX_WAIT_MS, next - Date.now() + 20));
        this.draw(inst, top, list.length);
        if (inst.shown && flashAt(Date.now() - inst.shown.since) !== undefined) {
            this.ticker.run(inst.id, () => {
                this.draw(inst, top, list.length);
                return !!inst.shown && flashAt(Date.now() - inst.shown.since) !== undefined;
            });
        } else this.ticker.stop(inst.id);
    }

    private draw(inst: Instance, m: Message | undefined, count: number): void {
        const image = this.image(inst, m, count);
        if (image === inst.lastImage) return;
        inst.lastImage = image;
        void showKey(inst.action, image).catch((e) => streamDeck.logger.warn("[message] setImage failed", e));
    }

    private image(inst: Instance, m: Message | undefined, count: number): string {
        const s = inst.settings;
        const setUp = (x: { state: string }) => x.state !== "unconfigured" && x.state !== "invalid";
        if (!m && !setUp(ha) && !setUp(broker)) return renderKeyHint(streamDeck.i18n.t("key.no_ha"), mdiMessageBadgeOutline, true);
        return renderMessageKey({
            message: m && { text: m.text, title: m.title, count, flash: flashAt(Date.now() - (inst.shown?.since ?? 0)) === true },
            icon: (m && mdiPath(mdiName(m.icon))) ?? mdiPath(s.icon) ?? (m ? mdiMessageBadgeOutline : mdiMessageOutline),
            color: m?.color ?? (s.color || ACCENT),
            label: inst.title ? undefined : s.label?.trim() || undefined,
            offline: ha.state !== "online" && !deckEntities.active,
        });
    }
}
