// Home Assistant restarts (an invented one): it takes connections before its integrations are
// loaded, and knows their texts and icons only later. Keys keep the ones they had, and a plugin that
// starts in that moment gets them once Home Assistant has started. Touches no real Home Assistant.
//   node tools/sd-sim/restart.mjs [outDir]
import path from "node:path";
import { fakeHa } from "./fake-ha.mjs";
import { startSim } from "./sim.mjs";
import * as mdi from "@mdi/js";

process.env.DECKBUS_NAMESPACE ??= "sim-restart";
const out = path.resolve(process.argv[2] ?? "sim-out", "restart");
const results = [];
const check = (name, ok, detail = "") => {
    results.push(ok);
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const entities = { "cover.garage": { s: "open", a: { friendly_name: "Garage", device_class: "garage", supported_features: 3 } } };
const states = [{ value: "open", color: "#F7A600" }, { value: "closed" }, { value: "other" }];
const text = (sim, id) => decodeURIComponent(sim.state.slots.get(id).image ?? "").replace(/^data:image\/svg\+xml[^,]*;base64,(.*)$/s, (_, b) => Buffer.from(b, "base64").toString());
const words = (svg) => [...svg.matchAll(/>([^<>]+)<\/text>/g)].map((m) => m[1]).join(" | ");

/** The icon on the key by its name; a living one is drawn in parts and is told by its marks. */
const icon = (s, id) => {
    const svg = text(s, id);
    return Object.keys(mdi).find((n) => svg.includes(`d="${mdi[n]}"`)) ?? `parts: ${[...svg.matchAll(/ d="([^"]{1,40})/g)].map((m) => m[1]).join(" ; ")}`;
};

let ha = await fakeHa(entities);
let sim = await startSim({ language: "de", globalSettings: { haUrl: ha.url, haToken: "good-token" } });
const add = () => sim.add("multi-state", { source: "ha", entityId: "cover.garage", states }, { column: 0 });
try {
    let key = add();
    await sim.sleep(1500);
    check("the state in Home Assistant's words", text(sim, key).includes("Offen"), `${words(text(sim, key))}, ${icon(sim, key)}`);
    const first = icon(sim, key);
    ha.restart();
    await sim.sleep(4000);
    check("connected again while Home Assistant still starts: the words and the icon stay", text(sim, key).includes("Offen") && icon(sim, key) === first, `${words(text(sim, key))}, ${icon(sim, key)}`);
    ha.started();
    await sim.sleep(4000);
    check("and after it has started", text(sim, key).includes("Offen") && icon(sim, key) === first, `${words(text(sim, key))}, ${icon(sim, key)}`);
    await sim.snapshot(out, "1-after-restart");
    await sim.stop();
    ha.close();

    ha = await fakeHa(entities, undefined, { starting: true });
    sim = await startSim({ language: "de", globalSettings: { haUrl: ha.url, haToken: "good-token" } });
    key = add();
    await sim.sleep(1500);
    console.log(`      plugin started first: ${words(text(sim, key))}, ${icon(sim, key)}`);
    ha.started();
    await sim.sleep(4500);
    check("a plugin that connected during the start gets the words and icons afterwards", text(sim, key).includes("Offen") && icon(sim, key) === "mdiGarageOpen", `${words(text(sim, key))}, ${icon(sim, key)}`);
} catch (e) {
    check(String(e?.stack ?? e), false);
} finally {
    await sim.stop();
    ha.close();
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
