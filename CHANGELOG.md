# Changelog

All notable changes to the Home Assistant Controller are documented here.

## [Unreleased]

## [0.1.2] — 2026-12-27

The first stable version.

### Fixed
- **After a restart of Home Assistant, some states showed in English** ("open" instead of "Offen"), and keys showed the wrong icon (a closed garage for an open one). Home Assistant takes connections before all its integrations are loaded, and the plugin asked for their texts and icons too early. It keeps the ones it has now, and reads them again once Home Assistant has started.

## [0.1.2-beta.3] — 2026-12-27

### Added
- **Transparent background for the keys.** "Background of all keys" in the settings window of every key: with **Transparent**, the background picture of your Stream Deck page shows through, and symbols and texts get a soft shadow so they stay readable. One choice for all keys of the plugin; black stays the default. Night mode darkens the picture behind the keys, too. Keys filled with a colour ("Press again", a new message) look as before.

## [0.1.2-beta.2] — 2026-12-27

### Added
- **Colours from Home Assistant.** With its colour on **Automatic** (now the default), a key or dial takes the one its entity brings: the attribute `icon_color` or `color`, or the colour a lamp shines in. Works on Switch, Value, Trigger, Multi-state and the Slider dial. Another attribute, or another entity such as a text helper with "#FF8800" or "red", can be chosen under Advanced. MQTT devices can send the colour too: `icon_color` or `color` in their JSON, or a topic and field of your choice. A colour you picked and colour ranges always win; very dark colours are made bright enough to be seen.
- **Icons move when their state changes** on the Switch, Value and Multi-state keys. Well-known ones move themselves: a lamp grows its rays, a lock's shackle swings open, a garage door and a shutter roll up, a fan spins, a switch's knob slides, a door and a window open. Every other icon zooms through to the next. Colours, frame and texts fade along. "Animations" in the settings window (Advanced) switches it off for all keys and dials.
- **Switch key: "Animated icons"** in the settings window (Appearance): a click sets the pair for on and off, pointing at one plays it.
- **Slider dial: a blind on its way** keeps the position you asked for, with where it is now under it, until it has arrived. Before, the dial jumped back to the reported position after 3 seconds. Moved by a wall switch, it shows where the blind is, with a pulsing icon.
- **Switch and Multi-state keys on a blind show how far it is** while it moves: a number that counts along, and the shutter, garage door or window in the icon moves with it. Partly open, the icon stays partly open. Other icons pulse.
- **Slider dial: the gauge glides** to a value that changes elsewhere, e.g. a lamp switched by an automation. While you turn, it follows at once.

### Changed
- **Switch keys for lamps show the lamp's colour** while it is on, if you never picked a colour for the key. Before, they were always orange. Pick a colour under Appearance to get it back.
- **Multi-state key with three or more states: short presses go through the states, holding the key selects.** Before, every press switched at once, also to the states on the way. A pulsing frame marks a choice, it fills while you hold; without holding, the key goes back after 5 seconds. A second action on the long press no longer runs on these keys. With two states a press switches as before.
- **Slider dial: a thermostat's large number is the setpoint in every look**, the room temperature stands small beside it. Before, half circle, ring and pie showed them the other way round. Every look fills up to the room temperature, with a white handle (half circle: a pointer) on the setpoint; the open ring filled up to the setpoint before.
- **While a lock or a cover without a position moves, the key still shows the state it comes from**, pulsing, and changes with the animation once it has arrived. Before, it already showed where it was going.
- **Switch key: with only an icon for on chosen, off gets the matching one** where there is a pair (a lit bulb and a dark one, an open garage and a closed one). Before, both looked the same.

### Fixed
- **Slider dial: a closed blind shows 0 %** instead of "Off"; a gate that reports no position shows Home Assistant's word for closed.
- **The released plugin no longer opens a debug port** on your computer. It was left on from development; it listened only while Stream Deck was running.
- **Multi-state key on a blind:** moved from a position that is none of the key's states, it showed "Opening" with a question mark. Now it shows how far it is. It also no longer takes a command for the position, as Homematic blinds report it.
- **OpenDeck** (Stream Deck software for Linux): the settings now show the connection status and the device lists. Before, they stayed on "connecting…" with empty lists.

## [0.1.2-beta.1] — 2026-12-26

The first beta.

### Added
- **New action "Event" (key and dial):** tells Home Assistant how it was used, for your automations: press, double press, long press, and for a dial turned left or right. It arrives as the event `ha_c_key_pressed`, without a broker. With an MQTT broker and "Show Stream Deck in Home Assistant", each key is also an `event` entity on its Stream Deck's own device.
- **New action "Message" (key):** shows messages from your automations, e.g. "The washing machine is done". A new one flashes briefly and stays until you press the key, or for the time you set. Several are kept, with a count in the corner. Send them with the event `ha_c_message` (with icon, colour, title, duration), or with `notify.send_message` over MQTT.
- **Acknowledging a message is reported back:** as the event `ha_c_message_acknowledged`, and with MQTT as an `event` entity, e.g. to take back the reminder on your phone.
- **Night mode for the keys:** with an MQTT broker and "Show Stream Deck in Home Assistant", each Stream Deck gets a switch "Night mode" and its brightness (10–100 %) in Home Assistant. It makes the keys and dials of this plugin darker; a plugin can't change the deck's own brightness or other plugins' keys. Planned: the same switch also darkens the keys of the other plugins of the family.
- Event and Message show examples to copy in their settings window, on one tab for an automation (YAML), on the other for the JS Automations add-on. They use the entities while your Stream Deck is a device in Home Assistant, otherwise the events. Events need a token that belongs to an administrator.

### Changed
- **Value key and Slider dial ask before they open, as the Switch key does.** A Value key whose press switches a lock, garage door or gate shows "Press again" before it unlocks or opens. On the Slider, a push on a closed garage door or gate asks too, and turning one up shows the position and waits for a push. Locking and closing act at once.

## [0.1.2-alpha.2] — 2026-12-26

### Added
- **Slider dial: a "Bar" look** on Stream Deck's own layout, as Elgato's dials: name, icon, value and a bar in the lamp's colour or your colour ranges. A thermostat shows both temperatures and its mode. The touch strip's own background shows through; a Panorama effect isn't shown on such a dial.
- **Long press: a second action** on the Switch, Value, Trigger and Multi-state keys ("On press" in the settings window). It switches or runs another Home Assistant entity, or sends an MQTT message. Off by default: keys without it still act the moment they are pressed; with it, a short press acts when you let go.
- **Covers stop.** A press while a cover moves stops it, the next one sends it the other way (Switch key, Slider dial, Value key's press), also when a wall switch or an automation started it. Before, a second press turned it round at once. Covers that can't stop do so as before.
- **Covers on the Multi-state key:** open, 50 % and closed, or any positions you like. The icon pulses while the cover moves, a press then stops it. Garage doors and gates ask before they open.
- **Switch key: "Ask first".** The first press shows "Press again" for 3 seconds, only a second press switches. **Automatic (the default) asks before a lock is unlocked or a garage door or gate is opened** (device class `garage` or `gate` in Home Assistant); locking and closing act at once. "Always" and "Never" are in the settings window. **Keys for locks and gates you already have need two presses to open after this update.**
- **Switch key: "Colour when off".** With a colour, a key that is off gets a tinted plate, frame and icon in it, e.g. red for a door that isn't locked; "Automatic" (the default) keeps it grey. Locks and covers name the two colours after their states (locked/unlocked, open/closed).

### Changed
- **The settings have one order for every action, what you need most first:** Device, Content (the name and the lines the key shows), Appearance (look, icon, colours), On press. Advanced, Connections and the Slider's "Panorama from Home Assistant" are folded away at the end; Connections opens by itself when a connection doesn't work. Your settings stay as they are.
- **First and second line are directly under each other, also in the short panel.** Unit and decimals sit side by side, and the second line's details show only once it is chosen. "Another entity …" in the list leads to the field for it, and "None" switches the line off in one step.
- **The Home Assistant token and the MQTT password are stored encrypted on Windows**, as the proxy password already was (DPAPI, only readable by your account on this PC). What is saved is converted at the first start. On another PC or account, enter them again. Where encryption isn't possible they stay plain text, and the field says so.
- **Multi-state key: states move down as well as up** in the list.
- Kit 0.1.0-alpha.45.

### Fixed
- **MQTT: a key showed the old state after a page change** when the device was switched meanwhile and the broker keeps no state (zigbee2mqtt's default), and the next press then did nothing. Such a state is now dropped when the key comes back or the broker reconnects, and a zigbee2mqtt device is asked for its state.
- **Locks and covers no longer show a question mark while they move:** "locking", "unlocking", "opening" and "closing" show the state the device is going to, with a pulsing icon until it is there. A jammed lock still shows the question mark.
- **Cover Light: a lamp that wasn't reachable when the key went on is no longer switched off when it goes off**, and a lamp taken out of the list while the key is on goes back to how it was.
- **Slider dial: covers without a position and fans without speeds are no longer offered**; an existing dial still switches them with a push. When Home Assistant refuses a value, the dial shows an alert and goes back.
- **Slider dial: thermostats show °F** when Home Assistant is set to it.
- **Icons, state texts and areas from Home Assistant are read again after a reconnect**, no longer only when the plugin starts.
- "Ask before sending" (Trigger key) no longer blocks the key in a multi action, where nobody can press twice.

## [0.1.2-alpha.1] — 2026-10-25

### Fixed
- **One look for all keys (kit 0.1.0-alpha.36): one symbol size, no discs behind symbols, the hourglass replaces the symbol, and every error is the same red badge in the top left corner of a key.** (From a beta tester's remark that the keys looked like they belong to different plugins.)
- **Value key: the state as the second line.** The second line was only shown with an attribute or another entity, so "attribute on top, state below" of the same entity could not be set up. The second line's picker now has "None" and "State" as separate choices (same for the Switch key's value line). The settings window lists the first line, the second line, then the display.
- **"cannot connect" now says why.** The status line and the log add the reason (unknown host, certificate, timeout, proxy login refused, …).
- **Wording: Home Assistant first.** The plugin description and the "set up" hint on a key no longer talk about MQTT only.
- **Cover Light key: no dimming while the music is paused.** The key kept the cover's colour at half brightness during a pause; the lamps never changed, so it showed something that wasn't there. It shows the colour as it is.
- **Fixed: A new cover's colour reached the Panorama late: the colour fade took four seconds instead of one (kit 0.1.0-alpha.23).**
- **Fixed: Cover Light started a light effect (candle, fireplace) when switched off.** The key now remembers each lamp's brightness and colour itself and puts them back with plain light commands, never with an effect. Home Assistant's own snapshot also stored a lamp's "effect", which for Zigbee2MQTT lamps is stale and started a Hue effect on a lamp that had been steady white. A key that was already on when you update still switches off with the old snapshot, once.
- **Fixed: a dial in a shared Panorama stayed black** after its plugin (or another one in the row) restarted, until the plugin leading the row restarted too (kit 0.1.0-alpha.7).

### Added
- **Value key: "Colour the icon too"** (Colours section). The icon takes the colour of the range the value is in, in all three looks. Off by default.
- **Proxy for Home Assistant.** Behind a company proxy that Windows picks up for browsers but this plugin does not, enter the proxy and its basic-auth login in the Home Assistant card (folded away until needed); the WebSocket API and REST go through it. On Windows the proxy password is stored encrypted (DPAPI, only readable by your account on this PC); where that isn't possible it is stored as plain text and the field says so.
- **Slider dial: "Lamp colour in the effect" switch** (Panorama section). A light's colour colours the whole row's effect, also the other plugins' dials; with the switch off, the effect keeps the colours chosen in the Panorama. On by default, as before.
- **Diagnostics in the settings window:** a collapsed field at the end with the end of the plugin's log (warnings and errors marked, a filter), a small copy icon at the top right that copies a report (versions of the plugin, Stream Deck and the other plugins, then the log; tokens, passwords and e-mail addresses hidden), "Show log file" (opens the file manager) and "Report an issue" (copies the report and opens the issue page).
- **Slider dial on a light: settings mode and preset.** A tap on the touch strip recalls the light's **preset**, a long tap saves the light's state as the preset (on/off, brightness, colour temperature or colour, running effect). A long push opens the **settings mode** with the levels the lamp can do: colour temperature, hue, saturation and the lamp's effects as a vertical list. Push steps to the next level (in the effect list it starts the marked effect), a tap goes back, and the dial goes back by itself after 10 seconds. A lamp that only dims behaves as before, except that a tap now recalls the preset instead of switching it. Turning fast moves further per notch (brightness and colour temperature; a pause or the other direction starts over). **The ring wears the lamp's colour** (its colour, else the white of its colour temperature) and shows the running effect or the colour temperature in a small line; "Fixed ring colour" in the settings keeps the old fixed colour, and colours or colour ranges chosen under Colours always win.
- **Stream Deck in Home Assistant: two more entities.** "Stream Deck" (`binary_sensor.ha_c_stream_deck`, connectivity, under the device's diagnostics) is on while Stream Deck runs with HA-C and goes off when it stops (the broker's last will). The switch "Cover light" (`switch.ha_c_cover_light`) is on while a Cover Light key is on; switching it in Home Assistant switches the deck's Cover Light keys (those HA-C knows: shown since the start, or on before).
- **Cover Light: on/off in Home Assistant.** The "Cover colour" sensor also says whether a Cover Light key is on (`cover_light`) and which lamps it drives (`cover_light_lamps`), so automations can ask. Keys that are on are remembered: after a restart their lamps follow again, even while the key's page isn't shown (a key not seen for a day is forgotten). The lamp list has a search field (kit 0.1.0-alpha.20).
- **New key "Cover Light":** lamps in Home Assistant light up in the cover colour of what plays on the deck (the active player, apps too, or one you pick) and change with every track. A press switches it on (Home Assistant first takes a snapshot of the lamps) or off (the lamps go back to how they were). The key shows the cover's colour like the other keys; the lamps get it vivid (pale covers made more saturated, grey ones warm white); only lamps that are on are recoloured, so one you switched off stays off. Transition 0–10 s, brightness kept or fixed. A key that is on keeps working on another page.
- **Stream Deck in Home Assistant** (opt-in in the settings window, under the connections; off by default): with an MQTT broker the device "HA-C on <PC>" appears in Home Assistant, with the sensor **"Cover colour"**: the colour of the deck's active player (MA-C, SO-C, SA-C) as hex, with `rgb_color`, `hs_color`, player, title, artist, service and `playing` as attributes, settled for a second so a track change doesn't flash. Without a broker, `sensor.ha_c_cover_color` is set through Home Assistant's REST API instead (no device; gone after an HA restart until the colour changes). Switching it off removes the device and the sensor.
- **Value key: open ring** as a third look (next to Text and Half circle): the value in the middle, the colour ranges as faint bands on the ring, minimum and maximum at its ends, the second value, name or icon in the opening — e.g. a CO2 key from green to red.
- **One Panorama per row:** the Slider's Panorama section (in the settings window) chooses the effect for the whole row of dials, also over MA-C's and XR-C's dials, shows the row's dials with a checkbox each (unchecked: no effect behind that dial, it runs on behind the others) and the effect's settings once for the row; the short panel shows one line. Replaces "Like the neighbour". The fields for colour, speed and density from HA moved to "Panorama from Home Assistant".
- **The Panorama behind a Slider dial follows Home Assistant:** colour from any entity (a lamp's colour, a text helper with "#FF8800", "255,136,0" or "red", or an attribute; empty: the dial's own lamp as before, "none": no colour), speed and density from number entities (From/To, else the helper's own range, else 0–100). Values from HA win over picked ones across the whole Panorama, also over other plugins' dials; turning an effect dial counts until the value in HA changes. Replaces the "Colour from the light" toggle.

### Changed
- **The family's key look** (the kit's key style, as MA-C): a switched-on key gets a tinted plate and a rounded frame in its colour; names are bold captions, white by default (readable on every colour) or in the key's colour ("Name in the key's colour" in the window), cut with "…" when too long. A Value key whose press switches something looks the same: on = plate, frame and icon in the colour; off = a grey icon.
- **A Stream Deck title replaces HA-C's name:** while you type a title in Stream Deck, the key draws no name of its own, so the two never overlap.
- Shorter settings panels: icon pickers move to the settings window ("Icons"); the Trigger key's "Ask first" gets its own section; the Multi-state panel shows its states in one line, a click opens the window at them.
- A typed zigbee2mqtt topic suggests `…/availability` only when something is there (availability may be off for the device).
- The half circle on the dial no longer draws the icon over the name.
- Keys confirm in their own colour instead of Stream Deck's green check: a disc grows, a white check mark draws itself (Trigger in its colour, Yellow Sea by default); errors show an exclamation mark on red instead of the yellow triangle. The Slider dial shows the red alert on its touch strip too.
- A key that isn't set up yet says so under its blue "Set up …" button (pick a device, or set it up with a topic).
- The device picker also finds entities by their kind, in German and English: "Thermostat" or "Heizung" finds every climate entity, "Rollladen" every cover, "Lampe" every light.
- The device picker also finds HA entities by their labels (and their device's labels), as it does by area.
- The device picker lists up to 300 entities without a search (was 80), so entities without an area at the end aren't cut off.
- Numbers on keys and dials use Stream Deck's language: "19,4 °C" in German. What goes to a device keeps the point; IP addresses and versions stay as they are.
- Value key with an icon: the icon large at the top and two lines under it (value and second value, or name and value), as other HA plugins show it; long names end in "…".
- Keys use the family's plain, large icons: 112 px without text (as in MA-C), 88 px with a name; no glow circle behind a switched-on icon.
- The settings window fits Stream Deck's fixed 500 × 650 window: no page title, the menu is one wrapping bar at the top with short names.
- The connection cards show "Connect" only to try again after a failure; changed settings connect by themselves.
- The settings say "MQTT broker" and "MQTT device", to keep MQTT apart from the Home Assistant connection.
- MQ-C (MQTT Controller) becomes **HA-C, Home Assistant Controller**: one plugin for Home Assistant and MQTT. New plugin id `de.boriskemper.ha-controller`, logo on Endeavour blue. Nothing was published as HA-C, so no settings move.

### Added
- **Panorama effects behind the Slider dial** (the kit's effects, shared over deckbus): "Background" in the settings window — like the neighbour (default: takes the effect of the dial next to it, also MA-C's or XR-C's, so one Panorama runs across plugins; the leftmost dial's plugin runs it), no effect, or an effect. The colour can follow the light's colour, and an HA entity (e.g. power) can move the effect like music does. Tight scrims behind ring and text, the effect stays visible around them.
- **Value key press with Home Assistant:** "Switch" toggles another HA entity (a light, plug, lock …; on and off look as on the Switch key), "Trigger" runs a scene, script, button or automation. The press choice's third tile is called "Trigger" now.
- **Slider dial looks:** the open ring (Home Assistant's style, the kit's `openRing`) is the default now: the value with a handle, the unit raised, "Off" while off; a thermostat shows its setpoint, a dot and the room temperature in the gap, and its mode on top. Half circle, ring (MA-C) and **pie** (Sonos Controller) stay to choose.
- **Colour picker** (from the kit) everywhere a colour is chosen, including the Multi-state states and the colour ranges: 17 standard colours, recent colours, colour wheel with brightness, hex and R/G/B.
- Slider dial on a thermostat: a push steps through its modes (auto → heat → off, as HA lists them); the mode shows in the corner in HA's words, the dial dims while off.
- **States in your language:** an HA state that isn't a number shows as HA writes it, in Stream Deck's language ("Bewölkt" for cloudy, "Geöffnet" for an open door), also for the states of a Multi-state key; HA's own texts (`frontend/get_translations`).
- **HA's own icons, also the changing ones:** keys show the icon Home Assistant shows (an icon set in HA, the icon attribute, or HA's icon tables by integration and device class), following the state and value: the weather's condition, a battery's level, a lock open or closed. Lights on the Switch key keep the bulb that lights up.
- **No name on a key:** "No name" under the name field hides it, also the one from Home Assistant; an empty name field shows HA's.
- **Slider dial with Home Assistant:** lights (brightness in %, 0 % switches off), fans (speed), covers (position) with push to switch on and off; thermostats (setpoint within HA's limits, room temperature on the arc); `number` / `input_number` with their own range, step and unit. Lights that can only switch stay off the dial.
- The half circle on the dial sits a little higher, so the range under its ends is easy to read.
- **Multi-state key with Home Assistant:** steps through the options of a select or input select (`select_option`); picking one fills in the states from its options, each with a colour.
- The settings window has a menu on the left with the sections this key shows; the one in view is highlighted, a click scrolls to it.
- The **Publish** key is now called **Trigger** ("Auslösen" in German); existing keys keep working.
- **Trigger key with Home Assistant:** runs a scene (`scene.turn_on`), script (`script.turn_on`), button or input button (`press`) or automation (`automation.trigger`); a check mark when HA accepted the call, an alert when it refused. "Confirm" (press twice) works for both sources.
- HA keys without an icon of their own get their domain's (a scene's palette, a script, a lock, a fan, …); lights keep the bulb.
- **HA attributes:** a Value key on an HA entity can show one of its attributes instead of the state (e.g. a thermostat's `current_temperature`; brightness in %), picked from a list with the current values.
- **Second line on the Value key:** a second, smaller value under the first (text look) or at the bottom (gauge), from another HA entity or attribute, or another MQTT topic, with its own unit and decimals.
- The Switch key's value line works with HA too: an attribute of the key's entity (e.g. the brightness) or another entity (e.g. the plug's power).
- **Settings window:** the key's settings stay short (device, display, "More settings …" or "Set up …", one status line per connection); everything else opens in a roomy window (MQTT topics, colour ranges, press action, advanced, both connections). The window is the same page in a bigger frame and uses the settings panel's connection; it closes with the panel. When it can't open, the panel shows everything itself.
- **Every key has a source:** a Home Assistant entity or MQTT topics. Switch and Value keys can show HA entities: lights, switches, input booleans, fans, sirens, humidifiers, locks and covers on the Switch key (turned on and off through HA's services, shown at once, back after 3 s without confirmation), sensors, binary sensors, numbers and the like on the Value key (with HA's unit). Name and icon come from HA unless set on the key; unavailable entities look offline. Keys with topics stay on MQTT; a new key starts with HA when it is set up.
- **One device picker for both sources:** HA entities by area (with their device) and MQTT discovery entities by device, each with an HA or MQTT badge, plus "Topic by hand". For an HA key the MQTT sections are hidden.
- **Home Assistant connection** (card in every key's settings): address and long-lived token, search on the network (zeroconf), status with HA's version and the number of entities; reconnects by itself, a refused token stops retrying. The WebSocket API through `home-assistant-js-websocket`.
- A source that isn't set up while the other one is folds away to one line ("Not set up · Optional").
- deckbus `status` covers both sources: online when Home Assistant or the broker is.
- zigbee2mqtt devices show their state right away: zigbee2mqtt keeps no state on the broker, so HA-C asks such a device once (`…/get`) when nothing is known about it.
- **Switch** key: switches a device between two values and shows its state (icon and colour per state, a name). Shows the new state at once and goes back if the device doesn't confirm within 3 s. Offline look while the broker is unreachable or the device reports itself unavailable. Keys without a state topic send on and off by turns.
- **Value** key: a value with its unit as large text or on a half-circle gauge, coloured by your colour ranges (base colour plus "from …" ranges, previewed in the settings); decimals as sent or rounded; text values shown as they are; offline look.
- Switch key: on/off values are recognised without settings (`ON`/`OFF`, `true`/`false`, `1`/`0`, `open`/`closed`), and commands use the device's own words (an ioBroker Homematic lamp that reports `true` gets `false`). Optional value line under the icon (e.g. the power), whose colour ranges can colour the icon while on.
- Value key: optional press action: switch something on and off (framed while on) or send a fixed payload.
- **Publish** key: sends a fixed payload on every press; optionally asks for a second press first (armed for 3 s).
- **Multi-state** key: steps through a list of states (value, name, icon, colour each), shows the reported one with dots for its position, confirms or goes back after 3 s; the settings take the device's current value into the list in one click.
- **Slider** dial: rotate to set a value (min, max, step; template like `{"brightness":{value}}`), the latest value sent at most every 150 ms, confirmed or back after 3 s; half circle with colour ranges or ring; optional actual value (thermostat: the arc shows the room temperature, a marker the setpoint); push or tap switches something on and off (dimmed with "Off" while off) or sends a payload. "Show in percent" shows any device range (0–254, 0–255, 0–100) as 0–100 %.
- Finding topics: **Browse** (all topics as a tree with values) and **Listen** (switch the device within 10 s, pick from the topics that changed; busy topics last, command topics left out) under every topic field. **Test** ("Switch once") on the Switch key and the press actions: shows whether the device confirmed within 3 s, or what was sent and what the state topic says.
- **Home Assistant discovery:** every action's settings start with a device picker (shown when the broker has discovery configs): search, pick, and topics, values, JSON fields, availability, icon and name are filled in. Understands full and abbreviated configs, the "~" base topic, JSON lights with brightness scale, value templates like `{{ value_json.x }}` (also with filters and true/false tests) and command templates with `{{ value }}`. Lights fit the Switch key and the Slider dial (in percent, push = on/off); thermostats (`climate`) fit the Slider dial with the room temperature as the actual value.
- Payloads: plain text or a field of a JSON payload (`state`, `color.x`); on/off values compared without case; publish templates like `{"state":"{value}"}`; separate values to send (Shelly Gen2: reports `true`, takes `on`); retain and QoS.
- **Topic help** in the settings: a live search over every topic on the broker with its current value; recognised schemes (zigbee2mqtt, Tasmota, Shelly Gen1 and Gen2+, ESPHome, `…/state` → `…/set`) fill in the command topic, field, values and availability in one click; the fields of a JSON payload can be picked by clicking them.
- **Broker** card in every key's settings: address (`mqtt://`, `mqtts://`, `ws://`, `wss://`, or a bare host), login, self-signed certificates, Connect. One broker for all keys, a client id kept across restarts, reconnects with a growing delay, a clear "Access denied".
- **deckbus:** HA-C tells other plugins whether the broker is reachable (`status`) and where its keys are (`actions`).
