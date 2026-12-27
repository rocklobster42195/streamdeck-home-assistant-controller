# Settings, names, icons and colours

[← Home Assistant Controller](../README.md)

How to pick a device, and how its key looks.

- [The settings: short panel and settings window](#the-settings-short-panel-and-settings-window)
- [Picking a device](#picking-a-device)
- [Names, icons and colours](#names-icons-and-colours)

## The settings: short panel and settings window

<img src="screenshots/settings.png" width="700" alt="The short panel of a Switch key and the settings window beside it"/>

Stream Deck's settings panel is narrow, so HA-C keeps it short: the device, the name and the lines the key shows, how it looks, and the connection in one line. **More settings …** opens a bigger **settings window** with everything else. It has the same order for every action, what you need most first: **Device**, **Content** (the name and the lines), **Appearance** (look, icon, colours) and **On press**. What you rarely need is folded away at the end (Advanced, Connections); a menu at the top jumps to each section.

- While a key isn't set up yet, the button is blue and says **Set up …**.
- The window belongs to the key whose settings are open; it closes when you click another key in Stream Deck.
- If a window can't open, the panel shows everything itself.

## Picking a device

The **Device** field lists what fits the action: lights and switches for the Switch key, sensors for Value, scenes and scripts for Trigger, selects for Multi-state, lights, thermostats, blinds and numbers for the Slider.

- **Search** by name, entity ID, device, **area** ("bathroom" lists everything in the bathroom, also entities that only get their area from their device), **label** (as you set them in Home Assistant) or kind ("thermostat", "Lampe").
- Each entry has a badge: **HA** for a Home Assistant entity, **MQTT** for a device that announces itself through MQTT discovery on your broker. Picking one fills in everything below.
- **Topic by hand:** for an MQTT device without discovery, enter the topics yourself (see [MQTT](connections.md#connecting-to-your-mqtt-broker)).
- Hidden and disabled entities are left out, as in Home Assistant.

## Names, icons and colours

- **Names:** HA-C writes the key's name under its icon: your own, or the one from Home Assistant. **No name** hides it. If you type a **title** in Stream Deck instead, HA-C leaves its own name out, so the two never overlap. Names are white by default; **Name in the key's colour** colours them.
- **Icons:** keys show the icon Home Assistant shows for the entity, and it changes with the state as in HA: a cloud or a sun for the weather, a battery's level, a lock open or closed. An icon you set on the entity in HA wins; one you pick on the key wins over that. *How it works:* HA-C asks HA for its icon tables (`frontend/get_icons`) and picks the icon as HA's own frontend does.
- **Animated:** when the state changes, the icon moves: a lock's shackle swings open, a garage door or shutter rolls up, a lamp grows its rays, a fan spins, a door or window opens; other icons zoom through to the next one. While a lock is on its way, the old icon pulses until it has arrived. A blind shows how far it is: the shutter in the icon moves along with a number (icons that can't do that pulse). On the Switch key you find the animated ones under **Animated icons** in the settings window; a click sets the icon for on and off. Nothing moves when you change the page. **Animations** in the settings window under Advanced switches it off for all keys and dials.
- **Background of all keys** (settings window of every key): **Black**, or **Transparent**, where the background picture of your Stream Deck page shows through and symbols and texts get a soft shadow. One choice for all keys of this plugin. Keys filled with a colour stay as they are.
- **Colours:** the colour picker offers 17 standard colours around the colour wheel, your recent colours, a colour wheel with brightness, hex and R/G/B.
<img src="screenshots/colours.gif" width="336" alt="A lamp's key follows the lamp's colour, a window's key turns red when it opens"/>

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
