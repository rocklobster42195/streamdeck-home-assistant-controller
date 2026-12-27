// The connection to one Home Assistant over its WebSocket API (home-assistant-js-websocket):
// connects with a long-lived token, retries with a growing delay until HA answers, keeps every
// entity's state, reads the area/device/entity registries for the picker, calls services, and
// reports its state. Once connected, the library reconnects by itself.
// Knows nothing of Stream Deck.
import { callService, createConnection, createLongLivedTokenAuth, ERR_CANNOT_CONNECT, ERR_INVALID_AUTH, subscribeEntities, type Connection, type HassEntities, type HassEntity } from "home-assistant-js-websocket";
import { explainConnectFailure } from "./diagnose";
import { haRead } from "./entities";
import { resolveIcon, type ComponentIcons, type EntityIcons, type IconEntry } from "./icon-rules";
import { stateText, type StateTexts } from "./state-text";
import { createProxyDispatcher, fetchVia, useWebSocketVia, type Fetch, type ProxyConfig } from "./proxy";
import { parseHaUrl, type HaAddress } from "./url";

export type HaConfig = { url?: string; token?: string; proxy?: ProxyConfig };

/** The same states as the broker's; "denied": HA refused the token, retrying stops until the settings change. */
export type HaState = "unconfigured" | "invalid" | "connecting" | "online" | "offline" | "denied";

/** What the picker needs from HA's registries (only the fields HA-C reads). */
export type HaRegistry = {
    areas: { area_id: string; name: string }[];
    /** The labels the user made in HA (entities and devices carry their ids). */
    labels: { label_id: string; name: string }[];
    devices: { id: string; name: string | null; name_by_user: string | null; area_id: string | null; labels?: string[] }[];
    entities: {
        entity_id: string;
        unique_id?: string;
        device_id: string | null;
        area_id: string | null;
        entity_category: string | null;
        hidden_by: string | null;
        disabled_by: string | null;
        labels?: string[];
        /** The icon the user set on the entity in HA. */
        icon?: string | null;
        /** The integration the entity comes from, and its key in the integration's icon table. */
        platform?: string;
        translation_key?: string | null;
    }[];
};

/** How long the registries are reused before they are read again. */
const REGISTRY_MS = 60_000;

type Logger = { info(msg: string): void; warn(msg: string): void };

/** How often to ask whether HA has finished starting. */
const STARTING_MS = 3000;
/** Integrations load in bursts: read the icons and texts again once it is quiet. */
const LOADED_MS = 3000;

const MIN_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;

export class HaConnection {
    private conn: Connection | undefined;
    private configKey = "";
    private token = "";
    /** fetch for REST calls: through the proxy when one is set. */
    private fetchImpl: Fetch = fetchVia(undefined);
    /** Bumped by every configure(), so a slow attempt for old settings is dropped. */
    private attempt = 0;
    private retryTimer: ReturnType<typeof setTimeout> | undefined;
    private unsubscribe: (() => void) | undefined;
    private readonly stateListeners = new Set<() => void>();
    private readonly entityListeners = new Set<(entities: HassEntities) => void>();
    state: HaState = "unconfigured";
    address: HaAddress | undefined;
    /** Why the last attempt failed, for the status line. */
    lastError: string | undefined;
    /** What the probe found for the current settings ("ENOTFOUND", …); kept across retries. */
    private reason: string | undefined;
    private probing = false;
    /** The connection goes through the configured proxy. */
    private proxied = false;
    /** HA's version, once connected ("2026.9.4"). */
    version: string | undefined;
    entities: HassEntities = {};
    /** The unit HA is set to for temperatures; a thermostat doesn't report one itself. */
    temperatureUnit = "°C";
    private registryCache: { at: number; value: Promise<HaRegistry> } | undefined;
    /** HA's icon tables and the registry entries they need, loaded on every connect. */
    private icons: { component: ComponentIcons; entity: EntityIcons; entries: Map<string, IconEntry> } | undefined;
    /** HA's texts for states in `language` ("Bewölkt" for cloudy), loaded with the icons. */
    private texts: StateTexts = {};
    /** The language for state texts: Stream Deck's ("de", "en", …). */
    language = "en";
    private readonly iconListeners = new Set<() => void>();
    /** Events on HA's bus HA-C follows (see onEvent). */
    private readonly eventListeners: { type: string; fn: (data: Record<string, unknown>) => void }[] = [];

    /** HA answers, but is still loading its integrations. */
    private starting = false;
    private startTimer: ReturnType<typeof setTimeout> | undefined;
    private loadedTimer: ReturnType<typeof setTimeout> | undefined;

    constructor(private readonly log: Logger = console) {
        // An integration added or loaded later brings its own icons and texts
        this.onEvent("component_loaded", () => {
            if (this.starting) return;
            clearTimeout(this.loadedTimer);
            this.loadedTimer = setTimeout(() => this.reload(), LOADED_MS);
        });
    }

    /** Apply settings; reconnects only when something relevant changed (or `force`). */
    configure(config: HaConfig, force = false): void {
        const key = JSON.stringify([config.url?.trim(), config.token?.trim() ?? "", config.proxy?.url?.trim(), config.proxy?.user?.trim(), config.proxy?.password]);
        if (key === this.configKey && !force) return;
        this.configKey = key;
        this.close();
        this.token = config.token?.trim() ?? "";
        this.entities = {};
        this.version = undefined;
        this.registryCache = undefined;
        this.icons = undefined;
        this.texts = {};
        this.address = parseHaUrl(config.url);
        const dispatcher = config.proxy ? createProxyDispatcher(config.proxy) : undefined;
        this.fetchImpl = fetchVia(dispatcher);
        useWebSocketVia(dispatcher);
        this.proxied = !!dispatcher;
        this.lastError = undefined;
        this.reason = undefined;
        if (!config.url?.trim() && !config.token?.trim()) return this.setState("unconfigured");
        if (!this.address) return this.setState("invalid");
        if (!config.token?.trim()) return this.setState("unconfigured");
        void this.connect(this.address, config.token.trim(), ++this.attempt, MIN_RETRY_MS);
    }

    /** The settings are being read (the token decrypted): connecting, not "not set up". */
    waiting(): void {
        if (this.state !== "unconfigured") return;
        this.configKey = "";
        this.setState("connecting");
    }

    /** The saved token can't be read: like a refused one, it has to be entered again. */
    refuse(reason: string): void {
        this.close();
        this.configKey = "";
        this.lastError = reason;
        this.setState("denied");
    }

    /** Stop and forget the connection (plugin shutdown, tests). */
    close(): void {
        this.attempt++;
        clearTimeout(this.retryTimer);
        clearTimeout(this.startTimer);
        clearTimeout(this.loadedTimer);
        this.starting = false;
        this.unsubscribe?.();
        this.unsubscribe = undefined;
        this.conn?.close();
        this.conn = undefined;
    }

    /** The open connection, for service calls and registry lookups. */
    get connection(): Connection | undefined {
        return this.state === "online" ? this.conn : undefined;
    }

    get entityCount(): number {
        return Object.keys(this.entities).length;
    }

    /** Areas, labels, devices and entity entries; read once a minute at most. */
    registry(): Promise<HaRegistry> {
        const conn = this.connection;
        if (!conn) return Promise.resolve({ areas: [], labels: [], devices: [], entities: [] });
        if (this.registryCache && Date.now() - this.registryCache.at < REGISTRY_MS) return this.registryCache.value;
        const value = Promise.all([
            conn.sendMessagePromise<HaRegistry["areas"]>({ type: "config/area_registry/list" }),
            conn.sendMessagePromise<HaRegistry["devices"]>({ type: "config/device_registry/list" }),
            conn.sendMessagePromise<HaRegistry["entities"]>({ type: "config/entity_registry/list" }),
            // Labels came with HA 2024.4; without them the picker still works
            conn.sendMessagePromise<HaRegistry["labels"]>({ type: "config/label_registry/list" }).catch(() => []),
        ]).then(([areas, devices, entities, labels]) => ({ areas, labels, devices, entities }));
        this.registryCache = { at: Date.now(), value };
        value.catch(() => (this.registryCache = undefined));
        return value;
    }

    /**
     * Set a state through the REST API (`POST /api/states/<entity_id>`): an entity without a
     * device or unique id that lasts until HA restarts. False when not connected or refused.
     */
    async setRestState(entityId: string, state: string, attributes: Record<string, unknown>): Promise<boolean> {
        return this.rest("POST", entityId, JSON.stringify({ state, attributes }));
    }

    /** Remove a state set through the REST API. */
    async deleteRestState(entityId: string): Promise<boolean> {
        return this.rest("DELETE", entityId);
    }

    private async rest(method: "POST" | "DELETE", entityId: string, body?: string): Promise<boolean> {
        if (this.state !== "online" || !this.address) return false;
        try {
            const res = await this.fetchImpl(`${this.address.url}/api/states/${entityId}`, {
                method,
                headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
                body,
            });
            if (!res.ok && res.status !== 404) this.log.warn(`[ha] ${method} ${entityId}: HTTP ${res.status}`);
            return res.ok;
        } catch (e) {
            this.log.warn(`[ha] ${method} ${entityId}: ${String(e)}`);
            return false;
        }
    }

    /**
     * Call a service on one entity ("light", "turn_on", "light.desk"), with optional service data
     * ({ option: "eco" }); false when not connected or HA refused.
     */
    async call(domain: string, service: string, entityId: string, data?: Record<string, unknown>): Promise<boolean> {
        const conn = this.connection;
        if (!conn) return false;
        try {
            await callService(conn, domain, service, data, { entity_id: entityId });
            return true;
        } catch (e) {
            this.log.warn(`[ha] ${domain}.${service} ${entityId}: ${JSON.stringify(e)}`);
            return false;
        }
    }

    /** Call a service with its data as given (targets inside, e.g. several lights or none); false when it failed. */
    async callService(domain: string, service: string, data: Record<string, unknown>): Promise<boolean> {
        const conn = this.connection;
        if (!conn) return false;
        try {
            await callService(conn, domain, service, data);
            return true;
        } catch (e) {
            this.log.warn(`[ha] ${domain}.${service}: ${JSON.stringify(e)}`);
            return false;
        }
    }

    /** Fire an event on HA's bus; false when not connected or refused (HA only lets administrators do it). */
    async fireEvent(type: string, data: Record<string, unknown>): Promise<boolean> {
        const conn = this.connection;
        if (!conn) return false;
        try {
            await conn.sendMessagePromise({ type: "fire_event", event_type: type, event_data: data });
            return true;
        } catch (e) {
            this.log.warn(`[ha] event ${type}: ${JSON.stringify(e)}`);
            return false;
        }
    }

    /** Follow an event type on HA's bus, on this and every later connection. */
    onEvent(type: string, fn: (data: Record<string, unknown>) => void): void {
        const listener = { type, fn };
        this.eventListeners.push(listener);
        if (this.connection) this.follow(this.connection, listener);
    }

    private follow(conn: Connection, { type, fn }: (typeof this.eventListeners)[number]): void {
        conn.subscribeEvents<{ data?: Record<string, unknown> }>((e) => fn(e.data ?? {}), type).catch((e: unknown) => this.log.info(`[ha] can't follow ${type} (the token's user is no administrator?): ${JSON.stringify(e)}`));
    }

    onState(fn: () => void): () => void {
        this.stateListeners.add(fn);
        return () => this.stateListeners.delete(fn);
    }

    /**
     * The icon HA's own frontend shows for the entity ("mdi:weather-cloudy"), for its state or the
     * given one; undefined until the icon tables have loaded.
     */
    iconFor(e: HassEntity | undefined, state?: string): string | undefined {
        if (!e || !this.icons) return undefined;
        return resolveIcon(e, this.icons.entries.get(e.entity_id), this.icons.component, this.icons.entity, state ?? e.state);
    }

    /** The state (or `state`) as HA writes it in the user's language; the state itself without a text. */
    stateText(e: HassEntity, state?: string): string {
        return stateText(e, this.icons?.entries.get(e.entity_id), this.texts, state ?? e.state);
    }

    /**
     * The state or an attribute with its unit (see haRead); a state that isn't a number comes as HA
     * writes it ("Bewölkt", "Geöffnet").
     */
    read(e: HassEntity | undefined, attribute?: string): { payload?: string; unit?: string } {
        const r = haRead(e, attribute);
        if (e && !attribute?.trim() && r.payload !== undefined && !Number.isFinite(Number(r.payload))) return { ...r, payload: this.stateText(e) };
        return r;
    }

    /** Called once the icon tables and state texts have loaded (keys redraw with them). */
    onIcons(fn: () => void): () => void {
        this.iconListeners.add(fn);
        return () => this.iconListeners.delete(fn);
    }

    /** Read the registries, icons and texts again. */
    private reload(): void {
        const conn = this.connection;
        if (!conn) return;
        this.registryCache = undefined;
        void this.loadIcons(conn, this.attempt);
    }

    /**
     * HA's unit system (°C or °F); keys redraw when it isn't the one assumed. Also whether HA has
     * finished starting: it takes connections before, but then knows only the icons and texts of the
     * integrations loaded so far. Once it has started, they are read again.
     */
    private async loadConfig(conn: Connection, attempt: number): Promise<void> {
        clearTimeout(this.startTimer);
        try {
            const config = await conn.sendMessagePromise<{ unit_system?: { temperature?: string }; state?: string } | null>({ type: "get_config" });
            if (attempt !== this.attempt) return;
            const before = this.starting;
            this.starting = !!config?.state && config.state !== "RUNNING";
            if (this.starting) this.startTimer = setTimeout(() => void this.loadConfig(conn, attempt), STARTING_MS);
            else if (before) {
                this.log.info("[ha] Home Assistant has started: reading icons and texts again");
                this.reload();
            }
            const unit = config?.unit_system?.temperature;
            if (!unit || unit === this.temperatureUnit) return;
            this.temperatureUnit = unit;
            for (const fn of this.iconListeners) fn();
        } catch (e) {
            this.log.warn(`[ha] config: ${JSON.stringify(e)}`);
        }
    }

    /** Read HA's icon tables (per domain, and per integration the entities come from) and its state texts. */
    private async loadIcons(conn: Connection, attempt: number): Promise<void> {
        type Icons<T> = { resources: T };
        try {
            const reg = await this.registry();
            const platforms = [...new Set(reg.entities.map((r) => r.platform).filter((p): p is string => !!p))];
            type Texts = { resources: StateTexts };
            const noTexts = { resources: {} as StateTexts };
            const [domainTexts, entityTexts, component, ...perIntegration] = await Promise.all([
                conn.sendMessagePromise<Texts>({ type: "frontend/get_translations", language: this.language, category: "entity_component" }).catch(() => noTexts),
                conn.sendMessagePromise<Texts>({ type: "frontend/get_translations", language: this.language, category: "entity" }).catch(() => noTexts),
                conn.sendMessagePromise<Icons<ComponentIcons>>({ type: "frontend/get_icons", category: "entity_component" }),
                ...platforms.map((integration) => conn.sendMessagePromise<Icons<EntityIcons>>({ type: "frontend/get_icons", category: "entity", integration }).catch(() => ({ resources: {} as EntityIcons }))),
            ]);
            if (attempt !== this.attempt) return;
            // Added to the ones known: HA leaves out what it hasn't loaded (yet)
            this.texts = { ...this.texts, ...domainTexts.resources, ...entityTexts.resources };
            this.icons = {
                component: { ...this.icons?.component, ...component.resources },
                entity: Object.assign({}, this.icons?.entity, ...perIntegration.map((r) => r.resources)) as EntityIcons,
                entries: new Map(reg.entities.map((r) => [r.entity_id, { icon: r.icon, platform: r.platform, translation_key: r.translation_key }])),
            };
            for (const fn of this.iconListeners) fn();
        } catch (e) {
            // Older HA without the icon API: keys keep the icon attribute and their domain's icon
            this.log.warn(`[ha] icons: ${JSON.stringify(e)}`);
        }
    }

    /** Called with all entities whenever one of them changes. */
    onEntities(fn: (entities: HassEntities) => void): () => void {
        this.entityListeners.add(fn);
        return () => this.entityListeners.delete(fn);
    }

    private async connect(address: HaAddress, token: string, attempt: number, retryMs: number): Promise<void> {
        this.setState("connecting");
        let conn: Connection;
        try {
            conn = await createConnection({ auth: createLongLivedTokenAuth(address.url, token) });
        } catch (e) {
            if (attempt !== this.attempt) return;
            if (e === ERR_INVALID_AUTH) {
                this.lastError = "invalid token";
                this.log.warn(`[ha] ${address.url}: token refused`);
                return this.setState("denied");
            }
            this.lastError = e === ERR_CANNOT_CONNECT ? (this.reason ? `cannot connect (${this.reason})` : "cannot connect") : String(e);
            this.log.warn(`[ha] ${address.url}: ${this.lastError}`);
            this.setState("offline");
            this.retryTimer = setTimeout(() => void this.connect(address, token, attempt, Math.min(retryMs * 2, MAX_RETRY_MS)), retryMs);
            if (e === ERR_CANNOT_CONNECT && !this.reason && !this.probing) void this.explain(address, attempt);
            return;
        }
        if (attempt !== this.attempt) return conn.close();
        this.conn = conn;
        this.version = conn.haVersion;
        conn.addEventListener("ready", () => {
            this.lastError = undefined;
            this.setState("online");
            // HA may have been restarted or updated meanwhile: names of areas, icons and texts again
            this.registryCache = undefined;
            void this.loadConfig(conn, attempt);
            void this.loadIcons(conn, attempt);
        });
        conn.addEventListener("disconnected", () => this.setState("offline"));
        conn.addEventListener("reconnect-error", (_c, err) => {
            if (err !== ERR_INVALID_AUTH) return;
            this.lastError = "invalid token";
            this.log.warn(`[ha] ${address.url}: token refused`);
            this.close();
            this.setState("denied");
        });
        this.unsubscribe = subscribeEntities(conn, (entities) => {
            this.entities = entities;
            for (const fn of this.entityListeners) fn(entities);
        });
        this.log.info(`[ha] connected to ${address.url}${this.proxied ? " via proxy" : ""} (Home Assistant ${conn.haVersion})`);
        this.setState("online");
        // The library subscribes again by itself after a reconnect
        for (const l of this.eventListeners) this.follow(conn, l);
        // Only now: the icons need the registry, which is read through the online connection
        void this.loadConfig(conn, attempt);
        void this.loadIcons(conn, attempt);
    }

    /** Look up why the socket would not open and put it into the status line and the log. */
    private async explain(address: HaAddress, attempt: number): Promise<void> {
        this.probing = true;
        const reason = await explainConnectFailure(address.url, this.fetchImpl, this.proxied).finally(() => (this.probing = false));
        // Retries run meanwhile, so the state may be "connecting" again: only the settings count
        if (!reason || attempt !== this.attempt) return;
        this.reason = reason;
        this.lastError = `cannot connect (${reason})`;
        this.log.warn(`[ha] ${address.url}: ${this.lastError}`);
        for (const fn of this.stateListeners) fn();
    }

    private setState(state: HaState): void {
        if (state === this.state) return;
        this.state = state;
        for (const fn of this.stateListeners) fn();
    }
}
