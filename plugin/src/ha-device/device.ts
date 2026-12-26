// The plugin's one HaDevice (see ha-device.ts), switched by the global setting `haDevice`.
import { hostname } from "node:os";
import streamDeck from "@elgato/streamdeck";
import { hacPlayers } from "../bus/hac-players";
import { ha } from "../ha/connection";
import { broker } from "../mqtt/connection";
import { DeckEntities, type StoredDecks } from "./decks";
import { HaDevice } from "./ha-device";
import { bridgeTopics } from "./discovery";

let nodeId: string | undefined;

const info = () => (nodeId ? { nodeId, host: hostname(), version: streamDeck.info.plugin.version, language: streamDeck.info.application.language || "en" } : undefined);

export const haDevice = new HaDevice({
    board: hacPlayers,
    broker,
    ha,
    info,
});

/** The decks with their Event and Message keys; made after haDevice, whose device they are linked to. */
export const deckEntities = new DeckEntities({ broker, info });

/** From the global settings; call before configuring the broker, which needs the last will. */
export function configureHaDevice(enabled: boolean, clientId: string, decks: StoredDecks | undefined): void {
    nodeId = clientId;
    haDevice.setEnabled(enabled);
    deckEntities.restore(decks);
    deckEntities.setEnabled(enabled);
}

/** The broker's last will while the device is on: the bridge goes "offline" in HA. */
export function haDeviceWill(enabled: boolean, clientId: string) {
    return enabled ? { topic: bridgeTopics(clientId).status, payload: "offline", retain: true } : undefined;
}
