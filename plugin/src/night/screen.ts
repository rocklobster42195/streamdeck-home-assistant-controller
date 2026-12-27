// How HA-C's actions draw: through the night mode (night.ts), one for the whole plugin.
import type { DialAction, FeedbackPayload, KeyAction } from "@elgato/streamdeck";
import type { JsonObject } from "@elgato/utils";
import { keyBackground, onKeyBackground, transparentKey } from "@rocklobster42195/streamdeck-kit";
import { deckKey } from "../ha-device/decks";
import { Night } from "./night";

export const night = new Night((key) => (keyBackground() === "transparent" ? transparentKey(key) : undefined) ?? key);
onKeyBackground(() => night.redrawKeys());

export function showKey<S extends JsonObject>(action: KeyAction<S>, image: string | undefined): Promise<unknown> {
    return night.show(action.id, deckKey(action.device.id), image, (p) => action.setImage(p as string | undefined));
}

export function showDial<S extends JsonObject>(action: DialAction<S>, feedback: FeedbackPayload): Promise<unknown> {
    return night.show(action.id, deckKey(action.device.id), feedback, (p) => action.setFeedback(p as FeedbackPayload));
}
