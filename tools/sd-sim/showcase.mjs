// The README's pictures and clips: the real plugin against an invented Home Assistant and an
// in-process MQTT broker. Touches no real system.
//   npm run showcase [-- clip …]     → docs/screenshots/*.gif, *.png  (all of them, or the ones named)
import { createServer } from "node:net";
import { Aedes } from "aedes";
import { fakeHa } from "./fake-ha.mjs";
import { record, row, still } from "./clips.mjs";
import { startSim } from "./sim.mjs";

process.env.DECKBUS_NAMESPACE ??= "showcase";
const OUT = "docs/screenshots";
const only = process.argv.slice(2);
const wanted = (name) => !only.length || only.includes(name);

const aedes = await Aedes.createBroker();
const server = createServer(aedes.handle);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
let nightTopic;
aedes.on("publish", (p, client) => {
    if (client && p.topic.endsWith("-night/config") && p.payload.length) nightTopic = JSON.parse(String(p.payload)).command_topic;
});
const publish = (topic, payload) => new Promise((r) => aedes.publish({ topic, payload, retain: false, qos: 0, cmd: "publish", dup: false }, r));

// The invented home
const lamp = (name, rgb, s = "on", a = {}) => ({ s, a: { friendly_name: name, supported_color_modes: ["color_temp", "hs"], color_mode: "hs", min_color_temp_kelvin: 2000, max_color_temp_kelvin: 6500, brightness: 200, rgb_color: rgb, hs_color: [30, 80], ...a } });
const cover = (name, position, device_class = "shutter") => ({ s: position ? "open" : "closed", a: { friendly_name: name, device_class, supported_features: 15, current_position: position } });
const home = {
    "light.living": lamp("Living Room", [255, 150, 60]),
    "light.reading": lamp("Reading", [255, 170, 90], "off"),
    "light.dining": lamp("Dining", [255, 140, 50]),
    "light.terrace": lamp("Terrace", [255, 190, 110]),
    "lock.door": { s: "unlocked", a: { friendly_name: "Front Door" } },
    "sensor.window": { s: "closed", a: { friendly_name: "Kitchen", icon: "mdi:window-closed-variant", icon_color: "#3ddc84" } },
    "sensor.climate": { s: "21.4", a: { friendly_name: "Living Room", unit_of_measurement: "°C", icon: "mdi:thermometer", humidity: "48 %" } },
    "sensor.co2": { s: "780", a: { friendly_name: "CO2", unit_of_measurement: "ppm", icon: "mdi:molecule-co2" } },
    "sensor.power": { s: "1235", a: { friendly_name: "Kitchen", unit_of_measurement: "W" } },
    "cover.blind": cover("Blind", 20),
    "climate.bath": { s: "heat", a: { friendly_name: "Bathroom", temperature: 21, current_temperature: 19.4, min_temp: 15, max_temp: 26, target_temp_step: 0.5, hvac_modes: ["off", "heat", "auto"] } },
    "scene.movie": { s: "", a: { friendly_name: "Movie", icon: "mdi:movie-open" } },
    "script.leave": { s: "off", a: { friendly_name: "Leaving", icon: "mdi:exit-run", icon_color: "#6cc4ff" } },
    "input_select.heating": { s: "Eco", a: { friendly_name: "Heating", options: ["Off", "Eco", "Comfort", "Boost"] } },
};
const set = (id, s, a = {}) => {
    home[id] = { s, a: { ...home[id].a, ...a } };
    ha.set(id, s, home[id].a);
};
const goal = {};
const motor = setInterval(() => {
    for (const [id, to] of Object.entries(goal)) {
        const from = home[id].a.current_position;
        const at = from + Math.sign(to - from) * Math.min(3, Math.abs(to - from));
        if (at === to) delete goal[id];
        set(id, at === to ? (at ? "open" : "closed") : to > from ? "opening" : "closing", { current_position: at });
    }
}, 100);
const ha = await fakeHa(home, ({ domain, service, id, data }) => {
    if (domain === "light") {
        const a = {};
        if (data.brightness_pct !== undefined) a.brightness = Math.round(data.brightness_pct * 2.55);
        if (data.color_temp_kelvin) Object.assign(a, { color_mode: "color_temp", color_temp_kelvin: data.color_temp_kelvin, rgb_color: undefined });
        if (data.hs_color) Object.assign(a, { color_mode: "hs", hs_color: data.hs_color, rgb_color: rgb(...data.hs_color) });
        set(id, service === "turn_off" ? "off" : "on", a);
    } else if (domain === "cover") goal[id] = service === "open_cover" ? 100 : service === "close_cover" ? 0 : data.position;
    else if (domain === "lock") {
        set(id, service === "lock" ? "locking" : "unlocking");
        setTimeout(() => set(id, service === "lock" ? "locked" : "unlocked"), 900);
    } else if (domain === "climate" && data.temperature) set(id, "heat", { temperature: data.temperature });
    else if (service === "select_option") set(id, data.option);
}, { temperature: "°C" });
function rgb(h, s) {
    const f = (n) => {
        const k = (n + h / 60) % 6;
        return Math.round(255 * (1 - (s / 100) * Math.max(0, Math.min(k, 4 - k, 1))));
    };
    return [f(5), f(3), f(1)];
}

const sim = await startSim({ language: "en", globalSettings: { haUrl: ha.url, haToken: "good-token", brokerUrl: `127.0.0.1:${server.address().port}`, clientId: "hac-showcase", haDevice: true } });
const { sleep } = sim;
const save = [];
const key = (action, settings, column = 0, r = 0) => sim.add(action, { source: "ha", ...settings }, { column, row: r });
const dial = (settings, column = 0) => sim.add("slider", { source: "ha", panoramaMember: false, ...settings }, { column, controller: "Encoder" });
/** Set up a scene, give it time to draw, record it, clear the deck. */
async function clip(name, build, options) {
    if (!wanted(name)) return;
    const { places, size, play, pictures } = build();
    await sleep(options?.settle ?? 1500);
    if (pictures) for (const [file, ...contexts] of pictures) await still(sim, ...row(...contexts), `${OUT}/${file}.png`);
    if (play) {
        const write = await record(sim, places, size, play, options);
        save.push(() => write(`${OUT}/${name}.gif`, options));
    }
    for (const ctx of [...sim.state.slots.keys()]) sim.remove(ctx);
    await sleep(300);
}
const of = (...contexts) => {
    const [places, size] = row(...contexts);
    return { places, size };
};
const HEATING = [
    { value: "Off", icon: "mdiPower", color: "#a5a5a5" },
    { value: "Eco", icon: "mdiLeaf", color: "#3ddc84" },
    { value: "Comfort", icon: "mdiSofa", color: "#F7A600" },
    { value: "Boost", icon: "mdiFire", color: "#ff4d4d" },
];
const CO2 = { entityId: "sensor.co2", look: "open", min: "400", max: "1600", color: "#3ddc84", thresholds: [{ from: 1000, color: "#f5c542" }, { from: 1400, color: "#ff4d4d" }] };
const CLIMATE = { entityId: "sensor.climate", color: "#6cc4ff", thresholds: [{ from: 18, color: "#3ddc84" }, { from: 23, color: "#f5c542" }, { from: 25, color: "#ff4d4d" }] };
const LOCK = { entityId: "lock.door", iconOn: "mdiLock", iconOff: "mdiLockOpenVariant", colorOn: "#3ddc84", colorOff: "#ff4d4d" };

try {
    await clip(
        "deck",
        () => {
            const keys = [
                key("switch", { entityId: "light.living" }, 0),
                key("switch", LOCK, 1),
                key("value", { entityId: "sensor.window" }, 2),
                key("value", { ...CLIMATE, look: "gauge", min: "10", max: "30" }, 3),
                key("switch", { entityId: "cover.blind", colorOn: "#6cc4ff" }, 0, 1),
                key("value", CO2, 1, 1),
                key("message", { label: "News" }, 2, 1),
                key("publish", { entityId: "scene.movie" }, 3, 1),
            ];
            const dials = [
                dial({ entityId: "light.living", panoramaMember: true, panorama: { effect: "particles" } }, 0),
                dial({ entityId: "climate.bath", color: "#6cc4ff", panoramaMember: true }, 1),
                dial({ entityId: "cover.blind", look: "ring", color: "#6cc4ff", panoramaMember: true }, 2),
                dial({ entityId: "light.terrace", look: "bar" }, 3),
            ];
            const places = [...keys.map((ctx, i) => ({ ctx, left: 40 + (i % 4) * 200, top: 16 + Math.floor(i / 4) * 164 })), ...dials.map((ctx, i) => ({ ctx, left: 12 + i * 200, top: 344 }))];
            const play = async () => {
                await sleep(700);
                sim.press(keys[1]);
                await sleep(700);
                sim.rotate(dials[2], 8);
                await sleep(900);
                set("light.living", "on", { rgb_color: [60, 130, 255] });
                await sleep(900);
                set("sensor.window", "open", { icon: "mdi:window-open-variant", icon_color: "#ff4d4d" });
                for (let i = 0; i < 3; i++) {
                    await sleep(220);
                    sim.rotate(dials[1], 1);
                }
                await sleep(500);
                ha.emit("ha_c_message", { message: "The washing machine is done", icon: "mdi:washing-machine", color: "#E14190" });
                await sleep(1100);
                for (let i = 0; i < 4; i++) {
                    sim.rotate(dials[0], -2);
                    await sleep(160);
                }
                await sleep(500);
                sim.press(keys[7]);
                await sleep(2200);
            };
            return { places, size: [824, 460], play };
        },
        { fps: 10, colours: 96, settle: 5000 },
    );

    set("light.living", "on", { rgb_color: [255, 150, 60] });
    set("sensor.window", "closed", { icon: "mdi:window-closed-variant", icon_color: "#3ddc84" });
    await clip("colours", () => {
        const l = key("switch", { entityId: "light.living" }, 0);
        const w = key("value", { entityId: "sensor.window" }, 1);
        return {
            ...of(l, w),
            play: async () => {
                await sleep(900);
                set("light.living", "on", { rgb_color: [60, 130, 255] });
                await sleep(1000);
                set("sensor.window", "open", { icon: "mdi:window-open-variant", icon_color: "#ff4d4d" });
                await sleep(900);
                set("light.living", "on", { rgb_color: [225, 65, 160] });
                await sleep(1200);
                set("sensor.window", "closed", { icon: "mdi:window-closed-variant", icon_color: "#3ddc84" });
                set("light.living", "on", { rgb_color: [255, 150, 60] });
                await sleep(900);
            },
        };
    });

    set("cover.blind", "open", { current_position: 20 });
    await clip("blind", () => {
        const k = key("switch", { entityId: "cover.blind", colorOn: "#6cc4ff" }, 0);
        const d = dial({ entityId: "cover.blind", color: "#6cc4ff" }, 0);
        return {
            ...of(k, d),
            play: async () => {
                await sleep(600);
                sim.rotate(d, 8);
                await sleep(4200);
                sim.rotate(d, -8);
                await sleep(4000);
            },
        };
    }, { settle: 3000 });

    set("light.dining", "on", { color_mode: "color_temp", color_temp_kelvin: 2700, rgb_color: [255, 167, 87] });
    await clip("lamp-dial", () => {
        const d = dial({ entityId: "light.dining" }, 0);
        const turn = async (n, by) => {
            for (let i = 0; i < n; i++) {
                sim.rotate(d, by);
                await sleep(110);
            }
        };
        return {
            ...of(d),
            play: async () => {
                await sleep(500);
                await turn(5, -1);
                await sleep(500);
                await sim.dialHold(d, 650);
                await sleep(600);
                await turn(8, 1);
                await sleep(500);
                sim.dialPress(d);
                await sleep(600);
                await turn(12, 2);
                await sleep(600);
                sim.touch(d);
                await sleep(1300);
            },
        };
    });

    await clip("choose", () => {
        const k = key("multi-state", { entityId: "input_select.heating", states: HEATING }, 0);
        return {
            ...of(k),
            play: async () => {
                await sleep(900);
                sim.press(k);
                await sleep(900);
                sim.press(k);
                await sleep(900);
                await sim.hold(k, 700);
                await sleep(1500);
            },
        };
    });

    ha.emit("ha_c_message", { message: "" });
    await clip("message", () => {
        const k = key("message", { label: "News" }, 0);
        return {
            ...of(k),
            play: async () => {
                await sleep(700);
                ha.emit("ha_c_message", { message: "The washing machine is done", icon: "mdi:washing-machine", color: "#F7A600" });
                await sleep(3700);
                ha.emit("ha_c_message", { title: "Garage", message: "Open for 10 minutes", icon: "mdi:garage-open", color: "#ff4d4d" });
                await sleep(3700);
                sim.press(k);
                await sleep(1000);
                sim.press(k);
                await sleep(900);
            },
        };
    });

    await clip("night", () => {
        const a = key("switch", { entityId: "light.living" }, 0);
        const b = key("value", { ...CLIMATE, look: "gauge", min: "10", max: "30" }, 1);
        const c = key("publish", { entityId: "scene.movie" }, 2);
        return {
            ...of(a, b, c),
            play: async () => {
                await sleep(1200);
                await publish(nightTopic, "ON");
                await sleep(1800);
                await publish(nightTopic, "OFF");
                await sleep(600);
            },
        };
    });

    await clip("stills", () => {
        set("lock.door", "unlocked");
        set("light.reading", "off");
        set("light.dining", "on", { color_mode: "hs", rgb_color: [255, 190, 110], brightness: 200 });
        const s = [key("switch", { entityId: "light.living" }, 0), key("switch", { entityId: "light.reading" }, 1), key("switch", LOCK, 2), key("switch", { entityId: "light.dining", valueEntityId: "sensor.power" }, 3)];
        const v = [key("value", CLIMATE, 0, 1), key("value", { ...CLIMATE, look: "gauge", min: "10", max: "30" }, 1, 1), key("value", CO2, 2, 1), key("value", { ...CLIMATE, secondAttribute: "humidity" }, 3, 1)];
        const d = ["open", "half", "ring", "pie"].map((look, i) => dial({ entityId: "climate.bath", color: "#6cc4ff", look }, i));
        d.push(dial({ entityId: "light.dining", look: "bar" }, 4));
        return { pictures: [["switch", ...s], ["value", ...v], ["slider-looks", ...d]] };
    });
    await clip("stills", () => ({ pictures: [["trigger", key("publish", { entityId: "scene.movie" }, 0), key("publish", { entityId: "script.leave" }, 1)]] }));
} finally {
    await sim.stop();
    clearInterval(motor);
    ha.close();
    aedes.close();
    server.close();
}
for (const write of save) await write();
process.exit(0);
