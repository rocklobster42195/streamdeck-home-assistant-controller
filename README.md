# HA-C — Home Assistant Controller for Stream Deck

Switch and show your smart home on your Stream Deck: lights, plugs, sensors, scenes, thermostats, blinds. HA-C talks to **Home Assistant** directly, and to **any MQTT broker** as a second source (zigbee2mqtt, Tasmota, Shelly, ESPHome, ioBroker, Node-RED …). Pick a device by name, room or label; HA-C fills in the rest and draws the key the way Home Assistant shows it: its icon, its state text, its colours.

[![Latest, beta included](https://img.shields.io/github/v/release/rocklobster42195/streamdeck-home-assistant-controller?include_prereleases&label=latest&color=005DA0)](https://github.com/rocklobster42195/streamdeck-home-assistant-controller/releases)
[![Ko-fi](https://img.shields.io/badge/support-Ko--fi-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/rocklobster42195)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> **Disclaimer:** This is an independent, community-made plugin. It is not affiliated with, endorsed by, or officially connected to Home Assistant, the Open Home Foundation or Elgato in any way. Home Assistant is a trademark of the Open Home Foundation.

**Looking for something simpler?** If you only use Home Assistant and want a lean, proven plugin, have a look at the [Home Assistant plugin by cgiesche](https://github.com/cgiesche/streamdeck-homeassistant): it has been around for years and does the basics very well. HA-C's focus is different: Home Assistant and MQTT side by side, gauges and dials, a short settings panel with a settings window for the details, and working together with the other plugins of its family.

**Status:** beta, in daily use on a Stream Deck +. Switch, Value, Trigger, Multi-state and Slider work with Home Assistant entities and with MQTT topics; Cover Light, Event and Message need Home Assistant. The plugin speaks English and German.

<img src="docs/screenshots/overview.png" width="800" alt="HA-C on a Stream Deck +: switch keys for lamps, value keys with a number, a gauge and an open ring, a power key, a garage and a scene key, and four dials: a lamp and a thermostat on an open ring, a blind on a ring, and a lamp with the bar look"/>

*The picture comes from the simulator with invented lamps, sensors and a blind (`npm run showcase`).*

## Contents

- [Quick start](#quick-start)
- [Actions](#actions)
- [The settings: short panel and settings window](#the-settings-short-panel-and-settings-window)
- [Picking a device](#picking-a-device)
- [Names, icons and colours](#names-icons-and-colours)
- [Your Stream Deck in Home Assistant](#your-stream-deck-in-home-assistant)
- [Night mode](#night-mode)
- [Panorama effects behind the dials](#panorama-effects-behind-the-dials)
- [Connecting to Home Assistant](#connecting-to-home-assistant)
- [Connecting to your MQTT broker](#connecting-to-your-mqtt-broker)
- [Home Assistant or MQTT?](#home-assistant-or-mqtt)
- [Works with other plugins (deckbus)](#works-with-other-plugins-deckbus)
- [Troubleshooting](#troubleshooting)
- [Planned](#planned)
- [Development](#development)
- [Part of a family](#part-of-a-family)
- [Ideas and feedback](#ideas-and-feedback)
- [Support](#support)
- [Credits and licence](#credits-and-licence)

## Quick start

1. **Install** HA-C and drag a **Switch** key onto your Stream Deck.
2. **Connect Home Assistant:** in the key's settings press **Set up …**, then in **Connections** enter your Home Assistant address and a long-lived access token ([how](#connecting-to-home-assistant)). You do this once; every key uses it.
3. **Pick a device:** type part of its name or its room, e.g. "living room", and click the entity. Done: the key shows it and switches it.

Everything else is optional and waits behind **More settings …**.

## Actions

| Action | Kind | For |
|---|---|---|
| [Switch](#switch-key) | key | lights, plugs, fans, locks, anything with on and off |
| [Value](#value-key) | key | a temperature, power, humidity, a door, the weather |
| [Trigger](#trigger-key) | key | a scene, script, button or automation; a fixed MQTT command |
| [Multi-state](#multi-state-key) | key | stepping through a list: a fan's speeds, a heating mode, scenes |
| [Slider](#slider-dial-stream-deck--only) | dial | brightness, a thermostat's setpoint, a blind's position, a number |
| [Cover Light](#cover-light-key) | key | lamps in the cover colour of the music that is playing |
| [Event](#event-key-and-dial) | key, dial | starting your own automations: press, double press, long press, turning |
| [Message](#message-key) | key | messages from Home Assistant, e.g. that the washing machine is done |

### Switch *(key)*

Switches a light, plug or anything else with two states, and shows the state the device reports.

- **On:** a tinted plate and a rounded frame in the key's colour ([from Home Assistant](#names-icons-and-colours) or Yellow Sea, unless you pick one), the icon in that colour. **Off:** grey, or the same in a colour of its own (**Colour when off**), e.g. red for a door that isn't locked. **Unavailable:** dimmed with a red cloud.
- After a press the key shows the new state at once. If the device doesn't confirm within 3 seconds, the key goes back, so it never shows something that didn't happen.
- **Value line (optional):** a second value under the icon, e.g. the plug's power "42 W", from the same device or another one, also from an attribute. With colour ranges the key takes the colour of the range the value is in (green, red from 1000 W).
- **Ask first:** unlocking a lock or opening a garage door or gate takes a second press within 3 seconds ("Press again"); locking and closing act at once. In the settings window you can have a key always ask, or never. *How it works:* garage doors and gates are recognised by their device class in Home Assistant (`garage`, `gate`). In a multi action the key never asks.
- **Covers stop:** a press while a blind, awning or door moves stops it, the next press sends it the other way. This also works for a movement started elsewhere (a wall switch, an automation). *How it works:* Home Assistant has to report "opening"/"closing" and the cover has to support stopping (`cover.stop_cover`); one that can't stop turns round as before.
- **With Home Assistant:** lights, switches, input booleans, fans, sirens, humidifiers, locks and covers. *How it works:* HA-C calls the entity's own service (`light.turn_on` / `turn_off`, `lock.lock` / `unlock`, `cover.open_cover` / `close_cover` …) and shows the state HA reports back.
- **With MQTT:** `ON`/`OFF`, `true`/`false`, `1`/`0` and `open`/`closed` are recognised without setting anything; the key answers in the same words the device uses. Without a state topic (a gate that reports nothing) the key sends on and off by turns.

### Value *(key)*

Shows a value: a temperature, power, humidity, a door's state, the weather.

- **Looks:** **Text** (the value large, the unit below, optionally with an icon on top), **Half circle** (a gauge between minimum and maximum) or **Open** (the same on a ring open at the bottom, like the Slider dial: the value in the middle, the colour ranges as bands, e.g. for CO2).
- **Second line (optional):** another value below the first, e.g. humidity under the temperature.
- **Attributes:** besides the state, any attribute of an entity, e.g. a thermostat's `current_temperature` or the weather's `wind_speed`.
- **Colours:** a base colour and as many ranges as you like ("from 25 °C: red"), or [the colour Home Assistant gives](#names-icons-and-colours).
- **Numbers and states as HA writes them:** with a decimal comma in German, and states in Stream Deck's language ("Bewölkt" rather than "cloudy").
- **On press (optional):** switch another entity (e.g. the light in the room whose temperature the key shows; the key then shows on and off like the Switch key), or run a scene, script, button or automation. With MQTT: switch something, or send a fixed payload. Before a lock or gate opens, the key asks ("Press again").

### Trigger *(key)*

Runs something once on every press: a Home Assistant scene, script, button or automation, or a fixed MQTT payload (a scene, opening a gate, a JSON command). The key confirms with a short animation in its colour; an error shows an exclamation mark on red.

- **Ask before sending:** the first press arms the key for 3 seconds ("Press again"), only a second press sends. For a gate, an alarm, anything you don't want to trigger by accident.
- *How it works:* scenes and scripts start with `scene.turn_on` / `script.turn_on`, buttons are pressed with `button.press` / `input_button.press`, automations run with `automation.trigger` (this skips their conditions, as "Run" in HA does). The confirmation means HA accepted the call; a script that keeps running (e.g. waiting for a door) runs on in HA.

### Multi-state *(key)*

Chooses from a list, e.g. a fan's speeds, a heating mode or scenes, and shows the state the device reports.

- **From three states on, short presses go through the list and holding the key selects.** Looking switches nothing: a pulsing frame says that the key shows a choice, a ring marks its dot, and the dot of the real state stays white. Hold the key for half a second until the frame is full to select. Without that the key goes back after 5 seconds.
- **With two states** a press simply switches. In a multi action the key always goes to the next state at once.

- Each state has a name, an icon and a colour; dots under the name show where you are in the list. The short panel shows the states in one line; a click opens them in the settings window.
- **With Home Assistant:** pick a *select* or *input select*. Its options become the states; remove the ones the key should skip. *How it works:* HA-C calls `select.select_option` with the next option.
- **Covers** step through open, 50 % and closed; add any other position as a state with its number (0 closed, 100 open). While the cover moves, the key shows how far it is; a press then stops it. With two states, garage doors and gates ask before they open; from three on, holding is enough.
- **With MQTT:** "Add …" takes the value the device reports right now into the list.

### A second action on a long press

The Switch, Value, Trigger and Multi-state keys can do something else when you hold them for half a second, e.g. a lamp's key switches the whole room off. Choose it in the settings window under **On press** → **Long press** → **Second action**:

- **With Home Assistant:** any entity. A light, plug, cover or lock is switched; a scene, script, button or automation is run. A check mark confirms it, an exclamation mark on red says it failed.
- **With MQTT:** a topic and a fixed payload.
- On a Multi-state key only with two states: from three on, holding selects a state.
- A short press then acts when you let go, not when you press. Keys without a second action act at once, as before.
- Before it unlocks a lock or opens a garage door or gate, the key asks ("Press again"). In a multi action only the normal press runs.

### Slider *(dial, Stream Deck + only)*

Sets a value by turning: a lamp's brightness, a thermostat's setpoint, a blind's position.

| Control | What it does |
|---|---|
| Rotate | Change the value (the step comes from HA, or the one you set) |
| Push / tap the display | Fans, blinds: on and off; a moving blind stops. Thermostats: the next mode (e.g. auto → heat → off). MQTT: your choice |
| Lights (Home Assistant): push | On and off |
| Lights (Home Assistant): hold the push | The settings mode (see below) |
| Lights (Home Assistant): tap the display | Back to the lamp's **preset**; without one, on and off |
| Lights (Home Assistant): long tap | Saves how the lamp is now as its preset |

- **Looks:**
  - **Open ring** (the default, much like Home Assistant's cards): text in the middle of the ring.
  - **Half circle**, **ring** and **pie**.
  - **Bar:** Stream Deck's own layout, like Elgato's dials: name, icon, value and a bar in the lamp's colour or your colour ranges. The touch strip's own background shows through; a Panorama effect isn't shown on this dial.
  - In every look the gauge fills up to where the device is; the white handle and the large number are what you set. They differ for a thermostat (filled up to the room temperature) and for a blind on its way (it fills after the handle); where the device is then stands small beside the large number. The bar has no handle: it shows what you set while you turn, then where the device is.
- **Blinds and covers** (Home Assistant) keep the position you asked for until they have arrived, with where they are now under it. Moved by a wall switch, the dial shows only where the blind is and its icon pulses. *How it works:* some blinds report their position only at the start and on arrival; in between, the dial moves on at the speed it has learned from this blind's earlier movements. The first time after Stream Deck starts it can be a little off.
- **It glides** to a value that changes elsewhere; while you turn, it follows at once. **Animations** in the settings window under Advanced switches this off, for all keys and dials.
- **Settings mode for lamps** (Home Assistant): hold the push to set what the lamp can do: colour temperature, hue, saturation and its effects. Turn to change, push for the next one (in the list of effects a push starts the marked one), tap to go back; after 10 seconds the dial goes back by itself. A lamp that only dims has no settings mode.
- The display follows at once; the device gets the latest value at most every 150 ms, so fast turning doesn't flood it. Without a confirmation within 3 seconds, the dial goes back to what the device reports (a blind has 10 seconds to start).
- **With Home Assistant:** range, step and unit come from HA, there is nothing to set up. *How it works:* a light turns its brightness in percent (`light.turn_on` with `brightness_pct`; 0 % switches it off), a fan its speed (`fan.set_percentage`), a cover its position (`cover.set_cover_position`), a thermostat its setpoint (`climate.set_temperature`) within HA's limits, a push steps through its `hvac_modes` (`climate.set_hvac_mode`); `number` and `input_number` use `set_value`.
- **Garage doors and gates** ask before they open: a push shows "Press again", and turning up shows the position and waits for a push. Closing acts at once.
- **With MQTT:** enter the device's range as minimum and maximum. Devices count brightness differently (zigbee2mqtt 0–254, Homematic 0–255, others 0–100); with **Show in percent** the dial shows 0–100 % and sends in the device's range. With an actual-value topic it becomes a thermostat.
- **Effects behind the dial:** see [Panorama effects](#panorama-effects-behind-the-dials).

### Cover Light *(key)*

Lamps in Home Assistant light up in the cover colour of the music playing on your deck, and change with every track. Press again, and they go back to how they were.

- **What it follows:** the active player of the [other plugins](#works-with-other-plugins-deckbus) (Music Assistant, Sonos or System Audio Controller), or one you pick. Without one of them there is no cover colour.
- **Lamps:** pick any number of colour lamps. They get the colour vivid, the key shows the cover's own. A lamp you switch off by hand stays off.
- **Transition** (0–10 seconds) and **brightness** (kept, or a fixed one) are yours to set.
- A key that is on keeps working while another page is shown, and after a restart.

### Event *(key and dial)*

Switches nothing itself: it tells Home Assistant how it was used, and your automation does the rest. A key reports `press`, `double_press` and `long_press`; a dial also `rotate_left` and `rotate_right` with the number of `ticks`.

1. Give the key a **name**. Home Assistant knows it by that; the same name on several pages is the same key.
2. In the settings window, under **In Home Assistant**, copy the example. There is one for an automation (YAML) and one for the [JS Automations](https://github.com/rocklobster42195/ha-js_automations_addon) add-on:

```yaml
triggers:
  - trigger: event
    event_type: ha_c_key_pressed
    event_data:
      key: "Desk"
      type: press
```

- **Recognise double presses** delays a single press by 0.3 seconds. Without it, a press is reported as soon as you let go.
- A check mark confirms that Home Assistant got it, an exclamation mark on red says it didn't. A dial shows what it reported.
- **As an entity:** the example uses it once it exists. With an MQTT broker that Home Assistant uses too, and **Show Stream Deck in Home Assistant** in Connections, each key is also an `event` entity (e.g. `event.stream_deck_desk`) on a device for its Stream Deck. Use either the entity or the event in an automation, not both, or it runs twice. When the computer comes back, the entity goes from `unavailable` to its last event; the example leaves that out. A renamed key gets a new entity, the old one goes; one you deleted goes after 90 days, or when you switch the option off.

### Message *(key)*

Shows messages from your automations. A new one flashes for 3 seconds and stays until you press the key, or for the minutes you set. Several are kept, newest first, with a count in the corner; a press brings back the one before. Messages also arrive while another page is shown; they are gone after a restart of Stream Deck.

```yaml
actions:
  - event: ha_c_message
    event_data:
      message: "The washing machine is done"
      icon: mdi:washing-machine
      color: "#F7A600"
```

- **Only `message` is needed.** Also possible: `title`, `duration` (seconds), `tag` (replaces the message with the same tag) and `deck` (the Stream Deck's name; otherwise all).
- **Clear a message:** send an empty `message` with its `tag`, e.g. once the garage door is closed again. Without a tag it clears all.
- **Acknowledging:** when you take a message away with a press, Home Assistant gets the event `ha_c_message_acknowledged` with its `message`, `title`, `tag` and `deck`, e.g. to take back the reminder on your phone.
- **With MQTT:** each Stream Deck with a Message key also gets a `notify` entity, for `notify.send_message`, and an `event` entity that reports acknowledged messages.

*How it works:* both actions use Home Assistant's event bus over the connection HA-C already has. Home Assistant only allows that for administrators, so the token has to belong to one. The `event` and `notify` entities come through MQTT discovery.

## The settings: short panel and settings window

Stream Deck's settings panel is narrow, so HA-C keeps it short: the device, the name and the lines the key shows, how it looks, and the connection in one line. **More settings …** opens a bigger **settings window** with everything else. It has the same order for every action, what you need most first: **Device**, **Content** (the name and the lines), **Appearance** (look, icon, colours) and **On press**. What you rarely need is folded away at the end (Advanced, Connections); a menu at the top jumps to each section.

- While a key isn't set up yet, the button is blue and says **Set up …**.
- The window belongs to the key whose settings are open; it closes when you click another key in Stream Deck.
- If a window can't open, the panel shows everything itself.

## Picking a device

The **Device** field lists what fits the action: lights and switches for the Switch key, sensors for Value, scenes and scripts for Trigger, selects for Multi-state, lights, thermostats, blinds and numbers for the Slider.

- **Search** by name, entity ID, device, **area** ("bathroom" lists everything in the bathroom, also entities that only get their area from their device), **label** (as you set them in Home Assistant) or kind ("thermostat", "Lampe").
- Each entry has a badge: **HA** for a Home Assistant entity, **MQTT** for a device that announces itself through MQTT discovery on your broker. Picking one fills in everything below.
- **Topic by hand:** for an MQTT device without discovery, enter the topics yourself (see [MQTT](#connecting-to-your-mqtt-broker)).
- Hidden and disabled entities are left out, as in Home Assistant.

## Names, icons and colours

- **Names:** HA-C writes the key's name under its icon: your own, or the one from Home Assistant. **No name** hides it. If you type a **title** in Stream Deck instead, HA-C leaves its own name out, so the two never overlap. Names are white by default; **Name in the key's colour** colours them.
- **Icons:** keys show the icon Home Assistant shows for the entity, and it changes with the state as in HA: a cloud or a sun for the weather, a battery's level, a lock open or closed. An icon you set on the entity in HA wins; one you pick on the key wins over that. *How it works:* HA-C asks HA for its icon tables (`frontend/get_icons`) and picks the icon as HA's own frontend does.
- **Animated:** when the state changes, the icon moves: a lock's shackle swings open, a garage door or shutter rolls up, a lamp grows its rays, a fan spins, a door or window opens; other icons zoom through to the next one. While a lock is on its way, the old icon pulses until it has arrived. A blind shows how far it is: the shutter in the icon moves along with a number (icons that can't do that pulse). On the Switch key you find the animated ones under **Animated icons** in the settings window; a click sets the icon for on and off. Nothing moves when you change the page. **Animations** in the settings window under Advanced switches it off for all keys and dials.
- **Colours:** the colour picker offers 17 standard colours around the colour wheel, your recent colours, a colour wheel with brightness, hex and R/G/B.
- **Colours from Home Assistant:** left on **Automatic**, a key or dial takes the colour its entity brings, so a template or an automation can decide it. On the Switch key a lamp that is on shows the colour it shines in. Without a colour from outside, it is the usual orange (values: white). Order: colour ranges, then the colour you picked, then the one from outside.
  - *How it works:* Home Assistant has no standard attribute for an entity's colour. HA-C reads `icon_color`, which several dashboard cards use, then `color`, then a lamp's light. The value can be "#59a028", "255,136,0", "rgb(255,136,0)" or a word like "red". On the Value key it colours the icon, or the gauge; on the Switch key also the icon of a device that is off, without the frame. Very dark colours are made a little brighter.
  - **Another source** (settings window, Advanced, **Colour from outside**): another attribute, or another entity, e.g. a text helper your automation writes "red" into. That entity can also colour a key on MQTT.
  - **MQTT:** `icon_color` or `color` in the state topic's JSON is taken as well (a zigbee2mqtt lamp's colour only while it is on), or a topic and field of your choice.

  A template sensor that brings its own colour:

  ```yaml
  template:
    - sensor:
        - name: Kitchen window
          state: "{{ states('sensor.kitchen_window_handle') }}"
          attributes:
            icon_color: "{{ '#59a028' if is_state('sensor.kitchen_window_handle', 'closed') else '#e30018' }}"
  ```

## Your Stream Deck in Home Assistant

Switch on **Show Stream Deck in Home Assistant** in Connections (it is off by default). With an MQTT broker that Home Assistant uses too, you get these devices and entities:

| Device | Entity | For |
|---|---|---|
| HA-C on your PC | Cover colour (sensor) | the colour of what is playing, with player, title and artist as attributes |
| | Stream Deck (binary sensor) | whether Stream Deck is running |
| | Cover light (switch) | switches your Cover Light keys |
| Each Stream Deck | Night mode (switch) and its brightness (number) | see [Night mode](#night-mode) |
| | one event entity per [Event](#event-key-and-dial) key or dial | your automations |
| | a notify and an event entity, with a [Message](#message-key) key | sending messages, and learning that they were seen |

Without a broker there is only the sensor `sensor.ha_c_cover_color`; it is gone after Home Assistant restarts, until the colour changes. Switching the option off removes everything again.

## Night mode

With an MQTT broker and **Show Stream Deck in Home Assistant** in Connections, each Stream Deck has a switch **Night mode** and a number **Night mode brightness** (10–100 %). Switch it from an automation, or with a Switch key of HA-C on that switch.

- It makes HA-C's own keys and dials darker, new messages too. A plugin can't change the deck's own brightness, nor the keys of other plugins.
- It survives a restart. Switching **Show Stream Deck in Home Assistant** off ends it.

*How it works:* HA-C draws a dark layer over its pictures. Several Stream Decks each have their own night mode.

## Panorama effects behind the dials

On a Stream Deck +, an effect (particles, matrix rain, Boing ball, Boing globe) can run behind the dials, across all four displays like one picture, also behind the dials of [Music Assistant Controller and X-Air Controller](#works-with-other-plugins-deckbus).

- **One effect per row:** in the settings window under **Panorama**, choose the effect; it applies to all dials of the deck at once, whichever plugin they belong to. **No effect** switches it off for the row.
- **Which dials take part:** a small map shows the deck's dials with their plugin and name, each with a tick. A dial without the tick shows no effect, but the effect runs on behind its neighbours without a break. To read a value at a glance, untick its dial.
- **Settings** (speed, density, colours) are set once for the row.
- **From Home Assistant** (section **Panorama from Home Assistant**): the effect takes the colour of the dial's own lamp, or of any entity (a lamp, a text helper with "#FF8800", "255,136,0" or "red", an attribute); speed and density can follow number entities, and an entity's value (e.g. power ÷ its maximum) can move the effect as music does. Values from Home Assistant win over the colours chosen in the Panorama section.

*How it works:* the plugins agree on the row's effect over deckbus (the latest choice wins); the plugin with the leftmost dial computes the effect and sends the others their part.

## Connecting to Home Assistant

Set up once in **Connections** (in the settings window; the short panel shows the connection in one line).

- **Address:** a host (`192.168.1.20` means `http://192.168.1.20:8123`) or a URL with `http://` or `https://`. **Search the network** finds Home Assistant when it announces itself (zeroconf); over a VPN that usually fails, so type the address.
- **Token:** a long-lived access token. In Home Assistant, open your profile → **Security** → **Long-lived access tokens** → **Create token**, and paste it here. On Windows it is stored encrypted, readable only by your account on this PC; on another PC you enter it again.

HA-C reconnects on its own. A refused token shows as "Token refused"; HA-C then stops trying until you change the token or press **Connect**.

*How it works:* HA-C uses Home Assistant's WebSocket API (as HA's own frontend does): it follows every entity's state, reads the area, device, entity and label registries for the device list, and calls services. States are written with HA's own texts (`frontend/get_translations`) in Stream Deck's language.

## Connecting to your MQTT broker

All HA-C keys share one broker, set up in **Connections**. You only need it for devices that aren't in Home Assistant, or to talk to them directly.

- **Address:** a host (`192.168.1.10` means `mqtt://192.168.1.10:1883`) or a URL with `mqtt://`, `mqtts://` (TLS), `ws://` or `wss://`.
- **User name and password**, if your broker needs them. **Allow self-signed certificates** for TLS with your own certificate.

**Setting up a key by topic** (Topic by hand):

1. Find the **state topic**: **type** part of it ("lamp") to see every matching topic with its current value, **browse** all topics as a tree, or **listen**: press it, then switch the device by hand within 10 seconds; HA-C lists the topics that changed.
2. If HA-C recognises the device, it offers to **fill in the rest**: where commands go, the JSON field, the on/off values, the availability topic. Recognised: zigbee2mqtt, Tasmota, Shelly (Gen1 and Gen2+), ESPHome, topics ending in `/state`.
3. For JSON payloads, click the **field** that holds the state; HA-C shows the current value of each.
4. **Test:** "Switch once" switches the device and shows whether it confirmed, or what was sent and what came back.

Command topic, payload templates like `{"state":"{value}"}`, retain and QoS can be changed by hand under **Advanced**.

## Home Assistant or MQTT?

Both work for Switch, Value, Trigger, Multi-state and Slider; a key uses one of them (its **source**).

- **Home Assistant** is the simpler choice for everything HA knows: entities by room, HA's names, icons and state texts, ranges and modes come along, and scenes, scripts and automations run.
- **MQTT** talks to the device directly, without going through HA: useful for devices HA doesn't have, when HA is down, or for very fast feedback. Devices that announce themselves through **MQTT discovery** (zigbee2mqtt, Tasmota, ESPHome, AWTRIX and many others) are set up just as easily.
- *zigbee2mqtt and `/get`:* zigbee2mqtt only sends a device's state when it changes. When a Switch key appears, HA-C asks for the current state on `…/get` (only reading), so the key doesn't wait for the next change.
- *Availability:* a device that reports itself offline (its availability topic, or "unavailable" in HA) is shown dimmed with a red cloud. HA-C follows what the device's discovery says; if availability is switched off for it, there is nothing to follow.

## Works with other plugins (deckbus)

HA-C is part of a family of Stream Deck plugins (Music Assistant Controller, Sonos Controller, X-Air Controller, System Audio Controller) that talk to each other through **deckbus**, a small local bus (see the [protocol](https://github.com/rocklobster42195/streamdeck-kit/blob/main/docs/deckbus-protocol.md)).

- **Offers:** whether Home Assistant or the MQTT broker is reachable (`status`), where HA-C's keys and dials are (`actions`), the Panorama row it knows (`panorama-rows`), and its part of a shared Panorama.
- **Uses:** the Panorama of the other plugins' dials in the same row: one effect across all of them, with colours and levels from each. The players and their cover colours, for [Cover Light](#cover-light-key) and the Cover colour sensor.
- **Only with your permission:** ticking or unticking a dial of another plugin in the Panorama map asks that plugin to change it.

HA-C works the same without other plugins.

## Troubleshooting

- **The key says "Set up …":** pick a device in its settings, or set up a connection first.
- **"Token refused":** create a new long-lived access token in Home Assistant and paste it in Connections.
- **An Event key shows an exclamation mark, or messages don't arrive:** the token's user has to be an administrator in Home Assistant (Settings → People → your user).
- **An entity isn't in the device list:** check that it isn't hidden or disabled in Home Assistant, and that it fits the action (a sensor won't show for the Switch key). Search by its entity ID to be sure.
- **"Access denied" (MQTT):** check user name and password; Mosquitto refuses anonymous logins by default.
- **The key stays on a question mark:** no known value has arrived yet. With MQTT, check the field and the on/off values; "Now: …" under the topic shows what arrived.
- **The key goes back after 3 seconds:** the device didn't confirm. With MQTT, check the command topic (zigbee2mqtt needs `…/set`).
- **The settings window stays empty:** close it and open it again; if it stays empty, restart Stream Deck.

## Planned

- **Night mode for the whole family:** once it has proven itself here, the same switch will also darken the keys of the [other plugins](#works-with-other-plugins-deckbus) on that Stream Deck.
- **More of the deck in Home Assistant:** the Panorama as a light.
- **Cover colour:** keys that take the colour of what is playing in Music Assistant as their "on" colour.

## Development

```
npm install
npm run check         # build, tests, lint, manifest check
npm run sim:switch    # Switch keys against an in-process broker with invented devices
npm run sim:value     # Value keys in both looks with colour ranges
npm run sim:keys      # Trigger (with confirmation) and Multi-state keys
npm run sim:ha        # keys against an invented Home Assistant, encrypted token and password
npm run sim:dial      # Slider dials: a lamp, a thermostat, a blind
npm run sim:bar       # the Slider's bar look
npm run sim:covers    # covers: open, stop, close
npm run sim:long      # a second action on a long press
npm run sim:asks      # asking before a lock or gate opens
npm run sim:events    # Event, Message and the night mode
npm run sim:discovery # MQTT discovery: pick a device, the key and dial work
npm run pi:preview    # the settings pages in a browser, with invented data
npm run watch         # rebuild and restart the plugin in Stream Deck
```

HA-C is built on [`@rocklobster42195/streamdeck-kit`](https://github.com/rocklobster42195/streamdeck-kit), taken from npm.

## Part of a family

Home Assistant Controller is one of a small family of Stream Deck plugins. They are built on the same open foundation, **[streamdeck-kit](https://github.com/rocklobster42195/streamdeck-kit)** (MIT, on npm), so they look and feel the same and share what is worth sharing.

| | Plugin | For | Status |
|---|---|---|---|
| ![Sonos Controller](https://img.shields.io/badge/%20%20%20-A5A5A5?style=flat-square) | [Sonos Controller](https://github.com/rocklobster42195/streamdeck-sonos-controller) | Sonos speakers | on the Marketplace, 0.5.0 in beta |
| ![Music Assistant Controller](https://img.shields.io/badge/%20%20%20-009FDF?style=flat-square) | [Music Assistant Controller](https://github.com/rocklobster42195/streamdeck-music-assistant-controller) | your Music Assistant server and its players | alpha |
| ![System Audio Controller](https://img.shields.io/badge/%20%20%20-E14190?style=flat-square) | [System Audio Controller](https://github.com/rocklobster42195/streamdeck-system-audio-controller) | your computer's sound: volume, apps, microphone | beta |
| ![X-Air Controller](https://img.shields.io/badge/%20%20%20-00ACA8?style=flat-square) | [X-Air Controller](https://github.com/rocklobster42195/streamdeck-xair-controller) | Behringer X-Air and Midas mixers | alpha |
| ![Home Assistant Controller](https://img.shields.io/badge/%20%20%20-005DA0?style=flat-square) | **Home Assistant Controller** (this plugin) | your smart home, also over MQTT | beta |

What they have in common:

- **The same look and feel.** Keys and dials are drawn by the same kit: one symbol size, the same colours, errors always in the same place, and a settings window in one style with diagnostics, in English and German (Sonos Controller also in Spanish).
- **One Panorama across plugins.** Dials of different plugins in one row share an effect (particles, a picture, a webcam, …) as if they were one display.
- **They find each other.** Through [deckbus](#works-with-other-plugins-deckbus) the plugins share players and colours without any setup, on your computer only.
- **Reusable.** The kit is open, MIT licensed and on npm as [`@rocklobster42195/streamdeck-kit`](https://www.npmjs.com/package/@rocklobster42195/streamdeck-kit). If you build Stream Deck plugins yourself, take what helps.

## Ideas and feedback

Ideas from outside are very welcome: they show what I stopped seeing on my own deck. Please open an [issue](https://github.com/rocklobster42195/streamdeck-home-assistant-controller/issues/new/choose) with your idea or problem. Small fixes as pull requests are welcome too; for bigger things, please start with an issue. Code that every plugin could use (drawing, effects, the settings window) belongs in [streamdeck-kit](https://github.com/rocklobster42195/streamdeck-kit).

## Support

This plugin started as a tool for my own Stream Deck. It is free and MIT licensed, and everyone is welcome to use it. If you like it, a coffee and a beer are always welcome: **[ko-fi.com/rocklobster42195](https://ko-fi.com/rocklobster42195)**.

## Credits and licence

- Home Assistant: [home-assistant-js-websocket](https://github.com/home-assistant/home-assistant-js-websocket) (Apache 2.0); network search: [bonjour-service](https://github.com/onlxltd/bonjour-service) (MIT).
- MQTT: [MQTT.js](https://github.com/mqttjs/MQTT.js) (MIT); tests use [Aedes](https://github.com/moscajs/aedes) (MIT).
- Icons: [Material Design Icons](https://pictogrammers.com) (Apache 2.0).
- HA-C: MIT licence, © 2026 Boris Kemper.
