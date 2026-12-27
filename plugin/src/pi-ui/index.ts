// Entry of the property inspector bundle (ui/pi.js): the kit's components plus HA-C's connection
// cards (Home Assistant, MQTT broker), topic field and JSON field picker. The same page runs as the
// short PI and, with "?window", as the settings window (the kit's src/pi/window.ts).
import { definePiComponents, initChoiceOptions, initConditionalVisibility, initSettingsWindow, isSettingsWindow, sd, settingsWindowShown, translateDom } from "@rocklobster42195/streamdeck-kit/pi";
import { CHOICE_ICONS } from "./choice-icons";
import { HacConnectionCard, HacHaCard } from "./connection-card";
import { HacDeviceCard } from "./device-card";
import { HacDevice } from "./device-picker";
import { initFilledVisibility } from "./filled";
import { HacFold, initFolds } from "./fold";
import { HacHaAttribute, HacHaEntity } from "./ha-fields";
import { HacJsonField } from "./json-field";
import { HacLivingIcons } from "./living-icons";
import { HacSecret } from "./secret-field";
import { HacSources, HacMultiPress, HacStatesSummary } from "./more";
import { initStatesCurrent } from "./states-current";
import { initStateLabels } from "./state-labels";
import { HacTest } from "./test-button";
import { HacTopic } from "./topic-field";
import { HacTestMessage, HacUsage } from "./usage";

initStatesCurrent();

sd.onReady(() => {
    translateDom();
    // Before the others: it moves its children
    customElements.define("hac-fold", HacFold);
    definePiComponents();
    customElements.define("hac-ha-card", HacHaCard);
    customElements.define("hac-device-card", HacDeviceCard);
    customElements.define("hac-connection-card", HacConnectionCard);
    customElements.define("hac-device", HacDevice);
    customElements.define("hac-topic", HacTopic);
    customElements.define("hac-json-field", HacJsonField);
    customElements.define("hac-test", HacTest);
    customElements.define("hac-ha-attribute", HacHaAttribute);
    customElements.define("hac-ha-entity", HacHaEntity);
    customElements.define("hac-secret", HacSecret);
    customElements.define("hac-sources", HacSources);
    customElements.define("hac-living-icons", HacLivingIcons);
    customElements.define("hac-usage", HacUsage);
    customElements.define("hac-test-message", HacTestMessage);
    customElements.define("hac-states-summary", HacStatesSummary);
    customElements.define("hac-multi-press", HacMultiPress);
    initChoiceOptions(CHOICE_ICONS);
    initConditionalVisibility();
    initFilledVisibility();
    initFolds();
    initStateLabels();
    sd.sendToPlugin({ event: "pi-ready" });
    const version = document.querySelector<HTMLElement>("[data-plugin-version]");
    if (version) version.textContent = `HA-C ${sd.info?.plugin.version ?? ""}`.trim();
    document.querySelectorAll<HTMLAnchorElement>("a[href^='http']").forEach((a) =>
        a.addEventListener("click", (e) => {
            e.preventDefault();
            sd.openUrl(a.href);
        }),
    );
    document.body.hidden = false;
    settingsWindowShown();
    // Stream Deck opens windows at 500×650 and ignores sizes and resizeTo; the size is logged
    if (isSettingsWindow()) sd.sendToPlugin({ event: "window-opened", width: window.innerWidth, height: window.innerHeight, scale: window.devicePixelRatio });
});

initSettingsWindow({ name: "HA-C", helpUrl: "https://github.com/rocklobster42195/streamdeck-home-assistant-controller" });
