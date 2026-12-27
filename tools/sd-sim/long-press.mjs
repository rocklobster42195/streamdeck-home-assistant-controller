// The long press against an invented Home Assistant and an in-process broker: short and long are told
// apart, keys without a second action act at once, and a lock asks. Touches no real system.
//   node tools/sd-sim/long-press.mjs [outDir]
import { createServer } from "node:net";
import path from "node:path";
import { Aedes } from "aedes";
import { fakeHa } from "./fake-ha.mjs";
import { startSim } from "./sim.mjs";

process.env.DECKBUS_NAMESPACE ??= "sim-long";
const out = path.resolve(process.argv[2] ?? "sim-out", "long");
const results = [];
const check = (name, ok, detail = "") => {
    results.push(ok);
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const aedes = await Aedes.createBroker();
const server = createServer(aedes.handle);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const sent = [];
aedes.on("publish", (p, client) => client && sent.push(`${p.topic} ${p.payload}`));

const ha = await fakeHa({
    "light.desk": { s: "off", a: { friendly_name: "Desk" } },
    "light.room": { s: "on", a: { friendly_name: "Room" } },
    "scene.night": { s: "x", a: { friendly_name: "Night" } },
    "lock.door": { s: "locked", a: { friendly_name: "Door" } },
    "select.mode": { s: "eco", a: { friendly_name: "Mode", options: ["eco", "warm"] } },
    "sensor.t": { s: "21", a: { friendly_name: "Temp" } },
}, ({ domain, service, id }) => domain === "light" && ha.set(id, service === "turn_on" ? "on" : "off"));
const sim = await startSim({ language: "en", globalSettings: { haUrl: ha.url, haToken: "good-token", brokerUrl: `127.0.0.1:${server.address().port}` } });
try {
    const long = (entity) => ({ longAction: "run", longEntityId: entity });
    const states = [{ value: "eco" }, { value: "warm" }];
    const desk = sim.add("switch", { source: "ha", entityId: "light.desk", ...long("light.room") }, { column: 0 });
    const plain = sim.add("switch", { source: "ha", entityId: "light.desk" }, { column: 1 });
    const value = sim.add("value", { source: "ha", entityId: "sensor.t", ...long("scene.night") }, { column: 2 });
    const mode = sim.add("multi-state", { source: "ha", entityId: "select.mode", states, ...long("lock.door") }, { column: 3 });
    const mqtt = sim.add("publish", { source: "mqtt", topic: "t/short", payload: "1", longAction: "run", longTopic: "t/long", longPayload: "2" }, { column: 0, row: 1 });
    const empty = sim.add("publish", { source: "ha", entityId: "scene.night", longAction: "run" }, { column: 1, row: 1 });
    await sim.sleep(1200);

    await sim.hold(desk, 100);
    await sim.sleep(600);
    check("a short press does the key's own action, once", ha.count("light.turn_on light.desk") === 1 && ha.calls.length === 1);
    const holding = sim.hold(desk, 900);
    await sim.sleep(700);
    check("the long one runs while still held", ha.count("light.turn_off light.room") === 1);
    await holding;
    await sim.sleep(200);
    check("and letting go does nothing more", ha.calls.length === 2);
    const plainHold = sim.hold(plain, 900);
    await sim.sleep(200);
    check("without a second action the key acts at once", ha.count("light.turn_off light.desk") === 1);
    await plainHold;
    await sim.hold(value, 700);
    await sim.sleep(200);
    check("a scene is run", ha.count("scene.turn_on scene.night") === 1);

    await sim.hold(mode, 700);
    await sim.sleep(200);
    check("a lock asks before it opens", ha.count("lock.unlock lock.door") === 0);
    await sim.snapshot(out, "1-asks");
    sim.press(mode);
    await sim.sleep(300);
    check("a short second press unlocks, and does nothing else", ha.count("lock.unlock lock.door") === 1 && ha.count("select.select_option select.mode") === 0);
    await sim.sleep(1500);
    sim.press(mode);
    await sim.sleep(300);
    check("then the key does its own action again", ha.count("select.select_option select.mode") === 1);

    sim.press(mqtt);
    await sim.hold(mqtt, 700);
    await sim.sleep(300);
    check("MQTT: short and long send their own message", sent.join(",") === "t/short 1,t/long 2", sent.join(","));
    await sim.hold(empty, 700);
    await sim.sleep(200);
    check("nothing chosen for the long press: nothing runs", ha.count("scene.turn_on scene.night") === 1);

    // The background of all keys: they follow at once, also while an icon moves; a coloured key stays
    const svg = (id) => Buffer.from(String(sim.state.slots.get(id).image).split(",")[1], "base64").toString();
    const ground = (id) => svg(id).includes('<rect width="144" height="144" fill="#101010"/>');
    const all = [desk, plain, value, mode, mqtt, empty];
    await sim.sleep(1500);
    check("keys are black by default", all.every(ground) && !all.some((k) => svg(k).includes("key-shadow")), all.map(ground).join());
    sim.setGlobalSettings({ ...sim.state.globalSettings, keyBackground: "transparent" });
    await sim.sleep(300);
    check("transparent: no key has a ground, all have the shadow", !all.some(ground) && all.every((k) => svg(k).includes("key-shadow")), all.map(ground).join());
    await sim.snapshot(out, "3-transparent");
    ha.set("light.desk", ha.count("light.turn_off light.desk") ? "on" : "off");
    const moving = [];
    for (let i = 0; i < 10; i++) {
        await sim.sleep(40);
        moving.push(!ground(plain) && svg(plain).includes("key-shadow"));
    }
    check("also while its icon moves and a check mark plays", moving.every(Boolean), moving.join());
    await sim.hold(mode, 700);
    await sim.sleep(300);
    check('"press again" keeps its colour', svg(mode).includes('height="144" fill="#F7A600"') && !svg(mode).includes("key-shadow"));
    await sim.snapshot(out, "4-transparent-asks");
    await sim.sleep(4000);
    sim.setGlobalSettings({ ...sim.state.globalSettings, keyBackground: "black" });
    await sim.sleep(300);
    check("and black again", all.every(ground), all.map(ground).join());
} catch (e) {
    check(String(e), false);
} finally {
    await sim.stop();
    ha.close();
    aedes.close();
    server.close();
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
