import { describe, expect, it } from "vitest";
import { Night, type Picture } from "./night";

const uri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
const svgOf = (p: Picture) => Buffer.from(String(p).split(",")[1], "base64").toString();
const KEY = uri('<svg viewBox="0 0 144 144"><path d="M0"/></svg>');

function setup() {
    const n = new Night();
    const sent: Picture[] = [];
    const send = async (p: Picture) => void sent.push(p);
    return { n, sent, send };
}

describe("Night", () => {
    it("by day the picture goes out as it is; night darkens it at once, day brings it back", () => {
        const { n, sent, send } = setup();
        void n.show("k", "deck", KEY, send);
        n.setLevel("deck", 0.3);
        n.setLevel("deck", 0.3);
        n.setLevel("deck", 1);
        expect(sent).toHaveLength(3);
        expect(sent[0]).toBe(KEY);
        expect(svgOf(sent[1])).toBe('<svg viewBox="0 0 144 144"><path d="M0"/><rect x="0" y="0" width="144" height="144" fill="#000" opacity="0.7"/></svg>');
        expect(sent[2]).toBe(KEY);
    });

    it("the dark layer has the picture's own size, never in percent (Stream Deck takes 100% for 100 units)", () => {
        const layer = (root: string) => {
            const { n, sent, send } = setup();
            n.setLevel("deck", 0.5);
            void n.show("k", "deck", uri(`${root}</svg>`), send);
            return /<rect ([^>]*) fill/.exec(svgOf(sent[0]))?.[1];
        };
        expect(layer('<svg width="200" height="100" viewBox="0 0 200 100">')).toBe('x="0" y="0" width="200" height="100"');
        expect(layer('<svg width="48" height="48" viewBox="-3 -3 30 30">')).toBe('x="-3" y="-3" width="30" height="30"');
        expect(layer('<svg stroke-width="2" width="200" height="100">')).toBe('x="0" y="0" width="200" height="100"');
    });

    it("only the deck it is for, and no key that is gone", () => {
        const { n, sent, send } = setup();
        void n.show("a", "one", KEY, send);
        void n.show("b", "two", KEY, send);
        n.forget("b");
        sent.length = 0;
        n.setLevel("two", 0.5);
        expect(sent).toEqual([]);
        // A key that appears while it is night is dark from the start
        void n.show("c", "two", { "full-canvas": KEY }, send);
        expect(svgOf((sent[0] as Record<string, string>)["full-canvas"])).toContain('opacity="0.5"');
    });

    it("a transparent key is darkened with what is behind it, and keys follow when the background changes", () => {
        let bare = false;
        const n = new Night((key) => (bare ? uri('<svg viewBox="0 0 144 144"><path d="bare"/></svg>') : key));
        const sent: Picture[] = [];
        const send = async (p: Picture) => void sent.push(p);
        void n.show("k", "deck", KEY, send);
        const strip = { "full-canvas": KEY };
        void n.show("d", "deck", strip, send);
        bare = true;
        n.redrawKeys();
        expect(sent).toHaveLength(3);
        expect(svgOf(sent[2])).toContain('d="bare"');
        n.setLevel("deck", 0.4);
        expect(svgOf(sent[3])).toBe('<svg viewBox="0 0 144 144"><path d="bare"/><rect x="0" y="0" width="144" height="144" fill="#000" opacity="0.6"/></svg>');
        expect(svgOf((sent[4] as Record<string, string>)["full-canvas"])).toContain('d="M0"');
    });

    it("the bar layout: its colours, and white again by day", () => {
        const { n, sent, send } = setup();
        const bar = { title: "Desk", icon: KEY, value: { value: "50%", font: { size: 24 } }, indicator: { value: 50, bar_fill_c: "#ff8800" } };
        void n.show("d", "deck", bar, send);
        n.setLevel("deck", 0.5);
        n.setLevel("deck", 1);
        expect(sent[0]).toBe(bar);
        expect(sent[1]).toMatchObject({ title: { value: "Desk", color: "#808080" }, value: { value: "50%", color: "#808080" }, indicator: { value: 50, bar_fill_c: "#804400" } });
        expect(svgOf((sent[1] as Record<string, string>).icon)).toContain('<g opacity="0.5">');
        expect(sent[2]).toMatchObject({ title: { color: "#ffffff" }, icon: KEY, indicator: { bar_fill_c: "#ff8800" } });
        void n.show("d", "deck", bar, send);
        expect(sent[3]).toBe(bar);
    });
});
