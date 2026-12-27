// Base for HAC's keys: instances, their source (a Home Assistant entity or MQTT topics), the topics
// each one listens to (subscribed through the shared broker and released when the key goes away),
// a redraw when its entity, one of its topics or a connection changes, and the device's
// availability. Subclasses draw the key and react to a press; the optional second action on a long
// press is the same for all of them and lives here.
import { isFeedbackPlaying, LongPress, playFeedback, type FeedbackKind } from "@rocklobster42195/streamdeck-kit";
import streamDeck, { type DidReceiveSettingsEvent, type KeyAction, type KeyDownEvent, type KeyUpEvent, SingletonAction, type TitleParametersDidChangeEvent, type WillAppearEvent, type WillDisappearEvent } from "@elgato/streamdeck";
import type { JsonObject } from "@elgato/utils";
import type { HassEntity } from "home-assistant-js-websocket";
import { ha } from "../ha/connection";
import { haTriggerService, isUnavailable as entityUnavailable } from "../ha/entities";
import { haIconPath } from "../ha/icons";
import { broker } from "../mqtt/connection";
import { isUnavailable } from "../mqtt/schemes";
import { showKey } from "../night/screen";
import { renderArmedKey } from "../render/armed-key";
import { ACCENT, BG } from "../render/svg";
import { renderKeyHint } from "../render/switch-key";
import { mdiGestureTapHold } from "@mdi/js";
import { Armed } from "./armed";
import { HaToggle } from "./ha-toggle";
import { transitions } from "../transition/shared";
import { outsideColor, type ColorSourceSettings } from "../color-source";
import { keyLabel, sourceOf, type Source, type SourceSettings } from "../source";

export type TopicKeySettings = SourceSettings & ColorSourceSettings & {
    /** Topic that reports whether the device is reachable ("online"/"offline"). */
    availabilityTopic?: string;
    /** What a long press does: nothing (the default; the key then acts at once), or a second action. */
    longAction?: "none" | "run";
    /** HA: what it switches (a light, a cover) or runs (a scene, a script). */
    longEntityId?: string;
    /** MQTT: the message it sends. */
    longTopic?: string;
    longPayload?: string;
} & JsonObject;

export type KeyInstance<S extends JsonObject> = {
    id: string;
    action: KeyAction<S>;
    settings: S;
    topics: Set<string>;
    lastImage?: string;
    /** The title the user typed in Stream Deck: it is drawn over the key, so HA-C draws no name then. */
    title?: string;
    /** The HA entities last drawn, to redraw only when one of them changes. */
    seen?: (HassEntity | undefined)[];
    /** The colour last taken from outside in each state. */
    outside?: Map<string, string | undefined>;
};

export abstract class TopicKey<S extends TopicKeySettings> extends SingletonAction<S> {
    protected readonly instances = new Map<string, KeyInstance<S>>();
    private readonly longPress = new LongPress();
    private readonly longToggle = new HaToggle(() => {});
    /** A long press that would unlock or open something waits for a second press. */
    private readonly longArmed = new Armed((id) => {
        const inst = this.instances.get(id);
        if (inst) this.render(inst);
    });

    constructor(protected readonly name: string) {
        super();
        broker.onState(() => {
            for (const inst of this.instances.values()) this.render(inst);
        });
        ha.onState(() => {
            for (const inst of this.instances.values()) this.render(inst);
        });
        ha.onIcons(() => {
            for (const inst of this.instances.values()) {
                transitions.cut(inst.id);
                this.render(inst);
            }
        });
        ha.onEntities((entities) => {
            for (const inst of this.instances.values()) {
                const ids = this.entityIds(inst);
                if (ids.some((id, i) => entities[id] !== inst.seen?.[i])) this.render(inst);
            }
        });
        broker.onMessage((topic) => {
            for (const inst of this.instances.values()) if (inst.topics.has(topic)) this.changed(inst, topic);
        });
        broker.onDrop((topic) => {
            for (const inst of this.instances.values()) if (inst.topics.has(topic)) this.render(inst);
        });
    }

    /** Topics the key reads (state, availability, …); empty strings are ignored. */
    protected abstract topicsOf(settings: S): (string | undefined)[];
    protected abstract image(inst: KeyInstance<S>): string;
    /** The state the picture shows: when it changes, the icon moves (transition/). None: it changes at once. */
    protected stateShown(_inst: KeyInstance<S>): string | undefined {
        return undefined;
    }
    /** `inMulti`: run by a multi action, where nobody can press a second time. */
    protected abstract press(inst: KeyInstance<S>, inMulti: boolean): void;
    /** A topic of the key received a message (default: redraw). */
    protected changed(inst: KeyInstance<S>, _topic: string): void {
        this.render(inst);
    }
    protected disappeared(_inst: KeyInstance<S>): void {}

    /** Whether this action can show HA entities yet (so far the Switch, Value, Trigger and Multi-state keys). */
    protected readonly haCapable: boolean = false;

    protected source(inst: KeyInstance<S>): Source {
        return this.haCapable ? sourceOf(inst.settings, ha.state !== "unconfigured") : "mqtt";
    }

    /** The key's HA entity. */
    protected entity(inst: KeyInstance<S>): HassEntity | undefined {
        return ha.entities[inst.settings.entityId ?? ""];
    }

    /** HA entities the key shows besides its own (a second value, a value line). */
    protected moreEntities(_settings: S): (string | undefined)[] {
        return [];
    }

    /** Every HA entity whose change redraws the key (none while the key isn't on HA). */
    private entityIds(inst: KeyInstance<S>): string[] {
        if (!this.haCapable || ha.state === "unconfigured") return [];
        const own = this.source(inst) === "ha" ? [inst.settings.entityId] : [];
        return [...own, inst.settings.colorEntityId, ...this.moreEntities(inst.settings)].map((id) => id?.trim()).filter((id): id is string => !!id);
    }

    /** "Set up …" or "Choose a device" while the key's source can't show anything yet. */
    protected sourceHint(inst: KeyInstance<S>, icon: string): string | undefined {
        const t = (k: string) => streamDeck.i18n.t(k);
        if (this.source(inst) === "ha") {
            if (ha.state === "unconfigured" || ha.state === "invalid") return renderKeyHint(t("key.no_ha"), icon, true);
            if (!inst.settings.entityId?.trim()) return renderKeyHint(t("key.choose_device"), icon);
            return undefined;
        }
        if (broker.state === "unconfigured" || broker.state === "invalid") return renderKeyHint(t("key.no_broker"), icon, true);
        return undefined;
    }

    /** The key's source is offline, or the device says it is unavailable. */
    protected isOffline(inst: KeyInstance<S>): boolean {
        if (this.source(inst) === "ha") return ha.state !== "online" || entityUnavailable(this.entity(inst));
        if (broker.state !== "online") return true;
        const avail = inst.settings.availabilityTopic?.trim();
        return !!avail && isUnavailable(broker.value(avail)?.payload);
    }

    /**
     * The colour Home Assistant or the device gives in `state` (color-source.ts), for a colour setting
     * left on automatic. While the key shows a state the device isn't in (just pressed, or a lock on
     * its way; `settled` false), it is the one that state had the last time.
     */
    protected outside(inst: KeyInstance<S>, state = "", settled = true): string | undefined {
        if (settled) {
            const s: ColorSourceSettings & { stateTopic?: unknown } = inst.settings;
            const own = this.source(inst) === "ha" ? { entityId: inst.settings.entityId ?? "" } : { stateTopic: typeof s.stateTopic === "string" ? s.stateTopic : undefined };
            (inst.outside ??= new Map()).set(state, outsideColor(s, own));
        }
        return inst.outside?.get(state);
    }

    /** The last payload of a topic. */
    protected payload(topic: string | undefined): string | undefined {
        return topic ? broker.value(topic.trim())?.payload : undefined;
    }

    override onWillAppear(ev: WillAppearEvent<S>): void {
        if (!ev.action.isKey()) return;
        const inst: KeyInstance<S> = { id: ev.action.id, action: ev.action, settings: ev.payload.settings, topics: new Set() };
        this.instances.set(inst.id, inst);
        this.listen(inst);
        this.render(inst);
    }

    override onWillDisappear(ev: WillDisappearEvent<S>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        this.disappeared(inst);
        this.longPress.forget(inst.id);
        this.longArmed.forget(inst.id);
        this.longToggle.forget(inst.id);
        broker.release(inst.id);
        transitions.forget(inst.id);
        this.instances.delete(inst.id);
    }

    override onDidReceiveSettings(ev: DidReceiveSettingsEvent<S>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        inst.settings = ev.payload.settings;
        inst.outside = undefined;
        transitions.cut(inst.id);
        this.listen(inst);
        this.render(inst);
    }

    override onTitleParametersDidChange(ev: TitleParametersDidChangeEvent<S>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        inst.title = ev.payload.title?.trim() || undefined;
        this.render(inst);
    }

    /** The name to draw: none when a Stream Deck title is set, else the key's own or `fallback` (HA's). */
    protected label(inst: KeyInstance<S>, fallback?: string): string | undefined {
        return inst.title ? undefined : keyLabel(inst.settings, fallback);
    }

    override onKeyDown(ev: KeyDownEvent<S>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        if ((this.source(inst) === "ha" ? ha.state : broker.state) !== "online") {
            this.feedback(inst, "alert");
            return;
        }
        if (this.longArmed.has(inst.id)) return this.runLong(inst);
        const own = ev.payload.isInMultiAction ? undefined : this.ownHold(inst);
        if (own === "now") return this.press(inst, false);
        if (own === "hold") {
            this.longPress.down(inst.id, () => this.held(inst));
            return this.pressed(inst, true);
        }
        // Nobody holds a key in a multi action
        if (ev.payload.isInMultiAction || inst.settings.longAction !== "run") return this.press(inst, ev.payload.isInMultiAction);
        this.longPress.down(inst.id, () => this.runLong(inst));
    }

    override onKeyUp(ev: KeyUpEvent<S>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        this.pressed(inst, false);
        if (this.longPress.up(inst.id)) this.press(inst, false);
    }

    /**
     * A key that uses holding for itself instead of the second action: "hold" (held() runs, a short
     * press acts on release), "now" (this press acts at once); undefined: as the settings say.
     */
    protected ownHold(_inst: KeyInstance<S>): "hold" | "now" | undefined {
        return undefined;
    }

    protected held(_inst: KeyInstance<S>): void {}

    /** The key went down (only with ownHold() "hold") or up. */
    protected pressed(_inst: KeyInstance<S>, _down: boolean): void {}

    /** The second action: an HA entity is run once or switched, whichever it can; MQTT sends a message. */
    private runLong(inst: KeyInstance<S>): void {
        const s = inst.settings;
        const done = (ok: boolean) => this.feedback(inst, ok ? "ok" : "alert", ACCENT);
        if (this.source(inst) === "mqtt") {
            const topic = s.longTopic?.trim();
            const sent = !!topic && broker.publish(topic, s.longPayload ?? "");
            if (sent) streamDeck.logger.info(`[${this.name}] long press: ${topic} ← ${s.longPayload ?? ""}`);
            return done(sent);
        }
        const target = s.longEntityId?.trim();
        if (!target) return done(false);
        const call = haTriggerService(target);
        if (call) {
            streamDeck.logger.info(`[ha] long press: ${call.domain}.${call.service} ${target}`);
            void ha.call(call.domain, call.service, target).then(done);
            return;
        }
        if (this.longToggle.opens(inst.id, target) && !this.longArmed.confirm(inst.id)) return this.render(inst);
        this.longArmed.forget(inst.id);
        if (!this.longToggle.press(inst.id, target, done)) done(false);
        this.render(inst);
    }

    /**
     * The family's own feedback instead of Stream Deck's green check and yellow triangle: a disc in
     * the key's colour with a check mark, or red with an exclamation mark (see the kit's feedback.ts).
     */
    protected feedback(inst: KeyInstance<S>, kind: FeedbackKind, color?: string): void {
        playFeedback(inst.id, { setImage: (image?: string) => showKey(inst.action, image) }, kind, {
            color: kind === "ok" ? color : undefined,
            background: BG,
            restore: () => {
                inst.lastImage = undefined;
                this.render(inst);
            },
        });
    }

    protected render(inst: KeyInstance<S>): void {
        // The feedback owns the key while it plays; the key redraws when it ends
        if (isFeedbackPlaying(inst.id)) return;
        inst.seen = this.entityIds(inst).map((id) => ha.entities[id]);
        const asks = this.longArmed.has(inst.id);
        const image = asks
            ? renderArmedKey(haIconPath(ha.entities[inst.settings.longEntityId?.trim() ?? ""]) ?? mdiGestureTapHold, ACCENT, streamDeck.i18n.t("key.press_again"))
            : this.image(inst);
        if (image === inst.lastImage) return;
        inst.lastImage = image;
        transitions.show(inst.id, image, asks || this.isOffline(inst) ? undefined : this.stateShown(inst), (frame) => {
            // A frame must not come between the check mark's
            if (isFeedbackPlaying(inst.id)) return;
            void showKey(inst.action, frame).catch((e) => streamDeck.logger.warn(`[${this.name}] setImage failed`, e));
        });
    }

    private listen(inst: KeyInstance<S>): void {
        const mqtt = this.source(inst) === "mqtt";
        inst.topics = syncTopics(inst.id, inst.topics, mqtt ? [...this.topicsOf(inst.settings), inst.settings.availabilityTopic, inst.settings.colorTopic] : []);
    }
}

/** Subscribe an action's wanted topics and drop the ones it no longer needs; returns the new set. */
export function syncTopics(owner: string, current: Set<string>, wanted: (string | undefined)[]): Set<string> {
    const next = new Set(wanted.map((t) => t?.trim()).filter((t): t is string => !!t));
    for (const t of current) if (!next.has(t)) broker.unsubscribe(t, owner);
    for (const t of next) if (!current.has(t)) broker.subscribe(t, owner);
    return next;
}
