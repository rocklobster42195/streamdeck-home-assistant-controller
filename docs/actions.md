# Actions

[← Home Assistant Controller](../README.md)

Every key and dial of the Home Assistant Controller in detail.

- [Switch (key)](#switch-key)
- [Value (key)](#value-key)
- [Trigger (key)](#trigger-key)
- [Multi-state (key)](#multi-state-key)
- [A second action on a long press](#a-second-action-on-a-long-press)
- [Slider (dial, Stream Deck + only)](#slider-dial-stream-deck--only)
- [Cover Light (key)](#cover-light-key)
- [Event (key and dial)](#event-key-and-dial)
- [Message (key)](#message-key)

## Switch *(key)*

<img src="screenshots/switch.png" width="656" alt="Switch keys: a lamp that is on in its own colour, one that is off, an unlocked door in red, a lamp with the power under its name"/>

Switches a light, plug or anything else with two states, and shows the state the device reports.

- **On:** a tinted plate and a rounded frame in the key's colour ([from Home Assistant](settings.md#names-icons-and-colours) or Yellow Sea, unless you pick one), the icon in that colour. **Off:** grey, or the same in a colour of its own (**Colour when off**), e.g. red for a door that isn't locked. **Unavailable:** dimmed with a red cloud.
- After a press the key shows the new state at once. If the device doesn't confirm within 3 seconds, the key goes back, so it never shows something that didn't happen.
- **Value line (optional):** a second value under the icon, e.g. the plug's power "42 W", from the same device or another one, also from an attribute. With colour ranges the key takes the colour of the range the value is in (green, red from 1000 W).
- **Ask first:** unlocking a lock or opening a garage door or gate takes a second press within 3 seconds ("Press again"); locking and closing act at once. In the settings window you can have a key always ask, or never. *How it works:* garage doors and gates are recognised by their device class in Home Assistant (`garage`, `gate`). In a multi action the key never asks.
- **Covers stop:** a press while a blind, awning or door moves stops it, the next press sends it the other way. This also works for a movement started elsewhere (a wall switch, an automation). *How it works:* Home Assistant has to report "opening"/"closing" and the cover has to support stopping (`cover.stop_cover`); one that can't stop turns round as before.
- **With Home Assistant:** lights, switches, input booleans, fans, sirens, humidifiers, locks and covers. *How it works:* HA-C calls the entity's own service (`light.turn_on` / `turn_off`, `lock.lock` / `unlock`, `cover.open_cover` / `close_cover` …) and shows the state HA reports back.
- **With MQTT:** `ON`/`OFF`, `true`/`false`, `1`/`0` and `open`/`closed` are recognised without setting anything; the key answers in the same words the device uses. Without a state topic (a gate that reports nothing) the key sends on and off by turns.

## Value *(key)*

<img src="screenshots/value.png" width="656" alt="Value keys: text with an icon, a half circle, the open ring, and a second value under the first"/>

Shows a value: a temperature, power, humidity, a door's state, the weather.

- **Looks:** **Text** (the value large, the unit below, optionally with an icon on top), **Half circle** (a gauge between minimum and maximum) or **Open** (the same on a ring open at the bottom, like the Slider dial: the value in the middle, the colour ranges as bands, e.g. for CO2).
- **Second line (optional):** another value below the first, e.g. humidity under the temperature.
- **Attributes:** besides the state, any attribute of an entity, e.g. a thermostat's `current_temperature` or the weather's `wind_speed`.
- **Colours:** a base colour and as many ranges as you like ("from 25 °C: red"), or [the colour Home Assistant gives](settings.md#names-icons-and-colours).
- **Numbers and states as HA writes them:** with a decimal comma in German, and states in Stream Deck's language ("Bewölkt" rather than "cloudy").
- **On press (optional):** switch another entity (e.g. the light in the room whose temperature the key shows; the key then shows on and off like the Switch key), or run a scene, script, button or automation. With MQTT: switch something, or send a fixed payload. Before a lock or gate opens, the key asks ("Press again").

## Trigger *(key)*

<img src="screenshots/trigger.png" width="336" alt="Trigger keys for a scene and a script"/>

Runs something once on every press: a Home Assistant scene, script, button or automation, or a fixed MQTT payload (a scene, opening a gate, a JSON command). The key confirms with a short animation in its colour; an error shows an exclamation mark on red.

- **Ask before sending:** the first press arms the key for 3 seconds ("Press again"), only a second press sends. For a gate, an alarm, anything you don't want to trigger by accident.
- *How it works:* scenes and scripts start with `scene.turn_on` / `script.turn_on`, buttons are pressed with `button.press` / `input_button.press`, automations run with `automation.trigger` (this skips their conditions, as "Run" in HA does). The confirmation means HA accepted the call; a script that keeps running (e.g. waiting for a door) runs on in HA.

## Multi-state *(key)*

<img src="screenshots/choose.gif" width="176" alt="A Multi-state key: two short presses look at Comfort and Boost, holding the key selects Boost"/>

Chooses from a list, e.g. a fan's speeds, a heating mode or scenes, and shows the state the device reports.

- **From three states on, short presses go through the list and holding the key selects.** Looking switches nothing: a pulsing frame says that the key shows a choice, a ring marks its dot, and the dot of the real state stays white. Hold the key for half a second until the frame is full to select. Without that the key goes back after 5 seconds.
- **With two states** a press simply switches. In a multi action the key always goes to the next state at once.

- Each state has a name, an icon and a colour; dots under the name show where you are in the list. The short panel shows the states in one line; a click opens them in the settings window.
- **With Home Assistant:** pick a *select* or *input select*. Its options become the states; remove the ones the key should skip. *How it works:* HA-C calls `select.select_option` with the next option.
- **Covers** step through open, 50 % and closed; add any other position as a state with its number (0 closed, 100 open). While the cover moves, the key shows how far it is; a press then stops it. With two states, garage doors and gates ask before they open; from three on, holding is enough.
- **With MQTT:** "Add …" takes the value the device reports right now into the list.

## A second action on a long press

The Switch, Value, Trigger and Multi-state keys can do something else when you hold them for half a second, e.g. a lamp's key switches the whole room off. Choose it in the settings window under **On press** → **Long press** → **Second action**:

- **With Home Assistant:** any entity. A light, plug, cover or lock is switched; a scene, script, button or automation is run. A check mark confirms it, an exclamation mark on red says it failed.
- **With MQTT:** a topic and a fixed payload.
- On a Multi-state key only with two states: from three on, holding selects a state.
- A short press then acts when you let go, not when you press. Keys without a second action act at once, as before.
- Before it unlocks a lock or opens a garage door or gate, the key asks ("Press again"). In a multi action only the normal press runs.

## Slider *(dial, Stream Deck + only)*

<img src="screenshots/slider-looks.png" width="800" alt="The five looks of the Slider dial: open ring, half circle, ring, pie and bar"/>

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
<img src="screenshots/blind.gif" width="392" alt="A blind's key and dial while it moves: both show how far it is"/>

- **Blinds and covers** (Home Assistant) keep the position you asked for until they have arrived, with where they are now under it. Moved by a wall switch, the dial shows only where the blind is and its icon pulses. *How it works:* some blinds report their position only at the start and on arrival; in between, the dial moves on at the speed it has learned from this blind's earlier movements. The first time after Stream Deck starts it can be a little off.
- **It glides** to a value that changes elsewhere; while you turn, it follows at once. **Animations** in the settings window under Advanced switches this off, for all keys and dials.
<img src="screenshots/lamp-dial.gif" width="232" alt="A lamp's dial: turned darker, then held to set the colour temperature and the hue"/>

- **Settings mode for lamps** (Home Assistant): hold the push to set what the lamp can do: colour temperature, hue, saturation and its effects. Turn to change, push for the next one (in the list of effects a push starts the marked one), tap to go back; after 10 seconds the dial goes back by itself. A lamp that only dims has no settings mode.
- The display follows at once; the device gets the latest value at most every 150 ms, so fast turning doesn't flood it. Without a confirmation within 3 seconds, the dial goes back to what the device reports (a blind has 10 seconds to start).
- **With Home Assistant:** range, step and unit come from HA, there is nothing to set up. *How it works:* a light turns its brightness in percent (`light.turn_on` with `brightness_pct`; 0 % switches it off), a fan its speed (`fan.set_percentage`), a cover its position (`cover.set_cover_position`), a thermostat its setpoint (`climate.set_temperature`) within HA's limits, a push steps through its `hvac_modes` (`climate.set_hvac_mode`); `number` and `input_number` use `set_value`.
- **Garage doors and gates** ask before they open: a push shows "Press again", and turning up shows the position and waits for a push. Closing acts at once.
- **With MQTT:** enter the device's range as minimum and maximum. Devices count brightness differently (zigbee2mqtt 0–254, Homematic 0–255, others 0–100); with **Show in percent** the dial shows 0–100 % and sends in the device's range. With an actual-value topic it becomes a thermostat.
- **Effects behind the dial:** see [Panorama effects](panorama.md#panorama-effects-behind-the-dials).

## Cover Light *(key)*

Lamps in Home Assistant light up in the cover colour of the music playing on your deck, and change with every track. Press again, and they go back to how they were.

- **What it follows:** the active player of the [other plugins](panorama.md#works-with-other-plugins-deckbus) (Music Assistant, Sonos or System Audio Controller), or one you pick. Without one of them there is no cover colour.
- **Lamps:** pick any number of colour lamps. They get the colour vivid, the key shows the cover's own. A lamp you switch off by hand stays off.
- **Transition** (0–10 seconds) and **brightness** (kept, or a fixed one) are yours to set.
- A key that is on keeps working while another page is shown, and after a restart.

## Event *(key and dial)*

Switches nothing itself: it tells Home Assistant how it was used, and your automation does the rest. A key reports `press`, `double_press` and `long_press`; a dial also `rotate_left` and `rotate_right` with the number of `ticks`.

1. Give the key a **name**. Home Assistant knows it by that; the same name on several pages is the same key.
2. In the settings window, under **In Home Assistant**, copy the example. There is one for an automation (YAML) and one for the [JS Automations](https://github.com/rocklobster42195/ha-js_automations_addon) add-on.

Automation (YAML):

```yaml
triggers:
  - trigger: event
    event_type: ha_c_key_pressed
    event_data:
      key: "Desk"
      type: press
```

JS Automations:

```js
ha.onEvent("ha_c_key_pressed", ({ data }) => {
  if (data.key !== "Desk" || data.type !== "press") return;
  ha.log("Desk: press");
});
```

- **Recognise double presses** delays a single press by 0.3 seconds. Without it, a press is reported as soon as you let go.
- A check mark confirms that Home Assistant got it, an exclamation mark on red says it didn't. A dial shows what it reported.
- **As an entity:** the example uses it once it exists. With an MQTT broker that Home Assistant uses too, and **Show Stream Deck in Home Assistant** in Connections, each key is also an `event` entity (e.g. `event.stream_deck_desk`) on a device for its Stream Deck. Use either the entity or the event in an automation, not both, or it runs twice. When the computer comes back, the entity goes from `unavailable` to its last event; the example leaves that out. A renamed key gets a new entity, the old one goes; one you deleted goes after 90 days, or when you switch the option off.

## Message *(key)*

<img src="screenshots/message.gif" width="176" alt="A Message key: the washing machine is done, then the garage has been open for ten minutes"/>

Shows messages from your automations. A new one flashes for 3 seconds and stays until you press the key, or for the minutes you set. Several are kept, newest first, with a count in the corner; a press brings back the one before. Messages also arrive while another page is shown; they are gone after a restart of Stream Deck. The settings window has these examples to copy, too.

Automation (YAML):

```yaml
actions:
  - event: ha_c_message
    event_data:
      message: "The washing machine is done"
      icon: mdi:washing-machine
      color: "#F7A600"
```

[JS Automations](https://github.com/rocklobster42195/ha-js_automations_addon) add-on:

```js
ha.fireEvent("ha_c_message", {
  message: "The washing machine is done",
  icon: "mdi:washing-machine",
  color: "#F7A600",
});
```

- **Only `message` is needed.** Also possible: `title`, `duration` (seconds), `tag` (replaces the message with the same tag) and `deck` (the Stream Deck's name; otherwise all).
- **Clear a message:** send an empty `message` with its `tag`, e.g. once the garage door is closed again. Without a tag it clears all.
- **Acknowledging:** when you take a message away with a press, Home Assistant gets the event `ha_c_message_acknowledged` with its `message`, `title`, `tag` and `deck`, e.g. to take back the reminder on your phone:

  ```yaml
  triggers:
    - trigger: event
      event_type: ha_c_message_acknowledged
  ```

  ```js
  ha.onEvent("ha_c_message_acknowledged", ({ data }) => {
    ha.log(data.message);
  });
  ```
- **With MQTT:** each Stream Deck with a Message key also gets a `notify` entity, for `notify.send_message`, and an `event` entity that reports acknowledged messages.

*How it works:* both actions use Home Assistant's event bus over the connection HA-C already has. Home Assistant only allows that for administrators, so the token has to belong to one. The `event` and `notify` entities come through MQTT discovery.
