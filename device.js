"use strict";

// Stable wire and storage identities. Append new entries without renumbering
// existing ordinals. Category and card order are independent presentation choices.
const bannerEffects = (() => {
  const color = /^#[0-9a-f]{6}$/i;
  const transitionFields = { color, enterMs: /^\d+$/, holdMs: /^\d+$/, animatedExit: /^(true|false)$/ };
  // Ordinal, wire ID, firmware enum, title, motion family, required settings.
  // Two numeric controls and one palette per painted text effect. The asset
  // builder exports the same field names, defaults and limits to firmware.
  const styles = [
    {"ordinal":19,"id":"ribbon","symbol":"Ribbon","title":"Ribbon","palettes":["festive","frost","christmas"],"colors":[["#f02030","#ffc319","#05c252"],["#2470ff","#d7f6ff","#1bd2ba"],["#ff0000","#ffbe00","#00ff00"]],"controls":[["bandWidth",4,24,11],["glint",0,30,12]]},
    {"ordinal":20,"id":"pumpkin","symbol":"Pumpkin","title":"Pumpkin","palettes":["candle","ember"],"colors":[["#e62a00","#ffca1d"],["#b40c20","#ff741e"]],"controls":[["flicker",0,100,65],["contrast",0,100,60]]},
    {"ordinal":21,"id":"aurora","symbol":"Aurora","title":"Aurora","palettes":["arctic","dusk"],"colors":[["#288ce7","#1cff9b","#c361ff"],["#6e62f8","#fb4a99","#ffbc53"]],"controls":[["drift",1,20,8],["curtainHeight",1,7,4]]},
    {"ordinal":22,"id":"comet","symbol":"Comet","title":"Comet","palettes":["ion","solar"],"colors":[["#4f7af7","#24f1ff","#e9ffff"],["#e1350e","#ff9b18","#fff9b9"]],"controls":[["travelSpeed",4,40,18],["tailLength",4,36,20]]},
    {"ordinal":23,"id":"holiday-heartbeat","symbol":"HolidayHeartbeat","title":"Holiday Heartbeat","palettes":["ruby","gold"],"colors":[["#00ef4a","#ff1519"],["#00ef4a","#ffc300"]],"controls":[["pulseRate",30,90,54],["borderSpeed",0,30,12]]},
    {"ordinal":25,"id":"toxic-slime","symbol":"ToxicSlime","title":"Toxic Slime","palettes":["lime","purple"],"colors":[["#22890f","#8bff12"],["#6429ae","#ff70fc"]],"controls":[["dripSpeed",1,8,3],["dripSize",1,4,2]]},
    {"ordinal":26,"id":"lightning","symbol":"Lightning","title":"Lightning","palettes":["storm","violet"],"colors":[["#466d99","#b3eaff"],["#7352a0","#f9dfff"]],"controls":[["strikeRate",4,12,8],["intensity",0,80,60]]},
    {"ordinal":27,"id":"candy-corn","symbol":"CandyCorn","title":"Candy Corn","palettes":["classic","sunset"],"colors":[["#fff8e2","#ff6200","#ffd819"],["#ffd987","#e73b19","#ff8b13"]],"controls":[["stripeWidth",1,6,3],["flowSpeed",0,8,1]]},
  ];
  const packs = [
    {"ordinal":24,"id":"christmas-parade","symbol":"ChristmasParade","title":"Christmas Parade","icons":{"tree":[8,28,62,28,62,127,8],"gift":[34,20,127,8,62,42,62],"bell":[8,28,34,34,34,127,8]}},
    {"ordinal":28,"id":"halloween-parade","symbol":"HalloweenParade","title":"Halloween Parade","icons":{"ghost":[28,62,107,107,127,127,85],"bat":[0,34,119,127,62,20,8],"pumpkin":[12,8,62,85,127,85,62]}},
  ];
  const packFor = id => packs.find(pack => pack.id === id);
  const isParade = id => id === "icon-parade" || !!packFor(id);
  const styleFor = id => styles.find(row => row.id === id);
  const rows = [
    [0, "marquee", "Marquee", "Marquee", "scroll", { color }],
    [1, "gradient", "Gradient", "Gradient", "scroll", { start: color, end: color,
      direction: /^(horizontal|vertical|color-pulse)$/, pulse: /^(true|false)$/ }],
    [2, "typewriter", "Typewriter", "Typewriter", "typing", { color, cursor: /^(block|underline|star|hidden)$/,
      speed: /^(?:[1-9]|1[0-5])$/ }],
    [3, "rainbow-wave", "RainbowWave", "Rainbow Wave", "scroll", { waveSpeed: /^\d+$/, waveWidth: /^\d+$/, waveSaturation: /^\d+$/,
      waveDirection: /^(left|right)$/ }],
    [4, "multi-color", "MultiColor", "Multi-Color", "scroll", { color1: color, color2: color, color3: color, colorCount: /^[2-5]$/,
      colorGrouping: /^(letter|word)$/, colorPattern: /^(cycle|mirror)$/ }],
    [5, "sine-wave", "SineWave", "Sine Wave", "scroll", { color, sineStyle: /^(wave|ripple|counter)$/, sineDirection: /^(left|right)$/,
      sineSpeed: /^\d+$/, sineWidth: /^\d+$/, sineDepth: /^\d+$/, counterSpeed: /^\d+$/, counterStrength: /^\d+$/ }],
    [6, "cipher", "Cipher", "Cipher", "scroll", { color, scrambleColor: color, cipherSymbols: /^(symbols|hex|digits)$/,
      cipherOrder: /^(forward|reverse|outside-in)$/, decodeMs: /^\d+$/, holdMs: /^\d+$/, scrambleRate: /^\d+$/ }],
    [7, "drop-bounce", "DropBounce", "Drop Bounce", "transition", { ...transitionFields, dropLanding: /^(soft|firm)$/, dropOrder: /^(left|right|together)$/ }],
    [8, "curtain", "Curtain", "Curtain", "transition", { ...transitionFields, curtainAxis: /^(sides|top-bottom)$/, seamGlow: /^(true|false)$/ }],
    [9, "radar", "Radar", "Radar", "reveal", { color, radarBeamColor: color, radarDirection: /^(left|right|alternate)$/,
      radarTrail: /^(sharp|afterglow)$/, enterMs: /^\d+$/, holdMs: /^\d+$/, animatedExit: /^(true|false)$/,
      exitMs: /^\d+$/ }],
    [10, "matrix-rain", "MatrixRain", "Matrix Rain", "reveal", { color, rainColor: color, rainDensity: /^(low|medium|high)$/,
      enterMs: /^\d+$/, holdMs: /^\d+$/, rainExit: /^(off|dissolve|wash-out|rain-down)$/, exitMs: /^\d+$/ }],
    [11, "liquid-fill", "LiquidFill", "Liquid Fill", "scroll", { color, fillColor: color, fillMs: /^\d+$/, fillEnd: /^(drain|hold)$/,
      fillHoldMs: /^\d+$/, drainMs: /^\d+$/ }],
    [12, "zipper", "Zipper", "Zipper", "transition", { ...transitionFields, zipperPattern: /^(rows|checkerboard)$/, zipperDirection: /^(inward|outward)$/ }],
    [13, "snowfall", "Snowfall", "Snowfall", "scroll", { color, snowDensity: /^(low|medium|high)$/, snowSpeed: /^\d+$/, snowLight: /^\d+$/ }],
    [14, "icon-parade", "IconParade", "Icon Parade", "scroll", { color, iconColor: color, paradeIcon: /^(heart|arrow|snowflake|rotate)$/ }],
    [15, "candy-cane", "CandyCane", "Candy Cane", "scroll", { canePalette: /^(classic|peppermint|frost-blue)$/, caneWidth: /^\d+$/, caneSpeed: /^\d+$/ }],
    [16, "tree-lights", "TreeLights", "Tree Lights", "scroll", { treePalette: /^(multicolor|warm-white|frost)$/, treeDensity: /^(sparse|balanced|full)$/,
      treeSpeed: /^\d+$/, treeGlow: /^\d+$/ }],
    [17, "gingerbread-icing", "GingerbreadIcing", "Gingerbread Icing", "scroll", { gingerPalette: /^(vanilla|mint|berry)$/, gingerSpeed: /^\d+$/,
      gingerSprinkles: /^(true|false)$/ }],
    [18, "north-pole-express", "NorthPoleExpress", "North Pole Express", "scroll", { expressPalette: /^(classic|frost|candy)$/, expressGap: /^\d+$/,
      expressSteam: /^(true|false)$/ }],
  ];
  for (const { ordinal, id, symbol, title, palettes, controls } of styles) {
    const fields = { artPalette: new RegExp("^(" + palettes.join("|") + ")$") };
    for (const [key] of controls) fields[key] = /^\d+$/;
    rows.push([ordinal, id, symbol, title, "scroll", fields]);
  }
  for (const { ordinal, id, symbol, title, icons } of packs) {
    const paradeIcon = new RegExp("^(" + [...Object.keys(icons), "rotate"].join("|") + ")$");
    rows.push([ordinal, id, symbol, title, "scroll", { color, iconColor: color, paradeIcon, rotationSeconds: /^\d+$/ }]);
  }
  rows.sort((a, b) => a[0] - b[0]);
  const catalog = rows.map(([ordinal, id, symbol, title, family, fields]) =>
    Object.freeze({ ordinal, id, symbol, title, family, fields: Object.freeze(fields) }));
  const byId = new Map(catalog.map(item => [item.id, item]));
  const fields = Object.freeze(Object.fromEntries(catalog.map(item => [item.id, item.fields])));
  const isTransition = id => byId.get(id)?.family === "transition";
  const isStageEffect = id => isTransition(id) || byId.get(id)?.family === "reveal";
  const isStationaryEffect = id => isStageEffect(id) || byId.get(id)?.family === "typing";
  const title = id => byId.get(id)?.title ?? id;
  // The initial three effects predate feature discovery.
  const advertised = catalog.filter(item => item.ordinal >= 3).map(item => item.id);
  return Object.freeze({ styles, styleFor, packs, packFor, isParade, catalog: Object.freeze(catalog), fields, color, title,
    advertised: Object.freeze(advertised), isTransition, isStageEffect, isStationaryEffect });
})();

if (typeof module !== "undefined" && module.exports) module.exports = bannerEffects;

;
"use strict";

const bannerDevice = (() => {
  const hostedOrigin = "https://nsuntch-ui.github.io";
  const hostedPath = "/banner-studio/";
  const freshHostedPath = `${hostedPath}open.html`;
  const { color, fields: effects, isTransition, isStationaryEffect } = bannerEffects;

  function address(value) {
    try {
      const text = value.trim();
      const url = new URL(text.includes("://") ? text : `http://${text}`);
      if (url.protocol !== "http:" || url.port || url.username || url.password ||
          url.pathname !== "/" || url.search || url.hash) return null;
      const host = url.hostname;
      const [first, second] = host.split(".").map(Number);
      const privateIp = /^\d+\.\d+\.\d+\.\d+$/.test(host) && (first === 10 ||
        (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168));
      return privateIp || /^[a-z0-9-]+\.local$/.test(host) ? url.origin : null;
    } catch {
      return null;
    }
  }

  function fields(config) {
    const data = new URLSearchParams({
      message: config.message, effect: config.effect, brightness: config.brightness,
      enabled: Number(config.enabled), allCaps: Number(config.allCaps ?? true), scrollSpeed: config.motion.speed,
      scrollDirection: config.motion.direction, alignment: config.motion.alignment,
      repeat: config.motion.repeat ?? "continuous", pauseMs: config.motion.pauseMs ?? 1500,
      longText: config.motion.longText ?? "clip", pageMs: config.motion.pageMs ?? 3000,
    });
    for (const name of Object.keys(effects[config.effect])) {
      const value = config.settings[name];
      data.set(name, typeof value === "boolean" ? Number(value) : value);
    }
    if (config.effect === "marquee") {
      data.set("colorMode", config.settings.colorMode ?? "solid");
      data.set("colorSpeed", config.settings.colorSpeed ?? 24);
      data.set("turnPauseMs", config.settings.turnPauseMs ?? 0);
      data.set("marqueeIcon", config.settings.marqueeIcon ?? "none");
      data.set("marqueeIconColor", config.settings.marqueeIconColor ?? "#ff778f");
      data.set("marqueeIconColorMode", config.settings.marqueeIconColorMode ?? "single");
    } else if (config.effect === "gradient") {
      data.set("pulseMs", config.settings.pulseMs ?? 2500);
      data.set("breathMs", config.settings.breathMs ?? 3250);
      data.set("breathDepth", config.settings.breathDepth ?? 70);
      data.set("gradientAnchor", config.settings.gradientAnchor ?? "text");
      data.set("gradientShimmer", Number(config.settings.gradientShimmer ?? false));
      data.set("shimmerStrength", config.settings.shimmerStrength ?? 15);
    } else if (config.effect === "typewriter") {
      data.set("typingRhythm", config.settings.typingRhythm ?? "robotic");
      data.set("typingExit", config.settings.typingExit ?? "restart");
      data.set("cursorColor", config.settings.cursorColor ?? config.settings.color);
      data.set("typingShift", config.settings.typingShift ?? "snap");
    } else if (config.effect === "rainbow-wave") {
      data.set("waveAnchor", config.settings.waveAnchor ?? "text");
      data.set("waveOffset", config.settings.waveOffset ?? 0);
    } else if (config.effect === "multi-color") {
      data.set("color4", config.settings.color4 ?? "#b995ff");
      data.set("color5", config.settings.color5 ?? "#76e3bf");
      data.set("colorSaturation", config.settings.colorSaturation ?? "high");
    } else if (config.effect === "sine-wave") {
      data.set("sineWholeLetters", Number(config.settings.sineWholeLetters ?? false));
    } else if (config.effect === "cipher") {
      data.set("cipherGate", config.settings.cipherGate ?? 32);
      data.set("cipherAccent", Number(config.settings.cipherAccent ?? false));
      data.set("cipherLockColor", config.settings.cipherLockColor ?? "#bc85ff");
      data.set("cipherLockMs", config.settings.cipherLockMs ?? 220);
    } else if (isTransition(config.effect)) {
      data.set("exitMs", config.settings.exitMs ?? config.settings.enterMs ?? 1250);
      if (config.effect === "drop-bounce") {
        data.set("dropSpread", config.settings.dropSpread ?? "standard");
        data.set("dropExitOrder", config.settings.animatedExit ? config.settings.dropExitOrder ?? "together" : "together");
      }
    } else if (config.effect === "radar") {
      data.set("radarLook", config.settings.radarLook ?? "full");
    } else if (config.effect === "liquid-fill") {
      data.set("fillStyle", config.settings.fillStyle ?? "level");
    } else if (config.effect === "tree-lights") {
      data.set("treeGreenShade", config.settings.treeGreenShade ?? 50);
    } else if (config.effect === "gingerbread-icing") {
      data.set("gingerCookieColor", config.settings.gingerCookieColor ?? "#a84a10");
    } else if (config.effect === "north-pole-express") {
      data.set("expressCouplers", Number(config.settings.expressCouplers ?? true));
    }
    return data;
  }

  function range(value, min, max) {
    return Number.isInteger(value) && value >= min && value <= max;
  }

  function interval(value, min, max) {
    return range(value, min, max) && value % 250 === 0;
  }

  function validSetting(pattern, value) {
    if (pattern.source === "^(true|false)$") return typeof value === "boolean";
    if (pattern.source === "^\\d+$" || pattern === effects.typewriter.speed ||
        pattern === effects["multi-color"].colorCount) {
      return Number.isInteger(value) && pattern.test(String(value));
    }
    return typeof value === "string" && pattern.test(value);
  }

  function invalidAppearance(config, features, browserLook = false, newer = false) {
    const effect = config?.effect;
    const motion = config?.motion;
    const settings = config?.settings;
    const spec = config && Object.hasOwn(effects, effect) ? effects[effect] : null;
    // Firmware features require the fields they advertise. Browser looks can omit
    // newer fields, but any values they do store need to work in the editor.
    const checkOption = (feature, value) => features.includes(feature) || (browserLook && value !== undefined);
    const validColor = value => validSetting(color, value);
    const fiveColors = features.includes("multi-color-five");
    return (!spec && !newer) || !settings || typeof settings !== "object" || Array.isArray(settings) || !motion || (browserLook && typeof effect !== "string") ||
        !range(motion.speed, 0, isStationaryEffect(effect) ? 0
          : features.includes("scroll-speed-50") ? 50 : 100) ||
        !["left", "right", "bounce"].includes(motion.direction) ||
        !["left", "center", "right"].includes(motion.alignment) ||
        (checkOption("repeat", motion.repeat) && !["continuous", "pause"].includes(motion.repeat)) ||
        (checkOption("repeat", motion.pauseMs) && !interval(motion.pauseMs, 250, 12000)) ||
        ((features.includes("paged-text") || motion.longText !== undefined) &&
          (!["clip", "pages"].includes(motion.longText) || !interval(motion.pageMs, 1000, 10000))) ||
        (browserLook && motion.pageMs !== undefined && !interval(motion.pageMs, 1000, 10000)) ||
        !Object.entries(spec ?? {}).every(([name, pattern]) => validSetting(pattern, settings[name])) ||
        (bannerEffects.packFor(effect) && !range(settings.rotationSeconds, 1, 10)) ||
        bannerEffects.styleFor(effect)?.controls.some(([key, min, max]) => !range(settings[key], min, max)) ||
        (effect === "snowfall" && (!range(settings.snowSpeed, 1, 8) || !range(settings.snowLight, 20, 70))) ||
        (effect === "candy-cane" && (!range(settings.caneWidth, 1, 6) || !range(settings.caneSpeed, 0, 12))) ||
        (effect === "tree-lights" && (
          (features.includes("tree-speed-100") || browserLook
            ? (!range(settings.treeSpeed, 0, 100) || settings.treeSpeed % 5 !== 0)
            : (!range(settings.treeSpeed, 0, 200) || settings.treeSpeed % 10 !== 0)) ||
          !range(settings.treeGlow, 0, 100) || settings.treeGlow % 5 !== 0 ||
          (checkOption("tree-green-shade", settings.treeGreenShade) &&
            (!range(settings.treeGreenShade, 0, 100) || settings.treeGreenShade % 5 !== 0)))) ||
        (effect === "gingerbread-icing" && (!range(settings.gingerSpeed, 0, 30) ||
          (checkOption("ginger-cookie-color", settings.gingerCookieColor) && !validColor(settings.gingerCookieColor)))) ||
        (effect === "north-pole-express" && (!range(settings.expressGap, 1, 4) ||
          (checkOption("express-couplers", settings.expressCouplers) && typeof settings.expressCouplers !== "boolean"))) ||
        (effect === "marquee" && (
          (checkOption("marquee-rainbow", settings.colorMode) && !["solid", "rainbow"].includes(settings.colorMode)) ||
          (checkOption("marquee-rainbow", settings.colorSpeed) && !range(settings.colorSpeed, 0, 60)) ||
          (checkOption("marquee-turn-pause", settings.turnPauseMs) && !interval(settings.turnPauseMs, 0, 3000)) ||
          (checkOption("marquee-icon-tray", settings.marqueeIcon) &&
            !["none", "heart", "arrow", "snowflake", "star", "tree", "gift", "bell", "ghost", "bat", "pumpkin"].includes(settings.marqueeIcon)) ||
          (checkOption("marquee-icon-tray", settings.marqueeIconColor) && !validColor(settings.marqueeIconColor)) ||
          (checkOption("marquee-icon-full-color", settings.marqueeIconColorMode) &&
            !["single", "full"].includes(settings.marqueeIconColorMode)))) ||
        (effect === "gradient" && (typeof settings.pulse !== "boolean" ||
          (checkOption("gradient-color-pulse", settings.pulseMs) && !interval(settings.pulseMs, 500, 10000)) ||
          (checkOption("gradient-breathing", settings.breathMs) && !interval(settings.breathMs, 500, 10000)) ||
          (checkOption("gradient-breathing", settings.breathDepth) && !range(settings.breathDepth, 0, 100)) ||
          (checkOption("gradient-anchor", settings.gradientAnchor) && !["text", "display"].includes(settings.gradientAnchor)) ||
          (checkOption("gradient-shimmer", settings.gradientShimmer) && typeof settings.gradientShimmer !== "boolean") ||
          (checkOption("gradient-shimmer", settings.shimmerStrength) && !range(settings.shimmerStrength, 5, 25)))) ||
        (effect === "typewriter" && (typeof settings.speed !== "number" ||
          (checkOption("typewriter-style", settings.typingRhythm) && !["robotic", "human"].includes(settings.typingRhythm)) ||
          (checkOption("typewriter-style", settings.typingExit) && !["restart", "backspace"].includes(settings.typingExit)) ||
          (checkOption("typewriter-style", settings.cursorColor) && !validColor(settings.cursorColor)) ||
          (checkOption("typewriter-follow", settings.typingShift) && !["snap", "smooth"].includes(settings.typingShift)))) ||
        (effect === "rainbow-wave" && (!range(settings.waveSpeed, 0, 60) ||
          !range(settings.waveWidth, 8, 64) || !range(settings.waveSaturation, 0, 100) ||
          ((features.includes("rainbow-wave-anchor") || settings.waveAnchor !== undefined) &&
            !["text", "display"].includes(settings.waveAnchor)) ||
          ((features.includes("rainbow-wave-offset") || settings.waveOffset !== undefined) &&
            (!range(settings.waveOffset, 0, 360) || settings.waveOffset % 5 !== 0)))) ||
        (effect === "multi-color" && (!range(settings.colorCount, 2, fiveColors || browserLook ? 5 : 3) ||
          ((checkOption("multi-color-five", settings.color4) || (browserLook && settings.colorCount >= 4)) &&
            !validColor(settings.color4)) ||
          ((checkOption("multi-color-five", settings.color5) || (browserLook && settings.colorCount >= 5)) &&
            !validColor(settings.color5)) ||
          ((features.includes("multi-color-saturation") || settings.colorSaturation !== undefined) &&
            !["low", "medium", "high"].includes(settings.colorSaturation)))) ||
        (effect === "sine-wave" && (!range(settings.sineSpeed, 0, 60) ||
          !range(settings.sineWidth, 12, 64) || !range(settings.sineDepth, 0, 2) ||
          !range(settings.counterSpeed, 0, 60) || !range(settings.counterStrength, 0, 100) ||
          (checkOption("sine-whole-letters", settings.sineWholeLetters) && typeof settings.sineWholeLetters !== "boolean"))) ||
        (isTransition(effect) && (!interval(settings.enterMs, 500, 3000) ||
          !interval(settings.holdMs, 500, 10000) || typeof settings.animatedExit !== "boolean" ||
          (checkOption("transition-exit-time", settings.exitMs) && !interval(settings.exitMs, 500, 3000)))) ||
        (effect === "radar" && (!interval(settings.enterMs, 500, 3000) ||
          !interval(settings.holdMs, 500, 10000) || typeof settings.animatedExit !== "boolean" ||
          !interval(settings.exitMs, 500, 3000))) ||
        (effect === "matrix-rain" && (!interval(settings.enterMs, 500, 3000) ||
          !interval(settings.holdMs, 500, 10000) || !interval(settings.exitMs, 500, 3000))) ||
        (effect === "liquid-fill" && (!interval(settings.fillMs, 500, 8000) ||
          !interval(settings.fillHoldMs, 500, 10000) || !interval(settings.drainMs, 500, 8000) ||
          ((features.includes("liquid-fill-style") || settings.fillStyle !== undefined) &&
            !["level", "swish"].includes(settings.fillStyle)))) ||
        (effect === "drop-bounce" && checkOption("drop-spread", settings.dropSpread) &&
          !["tight", "standard", "wide"].includes(settings.dropSpread)) ||
        (effect === "drop-bounce" && (features.includes("reveal-styles") || settings.dropExitOrder !== undefined) &&
          !["together", "left", "right"].includes(settings.dropExitOrder)) ||
        (effect === "radar" && (features.includes("reveal-styles") || settings.radarLook !== undefined) &&
          !["full", "classic"].includes(settings.radarLook)) ||
        (effect === "curtain" && typeof settings.seamGlow !== "boolean") ||
        (effect === "cipher" && (!interval(settings.decodeMs, 750, 6000) ||
          !interval(settings.holdMs, 500, 10000) || !range(settings.scrambleRate, 2, 10) ||
          (checkOption("cipher-position-reveal", settings.cipherGate) && !range(settings.cipherGate, 0, 63)) ||
          (checkOption("cipher-position-reveal", settings.cipherAccent) && typeof settings.cipherAccent !== "boolean") ||
          (checkOption("cipher-lock-tuning", settings.cipherLockColor) && !validColor(settings.cipherLockColor)) ||
          (checkOption("cipher-lock-tuning", settings.cipherLockMs) &&
            (!range(settings.cipherLockMs, 100, 1000) || settings.cipherLockMs % 10 !== 0))));
  }

  function checkState(state) {
    const config = state?.config;
    if (state?.features !== undefined && !Array.isArray(state.features)) {
      throw new Error("This banner returned an unsupported display state.");
    }
    const features = state?.features ?? [];
    const listedEffects = state?.effects;
    const newerEffect = typeof config?.effect === "string" && !Object.hasOwn(effects, config.effect) &&
      Array.isArray(listedEffects) && listedEffects.includes(config.effect);
    if (state?.version !== 1 || state.width !== 64 || state.height !== 8 ||
        typeof state.instance !== "string" || !range(state.revision, 0, 4294967295) ||
        !["pending", "saved", "failed"].includes(state.save) ||
        (listedEffects !== undefined && (!Array.isArray(listedEffects) ||
          !listedEffects.every(name => typeof name === "string" && /^[a-z][a-z0-9-]{0,63}$/.test(name)) || !listedEffects.includes(config?.effect))) ||
        typeof config?.message !== "string" ||
        config.message.length > 64 ||
        !(features.includes("inline-marquee-icons")
          ? /^(?:[A-Za-z0-9 .,!?*:\-&'\/+#$%()@=_"]|~[hafstgbowp])*$/
          : features.includes("extended-characters")
            ? /^[A-Za-z0-9 .,!?*:\-&'\/+#$%()@=_"]*$/
            : /^[A-Za-z0-9 .,!?*:\-]*$/).test(config.message) ||
        typeof config.enabled !== "boolean" || !range(config.brightness, 0, 100) ||
        (config.allCaps !== undefined && typeof config.allCaps !== "boolean") ||
        invalidAppearance(config, features, false, newerEffect)) {
      throw new Error("This banner returned an unsupported display state.");
    }
    const normalized = config.effect === "tree-lights" && !features.includes("tree-speed-100")
      ? withTreeSpeed(config, config.settings.treeSpeed / 2) : config;
    return { ...state, config: normalized, newerEffect };
  }

  function withTreeSpeed(appearance, treeSpeed) {
    return { ...appearance, settings: { ...appearance.settings, treeSpeed } };
  }

  async function request(origin, path, options, timeout = 3500, allowConflict = false) {
    const response = await fetch(origin + path, {
      ...options, credentials: "omit", redirect: "error", cache: "no-store",
      targetAddressSpace: "local", signal: AbortSignal.timeout(timeout),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok && !(allowConflict && response.status === 409 && data !== null)) {
      const error = new Error(data?.message || "Check that the ESP32 has the live-control firmware.");
      error.status = response.status;
      throw error;
    }
    if (allowConflict && response.status === 409 && !data.message) {
      return { ...data, message: "Banner settings changed. Review your draft." };
    }
    return data;
  }

  async function pair(origin) {
    const data = await request(origin, "/api/v1/pair", { headers: { "X-Banner-Local": "1" } });
    if (!validKey(data?.key)) throw new Error("The banner did not return a pairing code.");
    return data.key;
  }

  function validKey(key) {
    return typeof key === "string" && /^[0-9a-f]{16}$/i.test(key);
  }

  function handoff(fragment) {
    const params = new URLSearchParams(fragment);
    const origin = address(params.get("banner") ?? "");
    const code = params.get("claim") ?? "";
    const hostname = params.get("host") ?? "";
    const fallback = /^banner-[0-9a-f]{4}\.local$/i.test(hostname) ? address(hostname) : null;
    return origin && /^[0-9a-f]{32}$/.test(code) ? { origin, code, fallback } : null;
  }

  async function appLink(origin) {
    const data = await request(origin, "/api/v1/app-link", {
      method: "POST", headers: { "X-Banner-Local": "1" },
    });
    const url = new URL(data?.url);
    const parsedHandoff = handoff(url.hash.slice(1));
    if (url.origin !== hostedOrigin || ![hostedPath, freshHostedPath].includes(url.pathname) || url.search ||
        url.username || url.password || !parsedHandoff ||
        (parsedHandoff.origin !== origin && parsedHandoff.fallback !== origin)) {
      throw new Error("The banner did not return a valid app link.");
    }
    // The fresh path bypasses old service workers. The nonce also bypasses the HTTP cache.
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(8)),
      byte => byte.toString(16).padStart(2, "0")).join("");
    url.pathname = freshHostedPath;
    url.searchParams.set("launch", nonce);
    return url.href;
  }

  async function claim(origin, code) {
    const data = await request(origin, "/api/v1/claim", {
      method: "POST", body: new URLSearchParams({ code }),
    }, 30000);
    if (!validKey(data?.key)) throw new Error("The banner did not confirm the connection.");
    return data.key;
  }

  async function localNetworkPermission() {
    if (typeof globalThis.navigator?.permissions?.query !== "function") return "unsupported";
    try {
      return (await globalThis.navigator.permissions.query({ name: "local-network" }))?.state ?? "unsupported";
    } catch {
      return "unsupported";
    }
  }

  function get(device, timeout) {
    return request(device.origin, "/api/v1/display", { headers: { "X-Banner-Key": device.key } }, timeout)
      .then(checkState);
  }

  function validLookName(name) {
    return typeof name === "string" && name.trim() === name && name.length > 0 &&
      !/[\u0000-\u001f\u007f]/.test(name) && new TextEncoder().encode(name).length <= 32;
  }

  function readLook(look) {
    if (!range(look?.slot, 1, 10) || !range(look.token, 1, 4294967295) || !validLookName(look.name)) {
      throw new Error("A saved preset has an invalid name or slot.");
    }
    const { effect, motion, settings } = look.appearance ?? {};
    return { slot: look.slot, token: look.token, name: look.name, appearance: { effect, motion, settings } };
  }

  function checkBrowserLook(look) {
    const entry = readLook(look);
    // Older records didn't tag the scale. Values valid on the current scale retain their meaning.
    const speed = entry.appearance.settings?.treeSpeed;
    if (entry.appearance.effect === "tree-lights" && range(speed, 110, 200) && speed % 10 === 0) {
      entry.appearance = withTreeSpeed(entry.appearance, speed / 2);
    }
    if (invalidAppearance(entry.appearance, [], true)) {
      throw new Error("This saved preset uses unsupported appearance settings.");
    }
    return entry;
  }

  function checkLook(look, state) {
    const entry = readLook(look);
    if (state?.features?.includes("look-tools")) {
      entry.favorite = look.favorite === true;
      const pattern = state.features.includes("inline-marquee-icons")
        ? /^(?:[A-Za-z0-9 .,!?*:\-&'\/+#$%()@=_"]|~[hafstgbowp]){0,64}$/
        : state.features.includes("extended-characters")
          ? /^[A-Za-z0-9 .,!?*:\-&'\/+#$%()@=_"]{0,64}$/
          : /^[A-Za-z0-9 .,!?*:\-]{0,64}$/;
      if (typeof look.message === "string" && pattern.test(look.message)) entry.message = look.message;
    }
    const config = { ...entry.appearance, message: "", brightness: 0, enabled: true, allCaps: true };
    const checked = checkState({ version: 1, width: 64, height: 8, instance: "", revision: 0, save: "saved",
      effects: state?.effects, features: state?.features, config });
    entry.appearance.settings = checked.config.settings;
    return checked.newerEffect ? { ...entry, unavailable: true, newerEffect: true } : entry;
  }

  async function lookRequest(device, state, method = "GET", params) {
    const data = await request(device.origin, "/api/v1/looks", {
      method, headers: { "X-Banner-Key": device.key },
      ...(params && { body: new URLSearchParams(params) }),
    }, 5000);
    if (!Array.isArray(data?.looks) || data.looks.length > 10 ||
        new Set(data.looks.map(look => look?.slot)).size !== data.looks.length) {
      throw new Error("The banner returned an invalid list of saved presets.");
    }
    const entries = data.looks.map(look => checkLook(look, state));
    if (range(data.undo, 1, 4294967295)) Object.defineProperty(entries, "undo", { value: data.undo });
    return entries;
  }

  function wifiRecovery(device, onHotspot) {
    return request(device.origin, onHotspot ? "/api/v1/wifi/reconnect" : "/api/v1/wifi/setup", {
      method: "POST", headers: { "X-Banner-Key": device.key },
    });
  }

  function forgetWiFi(device) {
    return request(device.origin, "/api/v1/wifi/forget", {
      method: "POST", headers: { "X-Banner-Key": device.key },
    });
  }

  function put(device, base, config) {
    const body = fields(config);
    if (base.config.allCaps === undefined) body.delete("allCaps");
    const features = base.features ?? [];
    if (!features.includes("repeat")) {
      body.delete("repeat");
      body.delete("pauseMs");
    }
    if (!features.includes("paged-text")) {
      body.delete("longText");
      body.delete("pageMs");
    }
    if (!features.includes("marquee-rainbow")) {
      body.delete("colorMode");
      body.delete("colorSpeed");
    }
    if (!features.includes("gradient-color-pulse")) body.delete("pulseMs");
    if (!features.includes("gradient-breathing")) {
      body.delete("breathMs");
      body.delete("breathDepth");
    }
    if (!features.includes("gradient-anchor")) body.delete("gradientAnchor");
    if (!features.includes("gradient-shimmer")) {
      body.delete("gradientShimmer");
      body.delete("shimmerStrength");
    }
    if (!features.includes("marquee-turn-pause")) body.delete("turnPauseMs");
    if (!features.includes("typewriter-style")) {
      body.delete("typingRhythm");
      body.delete("typingExit");
      body.delete("cursorColor");
    }
    if (!features.includes("typewriter-follow")) body.delete("typingShift");
    if (!features.includes("rainbow-wave-anchor")) body.delete("waveAnchor");
    if (!features.includes("rainbow-wave-offset")) body.delete("waveOffset");
    if (!features.includes("multi-color-five")) {
      body.delete("color4");
      body.delete("color5");
    }
    if (!features.includes("multi-color-saturation")) body.delete("colorSaturation");
    if (!features.includes("sine-whole-letters")) body.delete("sineWholeLetters");
    if (!features.includes("cipher-position-reveal")) {
      body.delete("cipherGate");
      body.delete("cipherAccent");
    }
    if (!features.includes("cipher-lock-tuning")) {
      body.delete("cipherLockColor");
      body.delete("cipherLockMs");
    }
    if (!features.includes("drop-spread")) body.delete("dropSpread");
    if (!features.includes("reveal-styles")) {
      body.delete("dropExitOrder");
      body.delete("radarLook");
    }
    if (!features.includes("liquid-fill-style")) body.delete("fillStyle");
    if (!features.includes("marquee-icon-tray")) {
      body.delete("marqueeIcon");
      body.delete("marqueeIconColor");
    }
    if (!features.includes("marquee-icon-full-color")) body.delete("marqueeIconColorMode");
    if (!features.includes("express-couplers")) body.delete("expressCouplers");
    if (!features.includes("tree-green-shade")) body.delete("treeGreenShade");
    if (!features.includes("ginger-cookie-color")) body.delete("gingerCookieColor");
    if (config.effect === "tree-lights" && !features.includes("tree-speed-100")) {
      const speed = Number(body.get("treeSpeed"));
      body.set("treeSpeed", String(speed * 2));
    }
    if (isTransition(config.effect) && !features.includes("transition-exit-time")) body.delete("exitMs");
    body.set("instance", base.instance);
    body.set("revision", base.revision);
    return request(device.origin, "/api/v1/display", {
      method: "PUT", headers: { "X-Banner-Key": device.key }, body,
    }, undefined, true).then(checkState);
  }

  function retrySave(device, { instance, revision }) {
    return request(device.origin, "/api/v1/display", {
      method: "PUT", headers: { "X-Banner-Key": device.key },
      body: new URLSearchParams({ instance, revision, retrySave: "1" }),
    }, undefined, true).then(checkState);
  }

  return { address, fields, isTransition, validKey, handoff, appLink, claim, localNetworkPermission, retrySave,
    wifiRecovery, forgetWiFi, pair, get, put, validLookName, checkState, checkBrowserLook, checkLook, lookRequest };
})();
