import { describe, expect, it, vi } from "vitest";
import { acknowledgedSnippet, messageSnippet, pressSnippet } from "./usage-snippets";

/** Runs a JS Automations example against a stand-in for its `ha`. */
function run(code: string) {
    const ha = { on: vi.fn(), onEvent: vi.fn(), log: vi.fn(), call: vi.fn(), fireEvent: vi.fn() };
    new Function("ha", code)(ha);
    return ha;
}

describe("examples for JS Automations", () => {
    it("an entity: only the press counts, not the PC coming back", () => {
        const ha = run(pressSnippet("jsa", 'My "Desk"', "event.desk"));
        const [entity, filter, fn] = ha.on.mock.calls[0];
        expect([entity, filter]).toEqual(["event.desk", "ne"]);
        fn({ old_state: "unavailable", attributes: { event_type: "press" } });
        fn({ old_state: "x", attributes: { event_type: "long_press" } });
        expect(ha.log).not.toHaveBeenCalled();
        fn({ old_state: "unknown", attributes: { event_type: "press" } });
        expect(ha.log).toHaveBeenCalledWith('My "Desk": press');
    });

    it("without an entity: the events", () => {
        const ha = run(pressSnippet("jsa", "Desk"));
        const [type, fn] = ha.onEvent.mock.calls[0];
        expect(type).toBe("ha_c_key_pressed");
        fn({ data: { key: "Other", type: "press" } });
        fn({ data: { key: "Desk", type: "press" } });
        expect(ha.log).toHaveBeenCalledTimes(1);
        expect(run(messageSnippet("jsa", "Hi")).fireEvent).toHaveBeenCalledWith("ha_c_message", expect.objectContaining({ message: "Hi" }));
        const ack = run(acknowledgedSnippet("jsa"));
        ack.onEvent.mock.calls[0][1]({ data: { message: "Hi" } });
        expect(ack.log).toHaveBeenCalledWith("Hi");
    });

    it("sends through the notify entity", () => {
        expect(run(messageSnippet("jsa", "Hi", "notify.deck")).call).toHaveBeenCalledWith("notify.send_message", { entity_id: "notify.deck", message: "Hi" });
        expect(run(acknowledgedSnippet("jsa", "event.ack")).on).toHaveBeenCalledWith("event.ack", "ne", expect.any(Function));
    });
});

describe("examples as YAML", () => {
    it("names are quoted, entities used when there are some", () => {
        expect(pressSnippet("yaml", 'a: "b"')).toContain('key: "a: \\"b\\""');
        expect(pressSnippet("yaml", "x", "event.x")).toContain("not_from: unavailable");
        expect(messageSnippet("yaml", "Hi", "notify.deck")).toContain("action: notify.send_message");
        expect(acknowledgedSnippet("yaml")).toContain("ha_c_message_acknowledged");
    });
});
