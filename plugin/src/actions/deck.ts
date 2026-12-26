// The Stream Deck an action sits on, as Home Assistant should know it.
import type { Action } from "@elgato/streamdeck";
import type { Deck } from "../ha-device/decks";

/** Stream Deck's device types (0, 1, …) as their product names. */
const MODELS = ["Stream Deck", "Stream Deck Mini", "Stream Deck XL", "Stream Deck Mobile", "Corsair G Keys", "Stream Deck Pedal", "Corsair Voyager", "Stream Deck +", "SCUF Controller", "Stream Deck Neo", "Stream Deck Studio", "Virtual Stream Deck", "Galleon 100 SD", "Stream Deck + XL"];

export function deckOf(device: Pick<Action["device"], "id" | "name" | "type">): Deck {
    const model = MODELS[device.type] ?? "Stream Deck";
    return { id: device.id, name: device.name?.trim() || model, model };
}
