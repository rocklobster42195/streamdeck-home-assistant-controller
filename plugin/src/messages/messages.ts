// Messages from Home Assistant for a deck's Message keys: kept per deck, newest first, until they
// are acknowledged, replaced (same tag, or same text) or cleared. They come as plain text (the
// notify entity), as JSON text, or as the data of an `ha_c_message` event. Knows nothing of Stream Deck.
export type Message = {
    id: number;
    text: string;
    title?: string;
    /** "mdi:doorbell". */
    icon?: string;
    /** "#RRGGBB". */
    color?: string;
    /** Goes away by itself after this many seconds (wins over the key's setting). */
    seconds?: number;
    /** A later message with the same tag takes this one's place. */
    tag?: string;
    at: number;
};

export type Incoming = Omit<Message, "id" | "at">;

const MAX_PER_DECK = 20;
const MAX_TEXT = 300;

const str = (v: unknown): string | undefined => (typeof v === "string" || typeof v === "number" ? String(v).replace(/\s+/g, " ").trim().slice(0, MAX_TEXT) || undefined : undefined);

/** Reads an event's data; an empty text means "clear" (the tag's message, or all). */
export function readMessage(data: Record<string, unknown>): Incoming {
    const color = str(data.color);
    const icon = str(data.icon);
    const seconds = Number(data.duration);
    return {
        text: str(data.message) ?? "",
        title: str(data.title),
        icon: icon?.startsWith("mdi:") ? icon : undefined,
        color: color && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined,
        seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : undefined,
        tag: str(data.tag),
    };
}

/** Reads the notify entity's payload: the text, or a JSON object with the same fields as the event. */
export function parseMessage(payload: string): Incoming {
    if (/^\s*\{/.test(payload)) {
        try {
            const data = JSON.parse(payload) as Record<string, unknown>;
            if (data && typeof data === "object") return readMessage(data);
        } catch {
            // Text that happens to begin with a brace
        }
    }
    return readMessage({ message: payload });
}

export class MessageBoard {
    private readonly decks = new Map<string, Message[]>();
    private nextId = 1;

    /** `changed(deck)` is called when a deck's messages change. */
    constructor(private readonly changed: (deck: string) => void) {}

    add(deck: string, m: Incoming, now = Date.now()): void {
        const rest = (this.decks.get(deck) ?? []).filter((x) => (m.tag ? x.tag !== m.tag : m.text ? x.tag !== undefined || x.text !== m.text : false));
        if (m.text) rest.unshift({ ...m, id: this.nextId++, at: now });
        this.decks.set(deck, rest.slice(0, MAX_PER_DECK));
        this.changed(deck);
    }

    /** What a key shows, newest first; `keySeconds`: how long messages stay on it (0: until pressed). */
    visible(deck: string, keySeconds: number, now = Date.now()): Message[] {
        return (this.decks.get(deck) ?? []).filter((m) => now < expiry(m, keySeconds));
    }

    /** When the next visible message goes away by itself. */
    nextExpiry(deck: string, keySeconds: number, now = Date.now()): number | undefined {
        const next = Math.min(...this.visible(deck, keySeconds, now).map((m) => expiry(m, keySeconds)));
        return Number.isFinite(next) ? next : undefined;
    }

    /** A press on the key: the message is done with, on all keys of the deck; returns it. */
    acknowledge(deck: string, id: number): Message | undefined {
        const list = this.decks.get(deck);
        const message = list?.find((m) => m.id === id);
        if (!list || !message) return undefined;
        this.decks.set(
            deck,
            list.filter((m) => m.id !== id),
        );
        this.changed(deck);
        return message;
    }
}

function expiry(m: Message, keySeconds: number): number {
    const s = m.seconds ?? keySeconds;
    return s > 0 ? m.at + s * 1000 : Infinity;
}
