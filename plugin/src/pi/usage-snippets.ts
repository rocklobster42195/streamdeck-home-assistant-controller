// Examples for Home Assistant to copy, as an automation (YAML) or a script for the JS Automations
// add-on: react to an Event key, send a message, react to an acknowledged message. With an entity
// (the deck is a device in HA) they use it, otherwise the events on HA's bus.
export type Lang = "yaml" | "jsa";

/** A double-quoted string, valid in YAML and in JavaScript. */
const q = (s: string) => JSON.stringify(s);

/**
 * An event entity changes its state with every event. It also does when the PC comes back
 * ("unavailable" → the last event's time), which must not count as a press.
 */
function entityYaml(entity: string, eventType?: string): string {
    const trigger = `triggers:
  - trigger: state
    entity_id: ${entity}
    not_from: unavailable
    not_to: unavailable`;
    return eventType
        ? `${trigger}
conditions:
  - condition: state
    entity_id: ${entity}
    attribute: event_type
    state: ${eventType}`
        : trigger;
}

const entityJsa = (entity: string, eventType: string, body: string) => `ha.on(${q(entity)}, "ne", (e) => {
  if (e.old_state === "unavailable" || e.attributes.event_type !== ${q(eventType)}) return;
  ${body}
});`;

/** React to a press on an Event key. */
export function pressSnippet(lang: Lang, name: string, entity?: string): string {
    const log = `ha.log(${q(`${name}: press`)});`;
    if (entity) return lang === "yaml" ? entityYaml(entity, "press") : entityJsa(entity, "press", log);
    if (lang === "yaml") return `triggers:
  - trigger: event
    event_type: ha_c_key_pressed
    event_data:
      key: ${q(name)}
      type: press`;
    return `ha.onEvent("ha_c_key_pressed", ({ data }) => {
  if (data.key !== ${q(name)} || data.type !== "press") return;
  ${log}
});`;
}

/** Send a message to the deck. */
export function messageSnippet(lang: Lang, text: string, entity?: string): string {
    if (entity) return lang === "yaml" ? `actions:
  - action: notify.send_message
    target:
      entity_id: ${entity}
    data:
      message: ${q(text)}` : `ha.call("notify.send_message", {
  entity_id: ${q(entity)},
  message: ${q(text)},
});`;
    return lang === "yaml" ? `actions:
  - event: ha_c_message
    event_data:
      message: ${q(text)}
      icon: mdi:washing-machine
      color: "#F7A600"` : `ha.fireEvent("ha_c_message", {
  message: ${q(text)},
  icon: "mdi:washing-machine",
  color: "#F7A600",
});`;
}

/** React to a message acknowledged on the deck. */
export function acknowledgedSnippet(lang: Lang, entity?: string): string {
    if (entity) return lang === "yaml" ? entityYaml(entity, "acknowledged") : entityJsa(entity, "acknowledged", "ha.log(e.attributes.message);");
    return lang === "yaml" ? `triggers:
  - trigger: event
    event_type: ha_c_message_acknowledged` : `ha.onEvent("ha_c_message_acknowledged", ({ data }) => {
  ha.log(data.message);
});`;
}
