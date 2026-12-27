// The colour a key or dial gets from outside, for a colour setting left on "automatic". Home
// Assistant has no standard attribute for it; `icon_color` is the common one (custom-ui, several
// cards), some integrations write `color`, and a lamp has the colour it shines in. An MQTT device
// can send the same in its JSON. Under Advanced another attribute, entity, topic or field can be
// chosen. Picked colours and colour ranges always win over all of this.
import { liftDark, parseColor } from "@rocklobster42195/streamdeck-kit";
import type { HassEntity } from "home-assistant-js-websocket";
import { ha } from "./ha/connection";
import { lightColor } from "./ha/light";
import { STATE_ATTRIBUTE } from "./ha/lines";
import { broker } from "./mqtt/connection";
import { parseJson, readValue } from "./mqtt/payload";

export type ColorSourceSettings = {
    /** HA: another entity that gives the colour (empty: the key's own); also for keys on MQTT. */
    colorEntityId?: string;
    /** HA: the attribute with the colour, or the state; empty: found automatically. */
    colorAttribute?: string;
    /** MQTT: another topic that gives the colour (empty: the key's state topic). */
    colorTopic?: string;
    /** MQTT: the JSON field with the colour; empty: found automatically. */
    colorField?: string;
};

/** The colour picked in the settings; undefined while it is left on automatic. */
export function pickedColor(setting: string | undefined): string | undefined {
    const c = setting?.trim();
    return c && c !== "auto" ? c : undefined;
}

/** The colour an entity brings by itself: `icon_color`, else `color`, else the light a lamp gives. */
export function entityColor(e: HassEntity | undefined): string | undefined {
    if (!e) return undefined;
    return parseColor(e.attributes.icon_color) ?? parseColor(e.attributes.color) ?? lightColor(e);
}

/** The same in a device's JSON. A lamp that is off still sends the colour it had: that one doesn't count. */
export function payloadColor(payload: string | undefined): string | undefined {
    const json = payload === undefined ? undefined : parseJson(payload);
    if (json === null || typeof json !== "object") return undefined;
    const o = json as Record<string, unknown>;
    return parseColor(o.icon_color) ?? (String(o.state).toLowerCase() === "off" ? undefined : parseColor(o.color));
}

/** An entity chosen as the source of the colour: an attribute, its state, or whatever it has (a text helper's state). */
function chosenEntityColor(e: HassEntity | undefined, attribute: string | undefined, own: boolean): string | undefined {
    if (!e) return undefined;
    if (attribute === STATE_ATTRIBUTE) return parseColor(e.state);
    if (attribute) return parseColor(e.attributes[attribute]);
    return entityColor(e) ?? (own ? undefined : parseColor(e.state));
}

export type OwnSource = { entityId?: string; stateTopic?: string };

/** The colour from Home Assistant or MQTT, bright enough for a black key; undefined when there is none. */
export function outsideColor(
    s: ColorSourceSettings,
    own: OwnSource,
    read = { entity: (id: string): HassEntity | undefined => ha.entities[id], payload: (topic: string): string | undefined => broker.value(topic)?.payload },
): string | undefined {
    const found = own.entityId !== undefined ? fromEntity() : (fromTopic() ?? (s.colorEntityId?.trim() ? fromEntity() : undefined));
    return found && liftDark(found);

    function fromEntity(): string | undefined {
        const other = s.colorEntityId?.trim();
        return chosenEntityColor(read.entity(other || own.entityId || ""), s.colorAttribute?.trim(), !other);
    }

    function fromTopic(): string | undefined {
        const other = s.colorTopic?.trim();
        const topic = other || own.stateTopic?.trim();
        const payload = topic ? read.payload(topic) : undefined;
        const field = s.colorField?.trim();
        if (field) return parseColor(readValue(payload, field));
        return payloadColor(payload) ?? (other ? parseColor(payload) : undefined);
    }
}
