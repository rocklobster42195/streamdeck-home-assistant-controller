import { describe, expect, it } from "vitest";
import { MessageBoard, parseMessage, readMessage } from "./messages";

const texts = (b: MessageBoard, deck = "a", seconds = 0, now = 0) => b.visible(deck, seconds, now).map((m) => m.text);

describe("reading messages", () => {
    it("plain text, JSON, and text that only looks like JSON", () => {
        expect(parseMessage("Es  klingelt\n").text).toBe("Es klingelt");
        expect(parseMessage('{"message":"Fertig","icon":"mdi:washing-machine","color":"#00ff00","duration":"30","tag":"wm"}')).toEqual({ text: "Fertig", title: undefined, icon: "mdi:washing-machine", color: "#00ff00", seconds: 30, tag: "wm" });
        expect(parseMessage("{oops").text).toBe("{oops");
    });

    it("leaves out what it can't use", () => {
        expect(readMessage({ message: 5, icon: "bell", color: 'red"/>', duration: -1 })).toEqual({ text: "5", title: undefined, icon: undefined, color: undefined, seconds: undefined, tag: undefined });
    });
});

describe("MessageBoard", () => {
    it("newest first, per deck; acknowledging brings back the one before", () => {
        const changed: string[] = [];
        const b = new MessageBoard((d) => changed.push(d));
        b.add("a", { text: "1" }, 0);
        b.add("a", { text: "2" }, 0);
        b.add("b", { text: "3" }, 0);
        expect(texts(b)).toEqual(["2", "1"]);
        b.acknowledge("a", b.visible("a", 0, 0)[0].id);
        expect(texts(b)).toEqual(["1"]);
        expect(changed).toEqual(["a", "a", "b", "a"]);
    });

    it("the same text or tag replaces; an empty text clears the tag, or all", () => {
        const b = new MessageBoard(() => {});
        b.add("a", { text: "Door open", tag: "door" }, 0);
        b.add("a", { text: "Bell" }, 0);
        b.add("a", { text: "Bell" }, 0);
        b.add("a", { text: "Door wide open", tag: "door" }, 0);
        expect(texts(b)).toEqual(["Door wide open", "Bell"]);
        b.add("a", { text: "", tag: "door" }, 0);
        expect(texts(b)).toEqual(["Bell"]);
        b.add("a", { text: "" }, 0);
        expect(texts(b)).toEqual([]);
    });

    it("goes away after the key's time, or its own", () => {
        const b = new MessageBoard(() => {});
        b.add("a", { text: "key" }, 0);
        b.add("a", { text: "own", seconds: 5 }, 0);
        expect(b.nextExpiry("a", 60, 0)).toBe(5000);
        expect(texts(b, "a", 60, 5000)).toEqual(["key"]);
        expect(texts(b, "a", 60, 60_000)).toEqual([]);
        expect(texts(b, "a", 0, 60_000)).toEqual(["key"]);
        expect(b.nextExpiry("a", 0, 60_000)).toBeUndefined();
    });
});
