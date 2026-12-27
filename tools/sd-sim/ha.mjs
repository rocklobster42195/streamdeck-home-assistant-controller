// The plugin against an invented Home Assistant (WebSocket) and an in-process broker with a login:
// the token and the broker's password are encrypted at the first start and still work after a
// restart, a lock and a garage door ask before they open, a blind doesn't, and a thermostat uses
// HA's unit. Does not touch a real Home Assistant, nor the deckbus of a running Stream Deck.
//   node tools/sd-sim/ha.mjs [outDir]
import { createServer } from "node:net";
import path from "node:path";
import { Aedes } from "aedes";
import { fakeHa } from "./fake-ha.mjs";
import { startSim } from "./sim.mjs";

process.env.DECKBUS_NAMESPACE ??= "sim-ha";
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
const fake = await fakeHa(entities);
const { calls, count } = fake;

const plainSettings = { haUrl: fake.url, haToken: "good-token", brokerUrl: `127.0.0.1:${server.address().port}`, brokerUser: "hac", brokerPassword: "secret" };
let sim = await startSim({ language: "en", globalSettings: plainSettings });
const add = () => ({
    lock: sim.add("switch", { source: "ha", entityId: "lock.door" }, { column: 0 }),
    garage: sim.add("switch", { source: "ha", entityId: "cover.garage" }, { column: 1 }),
    blind: sim.add("switch", { source: "ha", entityId: "cover.blind" }, { column: 2 }),
    never: sim.add("switch", { source: "ha", entityId: "lock.door", askFirst: "never" }, { column: 3 }),
    back: sim.add("switch", { source: "ha", entityId: "lock.back", colorOn: "#3ddc84", colorOff: "#e30018" }, { column: 0, row: 1 }),
    bath: sim.add("slider", { source: "ha", entityId: "climate.bath" }, { column: 0, controller: "Encoder" }),
});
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
    const setState = (s) => fake.set("lock.back", s);
    sim.press(k.back);
    await sim.sleep(200);
    setState("locking");
    for (let i = 0; i < 40; i++) {
        await sim.sleep(100);
        frames.add(image());
    }
    check("the icon pulses while the lock moves", frames.size > 5, `${frames.size} pictures`);
    const svg = () => Buffer.from(image().split(",")[1], "base64").toString().toLowerCase();
    check("and the key still shows the old state", svg().includes("#e30018") && !svg().includes("#3ddc84"));
    setState("locked");
    const way = new Set();
    for (let i = 0; i < 35; i++) {
        await sim.sleep(20);
        way.add(image());
    }
    check("then the icon moves to the new one", way.size > 6 && svg().includes("#3ddc84"), `${way.size} pictures`);
    const still = image();
    await sim.sleep(600);
    check("and stands still once it is locked", image() === still && !frames.has(undefined));
    const pictures = async (act) => {
        const from = sim.state.log.length;
        act();
        await sim.sleep(700);
        return sim.state.log.slice(from).filter((m) => m.event === "setImage" && m.context === k.back).length;
    };
    sim.remove(k.back);
    const shownAgain = await pictures(() => sim.add("switch", { source: "ha", entityId: "lock.back", colorOn: "#3ddc84", colorOff: "#e30018" }, { column: 0, row: 1 }));
    check("nothing moves when the page comes back", shownAgain === 1, `${shownAgain} pictures`);
    sim.setGlobalSettings({ ...sim.state.globalSettings, animateIcons: false });
    const off = await pictures(() => setState("unlocked"));
    check("nor when the animation is switched off", off === 1, `${off} pictures`);
    sim.setGlobalSettings({ ...sim.state.globalSettings, animateIcons: true });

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
    fake.close();
    aedes.close();
    server.close();
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
