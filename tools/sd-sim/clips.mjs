// Records what the simulated deck shows and writes it as a GIF: takes the pictures the plugin sends
// a few times per second while a scene runs, then draws every frame with sharp.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { renderSlot } from "./sim-render.mjs";

const KEY = 144;
const BG = "#0b0b0c";
/** Rounded corners, as the deck's keys have. */
const MASK = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${KEY}" height="${KEY}"><rect width="${KEY}" height="${KEY}" rx="16" fill="#fff"/></svg>`);
/** Drawn pictures by what was sent, as most frames repeat. */
const drawn = new Map();

async function tile(slot) {
    const id = JSON.stringify([slot.controller, slot.image, slot.title, slot.feedback, slot.layout]);
    if (!drawn.has(id)) {
        const png = await renderSlot(slot);
        drawn.set(id, slot.controller === "Encoder" ? png : await sharp(png).composite([{ input: MASK, blend: "dest-in" }]).png().toBuffer());
    }
    return drawn.get(id);
}

/** `places`: [{ ctx, left, top }]; `size`: [width, height]. */
async function frame(slots, places, [width, height], card) {
    const layers = [];
    if (card) layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" rx="18" fill="${BG}"/></svg>`), left: 0, top: 0 });
    for (const [i, p] of places.entries()) layers.push({ input: await tile(slots[i]), left: p.left, top: p.top });
    return sharp({ create: { width, height, channels: 4, background: card ? { r: 0, g: 0, b: 0, alpha: 0 } : BG } }).composite(layers).png().toBuffer();
}

const copy = (sim, places) =>
    places.map((p) => {
        const s = sim.state.slots.get(p.ctx);
        return { controller: s.controller, image: s.image, title: s.title, layout: s.layout, feedback: { ...s.feedback } };
    });

/** Run `scene` and record it; returns a function that writes the GIF (drawing it would disturb the timing). */
export async function record(sim, places, size, scene, { fps = 12 } = {}) {
    const shots = [];
    const timer = setInterval(() => shots.push(copy(sim, places)), 1000 / fps);
    await scene();
    clearInterval(timer);
    return async (file, { colours = 128 } = {}) => {
        // The same picture several times is one long frame
        const frames = [];
        const delay = [];
        let last;
        for (const slots of shots) {
            const id = JSON.stringify(slots);
            if (id === last) delay[delay.length - 1] += 1000 / fps;
            else {
                frames.push(await frame(slots, places, size, true));
                delay.push(1000 / fps);
            }
            last = id;
        }
        fs.mkdirSync(path.dirname(file), { recursive: true });
        await sharp(frames, { join: { animated: true } })
            .gif({ delay: delay.map(Math.round), loop: 0, colours, effort: 7, dither: 0.4, interFrameMaxError: 6 })
            .toFile(file);
        console.log(`${path.relative(process.cwd(), file)}  ${frames.length} frames, ${Math.round(fs.statSync(file).size / 1024)} KB`);
    };
}

/** One still picture. */
export async function still(sim, places, size, file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await sharp(await frame(copy(sim, places), places, size, true)).png({ palette: true }).toFile(file);
    console.log(path.relative(process.cwd(), file));
}

/** Keys side by side, then dials side by side, in one or two rows. */
export function row(...contexts) {
    let left = 16;
    let height = 0;
    const places = contexts.map((ctx) => {
        const dial = ctx.startsWith("ctx-E");
        const p = { ctx, left, top: dial ? 38 : 16 };
        left += (dial ? 200 : KEY) + 16;
        height = Math.max(height, dial ? 100 : KEY);
        return p;
    });
    if (height === 100) for (const p of places) p.top = 16;
    return [places, [left, height + 32]];
}
