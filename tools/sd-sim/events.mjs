// The Event and Message actions against an invented Home Assistant and an in-process broker: what a
// key and a dial report, the entities over MQTT discovery, and messages on the key. Touches no real system.
//   node tools/sd-sim/events.mjs [outDir]
import { createServer } from "node:net";
import path from "node:path";
import { Aedes } from "aedes";
import { fakeHa } from "./fake-ha.mjs";
import { startSim } from "./sim.mjs";

process.env.DECKBUS_NAMESPACE ??= "sim-events";
const out = path.resolve(process.argv[2] ?? "sim-out", "events");
const results = [];
const check = (name, ok, detail = "") => {
    results.push(!!ok);
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail && !ok ? `  (${detail})` : ""}`);
};
const aedes = await Aedes.createBroker();
const server = createServer(aedes.handle);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const sent = [];
aedes.on("publish", (p, client) => client && sent.push({ topic: p.topic, payload: String(p.payload), retain: p.retain }));
const publish = (topic, payload, retain = false) => new Promise((r) => aedes.publish({ topic, payload, retain, qos: 0, cmd: "publish", dup: false }, r));
const NODE = "hac-0000sim1";
// Left over from a key that no longer exists
await publish(`homeassistant/event/${NODE}/deadbeef_gone/config`, "{}", true);

const ha = await fakeHa({ "light.desk": { s: "off", a: {} } });
const plain = await fakeHa({ "light.desk": { s: "off", a: {} } }, () => {}, { admin: false });
const globalSettings = { haUrl: ha.url, haToken: "good-token", brokerUrl: `127.0.0.1:${server.address().port}`, clientId: NODE, haDevice: true };
const sim = await startSim({ language: "en", globalSettings });
try {
    const key = sim.add("event", { label: "Desk" }, { column: 0 });
    const fast = sim.add("event", { label: "Fast", double: false }, { column: 1 });
    const nameless = sim.add("event", {}, { column: 2 });
    const dial = sim.add("event", { label: "Knob" }, { column: 0, controller: "Encoder" });
    const msg = sim.add("message", { label: "News" }, { column: 3 });
    const slot = (c) => sim.state.slots.get(c);
    const svg = (c) => Buffer.from(slot(c).image.split(",")[1], "base64").toString();
    const types = (name) => ha.fired.filter(([, d]) => d.key === name).map(([, d]) => d.type);
    await sim.sleep(1500);
    const configs = sent.filter((m) => /^homeassistant\/(event|notify)\//.test(m.topic) && m.payload);
    const desk = JSON.parse(configs.find((m) => m.payload.includes('"Desk"'))?.payload ?? "{}");
    const knob = JSON.parse(configs.find((m) => m.payload.includes('"Knob"'))?.payload ?? "{}");
    const notify = JSON.parse(configs.find((m) => m.topic.includes("/notify/"))?.payload ?? "{}");
    check("discovery: one event entity per named key, one notify entity and one for acknowledging", new Set(configs.map((m) => m.topic)).size === 5, configs.map((m) => m.topic).join(" "));
    check("a dial's entity also knows turning", desk.event_types?.length === 3 && knob.event_types?.length === 5);
    check("a config of no known key is removed", sent.some((m) => m.topic.endsWith("deadbeef_gone/config") && m.payload === "" && m.retain));
    check("the keys are remembered in the global settings", Object.values(sim.state.globalSettings.haDecks ?? {}).some((d) => d.events.desk && d.notifySeen));
    await sim.snapshot(out, "1-idle");

    sim.press(key);
    sim.press(fast);
    sim.press(nameless);
    await sim.sleep(150);
    check("with double presses a single one waits, without it doesn't", types("Desk").length === 0 && types("Fast").join() === "press");
    await sim.sleep(400);
    check("a key without a name reports nothing", ha.fired.length === 2 && slot(nameless).alerts === 1);
    check("then it is reported, over both ways", types("Desk").join() === "press" && sent.some((m) => m.topic === desk.state_topic && m.payload === '{"event_type":"press"}' && !m.retain));
    sim.press(key);
    await sim.sleep(100);
    sim.press(key);
    await sim.sleep(500);
    await sim.hold(key, 700);
    await sim.sleep(400);
    check("double and long press", types("Desk").join() === "press,double_press,long_press", types("Desk").join());
    for (const t of [1, 1, 2, -1]) sim.rotate(dial, t);
    await sim.sleep(400);
    check("turning comes in batches with its ticks", JSON.stringify(ha.fired.filter(([, d]) => d.key === "Knob").map(([, d]) => [d.type, d.ticks])) === '[["rotate_right",4],["rotate_left",1]]', JSON.stringify(ha.fired.slice(-2)));
    await sim.snapshot(out, "2-turned");

    sim.setSettings(key, { label: "Table" });
    await sim.sleep(300);
    const gone = configs.find((m) => m.payload.includes('"Desk"')).topic;
    check("a new name: the old entity goes, the new one comes", sent.some((m) => m.topic === gone && m.payload === "") && sent.some((m) => m.topic === gone.replace("desk", "table") && m.payload));

    ha.emit("ha_c_message", { message: "The washing machine is done", icon: "mdi:washing-machine", color: "#00A0E0" });
    await sim.sleep(150);
    check("a message flashes", svg(msg).includes('fill="#00A0E0"/>') && svg(msg).includes("washing"));
    await sim.snapshot(out, "3-flash");
    await sim.sleep(3200);
    await publish(notify.command_topic, "Someone is at the front door");
    await sim.sleep(3300);
    check("one through the notify entity is on top, with the count", svg(msg).includes("front") && svg(msg).includes(">2</text>"));
    await sim.snapshot(out, "4-two");
    ha.emit("ha_c_message", { message: "Not for you", deck: "Other deck" });
    await sim.sleep(100);
    check("one for another deck stays away", !svg(msg).includes("Not for"));
    sim.press(msg);
    await sim.sleep(100);
    const acked = ha.fired.find(([t]) => t === "ha_c_message_acknowledged")?.[1];
    check("acknowledging is reported over both ways", acked?.message === "Someone is at the front door" && sent.some((m) => m.topic.endsWith("/acknowledged") && m.payload.includes("front door") && !m.retain));
    check("a press acknowledges it, the one before comes back", svg(msg).includes("washing") && !svg(msg).includes(">2</text>"));
    const context = slot(msg);
    sim.remove(msg);
    ha.emit("ha_c_message", { title: "Garage", message: "Open for 10 minutes", tag: "garage" });
    await sim.sleep(100);
    const again = sim.add("message", context.settings, { column: 3 });
    await sim.sleep(3300);
    check("a message that came while another page was shown is there", svg(again).includes("Garage"));
    await sim.snapshot(out, "5-title");
    ha.emit("ha_c_message", { tag: "garage" });
    ha.emit("ha_c_message", { message: "Short", duration: 1 });
    await sim.sleep(200);
    check("an empty message clears its tag", !svg(again).includes("Garage") && svg(again).includes("Short"));
    await sim.sleep(1100);
    check("a message with a duration goes by itself", !svg(again).includes("Short") && svg(again).includes("washing"));
    sim.press(again);
    await sim.sleep(100);
    check("nothing left: the quiet key", svg(again).includes("News"));

    const bar = sim.add("slider", { source: "ha", entityId: "light.desk", look: "bar" }, { column: 1, controller: "Encoder" });
    const own = sim.add("switch", { source: "ha", entityId: "light.desk" }, { column: 0, row: 1 });
    await sim.sleep(300);
    const nightSet = JSON.parse(sent.find((m) => m.topic.endsWith("-night/config"))?.payload ?? "{}").command_topic;
    const dark = (c) => svg(c).includes('fill="#000" opacity="0.7"/></svg>');
    const day = slot(own).image;
    await publish(nightSet, "ON");
    await sim.sleep(200);
    check("night mode darkens keys and dials", dark(own) && dark(key) && Buffer.from(slot(dial).feedback["full-canvas"].split(",")[1], "base64").toString().includes('opacity="0.7"/></svg>') && slot(bar).feedback.title?.color === "#4d4d4d", JSON.stringify(slot(bar).feedback.title));
    await sim.snapshot(out, "6-night");
    sim.press(fast);
    await sim.sleep(1000);
    check("also after a key has drawn again", dark(fast));
    await publish(nightSet, "OFF");
    await sim.sleep(200);
    check("and day brings the same picture back", slot(own).image === day && slot(bar).feedback.title?.color === "#ffffff");
    await publish(nightSet, "ON");
    await sim.sleep(200);

    sim.piOpen(key);
    sim.piSend(key, { event: "deck-ids", requestId: 7, name: "Table" });
    await sim.sleep(200);
    const ids = sim.state.piMessages.find((m) => m.event === "deck-ids-result")?.ids;
    check("the settings know the entities", ids?.event === "event.stream_deck_table" && ids.notify.startsWith("notify.stream_deck"), JSON.stringify(ids));

    sent.length = 0;
    sim.setGlobalSettings({ ...sim.state.globalSettings, haDevice: false, haUrl: plain.url });
    await sim.sleep(1500);
    const topics = [gone.replace("desk", "table"), configs.find((m) => m.topic.includes("/notify/")).topic];
    check("switched off: the entities are removed", topics.every((t) => sent.some((m) => m.topic === t && m.payload === "")));
    check("and night ends with them", !dark(own));
    const alerts = slot(fast).alerts;
    sim.press(fast);
    await sim.sleep(300);
    check("a token without admin rights: the key says so", slot(fast).alerts === alerts + 1);
} catch (e) {
    check(e.stack ?? String(e), false);
} finally {
    await sim.stop();
    ha.close();
    plain.close();
    aedes.close();
    server.close();
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
