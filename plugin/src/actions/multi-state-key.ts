// Multi-state key: chooses from a list of values (fan off → 1 → 2 → 3, a mode, a scene list): short
// presses look through them, holding the key selects (the kit's Browse); with only two it simply switches,
// and shows the current one with its own name, icon and colour: the options of an HA select
// (select_option), the positions of a cover (while it moves, its icon and a number show how far it is; a press then stops
// it), or values sent to an MQTT topic. The next state shows at once and goes back if
// the device doesn't confirm within 3 s.
import streamDeck, { action } from "@elgato/streamdeck";
import type { JsonObject } from "@elgato/utils";
import { Browse, FrameTicker, OptimisticStore, pulseAt, renderBrowseKey, renderMultiStateKey } from "@rocklobster42195/streamdeck-kit";
import { mdiPath } from "@rocklobster42195/streamdeck-kit/mdi";
import { mdiFan, mdiFormatListNumbered } from "@mdi/js";
import type { HassEntity } from "home-assistant-js-websocket";
import { pickedColor } from "../color-source";
import { ha } from "../ha/connection";
import { coverCall, coverIndex, coverPosition, coverText, stoppable } from "../ha/covers";
import { domainOf, haName, haSelectService, opensUp } from "../ha/entities";
import { haIconPath } from "../ha/icons";
import { broker } from "../mqtt/connection";
import { nextIndex, stateCommand, stateIndex, stateOptions, type StateOption } from "../mqtt/multi-state";
import { readValue } from "../mqtt/payload";
import { ACCENT, dimmed } from "../render/svg";
import { renderArmedKey } from "../render/armed-key";
import { renderKeyHint } from "../render/switch-key";
import { Armed } from "./armed";
import { livingPosition } from "../transition/living";
import { transitions } from "../transition/shared";
import { atPosition } from "../transition/transition";
import { coverNow, coverPositions, covers } from "./ha-toggle";
import { TopicKey, type KeyInstance, type TopicKeySettings } from "./topic-key";

export type MultiStateKeySettings = TopicKeySettings & {
    stateTopic?: string;
    commandTopic?: string;
    field?: string;
    template?: string;
    /** [{ value, label?, icon?, color? }] */
    states?: JsonObject[];
    retain?: boolean;
    qos?: "0" | "1" | "2";
    label?: string;
    /** The state's name in its colour instead of white. */
    colorCaption?: boolean;
};

const CONFIRM_MS = 3000;
/** A cover that was asked to move and hasn't started by then doesn't. */
const START_MS = 10_000;

/** Where a cover key sent its cover: HA only says "opening", not that it goes to 50 %. */
type Target = { index: number; at: number; moved: boolean; done: boolean };

@action({ UUID: "de.boriskemper.ha-controller.multi-state" })
export class MultiStateKey extends TopicKey<MultiStateKeySettings> {
    private readonly optimistic = new OptimisticStore<{ index: number }>();
    private readonly revertTimers = new Map<string, ReturnType<typeof setTimeout>>();
    /** Keys without a state topic step by what they sent last. */
    private readonly sent = new Map<string, number>();

    private readonly targets = new Map<string, Target>();
    /** A garage door or gate asks before it opens, as on the Switch key. */
    private readonly armed = new Armed((id) => this.redraw(id));
    private readonly movingSince = new Map<string, number>();
    /** The state before the movement: shown until it has arrived. */
    private readonly settled = new Map<string, number>();
    /** Its text when that was none of the states ("37 %"). */
    private readonly settledText = new Map<string, string | undefined>();
    private readonly ticker = new FrameTicker(100);
    private readonly browse = new Browse();
    /** The frame of the state looked at pulses, and fills while the key is held. */
    private readonly browseTicker = new FrameTicker(50);

    protected override readonly haCapable = true;

    constructor() {
        super("multi-state");
        coverPositions.onChange((id) => {
            for (const inst of this.instances.values()) if (this.isCover(inst) && inst.settings.entityId === id) this.render(inst);
        });
    }

    protected override topicsOf(s: MultiStateKeySettings): (string | undefined)[] {
        return [s.stateTopic];
    }

    private reported(inst: KeyInstance<MultiStateKeySettings>): number {
        const s = inst.settings;
        if (this.isCover(inst)) return this.coverReported(inst);
        if (this.source(inst) === "ha") return stateIndex(stateOptions(s.states), this.entity(inst)?.state);
        if (!s.stateTopic?.trim()) return this.sent.get(inst.id) ?? -1;
        return stateIndex(stateOptions(s.states), this.payload(s.stateTopic), s.field);
    }

    private redraw(id: string): void {
        const inst = this.instances.get(id);
        if (inst) this.render(inst);
    }

    private isCover(inst: KeyInstance<MultiStateKeySettings>): boolean {
        return this.source(inst) === "ha" && domainOf(inst.settings.entityId ?? "") === "cover";
    }

    /** The cover, without the commands some integrations report as its position. */
    private cover(inst: KeyInstance<MultiStateKeySettings>): HassEntity | undefined {
        const e = this.entity(inst);
        return e && coverPositions.real(e);
    }

    /** On its way: HA says so, or it was just asked to go. */
    private moving(inst: KeyInstance<MultiStateKeySettings>): boolean {
        if (!this.isCover(inst) || this.isOffline(inst)) return false;
        return onTheWay(inst.settings.entityId!) || this.current(inst) !== this.coverReported(inst);
    }

    /** The state the cover is in; while it moves, the one this key sent it to, else the end it moves towards. */
    private coverReported(inst: KeyInstance<MultiStateKeySettings>): number {
        const e = this.cover(inst);
        const target = this.targets.get(inst.id);
        if (e && onTheWay(e.entity_id)) {
            if (target && !target.done && (target.moved || Date.now() - target.at < START_MS)) {
                target.moved = true;
                return target.index;
            }
            // Someone else moves it
            this.targets.delete(inst.id);
        } else if (target?.moved) target.done = true;
        return coverIndex(stateOptions(inst.settings.states).map((o) => o.value), e);
    }

    protected override render(inst: KeyInstance<MultiStateKeySettings>): void {
        super.render(inst);
        const changing = () => this.moving(inst) || (this.isCover(inst) && coverNow(inst.settings.entityId!)?.changing === true);
        if (!this.moving(inst)) this.movingSince.delete(inst.id);
        if (!changing()) return;
        if (this.moving(inst) && !this.movingSince.has(inst.id)) this.movingSince.set(inst.id, Date.now());
        // Frames until it stands still; the last one draws the icon in full again
        this.ticker.run(inst.id, () => {
            const more = changing();
            if (!this.moving(inst)) this.movingSince.delete(inst.id);
            super.render(inst);
            return more;
        });
    }

    private current(inst: KeyInstance<MultiStateKeySettings>): number {
        return this.optimistic.apply(inst.id, { index: this.reported(inst) }).index;
    }

    /** The state to show: while a cover moves still the old one. */
    private shown(inst: KeyInstance<MultiStateKeySettings>): number {
        const index = this.current(inst);
        if (this.moving(inst)) return this.settled.get(inst.id) ?? index;
        this.settled.set(inst.id, index);
        this.settledText.set(inst.id, this.isCover(inst) ? coverText(this.cover(inst)) : undefined);
        return index;
    }

    protected override stateShown(inst: KeyInstance<MultiStateKeySettings>): string | undefined {
        const index = this.shown(inst);
        return this.armed.has(inst.id) || this.browse.at(inst.id) !== undefined || (index < 0 && !this.isCover(inst)) ? undefined : String(index);
    }

    /** Whether short presses only look: from three states on, or when the present one is none of the two. */
    private browses(inst: KeyInstance<MultiStateKeySettings>): boolean {
        const s = inst.settings;
        const count = stateOptions(s.states).length;
        // Without a topic to read, the present state is only known after the first press
        const readable = this.source(inst) === "ha" || !!s.stateTopic?.trim();
        return count > 2 || (count === 2 && readable && this.current(inst) < 0);
    }

    /** A press now stops the cover. */
    private stops(inst: KeyInstance<MultiStateKeySettings>): boolean {
        return this.isCover(inst) && this.moving(inst) && stoppable(this.entity(inst));
    }

    protected override ownHold(inst: KeyInstance<MultiStateKeySettings>): "hold" | "now" | undefined {
        if (this.browse.at(inst.id) !== undefined) return "hold";
        if (stateOptions(inst.settings.states).length > 2 && this.stops(inst)) return "now";
        return this.browses(inst) ? "hold" : undefined;
    }

    protected override pressed(inst: KeyInstance<MultiStateKeySettings>, down: boolean): void {
        if (down) this.browse.down(inst.id);
        else this.browse.up(inst.id);
    }

    protected override held(inst: KeyInstance<MultiStateKeySettings>): void {
        const index = this.browse.at(inst.id);
        if (index === undefined || !stateOptions(inst.settings.states)[index]) return;
        this.browse.end(inst.id);
        // Looked for and held: a garage door needs no further question
        this.choose(inst, index);
    }

    /** Shows a state to choose until it is selected or nothing is pressed for a while. */
    private look(inst: KeyInstance<MultiStateKeySettings>, index: number): void {
        this.browse.show(inst.id, index);
        this.render(inst);
        this.browseTicker.run(inst.id, () => {
            const looking = this.browse.at(inst.id) !== undefined;
            super.render(inst);
            return looking;
        });
    }

    protected override press(inst: KeyInstance<MultiStateKeySettings>, inMulti: boolean): void {
        const s = inst.settings;
        const options = stateOptions(s.states);
        const cover = this.isCover(inst);
        const looking = this.browse.at(inst.id);
        if (!inMulti && looking !== undefined) return this.look(inst, nextIndex(looking, options.length));
        if (this.stops(inst)) return this.stop(inst);
        const current = this.current(inst);
        // Stopped on the way: on from the state it was sent to
        const stopped = cover && current < 0 ? this.targets.get(inst.id)?.index : undefined;
        const next = nextIndex(stopped !== undefined && stopped < options.length ? stopped : current, options.length);
        if (!inMulti && this.browses(inst)) return this.look(inst, next);
        if (cover && next >= 0) {
            const opens = opensUp(s.entityId!, this.entity(inst), !["closed", "0"].includes(options[next].value));
            if (opens && !inMulti && !this.armed.confirm(inst.id)) return this.render(inst);
            this.armed.forget(inst.id);
        }
        this.choose(inst, next);
    }

    /** Switch to one of the states. */
    private choose(inst: KeyInstance<MultiStateKeySettings>, next: number): void {
        const s = inst.settings;
        const options = stateOptions(s.states);
        const cover = this.isCover(inst);
        const fromHa = this.source(inst) === "ha";
        if (fromHa) {
            const call = next >= 0 && s.entityId ? (cover ? coverCall(options[next].value) : haSelectService(s.entityId, options[next].value)) : undefined;
            if (!call) return this.feedback(inst, "alert");
            streamDeck.logger.info(`[ha] ${call.domain}.${call.service} ${s.entityId} ${options[next].value}`);
            if (cover) {
                this.targets.set(inst.id, { index: next, at: Date.now(), moved: false, done: false });
                const { value } = options[next];
                coverPositions.aim(s.entityId!, value === "open" ? 100 : value === "closed" ? 0 : coverPosition(value));
            }
            void ha.call(call.domain, call.service, s.entityId!, call.data).then((ok) => {
                if (ok) return;
                if (cover) coverPositions.aim(s.entityId!, undefined);
                this.optimistic.clear(inst.id);
                this.render(inst);
                this.feedback(inst, "alert");
            });
        } else {
            const cmd = next >= 0 ? stateCommand(s, options[next]) : undefined;
            if (!cmd) return this.feedback(inst, "alert");
            broker.publish(cmd.topic, cmd.payload, { retain: s.retain, qos: Number(s.qos ?? 0) as 0 | 1 | 2 });
            streamDeck.logger.info(`[multi-state] ${cmd.topic} ← ${cmd.payload}`);
        }
        if (!fromHa && !s.stateTopic?.trim()) this.sent.set(inst.id, next);
        else {
            this.optimistic.set(inst.id, { index: next }, CONFIRM_MS);
            clearTimeout(this.revertTimers.get(inst.id));
            this.revertTimers.set(
                inst.id,
                setTimeout(() => this.render(inst), CONFIRM_MS + 50),
            );
        }
        this.render(inst);
    }

    private stop(inst: KeyInstance<MultiStateKeySettings>): void {
        const entityId = inst.settings.entityId!;
        streamDeck.logger.info(`[ha] cover.stop_cover ${entityId}`);
        this.optimistic.clear(inst.id);
        coverPositions.aim(entityId, undefined);
        void ha.call("cover", "stop_cover", entityId).then((ok) => (ok ? undefined : this.feedback(inst, "alert")));
        this.render(inst);
    }

    protected override disappeared(inst: KeyInstance<MultiStateKeySettings>): void {
        this.ticker.stop(inst.id);
        this.browseTicker.stop(inst.id);
        this.browse.end(inst.id);
        this.movingSince.delete(inst.id);
        this.settled.delete(inst.id);
        this.settledText.delete(inst.id);
        this.targets.delete(inst.id);
        this.armed.forget(inst.id);
        clearTimeout(this.revertTimers.get(inst.id));
        this.revertTimers.delete(inst.id);
        this.optimistic.clear(inst.id);
        this.sent.delete(inst.id);
    }

    private nameOf(inst: KeyInstance<MultiStateKeySettings>, o: StateOption): string {
        const e = this.source(inst) === "ha" ? this.entity(inst) : undefined;
        return o.label?.trim() || (e ? ha.stateText(e, o.value) : o.value);
    }

    /** Home Assistant's icons for the cover closed and open. */
    private ends(inst: KeyInstance<MultiStateKeySettings>): string[] {
        return (["closed", "open"] as const).map((end) => haIconPath(this.entity(inst), [], end) ?? "");
    }

    /** One of the states to choose. */
    private browseImage(inst: KeyInstance<MultiStateKeySettings>, options: StateOption[], index: number): string {
        const o = options[index];
        const fromHa = this.source(inst) === "ha";
        const cover = this.isCover(inst);
        const position = !cover ? undefined : o.value === "open" ? 100 : o.value === "closed" ? 0 : coverPosition(o.value);
        const ends = cover ? this.ends(inst) : [];
        const icon = mdiPath(o.icon) ?? mdiPath(options.find((x) => x.icon)?.icon) ?? (cover ? ends[position === 0 ? 0 : 1] : fromHa ? haIconPath(this.entity(inst), [], o.value) : undefined);
        const image = renderBrowseKey({
            index,
            current: this.current(inst),
            count: options.length,
            icon: icon || mdiFan,
            // The colour from outside is that of the state it is in
            color: pickedColor(o.color) ?? (index === this.current(inst) ? this.outside(inst, String(index), false) : undefined) ?? ACCENT,
            text: this.nameOf(inst, o),
            pulse: pulseAt(Date.now()),
            held: this.browse.held(inst.id),
        });
        return position !== undefined && icon && ends.includes(icon) ? atPosition(image, ends[0], ends[1], position / 100) : image;
    }

    protected override image(inst: KeyInstance<MultiStateKeySettings>): string {
        const s = inst.settings;
        const t = (k: string) => streamDeck.i18n.t(k);
        const hint = this.sourceHint(inst, mdiFan);
        if (hint) return hint;
        const fromHa = this.source(inst) === "ha";
        const options = stateOptions(s.states);
        if (!fromHa && !s.stateTopic?.trim() && !s.commandTopic?.trim()) return renderKeyHint(t("key.choose_topic"), mdiFormatListNumbered);
        if (!options.length) return renderKeyHint(t("key.add_states"), mdiFormatListNumbered);
        const looking = this.browse.at(inst.id);
        if (looking !== undefined && options[looking] && !this.isOffline(inst)) return this.browseImage(inst, options, looking);
        const index = this.shown(inst);
        const o = index >= 0 ? options[index] : undefined;
        const since = this.movingSince.get(inst.id);
        // A cover between two states, standing or where it left from: known, but none of the dots, so no question mark
        const between = !o && this.isCover(inst) ? this.settledText.get(inst.id) : undefined;
        // Home Assistant's icon while a cover moves is an arrow; the key keeps that of the state it shows
        const coverEnd = this.isCover(inst) && (o || between) ? (o?.value === "closed" || o?.value === "0" ? "closed" : "open") : undefined;
        // From between the states there is no colour to keep: that of the state it goes to
        const target = between && this.moving(inst) ? coverPositions.ride(s.entityId!).target : undefined;
        const goal = target === undefined ? undefined : options.find((x) => (x.value === "open" ? 100 : x.value === "closed" ? 0 : coverPosition(x.value)) === target);
        const outside = this.outside(inst, String(index), since === undefined && this.current(inst) === this.reported(inst));
        const color = pickedColor(o?.color) ?? (goal ? pickedColor(goal.color) : undefined) ?? outside ?? (between && !goal ? "#c8c8cc" : ACCENT);
        const icon = mdiPath(o?.icon) ?? mdiPath(options.find((x) => x.icon)?.icon) ?? (fromHa ? haIconPath(this.entity(inst), [], coverEnd) : undefined) ?? mdiFan;
        if (this.armed.has(inst.id)) return renderArmedKey(icon, color, t("key.press_again"));
        // On its way a cover shows how far it is: as a number, and the icon moves along if it can (it pulses otherwise)
        const now = this.isCover(inst) && !this.isOffline(inst) ? coverNow(s.entityId ?? "") : undefined;
        const percent = now?.moving ? `${Math.round(now.position)} %` : undefined;
        const ends = this.ends(inst);
        const living = now !== undefined && transitions.enabled && ends.includes(icon) && livingPosition(ends[0], ends[1]) !== undefined;
        const image = renderMultiStateKey({
            index: between || percent ? options.length : index,
            count: options.length,
            icon,
            color: since === undefined || (living && now.moving) ? color : dimmed(color, pulseAt(Date.now() - since)),
            text: percent ?? (o ? this.nameOf(inst, o) : between || s.label?.trim() || readable(fromHa ? (this.entity(inst) && ha.stateText(this.entity(inst)!)) : readValue(this.payload(s.stateTopic), s.field)) || (fromHa ? haName(this.entity(inst)) : undefined)),
            offline: this.isOffline(inst),
            colorCaption: s.colorCaption === true,
        });
        return living ? atPosition(image, ends[0], ends[1], now.position / 100) : image;
    }
}

/** Moving, or just stopped and not yet certain where. */
function onTheWay(entityId: string): boolean {
    return covers.moving(entityId) || coverPositions.arriving(entityId);
}

/** An unknown reported value, short enough for the key. */
function readable(value: string | undefined): string | undefined {
    const p = value?.trim();
    return p && p.length <= 24 && !p.startsWith("{") ? p : undefined;
}
