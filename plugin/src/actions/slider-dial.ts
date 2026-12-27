// Slider dial: rotate to set a value (brightness, a setpoint, a blind's position); the display
// follows at once and the device gets the latest value at most every 150 ms. With Home Assistant,
// the entity brings range, step and unit (see ha/dial.ts), a thermostat its room temperature, and a
// push switches lights, fans and covers. With MQTT, an actual-value topic makes it a thermostat (the
// arc shows the measured value, a marker the setpoint), and a push runs the press action (switch
// something on and off, or send a payload).
import streamDeck, {
    action,
    type DialAction,
    type DialDownEvent,
    type DialRotateEvent,
    type DialUpEvent,
    type DidReceiveSettingsEvent,
    SingletonAction,
    type TouchTapEvent,
    type WillAppearEvent,
    type WillDisappearEvent,
} from "@elgato/streamdeck";
import type { JsonObject } from "@elgato/utils";
import { FrameTicker, isFeedbackPlaying, LatestSender, ListController, OptimisticStore, playFeedback, pulseAt, rowStateFromSettings } from "@rocklobster42195/streamdeck-kit";
import { mdiPath } from "@rocklobster42195/streamdeck-kit/mdi";
import { mdiKnob } from "@mdi/js";
import type { HassEntity } from "home-assistant-js-websocket";
import { ha } from "../ha/connection";
import { haDial, modeCall, nextMode, type HaDial } from "../ha/dial";
import type { CoverRide } from "../ha/cover-ride";
import { Accelerator } from "../ha/acceleration";
import { DialMode } from "../ha/dial-mode";
import { activeEffect, effectCall, effectList, isSnapshot, levelCall, levelSpec, lightHs, lightInfo, lightLevels, lightSnapshot, snapshotCall, type HaCall, type LightLevel } from "../ha/light";
import { haEffectColor, haEffectNumber, noEffectColor } from "../ha/effect-inputs";
import { panorama, panoramaRows } from "../bus/hac-bus";
import { domainOf, haName, haSwitchState, opensUp } from "../ha/entities";
import { haIconPath } from "../ha/icons";
import { broker } from "../mqtt/connection";
import { fillTemplate } from "../mqtt/payload";
import { isUnavailable } from "../mqtt/schemes";
import { formatNumber, stepValue, toPercent, type SliderRange } from "../mqtt/slider-state";
import { numberSetting, shownValue, zonesOf } from "../mqtt/value-state";
import { showDial } from "../night/screen";
import { Needle } from "../render/needle";
import { BAR_LAYOUT, barValue, renderSliderBar, type SliderBarFeedback } from "../render/slider-bar";
import { renderSliderAsk, renderSliderDial, renderSliderMessage, type SliderView } from "../render/slider-dial";
import { pressListenTopic, pressState, runPress, type PressSettings } from "./press-action";
import { Armed } from "./armed";
import { coverPositions, covers, HaToggle } from "./ha-toggle";
import { Toggle } from "./toggle";
import { outsideColor, pickedColor, type ColorSourceSettings } from "../color-source";
import { keyLabel, sourceOf, type SourceSettings } from "../source";
import { localNumber } from "../format";
import { transitions } from "../transition/shared";
import { syncTopics } from "./topic-key";

export type SliderDialSettings = JsonObject &
    SourceSettings &
    ColorSourceSettings &
    PressSettings & {
        stateTopic?: string;
        field?: string;
        commandTopic?: string;
        /** `{value}` becomes the number, e.g. `{"brightness":{value}}`. */
        template?: string;
        min?: string;
        max?: string;
        step?: string;
        unit?: string;
        /** Decimals on the display; empty: as many as the step needs. */
        decimals?: string;
        /** Empty: the open ring (HA's style). */
        look?: "open" | "half" | "ring" | "pie" | "bar";
        /** Show the value as a percentage of min–max (devices use 0–254, 0–255, 0–100, …). */
        percent?: boolean;
        /** The measured value (a thermostat's room temperature). */
        actualTopic?: string;
        actualField?: string;
        color?: string;
        thresholds?: JsonObject[];
        label?: string;
        icon?: string;
        availabilityTopic?: string;
        /** The row's Panorama as this dial stored it, and whether the dial shows it (see the kit's panorama/rows.ts). */
        panorama?: JsonObject;
        panoramaMember?: boolean;
        /** Before rows: "auto", "none" or an effect id (taken over once). */
        background?: string;
        /** Before the colour field: false = no colour from the dial's own light. */
        effectLightColor?: boolean;
        /** HA entity whose colour the effect takes (empty: the dial's own light; "none": no colour), optionally an attribute of it. */
        effectColorEntityId?: string;
        effectColorAttribute?: string;
        /** HA entities whose numbers set the effect's speed and density (range: min/max, else the helper's own, else 0–100). */
        effectSpeedEntityId?: string;
        effectSpeedMin?: string;
        effectSpeedMax?: string;
        effectDensityEntityId?: string;
        effectDensityMin?: string;
        effectDensityMax?: string;
        /** An HA entity whose value (÷ effectLevelMax) moves the effect, like an audio level. */
        effectLevelEntityId?: string;
        effectLevelMax?: string;
        /** A light's ring keeps the fixed colour (or colour ranges) instead of following the lamp's colour. */
        fixedRingColor?: boolean;
        /** A light's preset (a tap recalls it, a long tap saves it); a list so that more can come. */
        presets?: JsonObject[];
        retain?: boolean;
        qos?: "0" | "1" | "2";
    };

type Instance = {
    id: string;
    action: DialAction<SliderDialSettings>;
    settings: SliderDialSettings;
    topics: Set<string>;
    sender: LatestSender<number>;
    /** Until when the user counts as turning (the setpoint is shown large). */
    adjustingUntil: number;
    timers: ReturnType<typeof setTimeout>[];
    /** The position turned to on a closed gate: sent only once a push confirms it. */
    pending?: number;
    /** Until when a confirmed gate may be turned on without asking again (HA doesn't say "opening" at once). */
    confirmedUntil: number;
    lastImage?: string;
    /** When it was last drawn, for the slower animations. */
    drawnAt: number;
    /** The gauge's two values, gliding: what is set, and how far it is filled. */
    setNeedle: Needle;
    fillNeedle: Needle;
    /** Since when its cover moves. */
    movingSince?: number;
    /** The strip layout set last; undefined: the manifest's, our canvas. */
    layout?: string;
    /** The HA entity last drawn, to redraw only when it changes. */
    seen?: HassEntity;
    /** The entity that gives its colour, as last drawn. */
    seenColor?: HassEntity;
    /** Where the dial sits (its row is the device's dials). */
    device: string;
    column: number;
    /** A light's settings mode: its levels, and which one is shown. */
    mode: DialMode<LightLevel>;
    levelSender: LatestSender<{ level: LightLevel; value: number }>;
    /** Fast turning moves further per notch: a light's brightness and its colour temperature. */
    brightnessPace: Accelerator;
    kelvinPace: Accelerator;
    /** The effect level's vertical list. */
    effects?: ListController;
    /** The level the effect list was last opened for, to open it once per visit. */
    listed?: LightLevel;
    /** A push that is decided on release (a long one opens the settings mode). */
    push?: { timer: ReturnType<typeof setTimeout>; long: boolean };
};

/** The manifest's layout: one picture for the whole strip. */
const CANVAS_LAYOUT = "layouts/canvas.json";
const CONFIRM_MS = 3000;
const ADJUST_MS = 1500;
/** The largest multiplier of a fast spin: brightness steps 5 % (up to 20 %), colour temperature 100 K (up to 800 K). */
const BRIGHTNESS_PACE = 4;
const KELVIN_PACE = 8;
/** How long a push must last to count as long. */
const LONG_PUSH_MS = 500;
/** A picture this often while the gauge glides; a moving cover and its pulsing icon need fewer. */
const GLIDE_FRAME_MS = 40;
const SLOW_FRAME_MS = 100;
const LEVEL_NAMES: Record<LightLevel, string> = { kelvin: "dial.kelvin", hue: "dial.hue", saturation: "dial.saturation", effect: "dial.effect" };

@action({ UUID: "de.boriskemper.ha-controller.slider" })
export class SliderDial extends SingletonAction<SliderDialSettings> {
    private readonly instances = new Map<string, Instance>();
    private readonly optimistic = new OptimisticStore<{ value: number | undefined }>();
    /** The settings mode's values, per dial and level. */
    private readonly levelValues = new OptimisticStore<{ value: number | undefined }>();
    private readonly toggle = new Toggle((id) => this.redraw(id));
    private readonly haToggle = new HaToggle((id) => this.redraw(id));
    private readonly frames = new FrameTicker(GLIDE_FRAME_MS);
    /** A push or a turn that would open a garage door or gate waits for a push. */
    private readonly armed = new Armed((id) => {
        const inst = this.instances.get(id);
        if (inst) inst.pending = undefined;
        this.redraw(id);
    });

    constructor() {
        super();
        broker.onState(() => {
            for (const inst of this.instances.values()) this.render(inst);
        });
        broker.onMessage((topic) => {
            for (const inst of this.instances.values()) if (inst.topics.has(topic)) this.render(inst);
        });
        broker.onDrop((topic) => {
            for (const inst of this.instances.values()) if (inst.topics.has(topic)) this.render(inst);
        });
        ha.onState(() => {
            for (const inst of this.instances.values()) this.render(inst);
        });
        coverPositions.onChange((id) => {
            for (const inst of this.instances.values()) if (this.isCover(inst) && inst.settings.entityId === id) this.render(inst);
        });
        ha.onIcons(() => {
            for (const inst of this.instances.values()) this.render(inst);
        });
        ha.onEntities((entities) => {
            for (const inst of this.instances.values()) {
                if ((this.fromHa(inst) && entities[inst.settings.entityId ?? ""] !== inst.seen) || entities[inst.settings.colorEntityId?.trim() ?? ""] !== inst.seenColor) this.render(inst);
            }
        });
    }

    /**
     * What HA puts into the effect (colour, speed, density): live settings, so they win over the
     * picked ones of every dial in the group, also another plugin's.
     */
    private effectLive(inst: Instance): Record<string, unknown> {
        const s = inst.settings;
        const live: Record<string, unknown> = {};
        const colorId = s.effectColorEntityId?.trim();
        if (!noEffectColor(colorId)) {
            // Empty field: the dial's own light (as before the field, unless that was switched off)
            const own = !colorId && this.fromHa(inst) && s.effectLightColor !== false ? s.entityId : undefined;
            const color = haEffectColor(ha.entities[colorId || own || ""], colorId ? s.effectColorAttribute : undefined);
            if (color) Object.assign(live, { color, primaryColor: color });
        }
        const effect = panoramaRows.effectOf(inst.id);
        if (effect) {
            const speed = haEffectNumber(ha.entities[s.effectSpeedEntityId?.trim() ?? ""], effect, "savedSpeed", s.effectSpeedMin, s.effectSpeedMax);
            const density = haEffectNumber(ha.entities[s.effectDensityEntityId?.trim() ?? ""], effect, "savedDensity", s.effectDensityMin, s.effectDensityMax);
            if (speed !== undefined) live.savedSpeed = speed;
            if (density !== undefined) live.savedDensity = density;
        }
        return live;
    }

    /** A level 0..1 from an HA entity (e.g. power ÷ its maximum) that moves the effect, as audio does. */
    private effectLevel(inst: Instance): number | undefined {
        const id = inst.settings.effectLevelEntityId?.trim();
        if (!id) return undefined;
        const value = Number(ha.entities[id]?.state);
        const max = Number(inst.settings.effectLevelMax) || 100;
        return Number.isFinite(value) ? Math.min(1, Math.max(0, value / max)) : undefined;
    }

    /** The Panorama's slice behind the dial, keeping colour, speed, density and level up to date with HA. */
    private background(inst: Instance): string | undefined {
        if (!panoramaRows.effectOf(inst.id)) return undefined;
        // An unchecked dial stays in the row's geometry, but shows nothing and puts nothing in
        if (!panoramaRows.isMember(inst.id)) {
            panorama.updateLive(inst.id, {});
            panorama.setLevel(inst.id, undefined);
            return undefined;
        }
        panorama.updateLive(inst.id, this.effectLive(inst));
        panorama.setLevel(inst.id, this.effectLevel(inst));
        // The bar has no room for the slice; what the dial puts into the effect still counts
        if (inst.settings.look === "bar" && !inst.mode.open) return undefined;
        return panorama.isActive(inst.id) ? panorama.renderSlice(inst.id) : undefined;
    }

    private fromHa(inst: Instance): boolean {
        return sourceOf(inst.settings, ha.state !== "unconfigured") === "ha";
    }

    /** What the dial does with the key's HA entity; undefined for MQTT dials and unknown entities. */
    private dial(inst: Instance): HaDial | undefined {
        return this.fromHa(inst) ? haDial(ha.entities[inst.settings.entityId ?? ""]) : undefined;
    }

    override onWillAppear(ev: WillAppearEvent<SliderDialSettings>): void {
        if (!ev.action.isDial()) return;
        const id = ev.action.id;
        const inst: Instance = {
            id,
            action: ev.action,
            settings: ev.payload.settings,
            topics: new Set(),
            sender: new LatestSender((v) => this.send(id, v), 150),
            adjustingUntil: 0,
            confirmedUntil: 0,
            drawnAt: 0,
            setNeedle: new Needle(),
            fillNeedle: new Needle(),
            timers: [],
            device: ev.action.device.id,
            column: (ev.payload as { coordinates?: { column: number } }).coordinates?.column ?? 0,
            mode: new DialMode<LightLevel>(() => this.render(inst)),
            levelSender: new LatestSender((v) => this.sendLevel(id, v.level, v.value), 150),
            brightnessPace: new Accelerator(BRIGHTNESS_PACE),
            kelvinPace: new Accelerator(KELVIN_PACE),
        };
        this.instances.set(id, inst);
        this.listen(inst);
        panoramaRows.add(id, {
            device: inst.device,
            column: inst.column,
            label: () => inst.settings.label?.trim() || (this.fromHa(inst) ? haName(ha.entities[inst.settings.entityId ?? ""]) : undefined) || inst.settings.entityId || inst.settings.stateTopic || "",
            state: () => rowStateFromSettings(inst.settings),
            save: (patch) => {
                inst.settings = { ...inst.settings, ...patch } as SliderDialSettings;
                void inst.action.setSettings(inst.settings);
            },
            redraw: () => this.render(inst),
        });
        this.render(inst);
    }

    override onWillDisappear(ev: WillDisappearEvent<SliderDialSettings>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        inst.timers.forEach(clearTimeout);
        if (inst.push) clearTimeout(inst.push.timer);
        inst.mode.dispose();
        inst.effects?.dispose();
        this.frames.stop(inst.id);
        for (const level of Object.keys(LEVEL_NAMES)) this.levelValues.clear(levelKey(inst.id, level as LightLevel));
        this.toggle.forget(inst.id);
        this.haToggle.forget(inst.id);
        this.armed.forget(inst.id);
        this.optimistic.clear(inst.id);
        panoramaRows.remove(inst.id);
        broker.release(inst.id);
        this.instances.delete(inst.id);
    }

    override onDidReceiveSettings(ev: DidReceiveSettingsEvent<SliderDialSettings>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        if (ev.payload.settings.entityId !== inst.settings.entityId) inst.movingSince = undefined;
        inst.settings = ev.payload.settings;
        this.listen(inst);
        panoramaRows.changed(inst.id);
        this.render(inst);
    }

    override onDialRotate(ev: DialRotateEvent<SliderDialSettings>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        if (this.fromHa(inst) ? ha.state !== "online" || !this.dial(inst) : broker.state !== "online" || !this.commandTopic(inst.settings)) return;
        if (inst.mode.open) return this.rotateLevel(inst, ev.payload.ticks);
        // A gate without a position to set: say so instead of asking HA for something it refuses
        if (this.dial(inst)?.fixed) return this.alert(inst);
        // A light's brightness speeds up when turned fast
        const ticks = this.isLight(inst) ? inst.brightnessPace.apply(ev.payload.ticks) : ev.payload.ticks;
        const value = stepValue(inst.pending ?? this.setpoint(inst), ticks, this.range(inst.settings, this.dial(inst)));
        if (this.asksToOpen(inst)) return this.askToOpen(inst, value);
        this.moveTo(inst, value);
    }

    /** Whether turning up would open a garage door or gate that is closed. */
    private asksToOpen(inst: Instance): boolean {
        const id = inst.settings.entityId;
        if (!id || !this.fromHa(inst) || Date.now() < inst.confirmedUntil) return false;
        const e = ha.entities[id];
        return opensUp(id, e, true) && haSwitchState(e) !== "on";
    }

    /** Show the position turned to and wait for the push; back at closed there is nothing to ask. */
    private askToOpen(inst: Instance, value: number): void {
        inst.pending = value > 0 ? value : undefined;
        if (inst.pending === undefined) this.armed.forget(inst.id);
        else this.armed.arm(inst.id);
        this.render(inst);
    }

    /** Show the value at once and send it. */
    private moveTo(inst: Instance, value: number): void {
        this.optimistic.set(inst.id, { value }, CONFIRM_MS);
        if (this.isCover(inst)) coverPositions.aim(inst.settings.entityId!, value);
        inst.sender.push(value);
        inst.adjustingUntil = Date.now() + ADJUST_MS;
        // Redraw when turning counts as over, and when an unconfirmed value runs out
        inst.timers.forEach(clearTimeout);
        inst.timers = [setTimeout(() => this.render(inst), ADJUST_MS + 20), setTimeout(() => this.render(inst), CONFIRM_MS + 50)];
        this.render(inst);
    }

    override onDialDown(ev: DialDownEvent<SliderDialSettings>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        // A light with levels tells a push from a long push on release; everything else acts at once
        if (!this.hasLevels(inst)) return this.press(inst.id);
        inst.mode.touch();
        if (inst.push) clearTimeout(inst.push.timer);
        const push = { long: false, timer: setTimeout(() => this.longPush(inst), LONG_PUSH_MS) };
        inst.push = push;
    }

    override onDialUp(ev: DialUpEvent<SliderDialSettings>): void {
        const inst = this.instances.get(ev.action.id);
        const push = inst?.push;
        if (!inst || !push) return;
        clearTimeout(push.timer);
        inst.push = undefined;
        if (push.long) return;
        if (inst.mode.open) return this.pushLevel(inst);
        this.press(inst.id);
    }

    override onTouchTap(ev: TouchTapEvent<SliderDialSettings>): void {
        const inst = this.instances.get(ev.action.id);
        if (!inst) return;
        // In the settings mode a tap goes back; on a light it recalls the preset, a long tap saves it
        if (inst.mode.open) return inst.mode.back();
        if (this.isLight(inst)) return ev.payload.hold ? this.savePreset(inst) : this.recallPreset(inst);
        this.press(inst.id);
    }

    private isLight(inst: Instance): boolean {
        return this.fromHa(inst) && inst.settings.entityId?.startsWith("light.") === true;
    }

    /** Whether the dial's light has a settings mode (colour temperature, colour or effects). */
    private hasLevels(inst: Instance): boolean {
        return this.isLight(inst) && inst.mode.available.length > 0;
    }

    /** A long push opens the settings mode. */
    private longPush(inst: Instance): void {
        if (!inst.push) return;
        inst.push.long = true;
        // Long push again leaves the mode, wherever one is (also in the effect list, where a push starts an effect)
        if (inst.mode.open) return inst.mode.back();
        inst.mode.enter();
    }

    /** A push in the settings mode: the next level; in the effect list it starts the marked effect. */
    private pushLevel(inst: Instance): void {
        if (inst.mode.active === "effect") {
            // The first row of the list is "Back"; the effects follow
            const marked = inst.effects?.marked ?? 0;
            if (marked === 0) return inst.mode.back();
            const effect = effectList(ha.entities[inst.settings.entityId ?? ""])[marked - 1];
            inst.mode.touch();
            if (effect) this.callHa(inst, effectCall(effect));
            return;
        }
        inst.mode.next();
    }

    /** Turn in the settings mode: the active level's value, or the effect list. */
    private rotateLevel(inst: Instance, ticks: number): void {
        inst.mode.touch();
        const level = inst.mode.active;
        if (!level) return;
        if (level === "effect") return inst.effects?.rotate(ticks);
        const e = ha.entities[inst.settings.entityId ?? ""];
        const spec = levelSpec(e, level);
        if (!spec) return;
        // Colour temperature covers thousands of Kelvin, so it speeds up too; hue and saturation stay exact
        const value = stepValue(this.levelValue(inst, level), level === "kelvin" ? inst.kelvinPace.apply(ticks) : ticks, spec);
        this.levelValues.set(levelKey(inst.id, level), { value }, CONFIRM_MS);
        inst.levelSender.push({ level, value });
        inst.timers.forEach(clearTimeout);
        inst.timers = [setTimeout(() => this.render(inst), CONFIRM_MS + 50)];
        this.render(inst);
    }

    /** A level's value: the one just set while unconfirmed, else the reported one. */
    private levelValue(inst: Instance, level: LightLevel): number | undefined {
        const reported = levelSpec(ha.entities[inst.settings.entityId ?? ""], level)?.value;
        return this.levelValues.apply(levelKey(inst.id, level), { value: reported }).value;
    }

    private sendLevel(id: string, level: LightLevel, value: number): Promise<void> {
        const inst = this.instances.get(id);
        if (!inst) return Promise.resolve();
        // Hue and saturation each need the other half of the colour
        const hs: [number, number] = [this.levelValue(inst, "hue") ?? lightHs(ha.entities[inst.settings.entityId ?? ""])?.[0] ?? 0, this.levelValue(inst, "saturation") ?? lightHs(ha.entities[inst.settings.entityId ?? ""])?.[1] ?? 100];
        const call = levelCall(level, value, hs);
        if (!call) return Promise.resolve();
        return this.callHa(inst, call);
    }

    private callHa(inst: Instance, call: HaCall): Promise<void> {
        streamDeck.logger.info(`[ha] ${call.domain}.${call.service} ${inst.settings.entityId} ${JSON.stringify(call.data)}`);
        return ha.call(call.domain, call.service, inst.settings.entityId!, call.data).then((ok) => (ok ? undefined : this.alert(inst)));
    }

    /** Long tap: the lamp's state as it is now becomes the preset. */
    private savePreset(inst: Instance): void {
        const snap = lightSnapshot(ha.entities[inst.settings.entityId ?? ""]);
        if (!snap || ha.state !== "online") return this.alert(inst);
        inst.settings = { ...inst.settings, presets: [snap as unknown as JsonObject] };
        void inst.action.setSettings(inst.settings);
        this.ok(inst);
    }

    /** Tap: the lamp goes back to the preset. */
    private recallPreset(inst: Instance): void {
        const snap = inst.settings.presets?.[0];
        // Without a preset a tap still switches the lamp, as it did before
        if (!isSnapshot(snap)) return this.press(inst.id);
        if (ha.state !== "online") return this.alert(inst);
        void this.callHa(inst, snapshotCall(snap));
        this.ok(inst);
    }

    private press(id: string): void {
        const inst = this.instances.get(id);
        if (!inst) return;
        if (this.fromHa(inst)) {
            // Lights, fans and covers switch on and off, a thermostat steps through its modes
            const d = this.dial(inst);
            const e = ha.entities[inst.settings.entityId ?? ""];
            const mode = d?.modes && e ? nextMode(d.modes, e.state) : undefined;
            if (mode) {
                const call = modeCall(mode);
                streamDeck.logger.info(`[ha] ${call.domain}.${call.service} ${e!.entity_id} ${mode}`);
                void ha.call(call.domain, call.service, e!.entity_id, call.data).then((ok) => (ok ? undefined : this.alert(inst)));
                return;
            }
            if (!d?.toggles) return;
            const pending = inst.pending;
            const opens = pending !== undefined || this.haToggle.opens(id, inst.settings.entityId!);
            if (ha.state === "online" && opens && !this.armed.confirm(id)) return this.render(inst);
            this.armed.forget(id);
            inst.pending = undefined;
            if (opens) inst.confirmedUntil = Date.now() + CONFIRM_MS;
            if (ha.state === "online" && pending !== undefined) return this.moveTo(inst, pending);
            if (ha.state !== "online" || !this.pushEntity(inst)) this.alert(inst);
            this.render(inst);
            return;
        }
        if (broker.state !== "online") return this.alert(inst);
        if (runPress(inst.settings, this.toggle, id, "slider") === "failed") this.alert(inst);
        this.render(inst);
    }

    /** Switch the entity, or stop a moving cover; the value turned to before no longer counts for a cover. */
    private pushEntity(inst: Instance): boolean {
        const entityId = inst.settings.entityId!;
        const pushed = this.haToggle.press(inst.id, entityId);
        if (pushed && this.isCover(inst)) this.optimistic.clear(inst.id);
        return pushed;
    }

    /** The dial's cover on its way: its target until it has arrived, and where it is. */
    private ride(inst: Instance): CoverRide | undefined {
        return this.isCover(inst) ? coverPositions.ride(inst.settings.entityId!) : undefined;
    }

    private isCover(inst: Instance): boolean {
        return this.fromHa(inst) && domainOf(inst.settings.entityId ?? "") === "cover";
    }

    private send(id: string, value: number): Promise<void> {
        const inst = this.instances.get(id);
        const d = inst && this.dial(inst);
        if (inst && d) {
            const call = d.set(value);
            streamDeck.logger.info(`[ha] ${call.domain}.${call.service} ${inst.settings.entityId} ${JSON.stringify(call.data)}`);
            return ha.call(call.domain, call.service, inst.settings.entityId!, call.data).then((ok) => {
                if (ok) return;
                // Refused: back to the reported value, with an alert
                this.optimistic.clear(id);
                if (this.isCover(inst)) coverPositions.aim(inst.settings.entityId!, undefined);
                this.alert(inst);
            });
        }
        const topic = inst && this.commandTopic(inst.settings);
        if (!inst || !topic) return Promise.resolve();
        const s = inst.settings;
        const payload = fillTemplate(s.template, formatNumber(value, this.range(s).step));
        broker.publish(topic, payload, { retain: s.retain, qos: Number(s.qos ?? 0) as 0 | 1 | 2 });
        streamDeck.logger.info(`[slider] ${topic} ← ${payload}`);
        return Promise.resolve();
    }

    private commandTopic(s: SliderDialSettings): string | undefined {
        return s.commandTopic?.trim() || s.stateTopic?.trim() || undefined;
    }

    private range(s: SliderDialSettings, d?: HaDial): SliderRange {
        // HA brings range and step; an own step still wins (e.g. 1 % instead of 5 %)
        if (d) return { min: d.min, max: d.max > d.min ? d.max : d.min + 1, step: numberSetting(s.step, d.step) };
        const min = numberSetting(s.min, 0);
        const max = numberSetting(s.max, 100);
        return { min, max: max > min ? max : min + 1, step: numberSetting(s.step, 1) };
    }

    /** The setpoint: a cover's target until it has arrived, the one just set while unconfirmed, else the reported one. */
    private setpoint(inst: Instance): number | undefined {
        const ride = this.ride(inst);
        if (ride?.target !== undefined) return ride.target;
        const s = inst.settings;
        const reported = this.fromHa(inst) ? this.dial(inst)?.value : shownValue(this.payload(s.stateTopic), s.field).number;
        const known = reported === undefined ? undefined : (ride?.known ?? reported);
        return this.optimistic.apply(inst.id, { value: known }).value;
    }

    private payload(topic: string | undefined): string | undefined {
        return topic?.trim() ? broker.value(topic.trim())?.payload : undefined;
    }

    private listen(inst: Instance): void {
        const s = inst.settings;
        inst.topics = syncTopics(inst.id, inst.topics, this.fromHa(inst) ? [] : [s.stateTopic, s.actualTopic, s.availabilityTopic, s.colorTopic, pressListenTopic(s)]);
    }

    private redraw(id: string): void {
        const inst = this.instances.get(id);
        if (inst) this.render(inst);
    }

    /** Our own pictures and the bar need different layouts; a dial that never leaves the canvas needs no switch. */
    private setLayout(inst: Instance, layout: string): void {
        if ((inst.layout ?? (inst.settings.look === "bar" ? undefined : CANVAS_LAYOUT)) === layout) return;
        inst.layout = layout;
        void inst.action.setFeedbackLayout(layout).catch((e) => streamDeck.logger.warn("[slider] setFeedbackLayout failed", e));
    }

    /** The strip as one picture, for the kit's feedback. */
    private canvas(inst: Instance): { setImage(image?: string): Promise<unknown> } {
        this.setLayout(inst, CANVAS_LAYOUT);
        return { setImage: (image?: string) => showDial(inst.action, { "full-canvas": image ?? "" }) };
    }

    /** The kit's own alert on the touch strip (red with "!") instead of Stream Deck's triangle. */
    private alert(inst: Instance): void {
        if (isFeedbackPlaying(inst.id)) return;
        playFeedback(inst.id, this.canvas(inst), "alert", {
            width: 200,
            height: 100,
            background: "#0a0a0a",
            restore: () => {
                inst.lastImage = undefined;
                this.render(inst);
            },
        });
    }

    /** The kit's check mark on the touch strip (a preset saved or recalled). */
    private ok(inst: Instance): void {
        playFeedback(inst.id, this.canvas(inst), "ok", {
            width: 200,
            height: 100,
            background: "#0a0a0a",
            restore: () => {
                inst.lastImage = undefined;
                this.render(inst);
            },
        });
    }

    private render(inst: Instance): void {
        // The alert owns the strip while it plays; the dial redraws when it ends
        if (isFeedbackPlaying(inst.id)) return;
        inst.seen = this.fromHa(inst) ? ha.entities[inst.settings.entityId ?? ""] : undefined;
        inst.seenColor = ha.entities[inst.settings.colorEntityId?.trim() ?? ""];
        inst.mode.setLevels(this.isLight(inst) ? lightLevels(inst.seen) : []);
        inst.drawnAt = Date.now();
        if (!this.isCover(inst)) inst.movingSince = undefined;
        const picture = this.image(inst);
        if (this.animating(inst)) this.frames.run(inst.id, () => this.frame(inst));
        const image = typeof picture === "string" ? picture : JSON.stringify(picture);
        if (image === inst.lastImage) return;
        inst.lastImage = image;
        this.setLayout(inst, typeof picture === "string" ? CANVAS_LAYOUT : BAR_LAYOUT);
        void showDial(inst.action, typeof picture === "string" ? { "full-canvas": picture } : picture).catch((e) => streamDeck.logger.warn("[slider] setFeedback failed", e));
    }

    /** Whether the picture changes by itself: the gauge glides, or a cover is on its way. */
    private animating(inst: Instance): boolean {
        const ride = this.ride(inst);
        return inst.setNeedle.moving || inst.fillNeedle.moving || ride?.gliding === true || ride?.target !== undefined || inst.movingSince !== undefined;
    }

    private frame(inst: Instance): boolean {
        const gliding = inst.setNeedle.moving || inst.fillNeedle.moving;
        if (gliding || Date.now() - inst.drawnAt >= SLOW_FRAME_MS - 10) this.render(inst);
        return this.animating(inst);
    }

    /** Draws the main value: its gauge glides there, unless the user is turning. */
    private draw(inst: Instance, v: Omit<SliderView, "look">, follow = false): string | SliderBarFeedback {
        const s = inst.settings;
        const of = [s.source, s.entityId, s.stateTopic, s.field, s.look, v.min, v.max].join("|");
        const move = { of, span: v.max - v.min, jump: v.adjusting || !transitions.enabled };
        const drawnSetpoint = inst.setNeedle.at(v.setpoint, { ...move, follow });
        // Where the device is glides also while the user turns; a cover's position moves steadily by itself
        const fill = s.look === "bar" ? barValue(v) : (v.actual ?? v.under ?? v.setpoint);
        const drawnFill = inst.fillNeedle.at(fill, { ...move, jump: !transitions.enabled || (v.adjusting && fill === v.setpoint), follow: follow || (v.under !== undefined && fill === v.under) });
        return draw(s, { ...v, drawnSetpoint, drawnFill });
    }

    /** A cover that is on its way, whoever moves it: where it is, and its icon's opacity. */
    private onTheWay(inst: Instance, e: HassEntity | undefined, d: HaDial | undefined): { position?: number; pulse: number } | undefined {
        const ride = this.ride(inst);
        if (!e || !ride) return undefined;
        if (!covers.moving(e.entity_id) && ride.target === undefined) {
            inst.movingSince = undefined;
            return undefined;
        }
        inst.movingSince ??= Date.now();
        return { position: d?.value === undefined ? undefined : transitions.enabled ? ride.position() : ride.known, pulse: pulseAt(Date.now() - inst.movingSince) };
    }

    /** The dial on an HA entity: range, unit and room temperature from HA, off while it is off. */
    private haImage(inst: Instance): string | SliderBarFeedback {
        const s = inst.settings;
        const t = (k: string) => streamDeck.i18n.t(k);
        if (ha.state === "unconfigured" || ha.state === "invalid") return renderSliderMessage(mdiKnob, t("key.no_ha"), true);
        if (!s.entityId?.trim()) return renderSliderMessage(mdiKnob, t("key.choose_device"), false);
        const e = ha.entities[s.entityId];
        if (inst.mode.active !== "effect") inst.listed = undefined;
        if (inst.mode.open) {
            inst.setNeedle.forget();
            return this.levelImage(inst, e);
        }
        const d = haDial(e);
        const r = this.range(s, d);
        const way = this.onTheWay(inst, e, d);
        if (this.armed.has(inst.id)) return renderSliderAsk(mdiPath(s.icon) ?? haIconPath(e) ?? mdiKnob, pickedColor(s.color) ?? "#F7A600", inst.pending === undefined ? undefined : `${formatNumber(inst.pending, r.step)} %`, t(inst.pending === undefined ? "key.press_again" : "dial.push_to_open"));
        // Moved by a wall switch, a cover has no target: the dial follows its position
        const target = way && this.ride(inst)?.target;
        const follows = way?.position !== undefined && target === undefined;
        const position = way?.position === undefined ? undefined : Math.round(way.position);
        const setpoint = follows ? way.position : this.setpoint(inst);
        const percent = d?.unit === "%" && r.min === 0 && r.max === 100;
        // A closed blind isn't off: with a position it shows 0 %, without one Home Assistant's word for closed
        const cover = this.isCover(inst);
        const off = d?.off === true || (!(cover && setpoint !== undefined) && way?.position === undefined && d?.toggles === true && this.haToggle.state(inst.id, s.entityId) === "off");
        const view: Omit<SliderView, "look"> = {
            background: this.background(inst),
            setpoint,
            setpointText: follows ? String(position) : setpoint === undefined ? undefined : localNumber(formatNumber(setpoint, r.step, s.decimals)),
            under: target === undefined ? undefined : way?.position,
            underText: target === undefined || position === undefined ? undefined : String(position),
            pulse: way?.pulse,
            actual: d?.actual,
            actualText: d?.actual === undefined ? undefined : localNumber(formatNumber(d.actual, 0.1, s.decimals)),
            unit: s.unit?.trim() || d?.unit || (d?.actual !== undefined || e?.entity_id.startsWith("climate.") ? ha.temperatureUnit : undefined),
            label: keyLabel(s, haName(e)),
            icon: mdiPath(s.icon) ?? haIconPath(e),
            min: r.min,
            max: r.max,
            rangeLabels: percent ? ["0", "100"] : undefined,
            zones: this.zones(inst),
            off,
            // A thermostat's mode in HA's words ("Heizen", "Automatisch"); "Aus" shows as off; a light's effect or colour temperature
            status: d?.modes && e && !d.off ? ha.stateText(e) : this.isLight(inst) && !off ? lightInfo(e) : undefined,
            offText: cover && e ? ha.stateText(e, "closed") : t("key.off"),
            offline: ha.state !== "online" || !e || e.state === "unavailable",
            adjusting: Date.now() < inst.adjustingUntil,
        };
        return this.draw(inst, view, follows);
    }

    /** The gauge's colours: the ranges and the colour picked; else the one Home Assistant or the device gives (a lamp's own light), unless the ring's colour is fixed. */
    private zones(inst: Instance): ReturnType<typeof zonesOf> {
        const s = inst.settings;
        const picked = pickedColor(s.color);
        const outside = picked || s.fixedRingColor || s.thresholds?.length ? undefined : outsideColor(s, this.fromHa(inst) ? { entityId: s.entityId ?? "" } : { stateTopic: s.stateTopic });
        return zonesOf(picked ?? outside ?? "#F7A600", s.thresholds);
    }

    /** The settings mode: the active level's ring (colour temperature, hue, saturation) or the effect list. */
    private levelImage(inst: Instance, e: HassEntity | undefined): string {
        const s = inst.settings;
        const t = (k: string) => streamDeck.i18n.t(k);
        const level = inst.mode.active!;
        const { index, count } = inst.mode.position;
        const name = t(LEVEL_NAMES[level]);
        if (level === "effect") return this.effectImage(inst, e);
        const spec = levelSpec(e, level);
        const value = this.levelValue(inst, level);
        return renderSliderDial({
            background: this.background(inst),
            look: "open",
            setpoint: value,
            setpointText: value === undefined ? undefined : localNumber(formatNumber(value, spec?.step ?? 1)),
            unit: spec?.unit,
            label: name,
            icon: mdiPath(s.icon) ?? haIconPath(e),
            min: spec?.min ?? 0,
            max: spec?.max ?? 100,
            zones: spec?.zones ?? zonesOf("#F7A600", undefined),
            off: false,
            // Where the level sits among the others, e.g. 2/4
            status: `${index + 1}/${count}`,
            offText: t("key.off"),
            offline: ha.state !== "online" || !e || e.state === "unavailable",
            adjusting: Date.now() < inst.adjustingUntil,
        });
    }

    /** The effect level: the lamp's effects as a vertical list, the running one marked. */
    private effectImage(inst: Instance, e: HassEntity | undefined): string {
        const names = effectList(e);
        const running = activeEffect(e);
        if (!inst.effects) inst.effects = new ListController({ id: inst.id, redraw: () => this.render(inst) });
        // Open the list on the running effect once per visit
        if (inst.listed !== "effect") {
            inst.listed = "effect";
            inst.effects.reset(names.length + 1, running ? names.indexOf(running) + 1 : Math.min(1, names.length), streamDeck.i18n.t(LEVEL_NAMES.effect));
        } else if (inst.effects.length !== names.length + 1) inst.effects.setLength(names.length + 1);
        return inst.effects.render({
            row: (i) => (i === 0 ? { title: `‹ ${streamDeck.i18n.t("dial.back")}` } : names[i - 1] === undefined ? undefined : { title: names[i - 1], active: names[i - 1] === running }),
            accent: "#F7A600",
            showImages: false,
        });
    }

    private image(inst: Instance): string | SliderBarFeedback {
        const s = inst.settings;
        const t = (k: string) => streamDeck.i18n.t(k);
        if (this.fromHa(inst)) return this.haImage(inst);
        const r = this.range(s);
        const setpoint = this.setpoint(inst);
        const actual = s.actualTopic?.trim() ? shownValue(this.payload(s.actualTopic), s.actualField, s.decimals) : undefined;
        const avail = s.availabilityTopic?.trim();
        if (broker.state === "unconfigured" || broker.state === "invalid") return renderSliderMessage(mdiKnob, t("key.no_broker"), true);
        if (!this.commandTopic(s)) return renderSliderMessage(mdiKnob, t("key.choose_topic"), false);
        return this.draw(inst, {
            background: this.background(inst),
            setpoint,
            setpointText: setpoint === undefined ? undefined : s.percent ? String(toPercent(setpoint, r)) : localNumber(formatNumber(setpoint, r.step, s.decimals)),
            actual: actual?.number,
            actualText: actual?.text,
            unit: s.percent ? "%" : s.unit,
            label: keyLabel(s),
            icon: mdiPath(s.icon),
            min: r.min,
            max: r.max,
            rangeLabels: s.percent ? ["0", "100"] : undefined,
            zones: this.zones(inst),
            off: pressState(s, this.toggle, inst.id) === "off",
            offText: t("key.off"),
            offline: broker.state !== "online" || (!!avail && isUnavailable(broker.value(avail)?.payload)),
            adjusting: Date.now() < inst.adjustingUntil,
        });
    }
}

/** The dial in the chosen look; the open ring when none is chosen. */
function draw(s: SliderDialSettings, v: Omit<SliderView, "look">): string | SliderBarFeedback {
    if (s.look === "bar") return renderSliderBar(v);
    return renderSliderDial({ ...v, look: s.look === "half" || s.look === "ring" || s.look === "pie" ? s.look : "open" });
}

function levelKey(id: string, level: LightLevel): string {
    return `${id}:${level}`;
}
