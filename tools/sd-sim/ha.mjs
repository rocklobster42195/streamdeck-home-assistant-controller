// The plugin against an invented Home Assistant (WebSocket) and an in-process broker with a login:
// the token and the broker's password are encrypted at the first start and still work after a
// restart, a lock and a garage door ask before they open, a blind doesn't, and a thermostat uses
// HA's unit. Does not touch a real Home Assistant, nor the deckbus of a running Stream Deck.
//   node tools/sd-sim/ha.mjs [outDir]
import { createServer } from "node:net";
import { createRequire } from "node:module";
import path from "node:path";
import { Aedes } from "aedes";
import { startSim } from "./sim.mjs";

process.env.DECKBUS_NAMESPACE ??= "sim-ha";
const { WebSocketServer } = createRequire(import.meta.url)("ws");
const out = path.resolve(process.argv[2] ?? "sim-out", "ha");
const results = [];
const check = (name, ok, detail = "") => {
    results.push(ok);
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

const aedes = await Aedes.createBroker({ authenticate: (_c, user, password, done) => done(null, user === "hac" && password?.toString() === "secret") });
const server = createServer(aedes.handle);
await new Promise((r) => server.listen(0, "127.0.0.1", r));

const entities = {
    "lock.back": { s: "unlocked", a: { friendly_name: "Kellertür" } },
    "lock.door": { s: "locked", a: { friendly_name: "Haustür" } },
    "cover.garage": { s: "closed", a: { friendly_name: "Garage", device_class: "garage", supported_features: 3 } },
    "cover.blind": { s: "closed", a: { friendly_name: "Rollladen", device_class: "shutter", supported_features: 15, current_position: 0 } },
    "climate.bath": { s: "heat", a: { friendly_name: "Bath", temperature: 70, current_temperature: 68, min_temp: 45, max_temp: 95, hvac_modes: ["heat", "off"] } },
};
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
            if (msg.type === "subscribe_entities") ws.events = msg.id;
            if (msg.type === "subscribe_entities") send({ id: msg.id, type: "event", event: { a: Object.fromEntries(Object.entries(entities).map(([id, e]) => [id, { ...e, c: "x", lc: 1, lu: 1 }])) } });
        }
    });
});

const plainSettings = { haUrl: `http://127.0.0.1:${wss.address().port}`, haToken: "good-token", brokerUrl: `127.0.0.1:${server.address().port}`, brokerUser: "hac", brokerPassword: "secret" };
let sim = await startSim({ language: "en", globalSettings: plainSettings });
const add = () => ({
    lock: sim.add("switch", { source: "ha", entityId: "lock.door" }, { column: 0 }),
    garage: sim.add("switch", { source: "ha", entityId: "cover.garage" }, { column: 1 }),
    blind: sim.add("switch", { source: "ha", entityId: "cover.blind" }, { column: 2 }),
    never: sim.add("switch", { source: "ha", entityId: "lock.door", askFirst: "never" }, { column: 3 }),
    back: sim.add("switch", { source: "ha", entityId: "lock.back", colorOn: "#3ddc84", colorOff: "#e30018" }, { column: 0, row: 1 }),
    bath: sim.add("slider", { source: "ha", entityId: "climate.bath" }, { column: 0, controller: "Encoder" }),
});
const count = (c) => calls.filter((x) => x === c).length;
try {
    let k = add();
    await sim.sleep(1500);
    sim.press(k.lock);
    await sim.sleep(300);
    check("a lock asks before it unlocks", count("lock.unlock lock.door") === 0);
    await sim.snapshot(out, "1-armed");
    sim.press(k.lock);
    await sim.sleep(300);
    check("the second press unlocks", count("lock.unlock lock.door") === 1);
    sim.press(k.garage);
    await sim.sleep(300);
    check("a garage door asks before it opens", count("cover.open_cover cover.garage") === 0);
    sim.press(k.blind);
    await sim.sleep(300);
    check("a blind opens at once", count("cover.open_cover cover.blind") === 1);
    sim.press(k.never);
    await sim.sleep(300);
    check('with "never" a lock opens at once', count("lock.unlock lock.door") === 2);
    const strip = decodeURIComponent(sim.state.slots.get(k.bath).feedback["full-canvas"] ?? "");
    const text = strip.includes("base64,") ? Buffer.from(strip.split("base64,")[1], "base64").toString() : strip;
    check("the thermostat shows HA's unit", text.includes("°F") && !text.includes("°C"));

    // The door locks slowly: the icon pulses until it is locked, without a question mark
    const frames = new Set();
    const image = () => sim.state.slots.get(k.back).image;
    const setState = (s) => wss.clients.forEach((c) => c.events && c.send(JSON.stringify({ id: c.events, type: "event", event: { c: { "lock.back": { "+": { s } } } } })));
    sim.press(k.back);
    await sim.sleep(200);
    setState("locking");
    for (let i = 0; i < 40; i++) {
        await sim.sleep(100);
        frames.add(image());
    }
    check("the icon pulses while the lock moves", frames.size > 5, `${frames.size} pictures`);
    setState("locked");
    await sim.sleep(300);
    const still = image();
    await sim.sleep(600);
    check("and stands still once it is locked", image() === still && !frames.has(undefined));

    if (process.platform === "win32") {
        const g = () => sim.state.globalSettings;
        await sim.waitFor(() => g().haTokenProtected && g().brokerPasswordProtected, 20_000, "encrypted secrets");
        check("token and password are stored encrypted only", !g().haToken && !g().brokerPassword && !JSON.stringify(g()).includes("good-token"));
        const saved = g();
        await sim.stop();
        calls.length = 0;
        // Restart with what was stored
        sim = await startSim({ language: "en", globalSettings: saved });
        k = add();
        sim.piOpen(k.blind);
        sim.piSend(k.blind, { event: "pi-ready" });
        const last = (event) => sim.state.piMessages.filter((m) => m?.event === event).at(-1);
        await sim.waitFor(() => last("ha-status")?.status.state === "online" && last("status")?.status.state === "online", 20_000, "both online again");
        check("both connect again with the encrypted secrets", true);
        // A wrong token from the settings panel, then the right one
        sim.piSend(k.blind, { event: "secret", name: "haToken", value: "wrong" });
        await sim.waitFor(() => last("ha-status")?.status.state === "denied", 10_000, "denied");
        sim.piSend(k.blind, { event: "secret", name: "haToken", value: "good-token" });
        await sim.waitFor(() => last("ha-status")?.status.state === "online", 10_000, "online");
        await sim.waitFor(() => g().haTokenProtected !== saved.haTokenProtected && last("secrets")?.secrets.haToken.encrypted, 20_000, "saved");
        check("a new token from the panel works and is stored encrypted", !JSON.stringify(g()).includes("good-token"));
        // Settings from another PC
        await sim.stop();
        sim = await startSim({ language: "en", globalSettings: { ...saved, haTokenProtected: "dpapi1:AAAA" } });
        k = add();
        sim.piOpen(k.blind);
        sim.piSend(k.blind, { event: "pi-ready" });
        await sim.waitFor(() => last("ha-status")?.status.state === "denied" && last("status")?.status.state === "online", 20_000, "denied, broker online");
        check("a token from another PC asks for a new one; the broker still connects", true);
    }
} catch (e) {
    check(String(e), false);
} finally {
    await sim.stop();
    wss.close();
    for (const c of wss.clients) c.terminate();
    aedes.close();
    server.close();
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
