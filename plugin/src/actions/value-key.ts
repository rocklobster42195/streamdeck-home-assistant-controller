// Value key: shows a value with its unit (temperature, power, humidity, a door's state) from a Home
// Assistant entity or an MQTT topic, as large text or on a half-circle gauge, coloured by the user's
// colour ranges; with HA, the state or one of the entity's attributes. Optionally a second, smaller
// value below (another attribute or entity, or another topic). A press (HA: on another entity, MQTT:
// on topics) can do nothing,
// switch something on and off (then it looks like the Switch key), or send a fixed payload.
import streamDeck, { action } from "@elgato/streamdeck";
import type { JsonObject } from "@elgato/utils";
import { mdiPath } from "@rocklobster42195/streamdeck-kit/mdi";
import { mdiThermometer } from "@mdi/js";
import { pickedColor } from "../color-source";
import { ha } from "../ha/connection";
import { haName, haTriggerService } from "../ha/entities";
import { haIconPath } from "../ha/icons";
import { numberSetting, shownValue, zonesOf } from "../mqtt/value-state";
import { ACCENT } from "../render/svg";
import { renderArmedKey } from "../render/armed-key";
import { renderKeyHint } from "../render/switch-key";
import { renderValueKey } from "../render/value-key";
import { pressListenTopic, pressState, runPress, type PressSettings } from "./press-action";
import { optionalLine } from "../ha/lines";
import { Armed } from "./armed";
import { HaToggle } from "./ha-toggle";
import { Toggle } from "./toggle";
import { TopicKey, type KeyInstance, type TopicKeySettings } from "./topic-key";

export type ValueKeySettings = TopicKeySettings &
    PressSettings & {
        stateTopic?: string;
        field?: string;
        unit?: string;
        /** Decimals to show; empty keeps the device's precision. */
        decimals?: string;
        look?: "text" | "gauge" | "open";
        min?: string;
        max?: string;
        /** Colour below the first threshold. */
        color?: string;
        thresholds?: JsonObject[];
        /** The icon takes the colour of the value's range. */
        iconInRange?: boolean;
        icon?: string;
        label?: string;
        /** HA: what a press switches ("toggle") or runs ("send"): a light, a scene, … */
        pressEntityId?: string;
        /** HA: the attribute to show instead of the state. */
        attribute?: string;
        /** Second value. HA: an entity (empty: the key's own) and attribute; MQTT: a topic and field. */
        secondEntityId?: string;
        secondAttribute?: string;
        secondTopic?: string;
        secondField?: string;
        secondUnit?: string;
        secondDecimals?: string;
    };

@action({ UUID: "de.boriskemper.ha-controller.value" })
export class ValueKey extends TopicKey<ValueKeySettings> {
    private readonly toggle = new Toggle((id) => this.redraw(id));
    private readonly haToggle = new HaToggle((id) => this.redraw(id));

    /** A press that would unlock or open something waits for a second one. */
    private readonly armed = new Armed((id) => this.redraw(id));

    protected override readonly haCapable = true;

    constructor() {
        super("value");
    }

    protected override topicsOf(s: ValueKeySettings): (string | undefined)[] {
        return [s.stateTopic, s.secondTopic, pressListenTopic(s)];
    }

    protected override moreEntities(s: ValueKeySettings): (string | undefined)[] {
        return [s.secondEntityId, s.pressAction === "toggle" ? s.pressEntityId : undefined];
    }

    protected override press(inst: KeyInstance<ValueKeySettings>, inMulti: boolean): void {
        if (this.source(inst) === "ha") return this.pressHa(inst, inMulti);
        const result = runPress(inst.settings, this.toggle, inst.id, "value");
        if (result === "failed") this.feedback(inst, "alert");
        else if (result === "ok") this.feedback(inst, "ok", inst.settings.pressColor || ACCENT);
        this.render(inst);
    }

    protected override disappeared(inst: KeyInstance<ValueKeySettings>): void {
        this.toggle.forget(inst.id);
        this.haToggle.forget(inst.id);
        this.armed.forget(inst.id);
    }

    private redraw(id: string): void {
        const inst = this.instances.get(id);
        if (inst) this.render(inst);
    }

    /** HA press: switch another entity on and off, or run a scene, script, button or automation. */
    private pressHa(inst: KeyInstance<ValueKeySettings>, inMulti: boolean): void {
        const s = inst.settings;
        const target = s.pressEntityId?.trim();
        if (!s.pressAction || s.pressAction === "none") return;
        if (!target) return this.feedback(inst, "alert");
        if (s.pressAction === "toggle") {
            if (!inMulti && this.haToggle.opens(inst.id, target) && !this.armed.confirm(inst.id)) return this.render(inst);
            this.armed.forget(inst.id);
            if (!this.haToggle.press(inst.id, target)) this.feedback(inst, "alert");
            this.render(inst);
            return;
        }
        const call = haTriggerService(target);
        if (!call) return this.feedback(inst, "alert");
        streamDeck.logger.info(`[ha] ${call.domain}.${call.service} ${target}`);
        void ha.call(call.domain, call.service, target).then((ok) => this.feedback(inst, ok ? "ok" : "alert", s.pressColor || ACCENT));
    }

    /** The second value with its unit; undefined when none is set up. */
    private second(inst: KeyInstance<ValueKeySettings>, fromHa: boolean): string | undefined {
        const s = inst.settings;
        let read: { payload?: string; unit?: string; field?: string };
        if (fromHa) {
            const line = optionalLine(s.secondAttribute, s.secondEntityId);
            if (!line.on) return undefined;
            read = ha.read(ha.entities[s.secondEntityId?.trim() || s.entityId || ""], line.attribute);
        } else {
            if (!s.secondTopic?.trim()) return undefined;
            read = { payload: this.payload(s.secondTopic), field: s.secondField };
        }
        const v = shownValue(read.payload, read.field, s.secondDecimals);
        const unit = s.secondUnit?.trim() || read.unit;
        return `${v.text ?? "–"}${unit ? ` ${unit}` : ""}`;
    }

    /** A text state (open, cloudy) or what a press switches; a number only where it changes the icon (a battery's level). */
    protected override stateShown(inst: KeyInstance<ValueKeySettings>): string | undefined {
        const s = inst.settings;
        if (this.armed.has(inst.id)) return undefined;
        const fromHa = this.source(inst) === "ha";
        const v = fromHa ? shownValue(ha.read(this.entity(inst), s.attribute).payload, undefined, s.decimals) : shownValue(this.payload(s.stateTopic), s.field, s.decimals);
        if (v.text === undefined) return undefined;
        const icon = fromHa && !mdiPath(s.icon) ? haIconPath(this.entity(inst)) : undefined;
        return `${v.number === undefined ? v.text : ""}|${icon ?? ""}|${this.toggled(inst) ?? ""}`;
    }

    /** The state of what a press switches; undefined when it switches nothing. */
    private toggled(inst: KeyInstance<ValueKeySettings>): string | undefined {
        const s = inst.settings;
        if (this.source(inst) !== "ha") return pressState(s, this.toggle, inst.id);
        const target = s.pressAction === "toggle" ? s.pressEntityId?.trim() : undefined;
        return target ? this.haToggle.state(inst.id, target) : undefined;
    }

    protected override image(inst: KeyInstance<ValueKeySettings>): string {
        const s = inst.settings;
        const t = (k: string) => streamDeck.i18n.t(k);
        const hint = this.sourceHint(inst, mdiThermometer);
        if (hint) return hint;
        const fromHa = this.source(inst) === "ha";
        if (!fromHa && !s.stateTopic?.trim()) return renderKeyHint(t("key.choose_topic"), mdiThermometer);
        if (this.armed.has(inst.id)) return renderArmedKey(haIconPath(ha.entities[s.pressEntityId?.trim() ?? ""]) ?? mdiThermometer, s.pressColor || ACCENT, t("key.press_again"));
        const e = fromHa ? this.entity(inst) : undefined;
        const haV = ha.read(e, s.attribute);
        const v = fromHa ? shownValue(haV.payload, undefined, s.decimals) : shownValue(this.payload(s.stateTopic), s.field, s.decimals);
        const toggled = this.toggled(inst);
        const look = s.look === "gauge" || s.look === "open" ? s.look : "text";
        const icon = mdiPath(s.icon) ?? (fromHa ? haIconPath(e) : undefined);
        // A colour from outside is for the icon; without one, for the value or the gauge
        const picked = pickedColor(s.color);
        const outside = picked || s.thresholds?.length ? undefined : this.outside(inst);
        const forIcon = look === "text" && icon !== undefined;
        return renderValueKey({
            look,
            text: v.text,
            number: v.number,
            unit: s.unit?.trim() || (fromHa ? haV.unit : undefined),
            second: this.second(inst, fromHa),
            label: this.label(inst, fromHa ? haName(e) : undefined),
            icon,
            iconColor: forIcon ? outside : undefined,
            zones: zonesOf(picked ?? (forIcon ? undefined : outside) ?? "#FFFFFF", s.thresholds),
            min: numberSetting(s.min, 0),
            max: numberSetting(s.max, 100),
            offline: this.isOffline(inst),
            toggle: toggled === undefined ? undefined : { on: toggled === "on", color: s.pressColor || ACCENT },
            iconInRangeColor: s.iconInRange === true,
        });
    }
}

