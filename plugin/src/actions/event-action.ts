// Event key and dial: switches nothing, it only tells Home Assistant how it was used (press, double
// press, long press, turned left or right), for automations. Two ways: as the event
// `ha_c_key_pressed` over the WebSocket connection, and as an `event` entity over MQTT while "Show
// Stream Deck in Home Assistant" is on. The key's name says in HA which key it was.
import streamDeck, {
    action,
    type DialAction,
    type DialDownEvent,
    type DialRotateEvent,
    type DialUpEvent,
    type DidReceiveSettingsEvent,
    type KeyAction,
    type KeyDownEvent,
    type KeyUpEvent,
    SingletonAction,
    type TitleParametersDidChangeEvent,
    type TouchTapEvent,
    type WillAppearEvent,
    type WillDisappearEvent,
} from "@elgato/streamdeck";
import type { JsonObject } from "@elgato/utils";
import { isFeedbackPlaying, playFeedback, type FeedbackKind } from "@rocklobster42195/streamdeck-kit";
import { mdiPath } from "@rocklobster42195/streamdeck-kit/mdi";
import { mdiBroadcast } from "@mdi/js";
import type { Deck } from "../ha-device/decks";
import { deckEntities } from "../ha-device/device";
import { slug } from "../ha-device/slug";
import { ha } from "../ha/connection";
import { broker } from "../mqtt/connection";
import { showDial, showKey } from "../night/screen";
import { renderEventDial } from "../render/event-dial";
import { renderPublishKey } from "../render/publish-key";
import { ACCENT, BG } from "../render/svg";
import { renderKeyHint } from "../render/switch-key";
import { renderSliderMessage } from "../render/slider-dial";
import { deckOf } from "./deck";
import { Gestures, type Gesture } from "./gestures";

export const KEY_EVENT = "ha_c_key_pressed";

type Settings = JsonObject & {
    /** The name on the key, and the key's name in Home Assistant. */
    label?: string;
    hideLabel?: boolean;
    icon?: string;
    color?: string;
    colorCaption?: boolean;
    /** false: no double presses, a single one is reported at once. */
    double?: boolean;
};

type Instance = {
    id: string;
    action: KeyAction<Settings> | DialAction<Settings>;
    deck: Deck;
    settings: Settings;
    gestures: Gestures;
    title?: string;
    lastImage?: string;
    /** Turning is reported in batches: ticks not sent yet. */
    ticks: number;
    turnTimer?: ReturnType<typeof setTimeout>;
    /** What the dial shows for a moment after it was used. */
    last?: { text: string; timer: ReturnType<typeof setTimeout> };
};

type EventType = Gesture | "rotate_left" | "rotate_right";

const TURN_MS = 150;
const SHOW_MS = 1500;

@action({ UUID: "de.boriskemper.ha-controller.event" })
export class EventAction extends SingletonAction<Settings> {
    private readonly instances = new Map<string, Instance>();

    constructor() {
        super();
        const all = () => {
            for (const inst of this.instances.values()) this.render(inst);
        };
        ha.onState(all);
        broker.onState(all);
    }

    override onWillAppear(ev: WillAppearEvent<Settings>): void {
        const inst: Instance = {
            id: ev.action.id,
            action: ev.action as Instance["action"],
            deck: deckOf(ev.action.device),
            settings: ev.payload.settings,
            gestures: new Gestures((g) => void this.report(inst, g)),
            ticks: 0,
        };
        this.instances.set(inst.id, inst);
        this.announce(inst);
        this.render(inst);
    }

    override onWillDisappear(ev: WillDisappearEvent<Settings>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        inst.gestures.cancel();
        clearTimeout(inst.turnTimer);
        clearTimeout(inst.last?.timer);
        this.instances.delete(inst.id);
    }

    override onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        const old = nameOf(inst);
        inst.settings = ev.payload.settings;
        this.announce(inst);
        const inUse = [...this.instances.values()].some((i) => i.deck.id === inst.deck.id && slug(nameOf(i)) === slug(old));
        if (old && !inUse) deckEntities.forgetEvent(inst.deck, old);
        this.render(inst);
    }

    override onTitleParametersDidChange(ev: TitleParametersDidChangeEvent<Settings>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        inst.title = ev.payload.title?.trim() || undefined;
        this.render(inst);
    }

    override onKeyDown(ev: KeyDownEvent<Settings>): void {
        const inst = this.instances.get(ev.action.id);
        // In a multi action nobody holds the key or presses twice
        if (ev.payload.isInMultiAction) return void this.report(inst ?? { id: ev.action.id, action: ev.action, deck: deckOf(ev.action.device), settings: ev.payload.settings }, "press");
        inst?.gestures.down();
    }

    override onKeyUp(ev: KeyUpEvent<Settings>): void {
        const inst = this.instances.get(ev.action.id);
        inst?.gestures.up(inst.settings.double !== false);
    }

    override onDialDown(ev: DialDownEvent<Settings>): void {
        this.instances.get(ev.action.id)?.gestures.down();
    }

    override onDialUp(ev: DialUpEvent<Settings>): void {
        const inst = this.instances.get(ev.action.id);
        inst?.gestures.up(inst.settings.double !== false);
    }

    override onTouchTap(ev: TouchTapEvent<Settings>): void {
        const inst = this.instances.get(ev.action.id);
        if (inst) void this.report(inst, ev.payload.hold ? "long_press" : "press");
    }

    override onDialRotate(ev: DialRotateEvent<Settings>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        // Turned while pushed: the push isn't one of its own
        inst.gestures.cancel();
        const ticks = ev.payload.ticks;
        // The other way: what was collected so far goes out first
        if (inst.ticks * ticks < 0) this.sendTurn(inst);
        inst.ticks += ticks;
        inst.turnTimer ??= setTimeout(() => this.sendTurn(inst), TURN_MS);
    }

    private sendTurn(inst: Instance): void {
        clearTimeout(inst.turnTimer);
        inst.turnTimer = undefined;
        const ticks = inst.ticks;
        inst.ticks = 0;
        if (ticks) void this.report(inst, ticks < 0 ? "rotate_left" : "rotate_right", Math.abs(ticks));
    }

    private announce(inst: Instance): void {
        if (nameOf(inst)) deckEntities.showEvent(inst.deck, nameOf(inst), inst.action.isDial());
    }

    private async report(inst: Pick<Instance, "id" | "action" | "deck" | "settings">, type: EventType, ticks?: number): Promise<void> {
        const name = nameOf(inst);
        if (!name) return this.feedback(inst, "alert");
        const more = ticks === undefined ? {} : { ticks };
        const asEntity = deckEntities.report(inst.deck, name, type, more);
        const asEvent = await ha.fireEvent(KEY_EVENT, { key: name, type, ...more, deck: inst.deck.name });
        streamDeck.logger.info(`[event] ${name}: ${type}${ticks ? ` ${ticks}` : ""} (${[asEvent && "event", asEntity && "mqtt"].filter(Boolean).join(", ") || "not delivered"})`);
        if (!asEntity && !asEvent) return this.feedback(inst, "alert");
        const shown = this.instances.get(inst.id);
        if (!shown?.action.isDial()) return this.feedback(inst, "ok");
        // Feedback would cover the strip while turning: the dial says what it reported instead
        clearTimeout(shown.last?.timer);
        shown.last = {
            text: `${streamDeck.i18n.t(`event.${type}`)}${ticks && ticks > 1 ? ` × ${ticks}` : ""}`,
            timer: setTimeout(() => {
                shown.last = undefined;
                this.render(shown);
            }, SHOW_MS),
        };
        this.render(shown);
    }

    private feedback(inst: Pick<Instance, "id" | "action" | "settings">, kind: FeedbackKind): void {
        const a = inst.action;
        const target = { setImage: (image?: string) => (a.isDial() ? showDial(a, { "full-canvas": image ?? "" }) : showKey(a as KeyAction<Settings>, image)) };
        playFeedback(inst.id, target, kind, {
            color: kind === "ok" ? inst.settings.color || ACCENT : undefined,
            background: BG,
            ...(a.isDial() ? { width: 200, height: 100 } : {}),
            restore: () => {
                const shown = this.instances.get(inst.id);
                if (!shown) return;
                shown.lastImage = undefined;
                this.render(shown);
            },
        });
    }

    private render(inst: Instance): void {
        if (isFeedbackPlaying(inst.id)) return;
        const image = this.image(inst);
        if (image === inst.lastImage) return;
        inst.lastImage = image;
        const done = inst.action.isDial() ? showDial(inst.action, { "full-canvas": image }) : showKey(inst.action as KeyAction<Settings>, image);
        void done.catch((e) => streamDeck.logger.warn("[event] drawing failed", e));
    }

    private image(inst: Instance): string {
        const s = inst.settings;
        const t = (k: string) => streamDeck.i18n.t(k);
        const dial = inst.action.isDial();
        const hint = (text: string, warn = false) => (dial ? renderSliderMessage(mdiBroadcast, text, warn) : renderKeyHint(text, mdiBroadcast, warn));
        const setUp = (x: { state: string }) => x.state !== "unconfigured" && x.state !== "invalid";
        if (!setUp(ha) && !setUp(broker)) return hint(t("key.no_ha"), true);
        if (!nameOf(inst)) return hint(t("key.no_name"));
        const view = {
            icon: mdiPath(s.icon) ?? mdiBroadcast,
            color: s.color || ACCENT,
            label: inst.title || s.hideLabel ? undefined : nameOf(inst),
            offline: ha.state !== "online" && !deckEntities.active,
        };
        if (dial) return renderEventDial({ ...view, last: inst.last?.text });
        return renderPublishKey({ ...view, armed: false, armedText: "", colorCaption: s.colorCaption === true });
    }
}

function nameOf(inst: Pick<Instance, "settings">): string {
    return inst.settings.label?.trim() ?? "";
}
