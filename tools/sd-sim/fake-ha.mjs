// An invented Home Assistant (WebSocket API) for the simulators: signs in with "good-token", serves
// the given entities, notes every service call and pushes the changes a test makes.
import { createRequire } from "node:module";
const { WebSocketServer } = createRequire(import.meta.url)("ws");

/** Home Assistant's own icons, as far as the simulators need them. */
const moving = { closing: "mdi:arrow-down-box", opening: "mdi:arrow-up-box" };
const ICONS = { cover: { shutter: { default: "mdi:window-shutter-open", state: { closed: "mdi:window-shutter", ...moving } }, garage: { default: "mdi:garage-open", state: { closed: "mdi:garage", ...moving } } } };

/** Its texts for states, in German, as far as the simulators need them. */
const TEXTS = Object.fromEntries(["garage", "gate", "shutter"].flatMap((c) => [["open", "Offen"], ["closed", "Geschlossen"]].map(([s, t]) => [`component.cover.entity_component.${c}.state.${s}`, t])));

/** `onCall({ domain, service, id, data })` lets a test move its devices; `admin: false`: the token may not use events. */
export async function fakeHa(entities, onCall = () => {}, { admin = true, temperature = "°F", starting = false } = {}) {
    // While it starts, it answers already, but knows no icons and texts of what isn't loaded yet
    let running = !starting;
    const calls = [];
    /** Events fired on the bus: [type, data]. */
    const fired = [];
    const wss = new WebSocketServer({ port: 0, path: "/api/websocket" });
    await new Promise((r) => wss.on("listening", r));
    wss.on("connection", (ws) => {
        const send = (m) => ws.send(JSON.stringify(m));
        send({ type: "auth_required", ha_version: "2026.9.4" });
        ws.on("message", (raw) => {
            for (const msg of [JSON.parse(String(raw))].flat()) {
                if (msg.type === "auth") {
                    send(msg.access_token === "good-token" ? { type: "auth_ok", ha_version: "2026.9.4" } : { type: "auth_invalid", message: "no" });
                    continue;
                }
                const isEvent = msg.type === "fire_event" || msg.type === "subscribe_events";
                if (isEvent && !admin) {
                    send({ id: msg.id, type: "result", success: false, error: { code: "unauthorized", message: "Unauthorized" } });
                    continue;
                }
                if (msg.type === "fire_event") fired.push([msg.event_type, msg.event_data]);
                if (msg.type === "subscribe_events") (ws.follows ??= new Map()).set(msg.id, msg.event_type);
                const result = msg.type === "get_config" ? { unit_system: { temperature }, state: running ? "RUNNING" : "STARTING" } : msg.type.endsWith("/list") ? [] : running && msg.type === "frontend/get_translations" && msg.category === "entity_component" && msg.language === "de" ? { resources: TEXTS } : running && msg.type === "frontend/get_icons" && msg.category === "entity_component" ? { resources: ICONS } : msg.type.startsWith("frontend/") ? { resources: {} } : null;
                if (msg.type === "call_service") calls.push(`${msg.domain}.${msg.service} ${msg.target?.entity_id}`);
                send({ id: msg.id, type: "result", success: true, result });
                if (msg.type === "call_service") onCall({ domain: msg.domain, service: msg.service, id: msg.target?.entity_id, data: msg.service_data ?? {} });
                if (msg.type !== "subscribe_entities") continue;
                ws.events = msg.id;
                send({ id: msg.id, type: "event", event: { a: Object.fromEntries(Object.entries(entities).map(([id, e]) => [id, { ...e, c: "x", lc: 1, lu: 1 }])) } });
            }
        });
    });
    return {
        url: `http://127.0.0.1:${wss.address().port}`,
        calls,
        fired,
        /** An event on the bus, e.g. from an automation. */
        emit(type, data) {
            for (const c of wss.clients) for (const [id, t] of c.follows ?? []) if (t === type) c.send(JSON.stringify({ id, type: "event", event: { event_type: type, data } }));
        },
        count: (c) => calls.filter((x) => x === c).length,
        /** Change an entity's state and attributes. */
        set(id, s, a = {}) {
            for (const c of wss.clients) if (c.events) c.send(JSON.stringify({ id: c.events, type: "event", event: { c: { [id]: { "+": { s, a } } } } }));
        },
        /** Restart: the connections drop, and it answers again before it has started; see started(). */
        restart() {
            running = false;
            for (const c of wss.clients) c.terminate();
        },
        started() {
            running = true;
        },
        close() {
            wss.close();
            for (const c of wss.clients) c.terminate();
        },
    };
}
