import { mdiAccount, mdiGarage, mdiGarageOpen, mdiHeart, mdiLock, mdiLockOpenVariant, mdiWindowShutter, mdiWindowShutterOpen } from "@mdi/js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderSwitchKey } from "../render/switch-key";
import { mdiPath } from "@rocklobster42195/streamdeck-kit/mdi";
import { LIVING_CHOICES, livingIcon, livingOff } from "./living";
import { atPosition, between, takeApart, Transitions, transitionMs } from "./transition";

const key = (on: boolean, iconOff = mdiAccount, iconOn = mdiHeart, value?: string) => renderSwitchKey({ state: on ? "on" : "off", offline: false, iconOn, iconOff, colorOn: "#ff8800", label: "Desk", value });
const svg = (uri: string) => Buffer.from(uri.split(",")[1], "base64").toString();

describe("the pictures on the way", () => {
    it("finds the icon in a finished key picture", () => {
        const p = takeApart(key(true))!;
        expect(p.icon).toMatchObject({ path: mdiHeart, color: "#ff8800", opacity: 1 });
        expect(p.rest).toContain("Desk");
        expect(p.rest).not.toContain(mdiHeart);
        expect(takeApart("data:image/png;base64,xx")).toBeUndefined();
    });

    it("without a ground, old texts fade out themselves; what stays the same stands still", () => {
        const at = (v: string) => takeApart(key(false, mdiAccount, mdiHeart, v))!;
        const other = svg(between(at("1"), takeApart(key(true, mdiAccount, mdiHeart, "2"))!, 0.25, true));
        expect(other).toContain('<g opacity="0.75">');
        expect(other).toContain('<g opacity="0.25">');
        const same = svg(between(at("1"), { ...takeApart(key(true))!, rest: at("1").rest }, 0.25, true));
        expect(same.match(/Desk/g)).toHaveLength(1);
    });

    it("any icon zooms through: the old one leaves, then the new one comes", () => {
        const [a, b] = [takeApart(key(false))!, takeApart(key(true))!];
        expect(transitionMs(a, b)).toBe(350);
        expect(svg(between(a, b, 0.1))).toContain(mdiAccount);
        expect(svg(between(a, b, 0.1))).not.toContain(mdiHeart);
        expect(svg(between(a, b, 0.9))).toContain(mdiHeart);
        expect(svg(between(a, b, 0.9))).not.toContain(mdiAccount);
    });

    it("a well-known pair moves itself, both ways", () => {
        const [a, b] = [takeApart(key(false, mdiLock, mdiLockOpenVariant))!, takeApart(key(true, mdiLock, mdiLockOpenVariant))!];
        expect(transitionMs(a, b)).toBe(500);
        const there = livingIcon(mdiGarage, mdiGarageOpen)!;
        const back = livingIcon(mdiGarageOpen, mdiGarage)!;
        expect(there(0.25, "#fff")).toBe(back(0.75, "#fff"));
        expect(livingIcon(mdiGarage, mdiLock)).toBeUndefined();
    });

    it("what the settings offer exists and moves; an on icon knows its off icon", () => {
        for (const c of LIVING_CHOICES) {
            expect(mdiPath(c.on.name)).toBe(c.on.path);
            expect(mdiPath(c.off.name)).toBe(c.off.path);
            expect(livingIcon(c.off.path, c.on.path)).toBeDefined();
            expect(livingOff(c.on.path)).toBe(c.off.path);
        }
        expect(livingOff(mdiHeart)).toBeUndefined();
    });

    it("uses nothing Stream Deck's renderer draws wrongly", () => {
        const s = svg(between(takeApart(key(false, mdiLock, mdiLockOpenVariant))!, takeApart(key(true, mdiLock, mdiLockOpenVariant))!, 0.5));
        expect(s).not.toMatch(/%|clip-path|filter|mask|NaN|undefined/);
    });
});

describe("Transitions", () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());
    const setup = () => {
        const t = new Transitions();
        const drawn: string[] = [];
        return { t, drawn, show: (image: string, state?: string) => t.show("k", image, state, (i) => drawn.push(i)) };
    };

    it("moves only when the state changes, and ends on the picture itself", () => {
        const { drawn, show } = setup();
        show(key(false), "off");
        show(key(false, undefined, undefined, "5 W"), "off");
        expect(drawn).toHaveLength(2);
        show(key(true), "on");
        vi.advanceTimersByTime(1000);
        expect(drawn.length).toBeGreaterThan(8);
        expect(drawn.at(-1)).toBe(key(true));
        const n = drawn.length;
        vi.advanceTimersByTime(1000);
        expect(drawn).toHaveLength(n);
    });

    it("at once: the first picture, one without a state, after a cut, and when switched off", () => {
        const { t, drawn, show } = setup();
        show(key(false), "off");
        show(key(true), undefined);
        show(key(false), "off");
        t.cut("k");
        show(key(true), "on");
        t.enabled = false;
        show(key(false), "off");
        vi.advanceTimersByTime(1000);
        expect(drawn).toEqual([key(false), key(true), key(false), key(true), key(false)]);
    });

    it("a new value on the way doesn't start it again", () => {
        const { drawn, show } = setup();
        show(key(false), "off");
        show(key(true), "on");
        vi.advanceTimersByTime(200);
        show(key(true, undefined, undefined, "9 W"), "on");
        vi.advanceTimersByTime(200);
        expect(drawn.at(-1)).toBe(key(true, undefined, undefined, "9 W"));
    });

    it("turned round on the way it goes back from where it is", () => {
        const { drawn, show } = setup();
        show(key(false), "off");
        show(key(true), "on");
        vi.advanceTimersByTime(80);
        show(key(false), "off");
        vi.advanceTimersByTime(120);
        expect(drawn.at(-1)).toBe(key(false));
    });

    it("a key that is gone is not drawn any more", () => {
        const { t, drawn, show } = setup();
        show(key(false), "off");
        show(key(true), "on");
        const n = drawn.length;
        t.forget("k");
        vi.advanceTimersByTime(1000);
        expect(drawn).toHaveLength(n);
    });
    it("a lock can't show how far, a shutter can; at its ends it stays the icon", () => {
        const lock = key(true, mdiLock, mdiLockOpenVariant);
        expect(atPosition(lock, mdiLock, mdiLockOpenVariant, 0.5)).toBe(lock);
        const shutter = key(true, mdiWindowShutter, mdiWindowShutterOpen);
        for (const [p, path] of [[0, mdiWindowShutter], [1, mdiWindowShutterOpen]] as const) expect(takeApart(atPosition(shutter, mdiWindowShutter, mdiWindowShutterOpen, p))?.icon?.path).toBe(path);
        const [a, b] = [0.3, 0.7].map((p) => atPosition(shutter, mdiWindowShutter, mdiWindowShutterOpen, p));
        expect(a).not.toBe(b);
        expect(a).not.toBe(shutter);
    });
});
