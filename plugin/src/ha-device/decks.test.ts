import { describe, expect, it } from "vitest";
import { DeckEntities, deckKey, deckTopics, FORGET_MS, type StoredDecks } from "./decks";
import { slug } from "./slug";

const info = { nodeId: "hac-12345678", host: "PC", version: "1.0.0", language: "de" };
const deck = { id: "@(1)[4057/132/ABC]", name: "Stream Deck +", model: "Stream Deck +" };
const key = deckKey(deck.id);
const t = deckTopics(info.nodeId, key);
const NOW = 1000 * 24 * 60 * 60 * 1000;

function setup(stored?: StoredDecks) {
    const stateFns: (() => void)[] = [];
    const msgFns: ((topic: string, msg: never) => void)[] = [];
    const published: { topic: string; payload: string; retain: boolean }[] = [];
    const broker = {
        state: "online",
        publish: (topic: string, payload: string, o: { retain?: boolean } = {}) => (published.push({ topic, payload, retain: !!o.retain }), true),
        subscribe: () => {},
        onState: (fn: () => void) => stateFns.push(fn),
        onMessage: (fn: (topic: string, msg: never) => void) => msgFns.push(fn),
    };
    const saved: StoredDecks[] = [];
    const d = new DeckEntities({ broker: broker as never, info: () => info, now: () => NOW });
    d.onChange = (x) => saved.push(x);
    return {
        d,
        published,
        saved,
        restore: () => d.restore(stored),
        receive: (topic: string, payload: string, retained = true) => msgFns.forEach((fn) => fn(topic, { payload, retained } as never)),
    };
}

describe("slug", () => {
    it("names become safe ids; other scripts get a stable one", () => {
        expect(slug(" Tür Büro 2! ")).toBe("tuer_buero_2");
        expect(slug("Café")).toBe("cafe");
        expect(slug("")).toBe("");
        expect(slug("Дверь")).toMatch(/^key_[0-9a-f]+$/);
        expect(slug("Дверь")).toBe(slug("Дверь"));
    });
});

describe("DeckEntities", () => {
    it("an Event key becomes an event entity of its deck, once", () => {
        const s = setup();
        s.restore();
        s.d.setEnabled(true);
        s.d.showEvent(deck, "Klingel", false);
        s.d.showEvent(deck, "Klingel", false);
        expect(s.published).toHaveLength(1);
        const c = JSON.parse(s.published[0].payload);
        expect(s.published[0]).toMatchObject({ topic: t.eventConfig("klingel"), retain: true });
        expect(c).toMatchObject({ name: "Klingel", default_entity_id: "event.stream_deck_klingel", event_types: ["press", "double_press", "long_press"] });
        expect(c.device).toMatchObject({ name: "Stream Deck + (PC)", via_device: info.nodeId });
        expect(s.saved).toHaveLength(1);
        expect(s.d.report(deck, "Klingel", "press", { ticks: 1 })).toBe(true);
        expect(s.published[1]).toEqual({ topic: c.state_topic, payload: '{"event_type":"press","ticks":1}', retain: false });
    });

    it("off: nothing is published and nothing reported; switching off removes what was there", () => {
        const s = setup();
        s.restore();
        s.d.showEvent(deck, "Klingel", false);
        expect(s.published).toEqual([]);
        expect(s.d.report(deck, "Klingel", "press")).toBe(false);
        s.d.setEnabled(true);
        s.published.length = 0;
        s.d.setEnabled(false);
        expect(s.published).toEqual([{ topic: t.eventConfig("klingel"), payload: "", retain: true }]);
    });

    it("a new name removes the old entity", () => {
        const s = setup();
        s.restore();
        s.d.setEnabled(true);
        s.d.showEvent(deck, "Alt", true);
        s.published.length = 0;
        s.d.forgetEvent(deck, "Alt");
        expect(s.published).toEqual([{ topic: t.eventConfig("alt"), payload: "", retain: true }]);
    });

    it("remembered keys come back, long unseen ones don't, and their configs are removed", () => {
        const event = (seen: number) => ({ name: "x", dial: false, seen });
        const s = setup({ [key]: { name: "D", model: "M", events: { fresh: event(NOW), old: event(NOW - FORGET_MS - 1) } } });
        s.d.setEnabled(true);
        // Before the settings are read nothing may be removed
        s.receive(t.eventConfig("old"), "{}");
        expect(s.published).toEqual([]);
        s.restore();
        expect(s.published.map((p) => p.topic)).toEqual([t.eventConfig("fresh")]);
        s.published.length = 0;
        s.receive(t.eventConfig("fresh"), "{}");
        s.receive(t.eventConfig("old"), "{}");
        expect(s.published).toEqual([{ topic: t.eventConfig("old"), payload: "", retain: true }]);
    });

    it("a Message key also brings the entity for acknowledged messages; ids come from HA's registry", () => {
        const s = setup();
        s.restore();
        s.d.setEnabled(true);
        s.d.showMessages(deck);
        const c = JSON.parse(s.published.find((p) => p.topic === t.acknowledgedConfig)!.payload);
        expect(c).toMatchObject({ default_entity_id: "event.stream_deck_message_acknowledged", event_types: ["acknowledged"] });
        // Both stay when the broker sends them back
        s.published.length = 0;
        s.receive(t.acknowledgedConfig, "{}");
        expect(s.published).toEqual([]);
        s.d.reportAcknowledged(deck, { message: "Hallo", tag: "x" });
        expect(s.published).toEqual([{ topic: c.state_topic, payload: '{"event_type":"acknowledged","message":"Hallo","tag":"x"}', retain: false }]);
        expect(s.d.ids(deck, "Tür", [{ entity_id: "event.mine", unique_id: c.unique_id }])).toEqual({ event: "event.stream_deck_tuer", notify: "notify.stream_deck", acknowledged: "event.mine" });
        s.d.setEnabled(false);
        expect(s.d.ids(deck, "Tür", [])).toBeUndefined();
    });

    it("the notify entity's messages reach the deck, retained ones don't", () => {
        const s = setup();
        const got: string[][] = [];
        s.d.onNotify = (d, p) => got.push([d, p]);
        s.restore();
        s.d.setEnabled(true);
        s.d.showMessages(deck);
        expect(JSON.parse(s.published[0].payload)).toMatchObject({ default_entity_id: "notify.stream_deck", command_topic: t.message, name: "Meldung" });
        s.receive(t.message, "old", true);
        s.receive(t.message, "Hallo", false);
        expect(got).toEqual([[key, "Hallo"]]);
    });
});
