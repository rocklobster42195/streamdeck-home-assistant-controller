// The Stream Decks as devices in Home Assistant, over MQTT Discovery (HA-device grill 2026-10-01),
// each linked to the bridge device "HA-C auf <PC>": an `event` entity per Event key or dial, and a
// `notify` entity (and one that reports acknowledged messages) once the deck has a Message key, and
// the night mode (a switch and its brightness) for every deck with a key of HA-C. A key is known by
// its name: the same name on two pages is one entity, a new name a new one. Which keys exist is remembered in the global settings,
// because Stream Deck only tells of those on the current page; one not seen for a long time is
// dropped, as are configs on the broker that belong to no known key. Knows nothing of Stream Deck.
import { createHash } from "node:crypto";
import type { Broker } from "../mqtt/broker";
import { bridgeTopics, type BridgeInfo } from "./discovery";
import { slug } from "./slug";

export type Deck = { id: string; name: string; model: string };

type StoredEvent = { name: string; dial: boolean; seen: number };
/** Night mode: on or off, and how bright it leaves the keys (in percent). */
export type NightState = { on: boolean; brightness: number };

/** By deckKey(). */
export type StoredDecks = Record<string, { name: string; model: string; events: Record<string, StoredEvent>; notifySeen?: number; seen?: number; night?: NightState }>;

const OWNER = "ha-decks";
const NIGHT_DEFAULT: NightState = { on: false, brightness: 30 };
const NIGHT_MIN = 10;
const DAY_MS = 24 * 60 * 60 * 1000;
/** A key not shown for this long counts as deleted (it comes back when it is shown). */
export const FORGET_MS = 90 * DAY_MS;

export const KEY_EVENT_TYPES = ["press", "double_press", "long_press"];
export const DIAL_EVENT_TYPES = [...KEY_EVENT_TYPES, "rotate_left", "rotate_right"];

/** Stream Deck's device id is long and may contain anything: short and safe for topics. */
export function deckKey(id: string): string {
    let key = keys.get(id);
    if (!key) keys.set(id, (key = createHash("sha256").update(id).digest("hex").slice(0, 8)));
    return key;
}

/** Asked for with every picture drawn. */
const keys = new Map<string, string>();

export function deckTopics(nodeId: string, deck: string) {
    return {
        eventConfig: (s: string) => `homeassistant/event/${nodeId}/${deck}_${s}/config`,
        event: (s: string) => `ha-c/${nodeId}/${deck}/event/${s}`,
        notifyConfig: `homeassistant/notify/${nodeId}/${deck}/config`,
        message: `ha-c/${nodeId}/${deck}/message`,
        // "-" never occurs in a key's slug, so no key can take this place
        acknowledgedConfig: `homeassistant/event/${nodeId}/${deck}-acknowledged/config`,
        acknowledged: `ha-c/${nodeId}/${deck}/acknowledged`,
        nightConfig: `homeassistant/switch/${nodeId}/${deck}-night/config`,
        night: `ha-c/${nodeId}/${deck}/night`,
        brightnessConfig: `homeassistant/number/${nodeId}/${deck}-night_brightness/config`,
        brightness: `ha-c/${nodeId}/${deck}/night_brightness`,
    };
}

/** A deck's entities in HA, for the examples in the settings. */
export type DeckIds = { event?: string; notify: string; acknowledged: string };

/** "stream_deck", or with the deck's own name "stream_deck_office". */
function deckSlug(name: string): string {
    return ["stream_deck", slug(name).replace(/^stream_deck_?/, "")].filter(Boolean).join("_");
}

export type DeckEntitiesOptions = {
    broker: Pick<Broker, "state" | "publish" | "subscribe" | "onState" | "onMessage">;
    /** Undefined until the client id is known. */
    info: () => BridgeInfo | undefined;
    now?: () => number;
};

export class DeckEntities {
    private enabled = false;
    private decks: StoredDecks = {};
    /** The remembered keys were read: before that, a config on the broker may belong to one of them. */
    private restored = false;
    private subscribed = "";
    /** Called when the remembered keys change (stored in the global settings). */
    onChange: ((decks: StoredDecks) => void) | undefined;
    /** A message for a deck came in through its notify entity. */
    onNotify: ((deck: string, payload: string) => void) | undefined;
    /** How bright a deck's keys are, 0 to 1 (1: day). */
    onNight: ((deck: string, level: number) => void) | undefined;

    constructor(private readonly o: DeckEntitiesOptions) {
        o.broker.onState(() => this.sync());
        o.broker.onMessage((topic, msg) => this.message(topic, msg.payload, msg.retained));
    }

    /** Whether key presses reach HA this way right now. */
    get active(): boolean {
        return this.enabled && this.o.broker.state === "online";
    }

    get stored(): StoredDecks {
        return this.decks;
    }

    /** The remembered keys, once at the start; what appeared before that stays. */
    restore(stored: StoredDecks | undefined): void {
        if (this.restored) return;
        this.restored = true;
        const oldest = this.now() - FORGET_MS;
        for (const [key, d] of Object.entries(stored ?? {})) {
            const events = Object.fromEntries(Object.entries(d.events ?? {}).filter(([, e]) => e.seen > oldest));
            const notifySeen = d.notifySeen !== undefined && d.notifySeen > oldest ? d.notifySeen : undefined;
            const shown = this.decks[key];
            const seen = d.seen !== undefined && d.seen > oldest ? d.seen : undefined;
            if (!shown && seen === undefined && !Object.keys(events).length && notifySeen === undefined) continue;
            this.decks[key] = { name: shown?.name ?? d.name, model: shown?.model ?? d.model, events: { ...events, ...shown?.events }, notifySeen: shown?.notifySeen ?? notifySeen, seen: shown?.seen ?? seen, night: d.night };
        }
        this.nightChanged();
        this.sync();
    }

    setEnabled(on: boolean): void {
        if (on === this.enabled) return;
        this.enabled = on;
        this.nightChanged();
        this.sync();
        if (!on) this.each((topic) => this.o.broker.publish(topic, "", { retain: true, qos: 1 }));
    }

    /** Some key or dial of HA-C is on the deck. */
    showDeck(deck: Deck): void {
        const d = this.entry(deck);
        const isNew = d.seen === undefined;
        if (d.seen === this.day()) return;
        d.seen = this.day();
        this.changed();
        if (isNew) this.publishNight(deckKey(deck.id));
    }

    /** An Event key or dial is on the deck. */
    showEvent(deck: Deck, name: string, dial: boolean): void {
        const s = slug(name);
        if (!s) return;
        const d = this.entry(deck);
        const old = d.events[s];
        // A dial and a key of one name share the entity: it can then do what the dial can
        const next = { name: name.trim(), dial: dial || !!old?.dial, seen: this.day() };
        d.events[s] = next;
        if (same(old, next)) return;
        this.changed();
        if (old?.name !== next.name || old?.dial !== next.dial) this.publishEvent(deckKey(deck.id), s);
    }

    /** The key got another name: the entity of the old one goes. */
    forgetEvent(deck: Deck, name: string): void {
        const key = deckKey(deck.id);
        const s = slug(name);
        if (!this.decks[key]?.events[s]) return;
        delete this.decks[key].events[s];
        this.changed();
        const info = this.o.info();
        if (info && this.active) this.o.broker.publish(deckTopics(info.nodeId, key).eventConfig(s), "", { retain: true, qos: 1 });
    }

    /** A Message key is on the deck. */
    showMessages(deck: Deck): void {
        const d = this.entry(deck);
        const isNew = d.notifySeen === undefined;
        if (d.notifySeen === this.day()) return;
        d.notifySeen = this.day();
        this.changed();
        if (isNew) this.publishNotify(deckKey(deck.id));
    }

    /** Report a key's use; false when HA can't be reached this way. */
    report(deck: Deck, name: string, type: string, attributes: Record<string, unknown> = {}): boolean {
        const info = this.o.info();
        if (!info || !this.active) return false;
        // Not retained: an event is over once it happened
        return this.o.broker.publish(deckTopics(info.nodeId, deckKey(deck.id)).event(slug(name)), JSON.stringify({ event_type: type, ...attributes }), { qos: 1 });
    }

    /** A message was acknowledged on the deck. */
    reportAcknowledged(deck: Deck, message: Record<string, unknown>): boolean {
        const info = this.o.info();
        if (!info || !this.active) return false;
        return this.o.broker.publish(deckTopics(info.nodeId, deckKey(deck.id)).acknowledged, JSON.stringify({ event_type: "acknowledged", ...message }), { qos: 1 });
    }

    /** The entity ids; HA may have given others than asked for, or the user changed them: `registry` knows. */
    ids(deck: Deck, name: string, registry: { entity_id: string; unique_id?: string }[]): DeckIds | undefined {
        const info = this.o.info();
        if (!info || !this.enabled) return undefined;
        const unique = `${info.nodeId}_${deckKey(deck.id)}`;
        const find = (domain: string, uniqueId: string, wanted: string) => registry.find((e) => e.unique_id === uniqueId && e.entity_id.startsWith(`${domain}.`))?.entity_id ?? `${domain}.${wanted}`;
        const s = slug(name);
        return {
            event: s ? find("event", `${unique}_${s}`, `stream_deck_${s}`) : undefined,
            notify: find("notify", `${unique}_message`, deckSlug(deck.name)),
            acknowledged: find("event", `${unique}-acknowledged`, `${deckSlug(deck.name)}_message_acknowledged`),
        };
    }

    private now(): number {
        return (this.o.now ?? Date.now)();
    }

    /** To the day, so showing a page doesn't write the settings each time. */
    private day(): number {
        return Math.floor(this.now() / DAY_MS) * DAY_MS;
    }

    private entry(deck: Deck): StoredDecks[string] {
        const key = deckKey(deck.id);
        const d = (this.decks[key] ??= { name: deck.name, model: deck.model, events: {} });
        d.name = deck.name;
        d.model = deck.model;
        return d;
    }

    private changed(): void {
        // Before the remembered ones are read, this would replace them
        if (!this.restored) return;
        // A copy: the store must not see later changes as its own
        this.onChange?.(structuredClone(this.decks));
    }

    private sync(): void {
        const info = this.o.info();
        if (!info || !this.restored) return;
        // Our configs on the broker: those of no known key (or all, while off) are removed
        if (this.o.broker.state === "online" && this.subscribed !== info.nodeId) {
            const configs = ["event", "notify", "switch", "number"].map((c) => `homeassistant/${c}/${info.nodeId}/+/config`);
            const commands = ["message", "night/set", "night_brightness/set"].map((c) => `ha-c/${info.nodeId}/+/${c}`);
            for (const topic of [...configs, ...commands]) this.o.broker.subscribe(topic, OWNER);
            this.subscribed = info.nodeId;
        }
        if (!this.active) return;
        for (const [key, d] of Object.entries(this.decks)) {
            for (const s of Object.keys(d.events)) this.publishEvent(key, s);
            this.publishNotify(key);
            this.publishNight(key);
        }
    }

    /** Tell the keys how bright they are; off when the user can't change it from HA any more. */
    private nightChanged(): void {
        for (const [key, d] of Object.entries(this.decks)) this.onNight?.(key, this.enabled && d.night?.on ? d.night.brightness / 100 : 1);
    }

    /** A command from HA for the night mode. */
    private setNight(key: string, change: Partial<NightState>): void {
        const d = this.decks[key];
        if (!d) return;
        d.night = { ...NIGHT_DEFAULT, ...d.night, ...change };
        this.changed();
        this.nightChanged();
        this.publishNightState(key);
    }

    /** The config topics of every known key. */
    private each(fn: (topic: string) => void): void {
        const info = this.o.info();
        if (!info) return;
        for (const [key, d] of Object.entries(this.decks)) {
            const t = deckTopics(info.nodeId, key);
            for (const s of Object.keys(d.events)) fn(t.eventConfig(s));
            if (d.notifySeen !== undefined) [t.notifyConfig, t.acknowledgedConfig].forEach(fn);
            if (d.seen !== undefined) [t.nightConfig, t.brightnessConfig].forEach(fn);
        }
    }

    private message(topic: string, payload: string, retained: boolean): void {
        const info = this.o.info();
        if (!info) return;
        const m = new RegExp(`^ha-c/${info.nodeId}/([0-9a-f]+)/(message|night/set|night_brightness/set)$`).exec(topic);
        if (m) {
            // A retained one is old news, it would come back after every restart
            if (!this.enabled || retained) return;
            if (m[2] === "message") this.onNotify?.(m[1], payload);
            else if (m[2] === "night/set") {
                if (payload === "ON" || payload === "OFF") this.setNight(m[1], { on: payload === "ON" });
            } else if (payload.trim() && Number.isFinite(Number(payload))) this.setNight(m[1], { brightness: Math.min(100, Math.max(NIGHT_MIN, Math.round(Number(payload)))) });
            return;
        }
        // Only those of decks: the bridge has a switch of its own (ha-device.ts)
        if (!payload || !this.restored || !new RegExp(`^homeassistant/(event|notify|switch|number)/${info.nodeId}/[0-9a-f]{8}([_-][^/]*)?/config$`).test(topic)) return;
        let known = false;
        this.each((t) => (known ||= t === topic));
        if (!this.enabled || !known) this.o.broker.publish(topic, "", { retain: true, qos: 1 });
    }

    private device(info: BridgeInfo, key: string) {
        const d = this.decks[key];
        return { identifiers: [`${info.nodeId}_${key}`], name: `${d.name} (${info.host})`, manufacturer: "Elgato", model: d.model, via_device: info.nodeId };
    }

    private publishEvent(key: string, s: string): void {
        const info = this.o.info();
        const e = this.decks[key]?.events[s];
        if (!info || !e || !this.active) return;
        const t = deckTopics(info.nodeId, key);
        const config = {
            name: e.name,
            unique_id: `${info.nodeId}_${key}_${s}`,
            default_entity_id: `event.stream_deck_${s}`,
            object_id: `stream_deck_${s}`,
            device_class: "button",
            icon: e.dial ? "mdi:knob" : "mdi:gesture-tap-button",
            event_types: e.dial ? DIAL_EVENT_TYPES : KEY_EVENT_TYPES,
            state_topic: t.event(s),
            availability_topic: bridgeTopics(info.nodeId).status,
            device: this.device(info, key),
        };
        this.o.broker.publish(t.eventConfig(s), JSON.stringify(config), { retain: true, qos: 1 });
    }

    private publishNight(key: string): void {
        const info = this.o.info();
        const d = this.decks[key];
        if (!info || d?.seen === undefined || !this.active) return;
        const t = deckTopics(info.nodeId, key);
        const id = deckSlug(d.name);
        const de = info.language.toLowerCase().startsWith("de");
        const common = { availability_topic: bridgeTopics(info.nodeId).status, device: this.device(info, key) };
        const night = {
            name: de ? "Nachtmodus" : "Night mode",
            unique_id: `${info.nodeId}_${key}-night`,
            default_entity_id: `switch.${id}_night_mode`,
            object_id: `${id}_night_mode`,
            icon: "mdi:weather-night",
            state_topic: t.night,
            command_topic: `${t.night}/set`,
            ...common,
        };
        const brightness = {
            name: de ? "Nachtmodus Helligkeit" : "Night mode brightness",
            unique_id: `${info.nodeId}_${key}-night_brightness`,
            default_entity_id: `number.${id}_night_brightness`,
            object_id: `${id}_night_brightness`,
            icon: "mdi:brightness-6",
            min: NIGHT_MIN,
            max: 100,
            step: 5,
            unit_of_measurement: "%",
            state_topic: t.brightness,
            command_topic: `${t.brightness}/set`,
            ...common,
        };
        this.o.broker.publish(t.nightConfig, JSON.stringify(night), { retain: true, qos: 1 });
        this.o.broker.publish(t.brightnessConfig, JSON.stringify(brightness), { retain: true, qos: 1 });
        this.publishNightState(key);
    }

    private publishNightState(key: string): void {
        const info = this.o.info();
        if (!info || !this.active) return;
        const t = deckTopics(info.nodeId, key);
        const { on, brightness } = this.decks[key]?.night ?? NIGHT_DEFAULT;
        this.o.broker.publish(t.night, on ? "ON" : "OFF", { retain: true, qos: 1 });
        this.o.broker.publish(t.brightness, String(brightness), { retain: true, qos: 1 });
    }

    private publishNotify(key: string): void {
        const info = this.o.info();
        const d = this.decks[key];
        if (!info || d?.notifySeen === undefined || !this.active) return;
        const t = deckTopics(info.nodeId, key);
        const id = deckSlug(d.name);
        const de = info.language.toLowerCase().startsWith("de");
        const config = {
            name: de ? "Meldung" : "Message",
            unique_id: `${info.nodeId}_${key}_message`,
            default_entity_id: `notify.${id}`,
            object_id: id,
            icon: "mdi:message-badge-outline",
            command_topic: t.message,
            availability_topic: bridgeTopics(info.nodeId).status,
            device: this.device(info, key),
        };
        this.o.broker.publish(t.notifyConfig, JSON.stringify(config), { retain: true, qos: 1 });
        const acknowledged = {
            name: de ? "Meldung quittiert" : "Message acknowledged",
            unique_id: `${info.nodeId}_${key}-acknowledged`,
            default_entity_id: `event.${id}_message_acknowledged`,
            object_id: `${id}_message_acknowledged`,
            icon: "mdi:message-check-outline",
            event_types: ["acknowledged"],
            state_topic: t.acknowledged,
            availability_topic: bridgeTopics(info.nodeId).status,
            device: this.device(info, key),
        };
        this.o.broker.publish(t.acknowledgedConfig, JSON.stringify(acknowledged), { retain: true, qos: 1 });
    }
}

function same(a: StoredEvent | undefined, b: StoredEvent): boolean {
    return !!a && a.name === b.name && a.dial === b.dial && a.seen === b.seen;
}
