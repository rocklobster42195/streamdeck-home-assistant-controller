// "Ask first" beyond the Switch key, against an invented Home Assistant: a Value key whose press
// switches a lock, and a Slider dial on a garage door. Touches no real system.
//   node tools/sd-sim/asks.mjs [outDir]
import path from "node:path";
import { fakeHa } from "./fake-ha.mjs";
import { startSim } from "./sim.mjs";

process.env.DECKBUS_NAMESPACE ??= "sim-asks";
const out = path.resolve(process.argv[2] ?? "sim-out", "asks");
const results = [];
const check = (name, ok, detail = "") => {
    results.push(ok);
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const cover = (name, device_class) => ({ s: "closed", a: { friendly_name: name, device_class, supported_features: 15, current_position: 0 } });
const ha = await fakeHa({
    "sensor.t": { s: "21", a: { friendly_name: "Hall" } },
    "lock.door": { s: "locked", a: { friendly_name: "Door" } },
    "cover.garage": cover("Garage", "garage"),
    "cover.garage2": cover("Garage 2", "garage"),
    "cover.blind": cover("Blind", "shutter"),
});
const sim = await startSim({ language: "en", globalSettings: { haUrl: ha.url, haToken: "good-token" } });
try {
    const value = sim.add("value", { source: "ha", entityId: "sensor.t", pressAction: "toggle", pressEntityId: "lock.door" });
    const dial = (entityId, column, look) => sim.add("slider", { source: "ha", entityId, look }, { column, controller: "Encoder" });
    const garage = dial("cover.garage", 0);
    const bar = dial("cover.garage2", 1, "bar");
    const blind = dial("cover.blind", 2);
    await sim.sleep(1200);

    sim.press(value);
    sim.dialPress(garage);
    sim.rotate(bar, 4);
    sim.rotate(blind, 4);
    await sim.sleep(400);
    check("Value key: the first press only asks", ha.count("lock.unlock lock.door") === 0);
    check("Slider: the first push only asks", ha.count("cover.open_cover cover.garage") === 0);
    check("Slider: turning a closed garage door up only asks", ha.count("cover.set_cover_position cover.garage2") === 0);
    check("a blind moves at once", ha.count("cover.set_cover_position cover.blind") === 1);
    await sim.snapshot(out, "1-asks");
    sim.press(value);
    sim.dialPress(garage);
    sim.dialPress(bar);
    await sim.sleep(400);
    check("Value key: the second press unlocks", ha.count("lock.unlock lock.door") === 1);
    check("Slider: the second push opens", ha.count("cover.open_cover cover.garage") === 1);
    check("Slider: a push sends the position turned to", ha.count("cover.set_cover_position cover.garage2") === 1 && ha.count("cover.open_cover cover.garage2") === 0);
    ha.set("lock.door", "unlocked");
    ha.set("cover.garage", "open", { current_position: 100 });
    await sim.sleep(3500);
    sim.press(value);
    sim.rotate(garage, -4);
    await sim.sleep(400);
    check("locking and closing act at once", ha.count("lock.lock lock.door") === 1 && ha.count("cover.set_cover_position cover.garage") === 1);
    // garage2 never answered: closed again, so it asks again, and forgets after 3 s
    sim.rotate(bar, 4);
    await sim.sleep(3400);
    check("without a push nothing is sent", ha.count("cover.set_cover_position cover.garage2") === 1);
    await sim.snapshot(out, "2-after");
} catch (e) {
    check(String(e), false);
} finally {
    await sim.stop();
    ha.close();
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
