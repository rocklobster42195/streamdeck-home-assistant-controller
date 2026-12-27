// The Slider dial's bar look against an invented Home Assistant: the right layout for the bar, for the
// settings mode and for an alert, and back. Touches no real system.
//   node tools/sd-sim/bar.mjs
import { fakeHa } from "./fake-ha.mjs";
import { startSim } from "./sim.mjs";

process.env.DECKBUS_NAMESPACE ??= "sim-bar";
const results = [];
const check = (name, ok, detail = "") => {
    results.push(ok);
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const ha = await fakeHa({
    "light.desk": { s: "on", a: { friendly_name: "Desk", brightness: 128, supported_color_modes: ["color_temp"], color_mode: "color_temp", color_temp_kelvin: 3000, min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500 } },
    "climate.bath": { s: "heat", a: { friendly_name: "Bath", temperature: 70, current_temperature: 68, min_temp: 45, max_temp: 95, hvac_modes: ["heat", "off"] } },
    "cover.blind": { s: "open", a: { friendly_name: "Blind", supported_features: 15, current_position: 40 } },
    "cover.gate": { s: "closed", a: { friendly_name: "Gate", supported_features: 3 } },
}, ({ service, id, data }) => id === "light.desk" && ha.set(id, service === "turn_off" ? "off" : "on", data.brightness_pct ? { brightness: Math.round(data.brightness_pct * 2.55) } : {}));
const sim = await startSim({ language: "en", globalSettings: { haUrl: ha.url, haToken: "good-token" } });
try {
    const add = (entityId, look, column) => sim.add("slider", { source: "ha", entityId, look }, { column, controller: "Encoder" });
    const desk = add("light.desk", "bar", 0);
    const bath = add("climate.bath", "bar", 1);
    const gate = add("cover.gate", "bar", 2);
    const ring = add("light.desk", "ring", 3);
    const slot = (c) => sim.state.slots.get(c);
    const f = (c) => slot(c).feedback;
    await sim.sleep(1200);
    check("the bar uses Stream Deck's layout", slot(desk).layout === "$B1" && f(desk).title === "Desk" && f(desk).value.value === "50%" && f(desk).indicator.value === 50, `${f(desk).title}, ${f(desk).value.value}`);
    check("a dial with a ring never switches its layout", slot(ring).layout === undefined && !!f(ring)["full-canvas"]);
    check("a thermostat shows both temperatures", f(bath).value.value === "68.0 → 70.0 °F", `${f(bath).title}: ${f(bath).value.value}`);
    sim.rotate(desk, 1);
    await sim.sleep(100);
    check("turning moves the bar at once", f(desk).indicator.value === 55);
    await sim.sleep(500);
    sim.dialPress(desk);
    await sim.sleep(300);
    check("off empties it", f(desk).value.value === "Off" && f(desk).indicator.value === 0);
    sim.dialPress(desk);
    await sim.sleep(300);
    sim.rotate(gate, 1);
    await sim.sleep(100);
    check("an alert gets the canvas", slot(gate).layout === "layouts/canvas.json");
    await sim.sleep(3000);
    check("and the bar comes back", slot(gate).layout === "$B1");
    sim.setSettings(desk, { ...slot(desk).settings, look: "open" });
    await sim.sleep(200);
    check("another look brings the canvas back", slot(desk).layout === "layouts/canvas.json");
    sim.setSettings(desk, { ...slot(desk).settings, look: "bar" });
    await sim.sleep(200);
    check("and the bar again", slot(desk).layout === "$B1");
    // Dimmed by somebody else, the bar glides there; with animations off it jumps
    const bars = async (brightness) => {
        const seen = new Set();
        ha.set("light.desk", "on", { brightness });
        for (let i = 0; i < 50; i++) {
            await sim.sleep(10);
            seen.add(f(desk).indicator.value);
        }
        return [...seen];
    };
    await bars(51);
    const glide = await bars(204);
    check("a value from outside glides in, the number is right at once", glide.length >= 4 && glide.at(-1) === 80 && f(desk).value.value === "80%", glide.join(","));
    sim.setGlobalSettings({ ...sim.state.globalSettings, animateIcons: false });
    await sim.sleep(300);
    const jump = await bars(51);
    check("without animations it jumps", jump.length <= 2 && jump.at(-1) === 20, jump.join(","));
    sim.setSettings(gate, { ...slot(gate).settings, entityId: "cover.blind" });
    await sim.sleep(300);
    sim.rotate(gate, 6);
    ha.set("cover.blind", "opening", { current_position: 45 });
    await sim.sleep(1700);
    check("a blind on its way shows both positions, the bar where it is", f(gate).value.value === "45 → 70%" && f(gate).indicator.value === 45, f(gate).value.value);
} catch (e) {
    check(String(e), false);
} finally {
    await sim.stop();
    ha.close();
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
