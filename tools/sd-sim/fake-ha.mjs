// An invented Home Assistant (WebSocket API) for the simulators: signs in with "good-token", serves
// the given entities, notes every service call and pushes the changes a test makes.
import { createRequire } from "node:module";
const { WebSocketServer } = createRequire(import.meta.url)("ws");

/** `onCall({ domain, service, id, data })` lets a test move its devices. */
export async function fakeHa(entities, onCall = () => {}) {
    const calls = [];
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
                const result = msg.type === "get_config" ? { unit_system: { temperature: "°F" } } : msg.type.endsWith("/list") ? [] : msg.type.startsWith("frontend/") ? { resources: {} } : null;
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
        count: (c) => calls.filter((x) => x === c).length,
        /** Change an entity's state and attributes. */
        set(id, s, a = {}) {
            for (const c of wss.clients) if (c.events) c.send(JSON.stringify({ id: c.events, type: "event", event: { c: { [id]: { "+": { s, a } } } } }));
        },
        close() {
            wss.close();
            for (const c of wss.clients) c.terminate();
        },
    };
}
