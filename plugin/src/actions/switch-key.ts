// Switch key: toggles a device and shows its state: a Home Assistant entity (light, switch, lock,
// cover, …) or MQTT topics with two values (ON/OFF, true/false, …). Optionally a value line under
// the icon (e.g. the plug's power or the light's brightness: an HA attribute or entity, or a topic)
// whose colour ranges can colour the icon while on.
import streamDeck, { action } from "@elgato/streamdeck";
import type { JsonObject } from "@elgato/utils";
import { FrameTicker, pulseAt, zoneColor } from "@rocklobster42195/streamdeck-kit";
import { mdiPath } from "@rocklobster42195/streamdeck-kit/mdi";
import { mdiLightbulbOnOutline, mdiLightbulbOutline, mdiToggleSwitchOffOutline } from "@mdi/js";
import { pickedColor } from "../color-source";
import { ha } from "../ha/connection";
import { haName, haOnOffStates, opensUp } from "../ha/entities";
import { haIconPath } from "../ha/icons";
import type { SwitchState, SwitchTopics } from "../mqtt/switch-state";
import { shownValue, zonesOf } from "../mqtt/value-state";
import { ACCENT } from "../render/svg";
import { renderArmedKey } from "../render/armed-key";
import { renderKeyHint, renderSwitchKey } from "../render/switch-key";
import { optionalLine } from "../ha/lines";
import { livingOff, livingPosition } from "../transition/living";
import { transitions } from "../transition/shared";
import { atPosition } from "../transition/transition";
import { Armed } from "./armed";
import { coverNow, coverPositions, HaToggle } from "./ha-toggle";
import { Toggle } from "./toggle";
import { TopicKey, type KeyInstance, type TopicKeySettings } from "./topic-key";

export type SwitchKeySettings = TopicKeySettings &
    SwitchTopics & {
        retain?: boolean;
        qos?: "0" | "1" | "2";
        /** MDI icon names ("mdiLightbulbOn"). */
        iconOn?: string;
        iconOff?: string;
        colorOn?: string;
        /** Colour while off (an unlocked door); empty or "auto": grey. */
        colorOff?: string;
        /** Ask for a second press: before unlocking or opening a gate ("auto", the default), always or never. */
        askFirst?: "auto" | "always" | "never";
        label?: string;
        /** The name in the key's colour instead of white. */
        colorCaption?: boolean;
        /** Optional value line under the icon (e.g. the power). */
        valueTopic?: string;
        valueField?: string;
        valueUnit?: string;
        valueDecimals?: string;
        /** HA value line: an entity (empty: the key's own) and attribute (empty: its state). */
        valueEntityId?: string;
        valueAttribute?: string;
        /** Colour ranges for the value: while on, the icon takes the colour of the value's range. */
        valueThresholds?: JsonObject[];
    };

/** A device that says "opening" for longer than this is stuck saying so: the icon stands still again. */
const MAX_MOVING_MS = 90_000;

@action({ UUID: "de.boriskemper.ha-controller.switch" })
export class SwitchKey extends TopicKey<SwitchKeySettings> {
    private readonly toggle = new Toggle((id) => this.redraw(id));
    private readonly haToggle = new HaToggle((id) => this.redraw(id));

    private readonly armed = new Armed((id) => this.redraw(id));
    /** Keys whose lock or cover is moving, since when; their icon pulses. */
    private readonly movingSince = new Map<string, number>();
    /** The state before the movement: shown until it has arrived. */
    private readonly settled = new Map<string, SwitchState>();
    private readonly ticker = new FrameTicker(100);

    protected override readonly haCapable = true;

    constructor() {
        super("switch");
        coverPositions.onChange((id) => {
            for (const inst of this.instances.values()) if (this.source(inst) === "ha" && inst.settings.entityId === id) this.render(inst);
        });
    }

    protected override topicsOf(s: SwitchKeySettings): (string | undefined)[] {
        return [s.stateTopic, s.valueTopic];
    }

    private redraw(id: string): void {
        const inst = this.instances.get(id);
        if (inst) this.render(inst);
    }

    protected override moreEntities(s: SwitchKeySettings): (string | undefined)[] {
        return [s.valueEntityId];
    }

    /** The value line: shown value and unit, from HA or a topic; undefined when none is set up. */
    private valueLine(inst: KeyInstance<SwitchKeySettings>, fromHa: boolean): { text?: string; number?: number; unit?: string } | undefined {
        const s = inst.settings;
        if (fromHa) {
            const line = optionalLine(s.valueAttribute, s.valueEntityId);
            if (!line.on) return undefined;
            const read = ha.read(ha.entities[s.valueEntityId?.trim() || s.entityId || ""], line.attribute);
            return { ...shownValue(read.payload, undefined, s.valueDecimals), unit: s.valueUnit?.trim() || read.unit };
        }
        if (!s.valueTopic?.trim()) return undefined;
        return { ...shownValue(this.payload(s.valueTopic), s.valueField, s.valueDecimals), unit: s.valueUnit?.trim() };
    }

    /** The state to show: while a lock or cover moves still the old one, so the key never says what isn't so yet. */
    private shown(inst: KeyInstance<SwitchKeySettings>): SwitchState {
        const s = inst.settings;
        const state = this.source(inst) === "ha" ? this.haToggle.state(inst.id, s.entityId!) : this.toggle.state(inst.id, s);
        if (this.movingFor(inst) !== undefined) return this.settled.get(inst.id) ?? state;
        this.settled.set(inst.id, state);
        return state;
    }

    protected override stateShown(inst: KeyInstance<SwitchKeySettings>): string | undefined {
        if (this.armed.has(inst.id)) return undefined;
        const state = this.shown(inst);
        return state === "unknown" ? undefined : state;
    }

    /** How long the key's lock or cover has been moving; undefined while it stands still. */
    private movingFor(inst: KeyInstance<SwitchKeySettings>): number | undefined {
        const id = inst.settings.entityId;
        if (this.source(inst) !== "ha" || !id || this.isOffline(inst) || !this.haToggle.moving(inst.id, id)) {
            this.movingSince.delete(inst.id);
            return undefined;
        }
        const now = Date.now();
        const since = this.movingSince.get(inst.id) ?? now;
        this.movingSince.set(inst.id, since);
        return now - since < MAX_MOVING_MS ? now - since : undefined;
    }

    protected override render(inst: KeyInstance<SwitchKeySettings>): void {
        super.render(inst);
        const changing = () => this.movingFor(inst) !== undefined || (this.source(inst) === "ha" && coverNow(inst.settings.entityId ?? "")?.changing === true);
        if (!changing()) return;
        // Frames until it stands still; the last one draws the icon in full again
        this.ticker.run(inst.id, () => {
            const more = changing();
            super.render(inst);
            return more;
        });
    }

    /** Whether this press should be confirmed by a second one. */
    private asks(inst: KeyInstance<SwitchKeySettings>): boolean {
        const s = inst.settings;
        const next = this.source(inst) === "ha" && s.entityId ? this.haToggle.next(inst.id, s.entityId) : undefined;
        // Stopping never waits
        if (next === "stop") return false;
        if (s.askFirst === "always" || s.askFirst === "never") return s.askFirst === "always";
        return next !== undefined && opensUp(s.entityId!, this.entity(inst), next === "on");
    }

    protected override press(inst: KeyInstance<SwitchKeySettings>, inMulti: boolean): void {
        const s = inst.settings;
        if (!inMulti && this.asks(inst) && !this.armed.confirm(inst.id)) return this.render(inst);
        // The door may have been opened meanwhile, so that this press no longer needs asking
        this.armed.forget(inst.id);
        if (this.source(inst) === "ha") {
            if (!s.entityId || !this.haToggle.press(inst.id, s.entityId)) this.feedback(inst, "alert");
            this.render(inst);
            return;
        }
        if (!this.toggle.press(inst.id, s, { retain: s.retain, qos: Number(s.qos ?? 0) as 0 | 1 | 2 })) {
            this.feedback(inst, "alert");
            return;
        }
        this.render(inst);
    }

    protected override disappeared(inst: KeyInstance<SwitchKeySettings>): void {
        this.ticker.stop(inst.id);
        this.movingSince.delete(inst.id);
        this.settled.delete(inst.id);
        this.armed.forget(inst.id);
        this.toggle.forget(inst.id);
        this.haToggle.forget(inst.id);
    }

    protected override image(inst: KeyInstance<SwitchKeySettings>): string {
        const s = inst.settings;
        const t = (k: string) => streamDeck.i18n.t(k);
        const hint = this.sourceHint(inst, mdiLightbulbOnOutline);
        if (hint) return hint;
        const fromHa = this.source(inst) === "ha";
        if (!fromHa && !s.stateTopic?.trim() && !s.commandTopic?.trim()) return renderKeyHint(t("key.choose_topic"), mdiToggleSwitchOffOutline);
        const e = fromHa ? this.entity(inst) : undefined;
        const value = this.valueLine(inst, fromHa);
        const state = this.shown(inst);
        // The on colour follows the value's range, with the picked on colour as the base,
        // while its value line has colour ranges; without a picked colour it is the one from outside
        const picked = pickedColor(s.colorOn);
        const ranged = value !== undefined && !!s.valueThresholds?.length;
        const moving = this.movingFor(inst);
        const pending = fromHa ? this.haToggle.pending(inst.id, s.entityId!) : this.toggle.pending(inst.id, s);
        const outside = this.outside(inst, state, moving === undefined && !pending);
        const colorOn = ranged && value.number !== undefined ? zoneColor(value.number, zonesOf(picked ?? ACCENT, s.valueThresholds)) : (picked ?? (ranged ? undefined : outside) ?? ACCENT);
        // Lights keep the bulb that lights up; other domains get HA's icon for on and for off
        const states = fromHa ? haOnOffStates(s.entityId ?? "") : undefined;
        const haOn = fromHa ? haIconPath(e, ["light"], states?.on) : undefined;
        const haOff = fromHa ? haIconPath(e, ["light"], states?.off) : undefined;
        const iconOn = mdiPath(s.iconOn) ?? haOn ?? mdiLightbulbOnOutline;
        const iconOff = mdiPath(s.iconOff) ?? livingOff(mdiPath(s.iconOn)) ?? mdiPath(s.iconOn) ?? haOff ?? mdiLightbulbOutline;
        if (this.armed.has(inst.id)) return renderArmedKey(state === "on" ? iconOn : iconOff, colorOn, t("key.press_again"));
        const cover = fromHa && !this.isOffline(inst) ? coverNow(s.entityId ?? "") : undefined;
        const living = cover !== undefined && transitions.enabled && livingPosition(iconOff, iconOn) !== undefined;
        const name = this.label(inst, fromHa ? haName(e) : undefined);
        const image = renderSwitchKey({
            state,
            // An icon that moves along needs no pulse
            pulse: moving === undefined || (living && cover.moving) ? undefined : pulseAt(moving),
            offline: this.isOffline(inst),
            iconOn,
            iconOff,
            colorOn,
            colorOff: pickedColor(s.colorOff),
            inkOff: outside,
            // On its way, how far it is takes the name's place
            label: name && cover?.moving ? `${Math.round(cover.position)} %` : name,
            value: value ? `${value.text ?? "–"}${value.unit ? ` ${value.unit}` : ""}` : undefined,
            colorCaption: s.colorCaption === true,
        });
        return living ? atPosition(image, iconOff, iconOn, cover.position / 100) : image;
    }
}
