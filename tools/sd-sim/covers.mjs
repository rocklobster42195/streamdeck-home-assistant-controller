// Covers against an invented Home Assistant whose blinds take a while: a press while one moves stops
// it, the next goes the other way; the Multi-state key steps through open, 50 % and closed;
// the Slider dial keeps the target until the blind has arrived. Does not
// touch a real Home Assistant, nor the deckbus of a running Stream Deck.
//   node tools/sd-sim/covers.mjs [outDir]
import path from "node:path";
import { fakeHa } from "./fake-ha.mjs";
import { startSim } from "./sim.mjs";
import { mdiWindowShutter, mdiWindowShutterOpen } from "@mdi/js";

process.env.DECKBUS_NAMESPACE ??= "sim-covers";
const out = path.resolve(process.argv[2] ?? "sim-out", "covers");
const results = [];
const check = (name, ok, detail = "") => {
    results.push(ok);
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

const blind = (a = {}) => ({ s: "closed", a: { supported_features: 15, current_position: 0, device_class: "shutter", ...a } });
const entities = {
    "cover.a": blind({ friendly_name: "Rollladen" }),
    "cover.b": blind({ friendly_name: "Markise" }),
    "cover.nostop": blind({ friendly_name: "Ohne Stopp", supported_features: 3, current_position: undefined }),
    "cover.gate": blind({ friendly_name: "Tor", device_class: "gate", supported_features: 3, current_position: undefined }),
    "cover.d": blind({ friendly_name: "Wintergarten" }),
    "cover.garage": blind({ friendly_name: "Garage", device_class: "garage" }),
};
// Motors: 5 % per 100 ms
const pos = Object.fromEntries(Object.keys(entities).map((id) => [id, 0]));
const goal = {};
const timer = setInterval(() => {
    for (const [id, to] of Object.entries(goal)) {
        const from = pos[id];
        pos[id] += Math.sign(to - from) * Math.min(5, Math.abs(to - from));
        if (pos[id] === to) stand(id);
        else ha.set(id, to > from ? "opening" : "closing", { current_position: pos[id] });
    }
}, 100);
const stand = (id) => {
    delete goal[id];
    ha.set(id, pos[id] > 0 ? "open" : "closed", { current_position: pos[id] });
};
const ha = await fakeHa(entities, ({ service, id, data }) => {
    if (service === "stop_cover") stand(id);
    else goal[id] = service === "open_cover" ? 100 : service === "close_cover" ? 0 : data.position;
});
const sim = await startSim({ language: "en", globalSettings: { haUrl: ha.url, haToken: "good-token" } });
const states = [{ value: "open", label: "Open", color: "#F7A600" }, { value: "50", label: "Half" }, { value: "closed", label: "Closed", color: "#6cc4ff" }];
const text = (id) => decodeURIComponent(sim.state.slots.get(id).image ?? "").replace(/^data:image\/svg\+xml[^,]*;base64,(.*)$/s, (_, b) => Buffer.from(b, "base64").toString());
const until = (id, p) => sim.waitFor(() => !(id in goal) && pos[id] === p, 8000, `${id} at ${p}`);
try {
    const key = sim.add("switch", { source: "ha", entityId: "cover.a", colorOn: "#F7A600", colorOff: "#6cc4ff" }, { column: 0 });
    const plain = sim.add("switch", { source: "ha", entityId: "cover.nostop" }, { column: 1 });
    const garage = sim.add("switch", { source: "ha", entityId: "cover.garage", askFirst: "always" }, { column: 2 });
    const multi = sim.add("multi-state", { source: "ha", entityId: "cover.b", states }, { column: 3 });
    const gate = sim.add("multi-state", { source: "ha", entityId: "cover.garage", states }, { column: 0, row: 1 });
    await sim.sleep(1200);

    // Switch key: open, stop, close, stop, open again
    sim.press(key);
    await sim.sleep(700);
    check("Switch: on its way it shows how far it is instead of its name", /[1-9]\d? %/.test(text(key)) && !text(key).includes("Rollladen"));
    await sim.snapshot(out, "0-switch-on-the-way");
    sim.press(key);
    await sim.sleep(400);
    const stopped = pos["cover.a"];
    check("Switch: stopped on the way, the shutter in the icon is as far open", /<g opacity="1" transform="translate\([^)]*\) scale\([^)]*\)"><path[^>]*\/><rect/.test(text(key)));
    check("a press while it opens stops it", ha.count("cover.stop_cover cover.a") === 1 && !("cover.a" in goal) && stopped > 0 && stopped < 100, `at ${stopped} %`);
    sim.press(key);
    await sim.sleep(300);
    check("the next press closes it", ha.count("cover.close_cover cover.a") === 1);
    sim.press(key);
    await sim.sleep(300);
    const again = pos["cover.a"];
    check("a press while it closes stops it", ha.count("cover.stop_cover cover.a") === 2 && again > 0, `at ${again} %`);
    sim.press(key);
    await sim.sleep(300);
    check("the next press opens it, not closes it further", ha.count("cover.open_cover cover.a") === 2 && ha.count("cover.close_cover cover.a") === 1);
    await until("cover.a", 100);
    // The command comes back as the state at once (Homematic): the key keeps the colour of open on the way
    await sim.sleep(1700);
    sim.press(key);
    delete goal["cover.a"];
    ha.set("cover.a", "closed", { current_position: 0 });
    const colours = [];
    for (const wait of [100, 300]) {
        await sim.sleep(wait);
        colours.push(text(key).includes("#F7A600") && !text(key).includes("#6cc4ff"));
        ha.set("cover.a", "closing", { current_position: 0 });
    }
    check("Switch: a command reported as the state changes no colour", colours.every(Boolean), colours.join(","));
    pos["cover.a"] = 0;
    stand("cover.a");
    await sim.sleep(1900);
    check("Switch: closed on arrival", text(key).includes("#6cc4ff") && !text(key).includes("#F7A600"));
    const stops = ha.count("cover.stop_cover cover.a");
    pos["cover.a"] = 100;
    stand("cover.a");
    await sim.sleep(1900);
    // A wall switch moves it, the key stops it
    goal["cover.a"] = 0;
    await sim.sleep(400);
    sim.press(key);
    await sim.sleep(300);
    check("it also stops a movement started elsewhere", ha.count("cover.stop_cover cover.a") === stops + 1);

    sim.press(plain);
    await sim.sleep(500);
    sim.press(plain);
    await sim.sleep(300);
    check("a cover that can't stop turns round as before", ha.count("cover.stop_cover cover.nostop") === 0 && ha.count("cover.close_cover cover.nostop") === 1);

    sim.press(garage);
    sim.press(garage);
    await sim.sleep(500);
    sim.press(garage);
    await sim.sleep(300);
    check('a garage door stops at once, even with "always ask"', ha.count("cover.open_cover cover.garage") === 1 && ha.count("cover.stop_cover cover.garage") === 1);
    goal["cover.garage"] = 0;
    await until("cover.garage", 0);
    await sim.sleep(200);

    // Multi-state key: short presses only look, holding selects
    const choose = async (key, presses) => {
        for (let i = 0; i < presses; i++) {
            sim.press(key);
            await sim.sleep(80);
        }
        await sim.hold(key, 600);
    };
    const callsB = () => ha.calls.filter((c) => c.endsWith("cover.b")).length;
    sim.press(multi);
    await sim.sleep(150);
    const first = text(multi);
    sim.press(multi);
    await sim.sleep(150);
    check("Multi-state: short presses go through the states and move nothing", first.includes("Open") && text(multi).includes("Half") && callsB() === 0);
    await sim.snapshot(out, "5-browse");
    await sim.sleep(5200);
    check("without holding it goes back", text(multi).includes("Closed") && !text(multi).includes("stroke-width=\"5\"") && callsB() === 0);
    await sim.hold(multi, 600);
    check("holding without looking first does nothing", callsB() === 0);
    const frames = new Set();
    const selecting = choose(multi, 1);
    await sim.sleep(400);
    check("the frame fills while the key is held", text(multi).includes("stroke-dasharray"));
    await selecting;
    for (let i = 0; i < 12; i++) {
        await sim.sleep(100);
        frames.add(sim.state.slots.get(multi).image);
    }
    const percents = [...frames].map((f) => Number(/>(\d+) %</.exec(Buffer.from(f.split(",")[1], "base64").toString())?.[1] ?? NaN)).filter((x) => !Number.isNaN(x));
    check("Multi-state: closed goes on to open, counting up", ha.count("cover.open_cover cover.b") === 1 && percents.length > 5 && percents.every((x, i) => i === 0 || x >= percents[i - 1]) && percents.at(-1) > 20, percents.join(","));
    await until("cover.b", 100);
    await sim.sleep(200);
    await choose(multi, 1);
    await sim.sleep(100);
    check("then to 50 %; on the way it shows how far it is", ha.count("cover.set_cover_position cover.b") === 1 && /[5-9]\d %/.test(text(multi)) && !text(multi).includes("Half"));
    const halfway = text(multi);
    await until("cover.b", 50);
    await sim.sleep(700);
    const still = sim.state.slots.get(multi).image;
    await sim.sleep(500);
    check("and stands still there", still === sim.state.slots.get(multi).image && text(multi).includes("Half"));
    await choose(multi, 1);
    await sim.sleep(100);
    sim.press(multi);
    await sim.sleep(400);
    check("a press on the way stops it and shows where it is", ha.count("cover.stop_cover cover.b") === 1 && text(multi).includes(`${pos["cover.b"]} %`), `at ${pos["cover.b"]} %`);
    await sim.snapshot(out, "1-stopped");
    await choose(multi, 1);
    await sim.sleep(100);
    check("choosing goes on with the list", ha.count("cover.open_cover cover.b") === 2);
    // Moved by something else, from between the states, with the command reported as the position first
    delete goal["cover.b"];
    pos["cover.b"] = 35;
    stand("cover.b");
    await sim.sleep(2000);
    const between = text(multi);
    ha.set("cover.b", "open", { current_position: 50 });
    await sim.sleep(100);
    const echo = text(multi);
    ha.set("cover.b", "opening", { current_position: 50 });
    ha.set("cover.b", "opening", { current_position: 36 });
    await sim.sleep(500);
    const way = text(multi);
    check("moved from between the states it shows where it is, not the command", [between, echo].every((x) => x.includes("35 %")) && /[3-6]\d %/.test(way) && !/half|opening/i.test(way) && halfway !== way, [between, echo, way].map((x) => [...x.matchAll(/>([^<>]+)<\/text/g)].map((m) => m[1]).join("/")).join("  "));
    await sim.snapshot(out, "4-between");
    pos["cover.b"] = 100;
    stand("cover.b");
    await sim.sleep(2300);
    check("and shows the state it arrives in, the icon fully open", text(multi).includes("Open") && text(multi).includes(mdiWindowShutterOpen));
    // Down before HA says so
    pos["cover.b"] = 4;
    stand("cover.b");
    await sim.sleep(2300);
    ha.set("cover.b", "closing", { current_position: 3 });
    await sim.sleep(1500);
    check("down before it is reported, the icon is closed, not open", text(multi).includes(">0 %<") && text(multi).includes(mdiWindowShutter) && !text(multi).includes(mdiWindowShutterOpen));
    pos["cover.b"] = 100;
    stand("cover.b");
    await sim.sleep(2300);
    // Stopped just as it is up, then closed at once: it starts from "open", not from where it was before
    const chooseNamed = async (name) => {
        for (let i = 0; i < 4 && !(text(multi).includes(name) && text(multi).includes('stroke-width="5"')); i++) {
            sim.press(multi);
            await sim.sleep(80);
        }
        await sim.hold(multi, 600);
    };
    pos["cover.b"] = 75;
    stand("cover.b");
    await sim.sleep(2300);
    await chooseNamed("Open");
    await sim.sleep(1000);
    sim.press(multi);
    ha.set("cover.b", "open", { current_position: 100 });
    pos["cover.b"] = 100;
    delete goal["cover.b"];
    await sim.sleep(100);
    await chooseNamed("Closed");
    await sim.sleep(300);
    check("closed right after a stop at the top, it keeps the colour of open on the way", / %</.test(text(multi)) && text(multi).includes("#F7A600") && !text(multi).includes("#6cc4ff"), text(multi).slice(120, 420));
    await until("cover.b", 0);
    await sim.sleep(2300);
    check("and takes the colour of closed on arrival", text(multi).includes("#6cc4ff") && text(multi).includes("Closed"));
    const opens = ha.count("cover.open_cover cover.garage");
    sim.press(gate);
    await sim.sleep(300);
    check("a garage door doesn't open by looking", ha.count("cover.open_cover cover.garage") === opens);
    await sim.hold(gate, 600);
    await sim.sleep(200);
    check("holding opens it without another question", ha.count("cover.open_cover cover.garage") === opens + 1);

    // Slider dials, in every look: turned to 70 %, the target stays large and the position goes along
    const dials = ["open", "half", "ring", "pie"].map((look, column) => sim.add("slider", { source: "ha", entityId: "cover.d", look, step: "10", panoramaMember: false }, { column, controller: "Encoder" }));
    const strip = (id) => decodeURIComponent(sim.state.slots.get(id).feedback?.["full-canvas"] ?? "").replace(/^data:image\/svg\+xml[^,]*;base64,(.*)$/s, (_, b) => Buffer.from(b, "base64").toString()).replace(/<\/?tspan[^>]*>/g, "");
    const texts = (id) => [...strip(id).matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1]);
    pos["cover.d"] = 0;
    stand("cover.d");
    await sim.sleep(500);
    // One is turned; the others know the target too
    sim.rotate(dials[0], 7);
    const seen = new Set();
    for (let i = 0; i < 9; i++) {
        await sim.sleep(100);
        for (const t of texts(dials[0])) seen.add(t);
        if (i === 7) await sim.snapshot(out, "2-dials-on-the-way");
    }
    check("dial: the target stays large while it moves", dials.every((d) => texts(d).some((t) => t.startsWith("70"))) && "cover.d" in goal, dials.map((d) => texts(d).join("/")).join("  "));
    check("dial: the position counts up under it", [...seen].filter((t) => / %$/.test(t)).length >= 4, [...seen].join(","));
    await until("cover.d", 70);
    await sim.sleep(1900);
    check("dial: arrived, only the position is left", dials.every((d) => texts(d).filter((t) => /^70/.test(t)).length === 1 && !texts(d).some((t) => /^6\d/.test(t))), texts(dials[1]).join("/"));
    const rest = strip(dials[0]);
    await sim.sleep(500);
    check("dial: and stands still", rest === strip(dials[0]));
    // A wall switch: no target, only the position moves and the icon pulses
    goal["cover.d"] = 0;
    await sim.sleep(700);
    await sim.snapshot(out, "3-dials-moved-elsewhere");
    check("dial: moved elsewhere, it shows only where it is, with a pulsing icon", dials.every((d) => texts(d).filter((t) => /^\d+ ?%/.test(t)).length === 1 && /<g opacity="0?\.\d+"/.test(strip(d))), dials.map((d) => texts(d).join("/")).join("  "));
    // An integration that reports the command as the position first (Homematic): the dial doesn't fall for it
    delete goal["cover.d"];
    pos["cover.d"] = 100;
    stand("cover.d");
    await sim.sleep(2500);
    const shownAt = [];
    sim.rotate(dials[1], -5);
    ha.set("cover.d", "open", { current_position: 50 });
    for (const [p, ms] of [[50, 200], [98, 1200]]) {
        ha.set("cover.d", "closing", { current_position: p });
        for (let t = 0; t < ms; t += 50) {
            await sim.sleep(50);
            shownAt.push(...texts(dials[1]).slice(1).filter((x) => / %$/.test(x)).map((x) => parseInt(x)));
        }
    }
    check("dial: a command reported as the position is no position", shownAt.length > 10 && Math.min(...shownAt) >= 60 && texts(dials[1])[0].startsWith("50"), shownAt.join(","));
    delete goal["cover.d"];
    goal["cover.d"] = 0;
    await sim.sleep(600);
    // A push stops it; the next one goes up again with 100 % as the target
    sim.dialPress(dials[0]);
    await sim.sleep(500);
    check("dial: a push stops it", ha.count("cover.stop_cover cover.d") === 1 && !("cover.d" in goal));
    sim.dialPress(dials[0]);
    await sim.sleep(600);
    check("dial: the next push has a target", texts(dials[0]).some((t) => t.startsWith("100")), texts(dials[0]).join("/"));
    sim.dialPress(dials[0]);
    await sim.sleep(2000);
    check("dial: stopped on the way it shows where it stands", texts(dials[0]).some((t) => t.startsWith(String(pos["cover.d"]))) && !texts(dials[0]).some((t) => t.startsWith("100")), `at ${pos["cover.d"]}: ${texts(dials[0]).join("/")}`);

    // Closed isn't off: 0 % with a position, Home Assistant's word without one
    pos["cover.d"] = 0;
    stand("cover.d");
    await sim.sleep(2500);
    check("dial: a closed blind shows 0 %, not Off", dials.every((d) => texts(d).some((t) => /^0( ?%)?$/.test(t)) && !texts(d).includes("Off")), dials.map((d) => texts(d).join("/")).join("  "));
    const gates = ["open", "half", "ring", "pie"].map((look, column) => sim.add("slider", { source: "ha", entityId: "cover.gate", look, step: "10", panoramaMember: false }, { column, controller: "Encoder" }));
    await sim.sleep(500);
    check("dial: a closed gate without a position shows closed, not Off", gates.every((d) => texts(d).some((t) => /closed/i.test(t)) && !texts(d).includes("Off")), gates.map((d) => texts(d).join("/")).join("  "));
    await sim.snapshot(out, "4-dials-closed-gate");
} catch (e) {
    check(String(e), false);
} finally {
    clearInterval(timer);
    await sim.stop();
    ha.close();
}
console.log(`${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
