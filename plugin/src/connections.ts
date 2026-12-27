// The plugin's two sources, set up in Stream Deck's global settings: Home Assistant (address and
// long-lived token) and the MQTT broker (address, login, client id kept across restarts). Either
// one may stay unconfigured. The token and the passwords are stored encrypted (../secret.ts); only
// this file handles them: the PI sends a new one as a message and never gets one back.
import streamDeck from "@elgato/streamdeck";
import type { JsonObject } from "@elgato/utils";
import { keyBackground, setKeyBackground } from "@rocklobster42195/streamdeck-kit";
import { ha } from "./ha/connection";
import { transitions } from "./transition/shared";
import { configureHaDevice, deckEntities, haDeviceWill } from "./ha-device/device";
import type { StoredDecks } from "./ha-device/decks";
import { newClientId } from "./mqtt/broker";
import { protectSecret, unprotectSecret, unprotectSecrets } from "./secret";
import { broker } from "./mqtt/connection";

export type GlobalSettings = {
    /** "192.168.1.20", "http://homeassistant.local:8123", "https://ha.example.org", … */
    haUrl?: string;
    /** A long-lived access token from the HA user profile, encrypted (see SECRETS). */
    haTokenProtected?: string;
    haToken?: string;
    /** A proxy for Home Assistant ("proxy.company.local:8080"), with a basic-auth login if it asks for one. */
    proxyUrl?: string;
    proxyUser?: string;
    proxyPasswordProtected?: string;
    proxyPassword?: string;
    /** "192.168.1.10", "mqtts://broker:8883", "ws://host:9001/mqtt", … */
    brokerUrl?: string;
    brokerUser?: string;
    brokerPasswordProtected?: string;
    brokerPassword?: string;
    allowSelfSigned?: boolean;
    /** Generated once ("hac-1a2b3c4d") so the broker recognises the plugin. */
    clientId?: string;
    /** "Stream Deck in Home Assistant anzeigen": the bridge device and its sensors (off by default). */
    haDevice?: boolean;
    /** "Symbole animieren": icons move when their state changes (on unless switched off). */
    animateIcons?: boolean;
    /** The background of all keys: "black" (default) or "transparent". */
    keyBackground?: string;
    /** Coverlicht keys that are on, so they go on after a restart (id → settings, last seen). */
    coverLights?: Record<string, { settings: JsonObject; seen: number }>;
    /** The Event and Message keys seen, by deck: they stay in HA while their page isn't shown. */
    haDecks?: StoredDecks;
} & JsonObject;

/**
 * The secrets. Each is stored as "<name>Protected", encrypted for this Windows account ("dpapi1:…";
 * "" once removed), or under its own name in clear text where it can't be encrypted (and from
 * before it was).
 */
export const SECRETS = ["haToken", "brokerPassword", "proxyPassword"] as const;
export type SecretName = (typeof SECRETS)[number];
const formOf = (name: SecretName) => `${name}Protected` as const;

let current: GlobalSettings = {};
/** Whether the stored settings were read: nothing may be written before (it would replace them). */
let loaded = false;

/** Call after streamDeck.connect(): reads the settings (creating the client id once) and connects. */
export async function startConnections(): Promise<void> {
    // HA writes states in Stream Deck's language ("Bewölkt" rather than "cloudy")
    ha.language = streamDeck.info.application.language || "en";
    streamDeck.settings.onDidReceiveGlobalSettings<GlobalSettings>((ev) => apply(ev.settings));
    const settings = { ...(await streamDeck.settings.getGlobalSettings<GlobalSettings>()) };
    if (!settings.clientId) {
        settings.clientId = newClientId();
        await streamDeck.settings.setGlobalSettings(settings);
    }
    apply(settings);
    loaded = true;
    // Keys that appeared before the settings were read are saved now
    const saveDecks = (haDecks: StoredDecks) => saveGlobalSettings({ haDecks });
    deckEntities.onChange = saveDecks;
    if (JSON.stringify(deckEntities.stored) !== JSON.stringify(current.haDecks ?? {})) saveDecks(structuredClone(deckEntities.stored));
    void protectStoredSecrets();
}

/** The global settings as last seen. */
export function globalSettings(): GlobalSettings {
    return current;
}

/** Stores plugin-owned global settings (the PI keeps its own fields). */
export function saveGlobalSettings(patch: Partial<GlobalSettings>): void {
    // Before the stored settings are read, writing would wipe the connections (restore() saves later)
    if (!loaded) return;
    current = { ...current, ...patch };
    void streamDeck.settings.setGlobalSettings(current);
}

/** Try the broker again now (its card's "Connect" button, or after "access denied"). */
export function reconnectBroker(): void {
    connect({ broker: true });
}

/** Try Home Assistant again now (its card's "Connect" button, or after a refused token). */
export function reconnectHa(): void {
    connect({ ha: true });
}

function apply(settings: GlobalSettings): void {
    // The PI may save global settings without the client id it doesn't know about, or with an old
    // copy of the Coverlicht keys and decks (only the plugin writes those): keep ours
    // The secrets are the plugin's too (the PI sends them as a message, never as a setting)
    const secrets = Object.fromEntries(SECRETS.flatMap((n) => [n, formOf(n)]).map((k) => [k, current[k] ?? settings[k]]));
    current = {
        ...settings,
        clientId: settings.clientId || current.clientId,
        coverLights: current.coverLights ?? settings.coverLights,
        haDecks: current.haDecks ?? settings.haDecks,
        ...secrets,
    };
    transitions.enabled = current.animateIcons !== false;
    setKeyBackground(current.keyBackground);
    transitions.bare = keyBackground() === "transparent";
    connect();
    if (current.clientId) configureHaDevice(!!current.haDevice, current.clientId, current.haDecks);
}

/** Counts connect() calls, so a slow decryption for old settings is dropped. */
let epoch = 0;
/** Encrypted form → secret, so settings changes don't start PowerShell again. */
const decrypted = new Map<string, string>();
/** Secrets just entered, used before they are encrypted and saved. */
const entered = new Map<SecretName, string>();

/** A secret in clear text; undefined when there is none, or when it can't be read (see `unreadable`). */
function secret(name: SecretName): string | undefined {
    const fresh = entered.get(name);
    if (fresh !== undefined) return fresh || undefined;
    const form = current[formOf(name)];
    return form ? decrypted.get(form) : current[name] || undefined;
}

/** A saved secret that hasn't been decrypted (yet). */
function unreadable(name: SecretName): boolean {
    const form = current[formOf(name)];
    return !entered.has(name) && !!form && !decrypted.has(form);
}

/** Connect both sources with the current settings, once their secrets are decrypted. */
function connect(force: { ha?: boolean; broker?: boolean } = {}): void {
    const mine = ++epoch;
    const forms = SECRETS.filter(unreadable).map((n) => current[formOf(n)]!);
    if (!forms.length) return configure(force);
    if (current.haUrl?.trim() && (unreadable("haToken") || unreadable("proxyPassword"))) ha.waiting();
    if (current.brokerUrl?.trim() && unreadable("brokerPassword")) broker.waiting();
    void unprotectSecrets(forms).then((plain) => {
        for (const [form, value] of plain) decrypted.set(form, value);
        if (mine !== epoch) return;
        for (const n of SECRETS.filter(unreadable)) streamDeck.logger.warn(`[settings] ${n} can't be decrypted (saved by another account or PC?): enter it again`);
        configure(force);
    });
}

function configure(force: { ha?: boolean; broker?: boolean }): void {
    const s = current;
    const lost = "saved for another account or PC";
    if (s.haUrl?.trim() && unreadable("haToken")) ha.refuse(lost);
    else ha.configure({ url: s.haUrl, token: secret("haToken"), proxy: { url: s.proxyUrl, user: s.proxyUser, password: secret("proxyPassword") } }, force.ha);
    if (s.brokerUrl?.trim() && unreadable("brokerPassword")) return broker.refuse(lost);
    const clientId = s.clientId || newClientId();
    broker.configure({ url: s.brokerUrl, user: s.brokerUser, password: secret("brokerPassword"), allowSelfSigned: s.allowSelfSigned, clientId, will: haDeviceWill(!!s.haDevice, clientId) }, force.broker);
}

/** Encrypts a secret and reads it back: only then may the clear text go. */
async function protect(plain: string): Promise<string | undefined> {
    const form = await protectSecret(plain);
    if (!form || (await unprotectSecret(form)) !== plain) return undefined;
    decrypted.set(form, plain);
    return form;
}

/** Encrypt secrets that were saved in clear text (before encryption, or where it wasn't possible). */
async function protectStoredSecrets(): Promise<void> {
    await Promise.all(
        SECRETS.map(async (name) => {
            const plain = current[name];
            if (!plain) return;
            // Both: a settings panel saved its old copy once more; the encrypted one counts
            if (current[formOf(name)]) return saveGlobalSettings({ [name]: "" });
            const form = await protect(plain);
            // Another one was entered meanwhile
            if (!form || current[name] !== plain || entered.has(name)) return;
            saveGlobalSettings({ [formOf(name)]: form, [name]: "" });
            streamDeck.logger.info(`[settings] ${name} is now stored encrypted`);
        }),
    );
}

/** The PI's request to store (or, empty, remove) a secret; it never sits in a setting the PI writes. */
export async function setSecret(name: SecretName, value: string): Promise<void> {
    if (!loaded) return;
    // A broker's password may start or end with a space
    const plain = name === "brokerPassword" ? value : value.trim();
    entered.set(name, plain);
    // Connect at once; encrypting takes a second or two
    connect(name === "brokerPassword" ? { broker: true } : { ha: true });
    const form = plain ? await protect(plain) : undefined;
    // Changed once more meanwhile: that call saves
    if (entered.get(name) !== plain) return;
    saveGlobalSettings({ [formOf(name)]: form ?? "", [name]: form ? "" : plain });
    entered.delete(name);
}

export type SecretStates = Record<SecretName, { set: boolean; encrypted: boolean }>;

/** What the PI shows of the secrets: whether there is one, and whether it is encrypted. */
export function secretStates(): SecretStates {
    const state = (n: SecretName) => ({ set: !!current[formOf(n)] || !!current[n], encrypted: !!current[formOf(n)] });
    return { haToken: state("haToken"), brokerPassword: state("brokerPassword"), proxyPassword: state("proxyPassword") };
}
