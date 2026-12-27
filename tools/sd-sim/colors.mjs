// Colours from outside, against an invented Home Assistant and broker: icon_color, a lamp's colour,
// a text helper as the source, an MQTT lamp; picked colours and ranges win. Touches no real system.
//   node tools/sd-sim/colors.mjs [outDir]
import { createServer } from "node:net";
import path from "node:path";
import { Aedes } from "aedes";
import { fakeHa } from "./fake-ha.mjs";
import { startSim } from "./sim.mjs";

process.env.DECKBUS_NAMESPACE ??= "sim-colors";
const out = path.resolve(process.argv[2] ?? "sim-out", "colors");
const results = [];
const check = (name, ok, detail = "") => {
    results.push(ok);
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const aedes = await Aedes.createBroker();
const server = createServer(aedes.handle);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const publish = (topic, payload) => new Promise((r) => aedes.publish({ cmd: "publish", topic, payload: Buffer.from(payload), qos: 0, retain: true, dup: false }, () => r()));
await publish("z2m/lamp", '{"state":"ON","color":{"x":0.7,"y":0.298}}');

const ha = await fakeHa({
    "sensor.window": { s: "closed", a: { friendly_name: "Window", icon: "mdi:window-closed-variant", icon_color: "#59a028" } },
    "light.desk": { s: "on", a: { friendly_name: "Desk", rgb_color: [0, 128, 255], brightness: 200, supported_color_modes: ["hs"], color_mode: "hs" } },
    "lock.door": { s: "unlocked", a: { friendly_name: "Door", icon_color: "#e14190" } },
    "script.leave": { s: "off", a: { friendly_name: "Leave" } },
    "input_text.color": { s: "red", a: { friendly_name: "Colour" } },
    "input_select.mode": { s: "Home", a: { friendly_name: "Mode", options: ["Home", "Away"], icon_color: "#00c8c8" } },
});
const sim = await startSim({ language: "en", globalSettings: { haUrl: ha.url, haToken: "good-token", brokerUrl: `127.0.0.1:${server.address().port}`, animateIcons: false } });
const svg = (ctx) => {
    const slot = sim.state.slots.get(ctx);
    const uri = slot.controller === "Encoder" ? slot.feedback["full-canvas"] : slot.image;
    return (uri?.includes("base64,") ? Buffer.from(uri.split("base64,")[1], "base64").toString("utf8") : decodeURIComponent(uri ?? "")).toUpperCase();
};
const has = (ctx, color) => svg(ctx).includes(color);
try {
    const key = (action, settings, column, row = 0) => sim.add(action, settings, { column, row });
    const window = key("value", { source: "ha", entityId: "sensor.window" }, 0);
    const picked = key("switch", { source: "ha", entityId: "light.desk", colorOn: "#3DDC84" }, 1);
    const lamp = key("switch", { source: "ha", entityId: "light.desk", colorOn: "auto" }, 2);
    const door = key("switch", { source: "ha", entityId: "lock.door" }, 3);
    const leave = key("publish", { source: "ha", entityId: "script.leave", colorEntityId: "input_text.color" }, 0, 1);
    const mode = key("multi-state", { source: "ha", entityId: "input_select.mode", states: [{ value: "Home", color: "auto" }, { value: "Away", color: "#FF4D4D" }] }, 1, 1);
    const mqtt = key("switch", { source: "mqtt", stateTopic: "z2m/lamp", field: "state", onValue: "ON", offValue: "OFF", commandTopic: "z2m/lamp/set" }, 2, 1);
    const ranged = key("value", { source: "ha", entityId: "input_text.color", colorEntityId: "sensor.window", thresholds: [{ from: 5, color: "#F5C542" }] }, 3, 1);
    const dial = sim.add("slider", { source: "ha", entityId: "light.desk" }, { column: 0, controller: "Encoder" });
    const fixed = sim.add("slider", { source: "ha", entityId: "light.desk", fixedRingColor: true }, { column: 1, controller: "Encoder" });
    await sim.sleep(1500);
    await sim.snapshot(out, "1-start");
    check("Value: the icon takes icon_color, the value stays white", has(window, "#59A028") && has(window, "#FFFFFF"));
    check("Switch: a picked colour wins", has(picked, "#3DDC84") && !has(picked, "#0080FF"));
    check("Switch: a lamp shows its colour", has(lamp, "#0080FF"));
    check("Switch: off shows icon_color without orange", has(door, "#E14190") && !has(door, "#F7A600"));
    check("Trigger: the colour of another entity", has(leave, "#FF0000"));
    check("Multi-state: icon_color for a state on automatic", has(mode, "#00C8C8"));
    const red = /#FF00[0-9A-F]{2}/.test(svg(mqtt));
    check("MQTT: a lamp's x/y colour", red);
    check("Value: colour ranges win", !has(ranged, "#59A028"));
    check("Slider: the lamp's colour", has(dial, "#0080FF"));
    check("Slider: a fixed ring colour stays", has(fixed, "#F7A600") && !has(fixed, "#0080FF"));

    // Pressed, not yet confirmed: grey at once, not a bulb that is off in the lamp's colour
    sim.press(lamp);
    await sim.sleep(250);
    check("a lamp just switched off is grey before Home Assistant confirms", !has(lamp, "#0080FF"));
    ha.set("light.desk", "off", { rgb_color: null });
    ha.set("input_text.color", "#00FF00");
    ha.set("sensor.window", "open", { icon_color: "#000080" });
    ha.set("input_select.mode", "Away");
    await publish("z2m/lamp", '{"state":"OFF","color":{"x":0.7,"y":0.298}}');
    await sim.sleep(700);
    check("the text helper changes the trigger's colour", has(leave, "#00FF00"));
    check("a very dark colour is made brighter", !has(window, "#000080") && /#0000[EF]/.test(svg(window)));
    check("the other state has its own colour", has(mode, "#FF4D4D") && !has(mode, "#00C8C8"));
    check("an MQTT lamp that is off is grey", !/#FF00[0-9A-F]{2}/.test(svg(mqtt)));
    await sim.snapshot(out, "2-changed");
    sim.press(lamp);
    await sim.sleep(250);
    check("switched on again, it has its colour before Home Assistant confirms", has(lamp, "#0080FF"));
} catch (e) {
    check(`scenario ran: ${e.stack}`, false);
} finally {
    await sim.stop();
    ha.close();
    aedes.close();
    server.close();
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
