"use strict";

function preference(name) {
  try {
    return globalThis.localStorage?.getItem(`banner-studio.${name}`) ?? null;
  } catch {
    return null;
  }
}

function savePreference(name, value) {
  try {
    if (value === null) globalThis.localStorage?.removeItem(`banner-studio.${name}`);
    else globalThis.localStorage?.setItem(`banner-studio.${name}`, value);
  } catch {}
}

function bindStudioName(button, input) {
  if (!button || !input) return;
  const label = document.querySelector("#studio-name");
  const defaultName = label.textContent;
  function renderName(name) {
    label.textContent = name;
    button.setAttribute("aria-label", "LED Banner · " + name + " · Edit studio name");
  }
  const normalize = value => (value ?? "").trim().slice(0, input.maxLength).trimEnd() || defaultName;
  renderName(normalize(preference("studio-name")));

  function finishEditing(save, restoreFocus) {
    if (input.hidden) return;
    if (save) {
      const name = normalize(input.value);
      renderName(name);
      savePreference("studio-name", name === defaultName ? null : name);
    }
    input.hidden = true;
    button.hidden = false;
    if (restoreFocus) button.focus({ preventScroll: true });
  }

  button.addEventListener("click", () => {
    input.value = label.textContent;
    button.hidden = true;
    input.hidden = false;
    input.focus({ preventScroll: true });
    input.select();
  });
  input.addEventListener("keydown", event => {
    if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
    event.preventDefault();
    finishEditing(event.key === "Enter", true);
  });
  input.addEventListener("blur", () => finishEditing(true, false));
}

function applyAppearance(control, key) {
  if (!control?.options) return;
  const saved = preference(key);
  const initial = key === "layout" ? (saved === "compact" ? "compact" : "relaxed") : saved;
  if ([...control.options].some(option => option.value === initial)) control.value = initial;
  const update = () => {
    if (document.documentElement?.dataset) document.documentElement.dataset[key] = control.value;
    savePreference(key, control.value);
    if (key === "layout" && layoutDescription) {
      layoutDescription.textContent = layoutDescriptions[control.value] ?? "";
    }
    syncChoices();
    if (key === "layout") updateStickyPreviewClearance();
  };
  control.addEventListener("change", update);
  update();
}

;
"use strict";

function storedHandoff(storage) {
  const raw = storage.getItem(handoffStorageKey);
  if (!raw) return null;
  let saved;
  try { saved = JSON.parse(raw); } catch { return null; }
  if (!Number.isFinite(saved?.expires) || saved.expires <= Date.now() || typeof saved.fragment !== "string") return null;
  const parsed = bannerDevice.handoff(saved.fragment);
  return parsed && { ...parsed, expires: saved.expires };
}

function preserveHandoff(handoff) {
  // Keep the original claim deadline across worker updates, including a lost session entry.
  const expires = handoff.expires;
  if (!Number.isFinite(expires) || expires <= Date.now()) return false;
  const matches = entry => entry?.code === handoff.code && entry.origin === handoff.origin &&
    entry.fallback === handoff.fallback && entry.expires === expires;
  try {
    const storage = globalThis.sessionStorage;
    if (matches(storedHandoff(storage))) return true;
    const params = new URLSearchParams({ banner: originHost(handoff.origin), claim: handoff.code });
    if (handoff.fallback) params.set("host", originHost(handoff.fallback));
    storage.setItem(handoffStorageKey, JSON.stringify({ fragment: params.toString(), expires }));
    return matches(storedHandoff(storage));
  } catch {
    return false;
  }
}

function readHandoff() {
  if (location.protocol !== "https:") return null;
  const handoff = bannerDevice.handoff((location.hash ?? "").slice(1));
  if (handoff) {
    handoff.expires = Date.now() + 300000;
    if (preserveHandoff(handoff)) {
      try { history.replaceState(history.state, "", location.pathname + location.search); } catch {}
    }
    return handoff;
  }
  try {
    const saved = storedHandoff(globalThis.sessionStorage);
    if (!saved) globalThis.sessionStorage.removeItem(handoffStorageKey);
    return saved;
  } catch { return null; }
}

function clearHandoff() {
  pendingHandoff = null;
  try { globalThis.sessionStorage?.removeItem(handoffStorageKey); } catch {}
  if (bannerDevice.handoff((location.hash ?? "").slice(1))) {
    history.replaceState(history.state, "", location.pathname + location.search);
  }
}

function readRememberedDevice() {
  if (location.protocol !== "https:") return null;
  try {
    const saved = JSON.parse(preference("connection"));
    const origin = bannerDevice.address(saved?.origin ?? "");
    const fallback = bannerDevice.address(saved?.fallback ?? "");
    const name = cleanBannerName(saved?.name);
    return origin && bannerDevice.validKey(saved?.key) ? { origin, key: saved.key, fallback, name } : null;
  } catch {
    return null;
  }
}

function cleanBannerName(name) {
  return typeof name === "string" && !/[\u0000-\u001f\u007f]/.test(name) ? name.trim().slice(0, 32) : "";
}

function currentBannerName() {
  return localOrigin ? cleanBannerName(preference("local-banner-name")) : rememberedDevice?.name || "";
}

function rememberDevice(target, state) {
  if (localOrigin || location.protocol !== "https:") return;
  const host = bannerDevice.address(state.host ?? "");
  const lan = bannerDevice.address(state.address ?? "");
  if (host?.endsWith(".local") && host !== target.origin) target.fallback = host;
  if (target.origin.endsWith(".local") && lan && !lan.endsWith(".local") && lan !== setupOrigin) target.fallback = lan;
  target.fallback ??= null;
  const previous = readRememberedDevice();
  const name = previous?.key === target.key ? previous.name
    : rememberedDevice?.key === target.key ? rememberedDevice.name : "";
  rememberedDevice = { origin: target.origin, key: target.key, fallback: target.fallback ?? null, name };
  const saved = JSON.stringify(rememberedDevice);
  if (saved !== preference("connection")) savePreference("connection", saved);
  rememberedPersisted = preference("connection") === saved;
}

function handoffNeedsConfirmation() {
  if (!pendingHandoff || !rememberedDevice) return false;
  if (pendingHandoff.origin !== rememberedDevice.origin) return true;
  return Boolean((pendingHandoff.fallback || rememberedDevice.fallback) &&
    pendingHandoff.fallback !== rememberedDevice.fallback);
}

function syncRememberedConnection() {
  if (localOrigin || location.protocol !== "https:" || connectButton.disabled) return;
  const saved = readRememberedDevice();
  if (!saved) {
    if (!rememberedPersisted) return;
    if (pendingHandoff) {
      rememberedDevice = null;
      rememberedPersisted = false;
      updateEditor();
      return;
    }
    disconnectDevice();
    return;
  }
  rememberedPersisted = true;
  const active = device && !needsPairing ? device : rememberedDevice;
  if (saved.origin === active?.origin && saved.key === active.key && saved.fallback === (active.fallback ?? null)) {
    const nameChanged = saved.name !== rememberedDevice?.name;
    rememberedDevice = saved;
    if (nameChanged) updateEditor();
    return;
  }
  if (pendingHandoff) return;
  clearTimeout(sending);
  sending = null;
  writeError = "";
  draftDecisionReason = "";
  draftCompatibility = null;
  explicitDraftSubmission = false;
  pendingSaveAnnouncement = false;
  deferredStatusAnnouncement = null;
  if (device) {
    sessionEpoch++;
    invalidateDisplayWrite();
    reading = null;
    device = null;
    deviceState = null;
    online = false;
    waitingForRetry = waitingForRetry || !sameConfig(applied, draft);
  }
  rememberedDevice = saved;
  nextRetry = 0;
  needsPairing = false;
  connectError = "";
  switchNotice = "";
  claimError = "";
  updateEditor();
}

function connectionAdvice(error) {
  if (error.status === 401) return "Pair with the banner again from its local editor.";
  if (!(error instanceof TypeError) && error.name !== "TimeoutError") return error.message;
  if (onBannerHotspot) return "Stay connected to the banner’s Wi-Fi, then retry.";
  if (localOrigin) return "Make sure the banner is on and you’re on the same Wi-Fi.";
  if (permissionState === "denied") return "Allow Local network access in Chrome’s site settings, then reconnect.";
  return "Couldn’t reach the banner. Check that it’s on the same Wi-Fi.";
}

;
"use strict";

function setPaletteDots(dots, colors) {
  if (dots.dataset.colors === colors) return;
  dots.replaceChildren(...colors.split(",").map(color => {
    const dot = document.createElement("i");
    dot.style.background = color;
    return dot;
  }));
  dots.dataset.colors = colors;
}

function bindChoices() {
  // Keep one value per setting. The short lists expose that value through native radios.
  for (const field of document.querySelectorAll("[data-choice-label]")) {
    const select = field.querySelector("select");
    const choices = document.createElement("fieldset");
    const legend = document.createElement("legend");
    const options = document.createElement("div");
    choices.className = "choices";
    const describedBy = select.getAttribute?.("aria-describedby");
    if (describedBy) choices.setAttribute("aria-describedby", describedBy);
    legend.textContent = field.dataset.choiceLabel;
    options.className = "choice-options";
    choices.append(legend, options);
    for (const option of select.options) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      const caption = document.createElement("span");
      input.type = "radio";
      input.name = select.id + "-choice";
      input.value = option.value;
      const controls = select.getAttribute?.("aria-controls");
      if (controls) input.setAttribute("aria-controls", controls);
      input.addEventListener("input", () => {
        select.value = input.value;
        if (select.form !== editor) select.dispatchEvent(new Event("change"));
      });
      let dots;
      if (option.dataset.swatch) {
        dots = document.createElement("span");
        dots.className = "palette-dots";
        dots.setAttribute("aria-hidden", "true");
        setPaletteDots(dots, option.dataset.swatch);
        caption.append(dots, document.createTextNode(option.text));
      } else {
        caption.textContent = option.text;
      }
      label.append(input, caption);
      options.append(label);
      choiceBindings.push({ input, option, select, dots });
    }
    if (typeof select.after === "function") select.after(choices);
    else field.append(choices);
  }
}

function syncChoices() {
  for (const { input, option, select, dots } of choiceBindings) {
    input.checked = option.selected;
    input.disabled = select.disabled || option.disabled;
    input.parentElement.hidden = option.hidden;
    if (option.dataset.legacySwatch && !supportsTreeFeature("tree-six-colors")) {
      setPaletteDots(dots, option.dataset.legacySwatch);
    } else if (option.dataset.previousSwatch) {
      const effect = select.closest?.("[data-effect-panel]")?.dataset.effectPanel;
      setPaletteDots(dots, supportsSeasonalPrimaries(effect) ? option.dataset.swatch : option.dataset.previousSwatch);
    }
  }
}

function insertInlineIcon(icon) {
  if (!message) return;
  const current = message.value ?? "";
  let start = current.length;
  let end = current.length;
  if (typeof document.activeElement !== "undefined" && document.activeElement === message &&
      typeof message.selectionStart === "number" && typeof message.selectionEnd === "number") {
    start = message.selectionStart;
    end = message.selectionEnd;
  } else if (savedMessageSelection && savedMessageSelection.value === current) {
    start = savedMessageSelection.start;
    end = savedMessageSelection.end;
  }
  const next = current.slice(0, start) + icon.symbol + current.slice(end);
  if (encodeMessageInput(next).length > message.maxLength) return;
  message.value = next;
  const caret = start + icon.symbol.length;
  savedMessageSelection = { value: next, start: caret, end: caret, direction: "none" };
  if (isVisibleControl(message)) {
    try { message.setSelectionRange?.(caret, caret); } catch {}
  }
  editor.dispatchEvent(new Event("input", { bubbles: true }));
}

function bindMarqueeIconTray() {
  if (!marqueeIconTray || !marqueeIconSelect?.options?.length) return;
  marqueeIconTray.replaceChildren();
  for (const icon of inlineIconList) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ghost marquee-icon-button";
    button.dataset.icon = icon.id;
    button.setAttribute("aria-label", `Insert ${icon.label}`);
    if (typeof document.createElementNS === "function") {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 7 7");
      svg.setAttribute("width", "20");
      svg.setAttribute("height", "20");
      svg.setAttribute("aria-hidden", "true");
      for (let y = 0; y < 7; y++) {
        for (let x = 0; x < 7; x++) {
          const code = icon.color[y][x];
          if (code === ".") continue;
          const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          rect.setAttribute("x", String(x));
          rect.setAttribute("y", String(y));
          rect.setAttribute("width", "1");
          rect.setAttribute("height", "1");
          rect.dataset.colorCode = code;
          svg.append(rect);
        }
      }
      button.append(svg);
    }
    const text = document.createElement("span");
    text.textContent = icon.label;
    button.append(text);
    button.addEventListener("click", () => insertInlineIcon(icon));
    marqueeIconTray.append(button);
  }
  marqueeClearLeading?.addEventListener("click", () => {
    marqueeIconSelect.value = "none";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function syncMarqueeIconTray(colorMode) {
  if (!marqueeIconTray?.querySelectorAll) return;
  const fullColor = colorMode === "full";
  for (const rect of marqueeIconTray.querySelectorAll("rect[data-color-code]")) {
    if (fullColor) {
      const rgbArr = inlineIconColorPalette[rect.dataset.colorCode];
      rect.setAttribute("fill", `rgb(${rgbArr[0]}, ${rgbArr[1]}, ${rgbArr[2]})`);
    } else {
      rect.removeAttribute("fill");
    }
  }
}

function bindPalettePresets() {
  const buttons = document.querySelectorAll("#multi-color-presets button[data-colors]");
  if (!buttons.length) return;
  const swatches = [...document.querySelectorAll('[data-effect-panel="multi-color"] input[type="color"]')];
  for (const button of buttons) {
    const colors = button.dataset.colors.split(" ");
    const dots = [...button.querySelectorAll("[data-preset-swatch]")];
    dots.forEach((dot, index) => dot.style.setProperty("--swatch-color", colors[index]));
    palettePresets.push({ button, colors, dots });
    button.addEventListener("click", () => {
      swatches.slice(0, draft.settings.colorCount).forEach((input, index) => { input.value = colors[index]; });
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
}

function bindPaletteReorder() {
  const grid = paletteSlots[0]?.parentElement;
  if (!grid) return;
  const grips = paletteSlots.map(slot => slot.querySelector("[data-palette-grip]"));
  if (grips.some(grip => !grip)) return;
  const swatches = paletteSlots.map(slot => slot.querySelector('input[type="color"]'));
  const status = document.querySelector("#palette-reorder-status");
  const dragPreview = document.querySelector("#palette-drag-preview");
  const arrows = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
  let selected = -1;
  let drag = null;
  let skipPointerClick = false;

  function announceReorder(message) {
    if (!status) return;
    status.textContent = status.textContent === message ? `${message}\u00a0` : message;
  }

  function showReorder() {
    grid.classList.toggle("is-dragging", Boolean(drag?.active));
    if (dragPreview) dragPreview.hidden = !drag?.active;
    const source = drag?.active ? drag.from : selected;
    const activeGrip = typeof document.activeElement !== "undefined" ? grips.indexOf(document.activeElement) : -1;
    const target = drag?.active ? drag.to : selected >= 0 ? activeGrip : -1;
    paletteSlots.forEach((slot, index) => {
      slot.toggleAttribute("data-reorder-source", index === source);
      slot.toggleAttribute("data-reorder-target", index === target && index !== source);
      const pressed = String(index === selected);
      if (grips[index].getAttribute("aria-pressed") !== pressed) grips[index].setAttribute("aria-pressed", pressed);
    });
  }

  function moveSwatch(from, to) {
    const count = draft.effect === "multi-color" ? draft.settings.colorCount : 0;
    if (from === to || from < 0 || to < 0 || from >= count || to >= count) return;
    const colors = swatches.slice(0, count).map(input => input.value);
    const [moved] = colors.splice(from, 1);
    colors.splice(to, 0, moved);
    colors.forEach((color, index) => { swatches[index].value = color; });
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    grips[to].focus?.();
    announceReorder(`Moved color ${from + 1} to position ${to + 1} of ${count}.`);
  }

  function slotAtPoint(event) {
    const slot = document.elementFromPoint(event.clientX, event.clientY)?.closest(".palette-slot");
    return paletteSlots.indexOf(slot);
  }

  function endDrag(event, drop) {
    if (!drag || drag.id !== event.pointerId) return;
    const { from, active } = drag;
    drag = null;
    if (!active) return;
    showReorder();
    if (drop) moveSwatch(from, slotAtPoint(event));
  }

  grid.addEventListener("focusin", () => {
    if (selected >= 0) showReorder();
  });

  grid.addEventListener("focusout", event => {
    if (selected < 0 || grid.contains(event.relatedTarget)) return;
    selected = -1;
    showReorder();
    announceReorder("Reordering canceled.");
  });

  grips.forEach((grip, index) => {
    grip.addEventListener("pointerdown", event => {
      if (drag || !event.isPrimary || event.button !== 0) return;
      skipPointerClick = false;
      drag = { id: event.pointerId, from: index, to: index, x: event.clientX, y: event.clientY, active: false };
      grip.setPointerCapture(event.pointerId);
    });
    grip.addEventListener("pointermove", event => {
      if (!drag || drag.id !== event.pointerId) return;
      const target = slotAtPoint(event);
      const wasDragging = drag.active;
      if (!drag.active) {
        if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
        drag.active = true;
        skipPointerClick = true;
        selected = -1;
      }
      if (dragPreview) {
        dragPreview.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
        if (!wasDragging) dragPreview.style.backgroundColor = swatches[index].value;
      }
      if (!wasDragging || target !== drag.to) {
        drag.to = target;
        showReorder();
      }
    });
    grip.addEventListener("pointerup", event => endDrag(event, true));
    grip.addEventListener("pointercancel", event => endDrag(event, false));
    grip.addEventListener("lostpointercapture", event => endDrag(event, false));
    grip.addEventListener("click", event => {
      // A captured pointer can still click its grip when released after a drag.
      if (skipPointerClick && event.detail > 0) return;
      const source = selected < draft.settings.colorCount ? selected : -1;
      selected = source < 0 ? index : -1;
      showReorder();
      if (source >= 0) moveSwatch(source, index);
      if (selected >= 0) announceReorder(`Color ${index + 1} selected. Choose a new position.`);
      if (source === index) announceReorder("Reordering canceled.");
    });
    grip.addEventListener("keydown", event => {
      const delta = arrows[event.key];
      if (delta) {
        event.preventDefault();
        selected = -1;
        showReorder();
        moveSwatch(index, index + delta);
      } else if (event.key === "Escape" && (selected >= 0 || drag)) {
        event.preventDefault();
        if (drag) skipPointerClick = true;
        drag = null;
        selected = -1;
        showReorder();
        announceReorder("Reordering canceled.");
      }
    });
  });
}

function readEditor() {
  const effect = editor.querySelector("input[name=effect]:checked").value;
  const panel = effectPanels.find(section => section.dataset.effectPanel === effect);
  if (effect !== activeEffect) {
    const motion = motionByEffect.get(effect);
    scrollSpeed.value = motion.speed;
    scrollDirection.value = motion.direction;
    alignment.value = motion.alignment;
    if (repeatMode) repeatMode.value = motion.repeat;
    if (repeatPause) repeatPause.value = motion.pauseMs;
    if (longText) longText.value = motion.longText ?? "clip";
    if (pageHold) pageHold.value = motion.pageMs ?? 3000;
    activeEffect = effect;
  }
  const scrollable = panel.dataset.scrollDefault !== undefined;
  const motion = { speed: scrollable ? scrollSpeed.valueAsNumber : 0, direction: scrollDirection.value,
    alignment: alignment.value, repeat: repeatMode?.value || "continuous", pauseMs: repeatPause?.valueAsNumber || 1500,
    longText: longText?.value || "clip", pageMs: pageHold?.valueAsNumber || 3000 };
  motionByEffect.set(effect, motion);
  scrollOptions.hidden = !scrollable;
  const settings = {};
  const interval = panel.querySelector?.("[data-rotation]");
  if (interval) interval.hidden = panel.querySelector('[data-setting="paradeIcon"]').value !== "rotate";
  for (const input of panel.querySelectorAll("[data-setting]")) {
    let value = input.value;
    if (input.type === "checkbox") value = input.checked;
    if (input.type === "range") value = input.valueAsNumber;
    if (input.dataset.setting === "colorCount") value = Number(value);
    if (input.dataset.setting === "animatedExit") {
      const cascade = value === "left" || value === "right";
      if (effect === "drop-bounce") settings.dropExitOrder = cascade ? value : "together";
      value = value === "true" || cascade;
    }
    settings[input.dataset.setting] = value;
  }
  if (effect === "marquee") settings.turnPauseMs = turnPause?.valueAsNumber ?? 0;
  const encodedMessage = typeof encodeMessageInput === "function" ? encodeMessageInput(message.value) : message.value;
  return { message: encodedMessage, effect, settings, motion, brightness: brightness.valueAsNumber,
    enabled: enabled.checked, allCaps: allCaps?.checked ?? true };
}

function setControls(config, revealPage = true) {
  message.value = typeof decodeMessageWire === "function" ? decodeMessageWire(config.message) : config.message;
  brightness.value = config.brightness;
  enabled.checked = config.enabled;
  if (allCaps) allCaps.checked = config.allCaps ?? true;
  const effectChoice = editor.querySelector(`input[name=effect][value="${config.effect}"]`);
  if (effectChoice) effectLibrary.select(effectChoice, revealPage);
  if (longText) longText.value = config.motion.longText ?? "clip";
  if (pageHold) pageHold.value = config.motion.pageMs ?? 3000;
  motionByEffect.set(config.effect, { repeat: "continuous", pauseMs: 1500, ...config.motion });
  activeEffect = undefined;
  if (turnPause && config.effect === "marquee") turnPause.value = config.settings.turnPauseMs ?? 0;
  const panel = effectPanels.find(section => section.dataset.effectPanel === config.effect);
  for (const input of panel.querySelectorAll("[data-setting]")) {
    const setting = input.dataset.setting;
    const fallback = setting === "cursorColor" ? config.settings.color
      : setting === "exitMs" && bannerDevice.isTransition(config.effect) ? config.settings.enterMs
      : effectDefaults[setting];
    const value = config.settings[setting] ?? fallback ?? input.defaultValue;
    if (input.type === "checkbox") input.checked = value;
    else if (config.effect === "drop-bounce" && setting === "animatedExit" && value &&
        ["left", "right"].includes(config.settings.dropExitOrder)) input.value = config.settings.dropExitOrder;
    else input.value = value;
  }
}

function effectTip({ effect, settings: s, motion, message: msg }) {
  if (effect !== "marquee" && typeof messageHasInlineIcons === "function" && messageHasInlineIcons(msg)) {
    return "Inline icons show in Marquee.";
  }
  if (effect === "multi-color" && s.colorSaturation === "low") return "Low saturation softens colors. Choose High for vivid letters.";
  if (effect === "liquid-fill" && s.fillStyle === "swish" && s.color === s.fillColor) return "Choose different base and fill colors to see the moving waterline.";
  if (effect === "radar" && s.radarLook === "classic" && s.radarTrail === "afterglow") return "The glow follows the last few letters behind the beam.";
  if (effect === "tree-lights") {
    if (s.treeGlow === 0) return "Raise Bulb glow to see the bulbs.";
    if (s.treeSpeed === 0) return "The bulbs stay steady. Raise Twinkle speed to animate them.";
  }
  if (effect === "gingerbread-icing" && s.gingerSpeed === 0) return "Raise Icing speed to animate the icing.";
  if (effect === "icon-parade" && s.paradeIcon === "rotate") return "The icon changes every three seconds.";
  if (effect === "rainbow-wave" && s.waveSpeed === 0 && s.waveSaturation > 0 && s.waveAnchor === "display" && motion.speed > 0)
    return "The rainbow stays fixed while the letters move through it.";
  return "";
}

function updateEditor(checkDraftCompatibility = false, userInput = false, compatibilityTarget = null) {
  const requestedDraft = compatibilityTarget ?? (checkDraftCompatibility ? draft : null);
  const previous = previewState();
  const features = deviceState?.features ?? [];
  const canRepeat = !device || features.includes("repeat");
  const canMarqueeIcon = !device || features.includes("marquee-icon-tray");
  const canInlineIcons = !device || features.includes("inline-marquee-icons");
  const canMarqueeFullColor = !device || features.includes("marquee-icon-full-color");
  const canExpressCouplers = !device || features.includes("express-couplers");
  const canTreeGreen = !device || features.includes("tree-green-shade");
  const canGingerCookie = !device || features.includes("ginger-cookie-color");
  const canRibbonChristmas = !device || features.includes("ribbon-christmas");
  const canRainbow = !device || features.includes("marquee-rainbow");
  const canColorPulse = !device || features.includes("gradient-color-pulse");
  const canTuneBreath = !device || features.includes("gradient-breathing");
  const canAnchorGradient = !device || features.includes("gradient-anchor");
  const canShimmerGradient = !device || features.includes("gradient-shimmer");
  const canPauseTurn = !device || features.includes("marquee-turn-pause");
  const canAnchorWave = !device || features.includes("rainbow-wave-anchor");
  const canOffsetWave = !device || features.includes("rainbow-wave-offset");
  const canTuneMultiSat = !device || features.includes("multi-color-saturation");
  const canWholeSine = !device || features.includes("sine-whole-letters");
  const canTuneCipherLock = !device || features.includes("cipher-lock-tuning");
  const canDropSpread = !device || features.includes("drop-spread");
  const canExitTime = !device || features.includes("transition-exit-time");
  const canStyleTyping = !device || features.includes("typewriter-style");
  const canFollow = canFollowTyping();
  const clampToDevice = !newerEffectActive();
  scrollSpeed.max = !device || !clampToDevice || features.includes("scroll-speed-50") ? "50" : "100";
  if (gradientPulseOption) {
    gradientPulseOption.hidden = !canColorPulse;
    gradientPulseOption.disabled = !canColorPulse;
    if (clampToDevice && !canColorPulse && gradientDirection.value === "color-pulse") gradientDirection.value = "horizontal";
  }
  const canAllCaps = !device || !clampToDevice || deviceState.config.allCaps !== undefined;
  if (clampToDevice && allCaps && !canAllCaps) allCaps.checked = true;
  if (waveAnchorField) {
    waveAnchorField.hidden = !canAnchorWave;
    if (clampToDevice && !canAnchorWave) waveAnchor.value = "text";
  }
  if (waveOffsetField) waveOffsetField.hidden = !canOffsetWave;
  if (multiColorSaturationField) multiColorSaturationField.hidden = !canTuneMultiSat;
  if (sineWholeLettersField) sineWholeLettersField.hidden = !canWholeSine;
  draft = readEditor();
  if (clampToDevice && draft.effect === "rainbow-wave" && !canOffsetWave) draft.settings.waveOffset = 0;
  if (clampToDevice && draft.effect === "multi-color" && !supportsFiveColors() && draft.settings.colorCount <= 3) {
    Object.assign(draft.settings, { color4: "#b995ff", color5: "#76e3bf" });
  }
  if (clampToDevice && draft.effect === "multi-color" && !canTuneMultiSat) draft.settings.colorSaturation = "high";
  if (clampToDevice && draft.effect === "sine-wave" && !canWholeSine) draft.settings.sineWholeLetters = false;
  if (typingRhythmField) typingRhythmField.hidden = !canStyleTyping;
  if (typingExitField) typingExitField.hidden = !canStyleTyping;
  if (typingCursorColorField) typingCursorColorField.hidden = !canStyleTyping || draft.settings.cursor === "hidden";
  if (typingShiftField) typingShiftField.hidden = !canFollow;
  if (clampToDevice && draft.effect === "typewriter" && !canStyleTyping) {
    Object.assign(draft.settings, { typingRhythm: "robotic", typingExit: "restart", cursorColor: draft.settings.color });
  }
  if (clampToDevice && draft.effect === "typewriter" && !canFollow) draft.settings.typingShift = "snap";
  const positionReveal = draft.effect === "cipher" && draft.motion.speed > 0 && supportsCipherPosition();
  if (cipherGateField) cipherGateField.hidden = !positionReveal;
  if (cipherTimedControls) cipherTimedControls.hidden = positionReveal;
  if (cipherAccentField) cipherAccentField.hidden = !supportsCipherPosition();
  if (clampToDevice && draft.effect === "cipher" && !supportsCipherPosition()) {
    Object.assign(draft.settings, { cipherGate: 32, cipherAccent: false });
  }
  if (cipherLockControls) {
    cipherLockControls.hidden = !supportsCipherPosition() || !canTuneCipherLock || !draft.settings.cipherAccent;
  }
  if (clampToDevice && draft.effect === "cipher" && !canTuneCipherLock) {
    Object.assign(draft.settings, { cipherLockColor: "#bc85ff", cipherLockMs: 220 });
  }
  if (dropSpreadField) dropSpreadField.hidden = !canDropSpread || draft.settings.dropOrder === "together";
  if (clampToDevice && draft.effect === "drop-bounce" && !canDropSpread) draft.settings.dropSpread = "standard";
  if (dropExitField) dropExitField.hidden = !canExitTime || !draft.settings.animatedExit;
  if (curtainExitField) curtainExitField.hidden = !canExitTime || !draft.settings.animatedExit;
  if (zipperExitField) zipperExitField.hidden = !canExitTime || !draft.settings.animatedExit;
  if (radarExitField) radarExitField.hidden = !draft.settings.animatedExit;
  if (rainExitField) rainExitField.hidden = draft.settings.rainExit === "off";
  const canUseRevealStyles = !device || features.includes("reveal-styles");
  for (const { option } of choiceBindings) {
    if (option.dataset?.revealStyle === undefined) continue;
    option.disabled = !canUseRevealStyles;
    option.hidden = option.disabled && !option.selected;
  }
  const radarLookField = document.querySelector("#radar-look-field");
  if (radarLookField) radarLookField.hidden = !canUseRevealStyles && draft.settings.radarLook !== "classic";
  if (liquidDrainControls) liquidDrainControls.hidden = draft.settings.fillEnd !== "drain";
  const liquidStyleNote = document.querySelector("#liquid-fill-style-note");
  if (liquidStyleNote) liquidStyleNote.hidden = !usesLiquidSwish(draft) || supportsLiquidSwish();
  if (clampToDevice && bannerDevice.isTransition(draft.effect) && !canExitTime) {
    draft.settings.exitMs = draft.settings.enterMs;
  }
  if (clampToDevice && !canRepeat) Object.assign(draft.motion, { repeat: "continuous", pauseMs: 1500 });
  if (clampToDevice && device && !features.includes("paged-text")) {
    draft.motion.pageMs = 3000;
    if (!textPagingFeature(draft.effect)) draft.motion.longText = "clip";
  }
  if (clampToDevice && draft.effect === "marquee" && !canRainbow) {
    Object.assign(draft.settings, { colorMode: "solid", colorSpeed: 24 });
  } else if (clampToDevice && draft.effect === "gradient" && !canColorPulse) {
    draft.settings.pulseMs = 2500;
  }
  if (clampToDevice && draft.effect === "gradient") {
    if (!canTuneBreath) Object.assign(draft.settings, { breathMs: 3250, breathDepth: 70 });
    if (!canAnchorGradient) draft.settings.gradientAnchor = "text";
    if (!canShimmerGradient) Object.assign(draft.settings, { gradientShimmer: false, shimmerStrength: 15 });
  }
  if (clampToDevice && draft.effect === "marquee" && !canPauseTurn) draft.settings.turnPauseMs = 0;
  const valid = validMessage(draft.message);
  message.setAttribute("aria-invalid", String(!valid));
  messageError.hidden = valid;
  count.value = `${draft.message.length} / ${message.maxLength}`;
  document.querySelector("#brightness-value").value = `${draft.brightness}%`;
  brightness.setAttribute?.("aria-valuetext", `${draft.brightness}%`);
  syncPowerControl(valid);
  if (quickCaps) {
    quickCaps.hidden = !canAllCaps;
    quickCaps.setAttribute("aria-pressed", String(draft.allCaps));
  }
  if (previewHeading) previewHeading.textContent = effectTitle(draft.effect);
  const scrollableEffect = effectPanels.find(section => section.dataset.effectPanel === draft.effect)?.dataset.scrollDefault !== undefined;
  const stationary = draft.motion.speed === 0;
  scrollSpeedValue.value = `${draft.motion.speed} px/s`;
  scrollSpeed.setAttribute("aria-valuetext", stationary ? "0 pixels per second, stationary" : `${draft.motion.speed} pixels per second`);
  scrollDirectionField.hidden = !scrollableEffect || stationary;
  const typingFollow = draft.effect === "typewriter" && canFollow && valid && textWidth(draft.message) > width;
  alignmentField.hidden = !stationary || typingFollow;
  if (quickPlacementControls) quickPlacementControls.hidden = scrollDirectionField.hidden && alignmentField.hidden;
  const focusedMotionOption = moreMotionOptions?.contains?.(document.activeElement) ? document.activeElement : null;
  const wideStationary = valid && stationary && displayTextWidth(draft) > width;
  const pagingFeature = textPagingFeature(draft.effect);
  const stagedPages = pagingFeature === "reveal-paging";
  const canPage = !device || features.includes(pagingFeature);
  const showPaging = wideStationary && Boolean(pagingFeature);
  const paging = showPaging && draft.motion.longText === "pages";
  if (longText && pageHold) {
    const pendingPaging = pagingFeature && !canPage && draft.motion.longText === "pages";
    longTextField.hidden = !(showPaging && canPage) && !pendingPaging;
    const pagesOption = longText.querySelector?.('option[value="pages"]');
    if (pagesOption) pagesOption.disabled = !canPage;
    document.querySelector("#page-hold-field").hidden = stagedPages || !paging || !canPage;
    if (pageHoldNote) pageHoldNote.hidden = !(stagedPages && paging && canPage);
    const pageHoldValue = document.querySelector("#page-hold-value");
    pageHoldValue.value = `${draft.motion.pageMs / 1000} s`;
    pageHold.setAttribute("aria-valuetext", pageHoldValue.value);
  }
  if (messagePreviewNote) {
    messagePreviewNote.hidden = !wideStationary;
    if (wideStationary) {
      const pageCount = paging ? splitTextPages(draft.message).length : 0;
      messagePreviewNote.textContent = typingFollow
        ? `Long text (${textWidth(draft.message)} px > 64 px): starts left and pans to follow new letters.`
        : paging ? `${pageCount} ${pageCount === 1 ? "page" : "pages"} · ${(stagedPages ? draft.settings.holdMs : draft.motion.pageMs) / 1000} s ${stagedPages ? "hold" : "each"}`
          : `Stationary (${draft.motion.alignment}): text wider than 64 px is cropped on the display.` +
            (showPaging && canPage ? " Choose Show in pages under More motion options." :
              scrollableEffect ? " Increase Scroll speed in Quick Settings to scroll." : "");
    }
  }
  const tip = document.querySelector("#effect-tip");
  if (tip) {
    tip.textContent = effectTip(draft);
    tip.hidden = !tip.textContent;
  }
  const waveHint = document.querySelector("#wave-hint");
  if (waveHint) waveHint.hidden = draft.settings.waveSaturation !== 0;
  const breathHint = document.querySelector("#breath-hint");
  if (breathHint) breathHint.hidden = draft.settings.breathDepth !== 0;
  const trainHint = document.querySelector("#express-hint");
  if (trainHint && draft.effect === "north-pole-express") {
    const train = expressLayout(draft);
    trainHint.textContent = !train.carriageWidth
      ? "Add a word to show the train."
      : [
        train.words.length < 2 ? "Use two or more words to see car spacing." : "",
        !train.engine ? "Shorten the message or scroll to show the engine and steam." : ""
      ].filter(Boolean).join(" ");
    trainHint.hidden = !trainHint.textContent;
  }
  if (typingShiftNote) {
    const shortTyping = draft.effect === "typewriter" && canFollow && textWidth(draft.message) <= width;
    typingShiftNote.hidden = !shortTyping;
    if (shortTyping) {
      typingShiftNote.textContent = `Applies when text is wider than 64 px (currently ${textWidth(draft.message)} px).`;
    }
  }
  if (cipherModeNote) {
    const showCipherNote = draft.effect === "cipher" && supportsCipherPosition();
    cipherModeNote.hidden = !showCipherNote;
    if (showCipherNote) {
      cipherModeNote.textContent = draft.motion.speed > 0
        ? "Scrolling Cipher decodes letters at the Reveal point column. Set Scroll speed to 0 px/s in Quick Settings for timed decode."
        : "Stationary Cipher uses Reveal order and timing below. Set Scroll speed above 0 in Quick Settings to decode at a fixed Reveal point.";
    }
  }
  const showRepeat = canRepeat && !stationary && draft.motion.direction !== "bounce";
  if (repeatOptions) repeatOptions.hidden = !showRepeat;
  if (repeatPauseField) repeatPauseField.hidden = !showRepeat || draft.motion.repeat !== "pause";
  if (repeatPause && repeatPauseValue) {
    repeatPauseValue.value = `${draft.motion.pauseMs / 1000} s`;
    repeatPause.setAttribute("aria-valuetext", repeatPauseValue.value);
  }
  if (turnPauseField) turnPauseField.hidden = !canPauseTurn || draft.effect !== "marquee" || stationary || draft.motion.direction !== "bounce";
  if (turnPause && turnPauseValue) {
    const duration = turnPause.valueAsNumber;
    turnPauseValue.value = duration === 0 ? "Off" : `${duration / 1000} s`;
    turnPause.setAttribute("aria-valuetext", turnPauseValue.value);
  }
  if (moreMotionOptions) {
    moreMotionOptions.hidden = !showRepeat && turnPauseField?.hidden !== false && longTextField?.hidden !== false;
    if (focusedMotionOption?.closest?.("[hidden]")) {
      const choices = [...moreMotionOptions.querySelectorAll("input[type=radio], input[type=range], button")];
      const next = [...choices.filter(control => control.tabIndex >= 0), scrollSpeed, message, previewCanvasPanel]
        .find(isVisibleControl);
      next?.focus?.({ preventScroll: true });
    }
  }
  if (treeGreenShadeField) treeGreenShadeField.hidden = !canTreeGreen;
  if (gingerCookieColorField) gingerCookieColorField.hidden = !canGingerCookie;
  if (ribbonChristmasOption) {
    ribbonChristmasOption.hidden = !canRibbonChristmas;
    ribbonChristmasOption.disabled = !canRibbonChristmas;
    if (clampToDevice && !canRibbonChristmas && ribbonChristmasOption.selected) {
      ribbonChristmasOption.parentElement.value = "festive";
    }
  }
  if (clampToDevice && draft.effect === "marquee" && !canMarqueeIcon) {
    Object.assign(draft.settings, { marqueeIcon: "none", marqueeIconColor: "#ff778f" });
  }
  if (clampToDevice && draft.effect === "marquee" && !canMarqueeFullColor) {
    draft.settings.marqueeIconColorMode = "single";
  }
  if (clampToDevice && draft.effect === "north-pole-express" && !canExpressCouplers) {
    draft.settings.expressCouplers = true;
  }
  if (clampToDevice && draft.effect === "tree-lights" && !canTreeGreen) draft.settings.treeGreenShade = 50;
  if (clampToDevice && draft.effect === "gingerbread-icing" && !canGingerCookie) draft.settings.gingerCookieColor = "#a84a10";
  if (marqueeIconTrayField) marqueeIconTrayField.hidden = !canInlineIcons;
  if (marqueeIconColorModeField) marqueeIconColorModeField.hidden = !canMarqueeFullColor;
  if (marqueeIconColorField) {
    marqueeIconColorField.hidden = !canMarqueeIcon || (draft.settings.marqueeIconColorMode ?? "single") === "full";
  }
  if (marqueeClearLeading) {
    marqueeClearLeading.hidden = !canMarqueeIcon || (draft.settings.marqueeIcon ?? "none") === "none";
  }
  if (expressCouplersField) expressCouplersField.hidden = !canExpressCouplers;
  syncMarqueeIconTray(draft.settings.marqueeIconColorMode ?? "single");
  const rainbow = draft.effect === "marquee" && draft.settings.colorMode === "rainbow";
  if (marqueeColorModeField) marqueeColorModeField.hidden = !canRainbow;
  if (marqueeColorField) marqueeColorField.hidden = rainbow;
  if (marqueeRainbowField) marqueeRainbowField.hidden = !rainbow;
  if (gradientPulseField) gradientPulseField.hidden = draft.settings.direction !== "color-pulse";
  if (gradientBreathControls) gradientBreathControls.hidden = !canTuneBreath || !draft.settings.pulse;
  if (gradientAnchorField) gradientAnchorField.hidden = !canAnchorGradient || draft.settings.direction !== "horizontal";
  if (gradientShimmerField) gradientShimmerField.hidden = !canShimmerGradient;
  if (gradientShimmerControls) gradientShimmerControls.hidden = !canShimmerGradient || !draft.settings.gradientShimmer;
  if (gradientCapabilityNote) {
    const missing = [!canAnchorGradient && "Gradient anchor", !canShimmerGradient && "Shimmer"].filter(Boolean);
    gradientCapabilityNote.hidden = missing.length === 0;
    gradientCapabilityNote.textContent = missing.length ? `Update the banner firmware to use ${missing.join(" and ")}.` : "";
  }
  if (sineCounterFields) sineCounterFields.hidden = draft.settings.sineStyle !== "counter";
  if (multiColorCount?.options) {
    const maximum = supportsFiveColors() ? 5 : 3;
    for (const option of multiColorCount.options) {
      option.disabled = Number(option.value) > maximum;
      option.hidden = option.disabled && !option.selected;
    }
  }
  extraSwatches.forEach((swatch, index) => {
    if (swatch) swatch.hidden = index + 3 > (draft.settings.colorCount ?? 0);
  });
  if (multiColorPattern?.parentElement) multiColorPattern.parentElement.hidden = !(draft.settings.colorCount > 2);
  if (draft.effect === "multi-color") {
    for (const { button, colors, dots } of palettePresets) {
      const matches = colors.slice(0, draft.settings.colorCount)
        .every((color, index) => color === draft.settings["color" + (index + 1)]);
      button.setAttribute("aria-pressed", String(matches));
      dots.forEach((dot, index) => { dot.hidden = index >= draft.settings.colorCount; });
    }
  }

  for (const panel of effectPanels) {
    panel.hidden = panel.dataset.effectPanel !== draft.effect;
    for (const range of panel.querySelectorAll("input[type=range]")) {
      const output = panel.querySelector(`output[for="${range.id}"]`);
      if (range.dataset.setting === "treeSpeed" && range.valueAsNumber > 0) {
        const pace = range.valueAsNumber < 35 ? "Slow" : range.valueAsNumber < 70 ? "Gentle" : "Lively";
        output.value = `${pace} · ${range.value}%`;
        range.setAttribute("aria-valuetext", `${pace}, ${range.value} percent`);
        continue;
      }
      if (range.dataset.setting === "treeGreenShade") {
        const shade = range.valueAsNumber < 35 ? "Deep forest" : range.valueAsNumber < 70 ? "Classic" : "Emerald";
        output.value = `${shade} · ${range.value}%`;
        range.setAttribute("aria-valuetext", `${shade}, ${range.value} percent`);
        continue;
      }
      const isGate = range.dataset.setting === "cipherGate";
      const value = isGate ? `col ${range.value}` : secondsSettings.includes(range.dataset.setting)
        ? `${range.valueAsNumber / 1000} s` : range.value + range.dataset.unit;
      const displayValue = range.valueAsNumber === 0 ? range.dataset.zeroLabel ?? value : value;
      output.value = displayValue;
      range.setAttribute("aria-valuetext", isGate ? `Column ${range.value}` : displayValue);
    }
  }
  if (dropCapabilityNote) {
    dropCapabilityNote.hidden = canUseRevealStyles;
    dropCapabilityNote.textContent = canUseRevealStyles
      ? "" : "Connected banner firmware supports Drop together exit (Left to right and Right to left require newer firmware).";
  }
  if (radarCapabilityNote) {
    radarCapabilityNote.hidden = canUseRevealStyles;
    radarCapabilityNote.textContent = canUseRevealStyles
      ? "" : "Connected banner firmware uses Full beam (Classic requires newer firmware).";
  }
  if (rainCapabilityNote) {
    rainCapabilityNote.hidden = canUseRevealStyles;
    rainCapabilityNote.textContent = canUseRevealStyles
      ? "" : "Connected banner firmware supports None, Dissolve, and Wash out exits (Rain down requires newer firmware).";
  }
  const hiddenEffects = [];
  let effectVisibilityChanged = false;
  for (const effect of expandedEffects) {
    const choice = editor.querySelector(`input[name=effect][value="${effect}"]`);
    if (!choice) continue;
    choice.disabled = !supportsEffect(effect);
    const label = choice.parentElement;
    const hidden = (choice.disabled || label?.dataset.retiredEffect !== undefined) && !choice.checked;
    if (label && label.hidden !== hidden) {
      label.hidden = hidden;
      effectVisibilityChanged = true;
    }
    if (choice.disabled) hiddenEffects.push(effectTitle(effect));
  }
  effectLibrary.refresh(effectVisibilityChanged);
  if (effectCapabilityNote) {
    const showCapability = Boolean(device && hiddenEffects.length);
    effectCapabilityNote.hidden = !showCapability;
    if (showCapability) {
      effectCapabilityNote.textContent = !supportsEffect(draft.effect)
        ? `${effectTitle(draft.effect)} requires newer banner firmware. Unavailable here: ${hiddenEffects.join(", ")}.`
        : `More effects require newer banner firmware: ${hiddenEffects.join(", ")}.`;
    }
  }
  if (multiColorCapabilityNote) {
    const showColorCap = Boolean(device && !supportsFiveColors());
    multiColorCapabilityNote.hidden = !showColorCap;
    if (showColorCap) {
      multiColorCapabilityNote.textContent = "Connected banner firmware supports 2–3 colors (4–5 require newer firmware).";
    }
  }
  syncChoices();

  if (requestedDraft) {
    draftCompatibility = buildDraftCompatibility(requestedDraft, draft);
    if (compatibilityTarget && draftCompatibility && device) waitingForRetry = true;
  } else if (draftCompatibility && (draftCompatibility.effect !== draft.effect || (userInput && sameConfig(applied, draft)))) {
    draftCompatibility = null;
  }

  if (!device && online && !waitingForRetry && valid) applied = draft;
  const dirty = !sameConfig(applied, draft);
  if (!dirty && !draftCompatibility && !newerEffectActive() && (!writeError || userInput)) {
    waitingForRetry = false;
    draftDecisionReason = "";
    explicitDraftSubmission = false;
  }
  if (dirty || !online || waitingForRetry) {
    pendingSaveAnnouncement = false;
    if (deferredStatusAnnouncement?.key === "saved") deferredStatusAnnouncement = null;
  }
  if (connectionAnnouncer && typeof document.documentElement !== "undefined") {
    if (device && online && !dirty && !applying && !waitingForRetry && deviceState?.save === "saved") {
      if (pendingSaveAnnouncement && saveAnnounceTimer === null) {
        saveAnnounceTimer = setTimeout(() => {
          saveAnnounceTimer = null;
          pendingSaveAnnouncement = false;
          const text = "Changes saved to banner";
          if (!announceConnection(text)) deferredStatusAnnouncement = { key: "saved", message: text };
        }, 1200);
      }
    } else if (saveAnnounceTimer !== null) {
      clearTimeout(saveAnnounceTimer);
      saveAnnounceTimer = null;
    }
  }
  const compatibilityNotice = document.querySelector("#newer-effect");
  if (compatibilityNotice && compatibilityNotice.hidden === newerEffectActive()) {
    const activating = newerEffectActive();
    compatibilityNotice.hidden = !activating;
    const sections = [...document.querySelectorAll(".preview, #quick-display-bar, .library, .tuning")];
    const lostFocus = activating && typeof document.activeElement !== "undefined" &&
      sections.some(section => section.contains?.(document.activeElement));
    for (const section of sections) {
      section.inert = activating;
    }
    if (lostFocus) (compatibilityNotice.querySelector("[data-latest-app]") ?? compatibilityNotice).focus?.({ preventScroll: true });
    document.dispatchEvent(new Event("effect-compatibility"));
  }
  const canSend = !newerEffectActive() && device && online && valid && supportsDraft(draft) &&
    dirty && !waitingForRetry && !applying && !reading && !connectButton.disabled;
  if (!canSend && sending !== null) {
    clearTimeout(sending);
    sending = null;
  }
  if (canSend && sending === null) {
    sending = setTimeout(() => {
      sending = null;
      return applyDeviceDraft();
    }, 150);
  }
  updateStatus(valid, dirty);
  connection.textContent = online ? "Simulate disconnect" : "Simulate reconnect";
  pause.textContent = paused ? "Play preview" : "Pause preview";
  const display = previewState();
  if (display.effect !== previous.effect) animation = startAnimation(display);
  else if (display.effect === "rainbow-wave" &&
      (display.settings.waveAnchor === "display") !== (previous.settings.waveAnchor === "display")) {
    // Keep the visible color field continuous when switching its coordinate system.
    const sign = display.settings.waveAnchor === "display" ? -1 : 1;
    const phase = animation.rainbowPhase + sign * Math.floor(animation.textX) / display.settings.waveWidth;
    animation.rainbowPhase = phase - Math.floor(phase);
  } else if (display.effect === "north-pole-express" && display.motion.speed > 0) {
    animation.textX += expressLayout(previous).firstWordOffset - expressLayout(display).firstWordOffset;
  }
  // At zero speed the user controls placement. Resuming starts at that position.
  if (display.effect === "typewriter") {
    syncTypewriter(display);
    if (!canFollowTyping() || display.settings.typingShift !== "smooth" || textWidth(display.message) <= width) {
      animation.textX = typingTargetX(display);
    }
    animation.passWait = null;
  } else if (display.motion.speed === 0) {
    const paged = display.motion.longText === "pages" && textPagingFeature(display.effect) && textWidth(display.message) > width;
    const wasPaged = animation.pages.length > 0;
    animation.pages = paged ? splitTextPages(display.message) : [];
    if (!wasPaged || !paged || display.message !== previous.message) {
      animation.pageIndex = 0;
      animation.pagePhase = 0;
      if (paged && usesRevealStages(display.effect)) {
        const phase = paused ? "hold" : "enter";
        animation.transitionPhase = phase;
        animation.radarPhase = phase;
        animation.rainPhase = phase;
        animation.transitionProgress = 0;
        animation.transitionHoldAge = 0;
        animation.radarProgress = 0;
        animation.rainProgress = 0;
      }
    }
    animation.textX = alignedTextX(display, animation.pages[animation.pageIndex]);
    animation.passWait = null;
  } else if (animation.passWait !== null &&
      (display.motion.repeat !== "pause" || previous.motion.direction !== display.motion.direction)) {
    animation.passWait = null;
    if (display.motion.direction === "left") animation.textX = width;
    else if (display.motion.direction === "right") animation.textX = -displayTextWidth(display);
    if (display.effect === "cipher" && display.motion.direction !== "bounce") animation.cipherAges.fill(-1);
  }
  if (display.motion.speed > 0) animation.pages = [];
  if (display.effect === "cipher" &&
      ((previous.motion.speed === 0) !== (display.motion.speed === 0) || animation.cipherUsingGate !== usesCipherGate(display))) {
    animation.cipherUsingGate = usesCipherGate(display);
    animation.cipherProgress = 0;
    animation.cipherHold = 0;
    animation.cipherAges.fill(-1);
  }
  if (bannerDevice.isTransition(display.effect) && animation.transitionPhase === "exit" && !display.settings.animatedExit) {
    animation.transitionPhase = "gap";
    animation.transitionProgress = 0;
  }
  if (display.effect === "radar" && animation.radarPhase === "exit" && !display.settings.animatedExit) {
    animation.radarPhase = "gap";
    animation.radarProgress = 0;
  }
  if (display.effect === "liquid-fill" && animation.liquidStage === "full-hold" && display.settings.fillEnd === "hold") {
    animation.liquidProgress = 0;
  }
  if (turnPauseSeconds(display) === 0) {
    animation.turnHolding = false;
    animation.turnElapsed = 0;
  }
  canvas.setAttribute("aria-label", `64 by 8 preview, ${display.enabled ? display.message : "display off"}`);
  if (!hasCombinedPreview || previewMode === "preview") paint();
}

;
"use strict";

function isVisibleControl(el) {
  if (!el || el.disabled) return false;
  if ("isConnected" in el && !el.isConnected) return false;
  if (el.hidden || el.closest?.("[hidden]")) return false;
  if (el.tagName === "P" && !(el.tabIndex >= 0)) return false;
  return true;
}

function rememberMessageSelection() {
  if (!message) return;
  try {
    const start = typeof message.selectionStart === "number" ? message.selectionStart : message.value.length;
    const end = typeof message.selectionEnd === "number" ? message.selectionEnd : start;
    savedMessageSelection = {
      start,
      end,
      direction: message.selectionDirection ?? "none",
      value: message.value,
    };
  } catch {}
}

function syncPreviewMode() {
  if (!hasCombinedPreview) return;
  const showingPreview = previewMode === "preview";
  if (previewEl?.dataset) previewEl.dataset.previewMode = previewMode;
  previewEditPanel.hidden = previewEditPanel.inert = showingPreview;
  previewCanvasPanel.hidden = previewCanvasPanel.inert = !showingPreview;
  if (pause) pause.hidden = pause.inert = !showingPreview;
  if (previewDimensions) previewDimensions.hidden = !showingPreview;
}

function finishMessageEdit({ focusMatrix = false } = {}) {
  if (!hasCombinedPreview || previewMode !== "edit" || !validMessage(draft.message)) return;
  rememberMessageSelection();
  previewMode = "preview";
  syncPreviewMode();
  paint();
  updateStickyPreviewClearance();
  if (focusMatrix) previewCanvasPanel.focus({ preventScroll: true });
}

function focusPreviewControl() {
  const target = isVisibleControl(pause) ? pause
    : isVisibleControl(message) ? message
    : null;
  target?.focus?.({ preventScroll: true });
}

function focusStageFallback() {
  const target = [mainConnectionStatus, addBannerOpen, settingsButton].find(isVisibleControl);
  target?.focus?.({ preventScroll: true });
}

function focusAfterSettingsClose(preferAddBanner = false) {
  const opener = settingsOpener;
  settingsOpener = null;
  const target = preferAddBanner && isVisibleControl(addBannerOpen) ? addBannerOpen
    : isVisibleControl(opener) ? opener
    : [mainConnectionStatus, addBannerOpen, settingsButton].find(isVisibleControl);
  target?.focus?.({ preventScroll: true });
}

function updateStickyPreviewClearance() {
  const rootStyle = document.documentElement?.style;
  if (!rootStyle) return;
  if (!previewEl || typeof getComputedStyle !== "function") {
    rootStyle.setProperty("--sticky-preview-clearance", "1rem");
    return;
  }
  const isSticky = getComputedStyle(previewEl).position === "sticky";
  const height = previewEl.getBoundingClientRect?.().height ?? 0;
  rootStyle.setProperty("--sticky-preview-clearance", isSticky && height > 0 ? `${Math.ceil(height + 24)}px` : "1rem");
}

function announceConnection(text) {
  if (!connectionAnnouncer || !text) return false;
  if (settingsDialog?.open || offlineDialog?.open || document.querySelector("#effect-finder")?.open || document.querySelector("#saved-looks-dialog")?.open) return false;
  const output = text === lastConnectionAnnouncement ? `${text}\u00a0` : text;
  connectionAnnouncer.textContent = output;
  lastConnectionAnnouncement = output;
  return true;
}

function flushDeferredStatusAnnouncement() {
  if (!deferredStatusAnnouncement) return;
  const { key, message: text } = deferredStatusAnnouncement;
  if (announceConnection(text)) {
    lastStatusAnnounceKey = key;
    deferredStatusAnnouncement = null;
  }
}

function setConnectPath(path) {
  const home = path !== "setup";
  if (home) stopSetupCheck();
  if (connectHomeStep) connectHomeStep.hidden = !home;
  if (connectSetupStep) connectSetupStep.hidden = home;
  if (settingsDialog?.open) {
    const nextAction = home && !firstLocalEditor?.hidden ? firstLocalEditor
      : home ? cardSuffix : document.querySelector("#setup-check");
    nextAction?.focus?.();
  }
}

function applySettingsView(view) {
  settingsDialog.dataset.view = view;
  if (settingsTitle) {
    settingsTitle.textContent = view === "add" ? "Add banner" : view === "banner" ? "Banner settings" : "App settings";
  }
  if (view !== "app") {
    if (bannerNameInput) bannerNameInput.value = currentBannerName();
    if (bannerNameStatus) bannerNameStatus.textContent = "";
    if (bannerReady) bannerReady.hidden = !device || !online || Boolean(currentBannerName());
  }
}

function openSettings(view = "app") {
  if (!settingsDialog || settingsDialog.open) return;
  if (!settingsOpener && typeof document.activeElement !== "undefined" &&
      document.activeElement && document.activeElement !== document.body &&
      !settingsDialog.contains?.(document.activeElement)) {
    settingsOpener = document.activeElement;
  }
  applySettingsView(view);
  settingsDialog.showModal?.();
}

function showGuidedConnect() {
  const switchedOpenDialog = Boolean(settingsDialog?.open);
  const view = localOrigin || device || rememberedDevice || pendingHandoff ? "banner" : "add";
  if (switchedOpenDialog) applySettingsView(view);
  if (needsPairing) setConnectPath("home");
  if (!switchedOpenDialog) openSettings(view);
  if (view === "add" && !needsPairing) {
    startSetupGuide();
    if (!switchedOpenDialog) settingsClose.focus();
  }
  if (pendingHandoff) finishingSetup = true;
  if (permissionState === "denied" && permissionHelp && !permissionHelp.hidden) {
    permissionHelp.scrollIntoView?.({ block: "nearest" });
    if (reconnect && !reconnect.hidden) reconnect.focus?.({ preventScroll: true });
    else if (switchedOpenDialog) connectionTitle?.focus?.({ preventScroll: true });
  } else {
    connectionBar?.scrollIntoView?.({ block: "nearest" });
    if (reconnect && !reconnect.hidden) reconnect.focus?.({ preventScroll: true });
    else if (view === "banner" || switchedOpenDialog) connectionTitle?.focus?.({ preventScroll: true });
  }
}

function openGuidedConnect() {
  showGuidedConnect();
}

function isStandaloneMode() {
  return Boolean(
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    globalThis.navigator?.standalone
  );
}

async function promptInstall() {
  if (!deferredInstallPrompt) return;
  const hadStageFocus = typeof document.activeElement !== "undefined" && document.activeElement === installApp;
  const hadSettingsFocus = typeof document.activeElement !== "undefined" && document.activeElement === settingsInstallApp;
  const prompt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
  if (hadStageFocus && installApp?.hidden) focusStageFallback();
  else if (hadSettingsFocus && settingsInstallApp?.hidden && settingsDialog?.open) {
    (!reconnect?.hidden && !reconnect?.disabled ? reconnect : connectionTitle)?.focus?.({ preventScroll: true });
  }
  try {
    await prompt.prompt();
    const outcome = await prompt.userChoice;
    if (outcome?.outcome === "accepted") announceConnection("Banner Studio installed");
  } catch {}
}

;
"use strict";

// Only remember the step and its expiry. Wi-Fi credentials and setup tokens
// never leave the hotspot page. Pairing uses the existing one-time handoff.
function setupProgress() {
  const [step, deadline] = (preference("setup-progress") || "").split("/");
  return ["join", "portal"].includes(step) && Number(deadline) > Date.now() ? step : "";
}

function markSetup(step) {
  savePreference("setup-progress", step ? step + "/" + (Date.now() + 15 * 60 * 1000) : null);
}

let guidingSetup = false;
let finishingSetup = false;
let setupProbe = null;
let detectedHotspot = "";
let setupAway = false;

function updateSetupGuide(canAdd, disconnected) {
  const invite = document.querySelector("#setup-invite");
  if (!invite || location.protocol !== "https:") return;
  const progress = setupProgress();
  invite.hidden = !canAdd || (!progress && preference("setup-dismissed") === "1");
  const action = document.querySelector("#setup-start-guide");
  const label = progress ? "Resume setup" : "Set up banner";
  if (action.textContent !== label) action.textContent = label;
  document.querySelector("#setup-recover").hidden = !disconnected || !rememberedDevice ||
    Boolean(pendingHandoff) || guidingSetup;
  const complete = Boolean(device && online && !needsPairing);
  if (complete && (progress || guidingSetup)) {
    markSetup("");
    if (guidingSetup && settingsDialog.open) {
      finishingSetup = true;
      applySettingsView("banner");
    }
    stopSetupCheck();
    guidingSetup = false;
  }
  const inGuide = (guidingSetup || canAdd) && !pendingHandoff && !needsPairing;
  const wrappingUp = finishingSetup && !needsPairing && Boolean(pendingHandoff || complete);
  settingsDialog.toggleAttribute("data-guiding", inGuide);
  settingsDialog.toggleAttribute("data-finishing", wrappingUp);
  settingsDialog.toggleAttribute("data-ready", wrappingUp && complete);
  document.querySelector("#setup-finish-step").hidden = !wrappingUp;
  document.querySelector("#setup-done").hidden = !wrappingUp || !complete;
  if (wrappingUp && complete) bannerReady.hidden = false;
  if (finishingSetup && settingsDialog.open && settingsDialog.dataset.view === "banner") {
    const title = !wrappingUp ? "Banner settings" : complete ? "You’re all set" : "Finish setup";
    if (settingsTitle.textContent !== title) settingsTitle.textContent = title;
  }
}

function stopSetupCheck() {
  setupProbe?.abort();
  setupProbe = null;
  detectedHotspot = "";
  setupAway = false;
}

function setupCheckResult(text, error = false) {
  const status = document.querySelector("#setup-check-status");
  const button = document.querySelector("#setup-check");
  const next = document.querySelector("#first-setup-link");
  const focused = document.activeElement === button || document.activeElement === next;
  status.textContent = text;
  status.hidden = !text;
  status.toggleAttribute("data-error", error);
  button.hidden = Boolean(detectedHotspot);
  button.setAttribute("aria-disabled", String(Boolean(setupProbe)));
  button.textContent = setupProbe ? "Checking…" : error ? "Check again" : "I’ve joined · Check connection";
  next.hidden = !detectedHotspot;
  connectHotspotName.textContent = detectedHotspot || bannerHotspotName();
  if (focused) (next.hidden ? button : next).focus();
}

function startSetupGuide() {
  stopSetupCheck();
  guidingSetup = true;
  finishingSetup = false;
  const resume = setupProgress() === "portal";
  if (!resume && !setupProgress()) markSetup("join");
  document.querySelector("#missing-hotspot-help").open = false;
  for (const id of ["first-setup-link", "setup-manual"]) {
    const palette = document.documentElement.dataset.palette;
    document.getElementById(id).hash = palette && palette !== "midnight" ? palette : "";
  }
  setupCheckResult(resume
    ? "If the banner joined home Wi-Fi, finish in the setup tab. Otherwise check the connection again." : "");
  updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
  setConnectPath("setup");
}

async function checkSetupNetwork(automatic = false) {
  if (!guidingSetup || !settingsDialog.open || connectSetupStep.hidden || setupProbe || document.hidden) return;
  const controller = new AbortController();
  setupProbe = controller;
  detectedHotspot = "";
  setupCheckResult("Looking for the banner on this network…");
  const timeout = setTimeout(() => controller.abort(), automatic ? 3500 : 12000);
  let error = "";
  try {
    const permission = await bannerDevice.localNetworkPermission();
    if (setupProbe !== controller) return;
    if (permission === "denied") {
      error = "Local access is blocked. Allow it in browser settings or use manual setup below.";
    } else if (automatic && permission !== "granted") {
      error = "Back from Wi-Fi settings? Check the connection and allow local access if asked.";
    } else {
      const response = await fetch(setupOrigin + "/api/setup/presence", {
        credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
        signal: controller.signal, targetAddressSpace: "local",
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (setupProbe !== controller || controller.signal.aborted) return;
      if (typeof data?.hotspot !== "string" || !/^Banner-Setup-[0-9A-F]{4}$/.test(data.hotspot)) throw new Error();
      const expected = bannerHotspotName();
      if (expected !== defaultHotspotName && expected !== data.hotspot) {
        error = "Found a different banner. Join " + expected + " and try again.";
      } else {
        detectedHotspot = data.hotspot;
      }
    }
  } catch {
    error = "Can’t reach the banner. Stay on its Wi-Fi, then try again. If local access is blocked, open setup manually below.";
  } finally {
    clearTimeout(timeout);
    if (setupProbe === controller) {
      setupProbe = null;
      setupCheckResult(error || (detectedHotspot ? "✓ Banner found. The next step opens in a new tab." : "Check the connection again."), Boolean(error));
      if (error && !automatic) document.querySelector("#missing-hotspot-help").open = true;
      if (detectedHotspot) document.querySelector("#missing-hotspot-help").open = false;
    }
  }
}

function bindSetupGuide() {
  if (location.protocol !== "https:" || !document.querySelector("#setup-invite")) return;
  finishingSetup = Boolean(pendingHandoff);
  document.querySelector("#setup-start-guide").addEventListener("click", openGuidedConnect);
  document.querySelector("#setup-dismiss").addEventListener("click", () => {
    markSetup("");
    savePreference("setup-dismissed", "1");
    document.querySelector("#setup-invite").hidden = true;
    addBannerOpen.focus();
  });
  document.querySelector("#setup-recover").addEventListener("click", () => {
    startSetupGuide();
    document.querySelector("#setup-check").focus();
  });
  document.querySelector("#setup-check").addEventListener("click", () => checkSetupNetwork());
  document.querySelector("#setup-done").addEventListener("click", () => {
    settingsDialog.close();
    settingsOpener = previewCanvasPanel.hidden ? message : previewCanvasPanel;
    settingsOpener.focus();
  });
  for (const id of ["first-setup-link", "setup-manual"]) {
    document.getElementById(id).addEventListener("click", () => markSetup("portal"));
  }
  settingsDialog.addEventListener("close", () => {
    if (settingsDialog.open) return;
    if (guidingSetup) markSetup("");
    stopSetupCheck();
    guidingSetup = false;
    finishingSetup = false;
    updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
  });
  document.addEventListener("visibilitychange", () => {
    if (!guidingSetup || connectSetupStep.hidden) return;
    if (document.hidden) {
      stopSetupCheck();
      setupAway = true;
    } else if (setupAway) {
      setupAway = false;
      if (setupProgress() === "portal") {
        setupCheckResult("Finish in the setup tab. If you closed it, recheck the banner’s Wi-Fi or choose “Banner already on home Wi-Fi?”");
      } else checkSetupNetwork(true);
    }
  });
  if (setupProgress() && !pendingHandoff && !needsPairing) {
    openSettings(rememberedDevice ? "banner" : "add");
    startSetupGuide();
    if (setupProgress() === "join") checkSetupNetwork(true);
  }
}

;
"use strict";

function createEffectLibrary(editor, previewEl) {
  const effectPicker = document.querySelector("#effect-picker");
  const effectLibraryPages = [...document.querySelectorAll("[data-effect-page]")];
  const effectPagePrevious = document.querySelector("#effect-page-previous");
  const effectPageNext = document.querySelector("#effect-page-next");
  const effectPageLabel = document.querySelector("#effect-page-label");
  const effectPageStatus = document.querySelector("#effect-page-status");
  const seasonalToggle = document.querySelector("#seasonal-toggle");

  let effectLibraryPage = -1;
  let showAllSeasonal = false;
  const upcomingSeason = (() => {
    const month = new Date().getMonth();
    return month >= 10 || month <= 0 ? "winter" : "halloween";
  })();
  const seasonLabel = upcomingSeason === "winter" ? "Winter" : "Halloween";

  function applySeasonalFilter() {
    const seasonalPage = effectLibraryPages.find(page => page.dataset.effectPage === "Seasonal");
    if (!seasonalPage) return false;
    let changed = false;
    let totalCount = 0;
    let seasonCount = 0;
    for (const label of seasonalPage.querySelectorAll("label")) {
      const input = label.querySelector('input[name="effect"]');
      if (!input) continue;
      const retired = label.dataset.retiredEffect !== undefined;
      const inSeason = label.dataset.season === upcomingSeason;
      if (!input.disabled && !retired) {
        totalCount++;
        if (inSeason) seasonCount++;
      }
      const hidden = (input.disabled || retired || (!showAllSeasonal && !inSeason)) && !input.checked;
      if (label.hidden !== hidden) {
        label.hidden = hidden;
        changed = true;
      }
    }
    if (seasonalToggle) {
      const onSeasonal = effectLibraryPages[effectLibraryPage] === seasonalPage;
      seasonalToggle.hidden = !onSeasonal || totalCount <= seasonCount;
      seasonalToggle.setAttribute("aria-pressed", String(showAllSeasonal));
      seasonalToggle.textContent = showAllSeasonal
        ? `Show ${seasonLabel} only (${seasonCount})`
        : `Show all seasonal (${totalCount})`;
    }
    return changed;
  }

  function searchableEffectLabels(page) {
    return [...(page?.querySelectorAll?.("label") ?? [])].filter(label => {
      const input = label.querySelector?.('input[name="effect"]');
      return input && !input.disabled && (label.dataset.retiredEffect === undefined || input.checked);
    });
  }

  function visibleEffectLabels(page) {
    return [...(page?.querySelectorAll?.("label") ?? [])].filter(label => {
      const input = label.querySelector?.('input[name="effect"]');
      return !label.hidden && input && !input.disabled;
    });
  }

  function updateEffectLibraryOverflow() {
    const page = effectLibraryPages[effectLibraryPage];
    if (!effectPicker || !page?.clientWidth) return;
    const remaining = page.scrollWidth - page.clientWidth - page.scrollLeft;
    effectPicker.toggleAttribute("data-more-effects", remaining > 1);
  }

  function revealEffectCard(page, label) {
    if (!page?.clientWidth || page.scrollWidth <= page.clientWidth || !label?.getClientRects?.().length) return;
    const viewport = page.getBoundingClientRect();
    const card = label.getBoundingClientRect();
    const style = getComputedStyle(page);
    const left = viewport.left + parseFloat(style.scrollPaddingLeft);
    const right = viewport.left + page.clientWidth - parseFloat(style.scrollPaddingRight);
    if (card.left < left) page.scrollLeft -= left - card.left;
    else if (card.right > right) {
      // Chromium can round the programmatic end one pixel past the touch
      // scroll limit. The next vertical swipe then only corrects that pixel.
      // Keep one pixel of trailing padding, within the fade tolerance above.
      const end = Math.max(0, page.scrollWidth - page.clientWidth - 1);
      page.scrollLeft = Math.min(end, page.scrollLeft + card.right - right);
    }
    updateEffectLibraryOverflow();
  }

  const lastEffectFocus = new WeakMap();

  function selectEffectChoice(input) {
    for (const other of editor.querySelectorAll?.('input[name="effect"]:checked') ?? []) {
      if (other !== input) other.checked = false;
    }
    input.checked = true;
  }

  function syncEffectLibraryTabStops() {
    for (const page of effectLibraryPages) {
      const choices = visibleEffectLabels(page).map(label => label.querySelector("input"));
      const remembered = lastEffectFocus.get(page);
      const stop = choices.find(input => input.checked) ?? (choices.includes(remembered) ? remembered : choices[0]);
      for (const input of page.querySelectorAll('input[name="effect"]')) {
        input.tabIndex = !page.hidden && input === stop ? 0 : -1;
      }
    }
  }

  function revealKeyboardChoice() {
    const input = document.activeElement;
    if (!input?.matches?.('input[name="effect"]:focus-visible')) return;
    const label = input.parentElement;
    const page = label.closest("[data-effect-page]");
    revealEffectCard(page, label);
    const bounds = label.getBoundingClientRect();
    const top = previewEl && getComputedStyle(previewEl).position === "sticky" &&
      previewEl.getBoundingClientRect().left < bounds.right ? previewEl.getBoundingClientRect().bottom : 0;
    if (bounds.bottom > innerHeight - 6) window.scrollBy(0, bounds.bottom - innerHeight + 6);
    else if (bounds.top < top + 6) window.scrollBy(0, bounds.top - top - 6);
  }

  function bindEffectLibraryKeyboard() {
    for (const [index, page] of effectLibraryPages.entries()) {
      // Separate native groups preserve per-page keyboard focus. Generate
      // owners outside the editor so any number of categories can be used.
      const group = document.createElement("form");
      group.id = "effect-group-" + index;
      group.hidden = true;
      document.body.append(group);
      page.addEventListener?.("scroll", updateEffectLibraryOverflow, { passive: true });
      for (const label of page.querySelectorAll?.("label") ?? []) {
        const input = label.querySelector('input[name="effect"]');
        input.setAttribute("form", group.id);
        input.addEventListener("input", () => { if (input.checked) selectEffectChoice(input); });
        input.addEventListener("focus", () => {
          lastEffectFocus.set(page, input);
          syncEffectLibraryTabStops();
          revealKeyboardChoice();
        });
        input.addEventListener("keydown", event => {
          if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
              page.hidden || input.disabled || label.hidden) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            if (!input.checked) input.click();
            return;
          }
          if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
          event.preventDefault();
          const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
          const axis = horizontal ? "offsetTop" : "offsetLeft";
          const neighbors = visibleEffectLabels(page).filter(candidate => candidate[axis] === label[axis]);
          const index = neighbors.indexOf(label);
          if (index === -1 || neighbors.length < 2) return;
          const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
          const target = neighbors[(index + neighbors.length + step) % neighbors.length];
          if (!target || target === label) return;
          const next = target.querySelector("input");
          if (visibleEffectLabels(page).some(item => item.querySelector("input").checked)) next.click();
          next.focus({ preventScroll: true });
        });
      }
    }
    if (effectLibraryPages.length && typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(updateEffectLibraryOverflow);
      for (const page of effectLibraryPages) observer.observe(page);
    }
  }

  function showEffectLibraryPage(index) {
    const page = effectLibraryPages[index];
    if (!page) return;
    if (index !== effectLibraryPage) {
      const restoreFocus = effectLibraryPages[effectLibraryPage]?.contains?.(document.activeElement);
      effectLibraryPage = index;
      effectLibraryPages.forEach(item => { item.hidden = item !== page; });
      if (effectPageLabel) effectPageLabel.textContent = page.dataset.effectPage;
      if (effectPageStatus) {
        effectPageStatus.textContent = `Page ${index + 1} of ${effectLibraryPages.length} — ${page.dataset.effectPage}`;
      }
      if (restoreFocus) {
        effectPageNext?.focus?.({ preventScroll: true });
      }
    }
    applySeasonalFilter();
    syncEffectLibraryTabStops();
    updateEffectLibraryOverflow();
  }

  function stepEffectLibrary(offset) {
    const count = effectLibraryPages.length;
    if (count > 1) showEffectLibraryPage((effectLibraryPage + offset + count) % count);
  }

  function select(input, reveal) {
    selectEffectChoice(input);
    if (reveal) {
      const page = input.closest?.("[data-effect-page]");
      showEffectLibraryPage(effectLibraryPages.indexOf(page));
      revealEffectCard(page, input.parentElement);
    }
  }

  function refresh(visibilityChanged) {
    const seasonalChanged = applySeasonalFilter();
    syncEffectLibraryTabStops();
    if (visibilityChanged || seasonalChanged) {
      updateEffectLibraryOverflow();
      if (finder?.open) queryRefresh?.();
    }
  }

  // Use the real cards so selection, live capability checks and keyboard
  // behavior stay identical to selecting a card on the category page.
  const finder = document.querySelector("#effect-finder");
  let queryRefresh;
  if (finder?.showModal) {
    const query = finder.querySelector("#finder-query");
    const results = finder.querySelector("#finder-results");
    const count = finder.querySelector("#finder-count");
    function search() {
      const terms = query.value.toLowerCase().trim().split(/\s+/);
      results.replaceChildren();
      let matches = 0;
      for (const [index, page] of effectLibraryPages.entries()) {
        const category = page.dataset.effectPage;
        let heading = null;
        for (const label of searchableEffectLabels(page)) {
          const radio = label.querySelector("input");
          const name = label.querySelector("strong").textContent;
          const description = label.querySelector("small")?.textContent ?? "";
          const keywords = [category, name, description, radio.value.replaceAll("-", " ")].join(" ").toLowerCase();
          if (!terms.every(term => keywords.includes(term))) continue;
          if (!heading) {
            heading = document.createElement("h3");
            heading.textContent = category;
            results.append(heading);
          }
          const button = document.createElement("button");
          button.type = "button";
          button.className = "ghost";
          button.textContent = name;
          if (radio.checked) button.setAttribute("aria-current", "true");
          button.addEventListener("click", () => {
            if (radio.disabled || (label.dataset.retiredEffect !== undefined && !radio.checked)) return search();
            finder.close();
            if (page.dataset.effectPage === "Seasonal" && label.dataset.season !== upcomingSeason) {
              showAllSeasonal = true;
            }
            showEffectLibraryPage(index);
            if (!radio.checked) radio.click();
            radio.focus({ preventScroll: true });
            revealEffectCard(page, label);
          });
          results.append(button);
          matches++;
        }
      }
      count.textContent = matches ? matches + (matches === 1 ? " effect" : " effects") : "No matches. Try another name.";
      results.scrollTop = 0;
    }
    queryRefresh = () => { search(); query.focus(); };
    effectPageLabel.addEventListener("click", () => {
      query.value = "";
      search();
      finder.showModal();
    });
    finder.querySelector("#finder-close").addEventListener("click", () => finder.close());
    finder.addEventListener("close", flushDeferredStatusAnnouncement);
    query.addEventListener("input", search);
    query.addEventListener("keydown", event => {
      if (event.key === "ArrowDown" && !event.isComposing) {
        event.preventDefault();
        results.querySelector("button")?.focus();
      }
    });
    document.addEventListener("effect-compatibility", () => {
      if (finder.open && newerEffectActive()) finder.close();
    });
  }

  bindEffectLibraryKeyboard();
  seasonalToggle?.addEventListener("click", () => {
    showAllSeasonal = !showAllSeasonal;
    applySeasonalFilter();
    syncEffectLibraryTabStops();
    updateEffectLibraryOverflow();
    finder?.close();
    effectPageLabel?.focus({ preventScroll: true });
  });
  effectPagePrevious?.addEventListener("click", () => stepEffectLibrary(-1));
  effectPageNext?.addEventListener("click", () => stepEffectLibrary(1));
  showEffectLibraryPage(0);
  return { select, refresh, show: showEffectLibraryPage, revealKeyboardChoice };
}

;
"use strict";

function bindSavedLooks() {
  const open = document.querySelector("#saved-looks-open");
  const dialog = document.querySelector("#saved-looks-dialog");
  if (!open || !dialog?.querySelector) return;
  const find = id => dialog.querySelector("#saved-looks-" + id);
  const close = find("close");
  const sourceLabel = find("source");
  const locationButton = find("location");
  const locationHint = find("location-hint");
  const status = find("status");
  const refresh = find("refresh");
  const list = find("list");
  const add = find("add");
  const limitNote = find("limit-note");
  const defaultLimitNote = limitNote?.textContent;
  const form = find("form");
  const formTitle = find("form-title");
  const nameField = find("name-field");
  const nameInput = find("name");
  const confirm = find("confirm");
  const cancel = find("cancel");
  const feedback = find("form-status");
  const options = find("options");
  const includeMessage = find("message");
  const undo = find("undo");
  const limit = 10;
  const initialSlots = 3;
  let view = null;

  const bannerSource = () => deviceState?.features?.includes("saved-looks") ? device : null;
  const enhanced = state => !state.banner || deviceState?.features?.includes("look-tools");
  const isCurrent = state => view === state && dialog.open;
  const storageKey = slot => `banner-studio.look.v1.${slot}`;

  function setLookNotice(element, text, isError = false) {
    if (!element) return;
    element.textContent = text;
    element.classList?.toggle("error", Boolean(isError && text));
  }

  function clearNameValidity() {
    nameInput?.removeAttribute?.("aria-invalid");
  }

  function updateLocationControls(state) {
    if (locationButton) {
      locationButton.hidden = !state.source;
      locationButton.textContent = state.banner ? "Switch to device presets" : "Switch to banner presets";
    }
    if (locationHint) {
      locationHint.textContent = state.source
        ? (state.banner
          ? "These presets are available to everyone connected to this banner."
          : "To copy a preset to the banner, apply it here, switch to banner presets, then save it.")
        : device
          ? "Stored on this device only. Update the banner firmware to save presets on the banner."
          : "Stored on this device only. Connect a compatible banner to save presets on the banner.";
    }
  }

  function closeLooks() {
    dialog.close();
    open.focus?.({ preventScroll: true });
  }
  dialog.addEventListener?.("close", flushDeferredStatusAnnouncement);

  function browserLook(slot) {
    const raw = localStorage.getItem(storageKey(slot));
    if (raw === null) return null;
    try {
      const record = JSON.parse(raw);
      const look = bannerDevice.checkBrowserLook(record);
      look.favorite = record.favorite === true;
      if (typeof record.message === "string" && record.message.length <= 64 && validMessage(record.message)) {
        look.message = record.message;
      }
      if (look.slot === slot) return look;
    } catch {
      // Preserve unreadable records so they cannot be mistaken for empty slots.
    }
    return { slot, unavailable: true };
  }

  function browserLooks() {
    const looks = [];
    for (let slot = 1; slot <= limit; slot++) {
      const look = browserLook(slot);
      if (look) looks.push(look);
    }
    return looks;
  }

  document.addEventListener?.("effect-compatibility", () => {
    if (!dialog.open || !view || view.busy) return;
    if (newerEffectActive()) {
      const focusInsideForm = typeof document.activeElement !== "undefined" && form.contains?.(document.activeElement);
      view.edit = null;
      form.hidden = true;
      clearNameValidity();
      setLookNotice(feedback, "", false);
      if (focusInsideForm) (document.querySelector("#newer-looks [data-latest-app]") ?? close).focus?.({ preventScroll: true });
    }
    renderLooks(view);
  });

  function renderLooks(state) {
    const notice = document.querySelector("#newer-looks");
    if (notice) notice.hidden = !newerEffectActive() && !state.looks.some(entry => entry.newerEffect);
    list.replaceChildren();
    const count = Math.max(initialSlots, ...state.looks.map(look => look.slot));
    const slots = Array.from({ length: count }, (_, index) => index + 1);
    const pinned = new Set(state.looks.filter(entry => entry.favorite).map(entry => entry.slot));
    slots.sort((a, b) => Number(pinned.has(b)) - Number(pinned.has(a)));
    if (undo) undo.hidden = !state.undo || newerEffectActive() || state.needsRefresh;
    for (const slot of slots) {
      const look = state.looks.find(entry => entry.slot === slot);
      const item = document.createElement("li");
      const summary = document.createElement("div");
      const nameRow = document.createElement("div");
      nameRow.className = "preset-name-row";
      const label = document.createElement("strong");
      const detail = document.createElement("small");
      label.textContent = look?.name ?? `Slot ${slot}`;
      detail.textContent = "Empty";
      if (look?.newerEffect) detail.textContent = "Requires newer app";
      else if (look?.unavailable) detail.textContent = "Unavailable";
      else if (look) detail.textContent = effectTitle(look.appearance.effect);
      if (look?.message !== undefined) detail.textContent += " · Includes message";
      nameRow.append(label);
      if (look && !look.unavailable && !newerEffectActive() && enhanced(state)) {
        const heart = document.createElement("button");
        heart.type = "button";
        heart.className = "ghost preset-heart";
        heart.textContent = look.favorite ? "♥" : "♡";
        heart.dataset.lookSlot = slot;
        heart.dataset.lookAction = "favorite";
        heart.setAttribute("aria-label", `Favorite ${look.name}`);
        heart.setAttribute("aria-pressed", String(Boolean(look.favorite)));
        heart.disabled = state.needsRefresh ?? false;
        heart.addEventListener("click", () => editMetadata(state, look, "favorite"));
        nameRow.append(heart);
      }
      summary.append(nameRow, detail);
      if (look && !look.unavailable) {
        let preview;
        try { preview = lookThumbnail(look); } catch { /* Keep a legacy look usable. */ }
        if (preview) summary.append(preview);
        const colors = [...new Set(Object.values(look.appearance.settings)
          .filter(value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)))];
        if (colors.length) {
          const swatches = document.createElement("span");
          swatches.className = "look-colors";
          swatches.setAttribute("aria-label", "Colors " + colors.join(", "));
          for (const color of colors) {
            const chip = document.createElement("i");
            chip.style.backgroundColor = color;
            swatches.append(chip);
          }
          summary.append(swatches);
        } else if (!preview) {
          const sample = editor.querySelector(`input[name=effect][value="${look.appearance.effect}"]`)
            ?.parentElement?.querySelector?.(".effect-sample");
          if (sample) summary.append(sample.cloneNode(true));
        }
      }
      item.append(summary);
      list.append(item);
      if (look?.unavailable || newerEffectActive()) continue;
      const actions = document.createElement("div");
      actions.className = "saved-looks-actions";
      const button = (text, action, kind = text.toLowerCase()) => {
        const element = document.createElement("button");
        element.type = "button";
        element.className = "ghost";
        element.textContent = text;
        element.dataset.lookSlot = slot;
        element.dataset.lookAction = kind;
        element.disabled = state.needsRefresh ?? false;
        element.setAttribute("aria-label", `${text} ${label.textContent}`);
        element.addEventListener("click", () => { if (!state.busy) action(element); });
        actions.append(element);
      };
      if (look) {
        button("Apply", () => applyLook(look));
        if (enhanced(state)) button("Edit", trigger => showPresetForm(slot, look, trigger, "rename"), "rename");
        button("Delete", trigger => showPresetForm(slot, look, trigger, "delete"));
      } else {
        button("Save", trigger => showPresetForm(slot, null, trigger, "save"));
      }
      item.append(actions);
    }
    add.hidden = newerEffectActive() || count >= limit || state.looks.length < count;
    const unavailable = state.looks.filter(look => look.unavailable).length;
    if (limitNote) {
      limitNote.hidden = state.looks.length < limit;
      limitNote.textContent = unavailable === limit
        ? "All 10 slots contain unavailable presets. Their data is preserved."
        : defaultLimitNote;
    }
    const countLabel = unavailable > 0 ? `used · ${unavailable} unavailable` : "saved";
    sourceLabel.textContent = `${state.banner ? "Banner presets" : "Device presets"} · ${state.looks.length} of ${limit} ${countLabel}`;
    updateLocationControls(state);
  }

  function focusPresetAction(slot, action) {
    (list.querySelector(`[data-look-slot="${slot}"][data-look-action="${action}"]`)
      ?? (isVisibleControl(add) ? add : close))?.focus?.({ preventScroll: true });
  }

  function showPresetForm(slot, look, trigger, action) {
    if (newerEffectActive() || look?.unavailable) return;
    if (!view || view.busy || view.needsRefresh) return;
    const saving = action === "save";
    const removing = action === "delete";
    view.edit = { slot, look, trigger, action };
    if (saving) Object.assign(view.edit, { snapshot: cloneConfig(draft),
      instance: deviceState?.instance, revision: deviceState?.revision });
    if (!view.banner) setLookNotice(status, "", false);
    form.hidden = false;
    if (options) {
      options.hidden = !saving || !enhanced(view);
      includeMessage.checked = false;
    }
    formTitle.textContent = saving ? "Save the current effect and settings"
      : removing ? `Delete ${look.name}?` : `Edit ${look.name}`;
    nameInput.value = look?.name ?? `Preset ${slot}`;
    nameField.hidden = removing;
    confirm.textContent = removing ? "Delete preset" : saving ? "Save preset" : "Save";
    dialog.scrollTop = 0;
    clearNameValidity();
    setLookNotice(feedback, "", false);
    if (removing) cancel.focus();
    else {
      nameInput.focus();
      nameInput.select();
    }
  }

  function hideForm() {
    const trigger = view?.edit?.trigger;
    if (view) view.edit = null;
    form.hidden = true;
    clearNameValidity();
    setLookNotice(feedback, "", false);
    (view?.needsRefresh ? refresh : trigger)?.focus?.({ preventScroll: true });
  }

  function ensureSource(state, requireOnline = true) {
    if (state.source !== bannerSource() || state.epoch !== sessionEpoch) {
      const error = new Error("The connection changed. Close and reopen Saved presets.");
      error.connectionChanged = true;
      throw error;
    }
    if (requireOnline && state.banner && !online) throw new Error("Reconnect to the banner to manage its saved presets.");
  }

  function applyLook(look) {
    if (newerEffectActive() || look.unavailable) return;
    try {
      ensureSource(view, false);
    } catch (error) {
      setLookNotice(status, error.message, true);
      return;
    }
    const next = { ...draft, ...look.appearance, message: look.message ?? draft.message };
    if (!supportsDraft(next)) {
      setLookNotice(status, "This preset uses options that require newer banner firmware.", true);
      return;
    }
    if (!device && initialPreviewConfig) localDraftEdited = !sameConfig(next, initialPreviewConfig);
    setControls(next);
    updateEditor(true, true, next);
    closeLooks();
    announceConnection(`Selected ${look.name}`);
  }

  function requireLookRefresh(state, message) {
    state.needsRefresh = true;
    if (undo) undo.hidden = true;
    state.edit = null;
    form.hidden = true;
    refresh.hidden = false;
    add.hidden = true;
    if (limitNote) limitNote.hidden = true;
    for (const action of list.querySelectorAll("button")) action.disabled = true;
    setLookNotice(status, message, true);
    refresh.focus?.({ preventScroll: true });
  }

  async function loadLooks(browserOnly = false) {
    const source = bannerSource();
    const state = { source, banner: browserOnly ? null : source, epoch: sessionEpoch, looks: [], busy: true, loading: true, edit: null };
    view = state;
    if (undo) undo.hidden = true;
    form.hidden = true;
    clearNameValidity();
    setLookNotice(feedback, "", false);
    confirm.disabled = false;
    cancel.disabled = false;
    refresh.disabled = false;
    refresh.hidden = true;
    add.hidden = true;
    if (limitNote) limitNote.hidden = true;
    list.replaceChildren();
    sourceLabel.textContent = state.banner ? "Banner presets" : "Device presets";
    updateLocationControls(state);
    locationButton.disabled = false;
    locationButton.setAttribute("aria-disabled", "true");
    setLookNotice(status, "Loading presets…", false);
    try {
      ensureSource(state);
      state.looks = state.banner ? await bannerDevice.lookRequest(state.banner, deviceState) : browserLooks();
      if (!isCurrent(state)) return;
      ensureSource(state);
      renderLooks(state);
      const invalidDraft = !validMessage(draft.message);
      const pendingDraft = invalidDraft || !sameConfig(draft, applied) || applying || waitingForRetry;
      if (state.banner && pendingDraft) {
        setLookNotice(status, invalidDraft
          ? "Fix unsupported characters in Message before saving a banner preset."
          : "Wait for the current changes to finish reaching the banner before saving a preset.", false);
      } else {
        setLookNotice(status, "", false);
      }
    } catch (error) {
      if (isCurrent(state)) {
        requireLookRefresh(state, state.banner && online && !error.status
          ? "Couldn’t load the banner’s presets. Check the connection and refresh."
          : error.message);
      }
    } finally {
      state.busy = false;
      state.loading = false;
      if (isCurrent(state)) locationButton.removeAttribute("aria-disabled");
    }
  }

  open.addEventListener("click", () => {
    if (dialog.open) return;
    dialog.showModal();
    loadLooks();
  });
  locationButton.addEventListener("click", () => {
    if (view && !view.busy) loadLooks(Boolean(view.banner));
  });
  refresh.addEventListener("click", () => {
    if (!view || view.busy) return;
    if (view.source !== bannerSource() || view.epoch !== sessionEpoch) {
      refresh.disabled = true;
      setLookNotice(status, "The connection changed. Close and reopen Saved presets.", true);
      return;
    }
    close.focus?.({ preventScroll: true });
    loadLooks(!view.banner);
  });
  close.addEventListener("click", closeLooks);
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    if (view?.busy && !view.loading) return;
    if (!form.hidden) hideForm();
    else closeLooks();
  });
  cancel.addEventListener("click", hideForm);
  nameInput.addEventListener("input", () => {
    clearNameValidity();
    if (feedback.classList?.contains("error")) setLookNotice(feedback, "", false);
  });
  add.addEventListener("click", () => {
    if (!view || add.hidden) return;
    showPresetForm(Math.max(initialSlots, ...view.looks.map(look => look.slot)) + 1, null, add, "save");
  });

  // Browser operations retain the original appearance, even if the editor
  // has changed since this look was saved. Never send these fields to a device.
  function storeBrowser(state, slot, record) {
    const key = storageKey(slot);
    const before = localStorage.getItem(key);
    const after = record ? JSON.stringify(record) : null;
    if (after === null) localStorage.removeItem(key);
    else localStorage.setItem(key, after);
    state.undo = { key, before, after };
    state.looks = browserLooks();
  }

  function tokenExcept(old) {
    let value;
    do { value = crypto.getRandomValues(new Uint32Array(1))[0]; } while (!value || value === old);
    return value;
  }

  function rememberUndo(state, slot) {
    state.undo = state.looks.undo ? {
      action: "undo", undo: state.looks.undo, slot,
      token: state.looks.find(item => item.slot === slot)?.token ?? 0
    } : null;
  }

  async function changeSharedLook(state, params) {
    try {
      ensureSource(state);
      state.busy = true;
      close.disabled = cancel.disabled = locationButton.disabled = true;
      for (const control of form.querySelectorAll("button,input")) control.disabled = true;
      const result = await bannerDevice.lookRequest(state.banner, deviceState, "PUT", params);
      if (!isCurrent(state)) return;
      ensureSource(state);
      state.looks = result;
      rememberUndo(state, params.destination ?? params.slot);
      hideForm();
      renderLooks(state);
      setLookNotice(status, params.action === "undo" ? "Last change undone." : "Banner presets updated.");
      focusPresetAction(params.destination ?? params.slot, params.action);
    } catch (error) {
      if (isCurrent(state)) requireLookRefresh(state, error.message + " Refresh saved presets.");
    } finally {
      state.busy = false;
      if (isCurrent(state)) {
        close.disabled = cancel.disabled = locationButton.disabled = false;
        for (const control of form.querySelectorAll("button,input")) control.disabled = false;
      }
    }
  }

  undo?.addEventListener("click", () => {
    const state = view;
    if (!state?.undo || state.busy || !enhanced(state) || state.needsRefresh || newerEffectActive()) return;
    try {
      ensureSource(state, false);
      if (state.banner) return changeSharedLook(state, state.undo);
      const { key, before, after } = state.undo;
      if (localStorage.getItem(key) !== after) {
        requireLookRefresh(state, "This preset changed in another tab. Refresh before continuing.");
        return;
      }
      if (before === null) localStorage.removeItem(key);
      else localStorage.setItem(key, before);
      state.undo = null;
      state.looks = browserLooks();
      hideForm();
      renderLooks(state);
      setLookNotice(status, "Last change undone.");
      close.focus();
    } catch (error) { setLookNotice(status, error.message, true); }
  });

  function editMetadata(state, look, action) {
    if (!isCurrent(state) || !enhanced(state) || state.busy || state.needsRefresh || newerEffectActive()) return;
    const name = action === "rename" ? nameInput.value.trim() : look.name;
    const notice = action === "rename" ? feedback : status;
    try {
      ensureSource(state, false);
      if (!bannerDevice.validLookName(name)) {
        nameInput.setAttribute("aria-invalid", "true");
        nameInput.focus();
        throw new Error("Enter a short name for this preset.");
      }
      if (state.banner) return changeSharedLook(state, {
        slot: look.slot, token: look.token, destination: look.slot, name, action,
      });
      const raw = localStorage.getItem(storageKey(look.slot));
      const stored = JSON.parse(raw);
      if (stored?.token !== look.token) {
        requireLookRefresh(state, "This preset changed in another tab. Refresh before continuing.");
        return;
      }
      const record = { ...stored, token: tokenExcept(look.token) };
      if (action === "rename") record.name = name;
      else record.favorite = !stored.favorite;
      storeBrowser(state, look.slot, record);
      hideForm();
      renderLooks(state);
      setLookNotice(status, "Preset updated.");
      focusPresetAction(look.slot, action);
    } catch (error) { setLookNotice(notice, error.message, true); }
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const state = view;
    if (newerEffectActive() || !state?.edit || state.busy || state.needsRefresh) return;
    const { slot, look, action, snapshot, instance, revision } = state.edit;
    if (action === "rename") return editMetadata(state, look, action);
    const remove = action === "delete";
    const token = look?.token ?? 0;
    const name = nameInput.value.trim();
    let requestedBannerWrite = false;
    state.busy = true;
    close.disabled = true;
    locationButton.disabled = true;
    confirm.disabled = true;
    cancel.disabled = true;
    clearNameValidity();
    setLookNotice(feedback, remove ? "Deleting…" : "Saving…", false);
    try {
      ensureSource(state);
      if (!remove && (!sameConfig(snapshot, draft) || (state.banner &&
          (deviceState.instance !== instance || deviceState.revision !== revision)))) {
        requireLookRefresh(state, "The display changed. Check the current effect and refresh before saving again.");
        return;
      }
      if (!remove && !bannerDevice.validLookName(name)) {
        nameInput.setAttribute?.("aria-invalid", "true");
        nameInput.setAttribute?.("aria-describedby", "saved-looks-form-status");
        throw new Error("Enter a short name for this preset.");
      }
      if (state.banner) {
        if (!remove && (!sameConfig(draft, applied) || applying || waitingForRetry || !validMessage(draft.message))) {
          throw new Error("Wait for the current effect to reach the banner, then try again.");
        }
        const params = remove ? { slot, token } : { slot, token, name, instance, revision };
        if (!remove && enhanced(state) && includeMessage?.checked) params.includeMessage = "1";
        requestedBannerWrite = true;
        state.looks = await bannerDevice.lookRequest(state.banner, deviceState, remove ? "POST" : "PUT", params);
        rememberUndo(state, slot);
      } else {
        const current = browserLook(slot);
        if (current?.unavailable || (current?.token ?? 0) !== token) {
          const conflict = new Error("This slot changed in another tab.");
          conflict.status = 409;
          throw conflict;
        }
        if (remove) storeBrowser(state, slot, null);
        else {
          const { effect, motion, settings } = snapshot;
          const record = { slot, token: tokenExcept(token), name, appearance: { effect, motion, settings } };
          if (includeMessage?.checked) {
            if (!validMessage(snapshot.message)) throw new Error("Fix unsupported characters before saving the message.");
            record.message = snapshot.message;
          }
          bannerDevice.checkBrowserLook(record);
          storeBrowser(state, slot, record);
        }
      }
      if (!isCurrent(state)) return;
      ensureSource(state);
      hideForm();
      renderLooks(state);
      setLookNotice(status, remove ? `Deleted ${look.name}.` : `Saved ${name}.`, false);
      focusPresetAction(slot, remove ? "save" : "apply");
    } catch (error) {
      if (isCurrent(state)) {
        if (error.connectionChanged) {
          refresh.disabled = true;
          setLookNotice(feedback, error.message, true);
          setLookNotice(status, error.message, true);
        } else if (error.status === 409) {
          setLookNotice(feedback, error.message, true);
          requireLookRefresh(state, `${error.message} Refresh saved presets to see the current slots.`);
        } else if (requestedBannerWrite && (!error.status || error.status >= 500)) {
          const msg = remove ? "Couldn’t confirm the deletion." : "Couldn’t confirm the save.";
          setLookNotice(feedback, msg, true);
          requireLookRefresh(state, `${msg} Refresh saved presets to see what the banner kept.`);
        } else {
          setLookNotice(feedback, error.message, true);
          if (nameInput.getAttribute?.("aria-invalid") === "true") nameInput.focus?.();
        }
      }
    } finally {
      state.busy = false;
      close.disabled = false;
      if (isCurrent(state)) {
        if (newerEffectActive()) {
          state.edit = null;
          form.hidden = true;
          clearNameValidity();
          setLookNotice(feedback, "", false);
          renderLooks(state);
        }
        confirm.disabled = Boolean(state.needsRefresh);
        cancel.disabled = false;
        locationButton.disabled = false;
      }
    }
  });
}

;
"use strict";

function validMessage(value) {
  const wire = typeof encodeMessageInput === "function" ? encodeMessageInput(value) : value;
  const inline = !device || Boolean(deviceState?.features?.includes("inline-marquee-icons"));
  const extended = !device || Boolean(deviceState?.features?.includes("extended-characters"));
  return wire.length <= 64 && (inline
    ? /^(?:[A-Za-z0-9 .,!?*:\-&'\/+#$%()@=_"]|~[hafstgbowp])*$/
    : extended
      ? /^[A-Za-z0-9 .,!?*:\-&'\/+#$%()@=_"]*$/
      : /^[A-Za-z0-9 .,!?*:\-]*$/).test(wire);
}

function previewState() {
  return validMessage(draft.message) ? draft : applied;
}

function cloneConfig(config) {
  return typeof structuredClone === "function" ? structuredClone(config) : JSON.parse(JSON.stringify(config));
}

function sameConfig(left, right) {
  if (left === right) return true;
  try {
    return bannerDevice.fields(left).toString() === bannerDevice.fields(right).toString();
  } catch {
    return JSON.stringify(left) === JSON.stringify(right);
  }
}

function supportsEffect(effect) {
  return !device || !expandedEffects.includes(effect) || Boolean(deviceState?.effects?.includes(effect));
}

function supportsFiveColors() {
  return !device || Boolean(deviceState?.features?.includes("multi-color-five"));
}

function supportsCipherPosition() {
  return !device || Boolean(deviceState?.features?.includes("cipher-position-reveal"));
}

function canFollowTyping() {
  return !device || Boolean(deviceState?.features?.includes("typewriter-follow"));
}

function usesLiquidSwish({ effect, settings }) {
  return effect === "liquid-fill" && settings.fillStyle === "swish";
}

function supportsLiquidSwish() {
  return !device || deviceState?.features?.includes("liquid-fill-style");
}

function supportsDraft(config) {
  const pagingFeature = textPagingFeature(config.effect);
  return supportsEffect(config.effect) &&
    (config.effect !== "multi-color" || config.settings.colorCount <= 3 || supportsFiveColors()) &&
    (config.motion.longText !== "pages" || !device || !pagingFeature || deviceState?.features?.includes(pagingFeature)) &&
    (!device || deviceState?.features?.includes("reveal-styles") || !newRevealStyle(config)) &&
    (supportsLiquidSwish() || !usesLiquidSwish(config));
}

function newRevealStyle({ effect, settings }) {
  if (effect === "drop-bounce" && settings.animatedExit && ["left", "right"].includes(settings.dropExitOrder)) return "cascade exit";
  if (effect === "radar" && settings.radarLook === "classic") return "Classic Radar";
  if (effect === "matrix-rain" && settings.rainExit === "rain-down") return "Rain down";
  return "";
}

function effectTitle(id) {
  return bannerEffects.title(id);
}

function truncateText(text, max) {
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

function formatAppliedSummary(config) {
  if (!config) return "";
  const msg = config.message ? `"${truncateText(config.message, 22)}"` : "(blank)";
  return `${msg} · ${effectTitle(config.effect)}${config.enabled ? "" : " · display off"}`;
}

function unsupportedFeatureLabel(config) {
  if (!supportsEffect(config.effect)) return effectTitle(config.effect);
  if (config.motion.longText === "pages" && !deviceState?.features?.includes(textPagingFeature(config.effect))) {
    return "Show in pages";
  }
  if (config.effect === "multi-color" && config.settings.colorCount > 3 && !supportsFiveColors()) {
    return `${config.settings.colorCount}-color palette`;
  }
  if (usesLiquidSwish(config) && !supportsLiquidSwish()) return "Swish fill";
  return newRevealStyle(config) || "these settings";
}

function compatibilityConfig(config, counterpart) {
  const motion = { ...config.motion };
  const settings = { ...config.settings };
  const cMotion = counterpart.motion ?? {};
  const cSettings = counterpart.settings ?? {};
  const pagingFeature = textPagingFeature(config.effect);
  if (motion.speed === 0) {
    motion.direction = cMotion.direction ?? motion.direction;
    motion.repeat = cMotion.repeat ?? motion.repeat;
    motion.pauseMs = cMotion.pauseMs ?? motion.pauseMs;
  } else {
    motion.longText = cMotion.longText ?? motion.longText;
    motion.pageMs = cMotion.pageMs ?? motion.pageMs;
    if (motion.direction === "bounce" || motion.repeat !== "pause") {
      motion.pauseMs = cMotion.pauseMs ?? motion.pauseMs;
    }
  }
  if (!pagingFeature || motion.longText !== "pages") {
    motion.pageMs = cMotion.pageMs ?? motion.pageMs;
    if (!pagingFeature) motion.longText = cMotion.longText ?? motion.longText;
  }
  if (config.effect === "marquee") {
    if (settings.colorMode !== "rainbow") settings.colorSpeed = cSettings.colorSpeed ?? settings.colorSpeed;
    if (motion.direction !== "bounce" || motion.speed === 0) settings.turnPauseMs = cSettings.turnPauseMs ?? settings.turnPauseMs;
  } else if (config.effect === "gradient") {
    if (!settings.pulse) {
      settings.breathMs = cSettings.breathMs ?? settings.breathMs;
      settings.breathDepth = cSettings.breathDepth ?? settings.breathDepth;
    }
    if (!settings.gradientShimmer) settings.shimmerStrength = cSettings.shimmerStrength ?? settings.shimmerStrength;
    if (settings.direction !== "color-pulse") settings.pulseMs = cSettings.pulseMs ?? settings.pulseMs;
    if (settings.direction !== "horizontal") settings.gradientAnchor = cSettings.gradientAnchor ?? settings.gradientAnchor;
  } else if (config.effect === "multi-color") {
    if (!supportsFiveColors() && settings.colorCount <= 3) {
      settings.color4 = cSettings.color4 ?? settings.color4;
      settings.color5 = cSettings.color5 ?? settings.color5;
    }
    if (settings.colorCount <= 2) settings.colorPattern = cSettings.colorPattern ?? settings.colorPattern;
  } else if (config.effect === "typewriter") {
    if (settings.cursor === "hidden") settings.cursorColor = cSettings.cursorColor ?? settings.cursorColor;
  } else if (config.effect === "sine-wave") {
    if (settings.sineStyle !== "counter") {
      settings.counterSpeed = cSettings.counterSpeed ?? settings.counterSpeed;
      settings.counterStrength = cSettings.counterStrength ?? settings.counterStrength;
    }
  } else if (config.effect === "cipher") {
    if (!settings.cipherAccent) {
      settings.cipherLockColor = cSettings.cipherLockColor ?? settings.cipherLockColor;
      settings.cipherLockMs = cSettings.cipherLockMs ?? settings.cipherLockMs;
    }
    if (motion.speed === 0) {
      settings.cipherGate = cSettings.cipherGate ?? settings.cipherGate;
    } else if (supportsCipherPosition()) {
      settings.decodeMs = cSettings.decodeMs ?? settings.decodeMs;
      settings.holdMs = cSettings.holdMs ?? settings.holdMs;
      settings.cipherOrder = cSettings.cipherOrder ?? settings.cipherOrder;
    }
  } else if (config.effect === "drop-bounce") {
    if (settings.dropOrder === "together") settings.dropSpread = cSettings.dropSpread ?? settings.dropSpread;
    if (!settings.animatedExit) {
      settings.exitMs = cSettings.exitMs ?? settings.exitMs;
      settings.dropExitOrder = cSettings.dropExitOrder ?? settings.dropExitOrder;
    }
  } else if (config.effect === "curtain" || config.effect === "zipper" || config.effect === "radar") {
    if (!settings.animatedExit) settings.exitMs = cSettings.exitMs ?? settings.exitMs;
  } else if (config.effect === "matrix-rain") {
    if (settings.rainExit === "off") settings.exitMs = cSettings.exitMs ?? settings.exitMs;
  } else if (config.effect === "liquid-fill") {
    if (settings.fillEnd === "hold") {
      settings.fillHoldMs = cSettings.fillHoldMs ?? settings.fillHoldMs;
      settings.drainMs = cSettings.drainMs ?? settings.drainMs;
    }
  }
  return { ...config, motion, settings };
}

function buildDraftCompatibility(requestedDraft, nextDraft) {
  if (!requestedDraft || sameConfig(requestedDraft, nextDraft)) return null;
  if (requestedDraft.effect === nextDraft.effect &&
      sameConfig(compatibilityConfig(requestedDraft, nextDraft), nextDraft)) {
    return null;
  }
  const replacedColorPulse = requestedDraft.effect === "gradient" &&
    requestedDraft.settings.direction === "color-pulse" && nextDraft.settings.direction !== "color-pulse";
  const replacedCipherPos = requestedDraft.effect === "cipher" && nextDraft.effect === "cipher" &&
    ((requestedDraft.motion.speed > 0 && requestedDraft.settings.cipherGate !== nextDraft.settings.cipherGate) ||
     requestedDraft.settings.cipherAccent !== nextDraft.settings.cipherAccent);
  const replacedGradientFeature = requestedDraft.effect === "gradient" && nextDraft.effect === "gradient" &&
    ((requestedDraft.settings.direction === "horizontal" &&
      (requestedDraft.settings.gradientAnchor ?? "text") !== (nextDraft.settings.gradientAnchor ?? "text")) ||
     Boolean(requestedDraft.settings.gradientShimmer) !== Boolean(nextDraft.settings.gradientShimmer));
  const replacedWaveFeature = requestedDraft.effect === "rainbow-wave" && nextDraft.effect === "rainbow-wave" &&
    ((requestedDraft.settings.waveAnchor ?? "text") !== (nextDraft.settings.waveAnchor ?? "text") ||
     (requestedDraft.settings.waveOffset ?? 0) !== (nextDraft.settings.waveOffset ?? 0));
  const replacedSineWhole = requestedDraft.effect === "sine-wave" && nextDraft.effect === "sine-wave" &&
    Boolean(requestedDraft.settings.sineWholeLetters) !== Boolean(nextDraft.settings.sineWholeLetters);
  const replacedTypewriterFeature = requestedDraft.effect === "typewriter" && nextDraft.effect === "typewriter" &&
    ((requestedDraft.settings.typingRhythm ?? "robotic") !== (nextDraft.settings.typingRhythm ?? "robotic") ||
     (requestedDraft.settings.typingExit ?? "restart") !== (nextDraft.settings.typingExit ?? "restart") ||
     (requestedDraft.settings.typingShift ?? "snap") !== (nextDraft.settings.typingShift ?? "snap") ||
     (requestedDraft.settings.cursor !== "hidden" &&
      (requestedDraft.settings.cursorColor ?? requestedDraft.settings.color) !== nextDraft.settings.cursorColor));
  let reason;
  if (replacedColorPulse) {
    reason = "This banner uses Horizontal in place of Gradient Color Pulse.";
  } else if (replacedCipherPos) {
    const gateChanged = requestedDraft.motion.speed > 0 &&
      requestedDraft.settings.cipherGate !== nextDraft.settings.cipherGate;
    const accentChanged = requestedDraft.settings.cipherAccent !== nextDraft.settings.cipherAccent;
    reason = gateChanged && accentChanged
      ? "This banner doesn’t support Reveal point or Color lock on Cipher."
      : gateChanged
      ? "This banner uses timed Cipher in place of Reveal point."
      : "This banner doesn’t support Color lock on Cipher.";
  } else if (replacedGradientFeature) {
    const anchorChanged = requestedDraft.settings.direction === "horizontal" &&
      (requestedDraft.settings.gradientAnchor ?? "text") !== (nextDraft.settings.gradientAnchor ?? "text");
    const shimmerChanged = Boolean(requestedDraft.settings.gradientShimmer) !== Boolean(nextDraft.settings.gradientShimmer);
    reason = anchorChanged && shimmerChanged
      ? "This banner doesn’t support Gradient anchor or Shimmer."
      : anchorChanged
      ? "This banner doesn’t support Gradient anchor."
      : "This banner doesn’t support Shimmer.";
  } else if (replacedWaveFeature) {
    const anchorChanged = (requestedDraft.settings.waveAnchor ?? "text") !== (nextDraft.settings.waveAnchor ?? "text");
    const offsetChanged = (requestedDraft.settings.waveOffset ?? 0) !== (nextDraft.settings.waveOffset ?? 0);
    reason = anchorChanged && offsetChanged
      ? "This banner doesn’t support Wave anchor or Shift colors."
      : anchorChanged
      ? "This banner doesn’t support Wave anchor."
      : "This banner doesn’t support Shift colors.";
  } else if (replacedSineWhole) {
    reason = "This banner doesn’t support Move whole letters on Sine Wave.";
  } else if (replacedTypewriterFeature) {
    reason = "This banner doesn’t support these Typewriter options.";
  } else {
    reason = "This banner changed some options to values it supports.";
  }
  return { effect: nextDraft.effect, reason };
}

// Explain a setting only when it changes what the user can see.

;
"use strict";

function originHost(origin) {
  try {
    return new URL(origin).host;
  } catch {
    return "";
  }
}

function homeBannerOrigin(target = device ?? rememberedDevice ?? pendingHandoff) {
  return [target?.origin, target?.fallback].find(origin => origin && origin !== setupOrigin) ?? null;
}

function bannerHostname(target = device ?? rememberedDevice ?? pendingHandoff) {
  const advertised = bannerDevice.address(deviceState?.host ?? "");
  return [target?.origin, target?.fallback, advertised].find(origin => origin?.endsWith(".local")) ?? null;
}

function computeConnectionPresentation({
  canAdd,
  disconnected,
  pendingHandoff,
  needsPairing,
  connectError,
  localConnectError,
  onBannerHotspot,
  device,
  online,
  reading,
  connecting,
  permissionState,
  confirmHandoff,
  hosted,
}) {
  const target = pendingHandoff ?? rememberedDevice;
  if (!disconnected && device && online && !needsPairing) {
    return onBannerHotspot
      ? { light: "green", state: "direct", label: "Connected directly to Banner" }
      : { light: "green", state: "wifi", label: "Connected over Wi-Fi" };
  }
  if (connecting || Boolean(device && !online && reading)) {
    return {
      light: "yellow",
      state: "connecting",
      label: device || rememberedDevice ? "Reconnecting to banner…" : "Connecting to banner…",
    };
  }
  if (Boolean(pendingHandoff && !device && !connectError && permissionState !== "denied" && !needsPairing)) {
    return {
      light: "yellow",
      state: "pending",
      label: confirmHandoff
        ? "Confirm switching to new banner"
        : permissionState === "prompt"
          ? "Finish pairing — allow local access"
          : "Finish pairing",
    };
  }
  if (permissionState === "denied" && (device || target || connectError)) {
    return { light: "red", state: "blocked", label: "Local network access blocked" };
  }
  if (needsPairing) {
    return { light: "red", state: "pairing", label: "Pairing needed" };
  }
  if ((device && !online) || rememberedDevice || (localOrigin && localConnectError) || connectError) {
    return { light: "red", state: "disconnected", label: "Disconnected" };
  }
  if (canAdd) {
    return { light: "red", state: "unpaired", label: "Not connected — add banner" };
  }
  if (!online) {
    return { light: "red", state: "preview", label: "Offline simulation" };
  }
  return { light: "red", state: "preview", label: "Preview only — no banner connected" };
}

function updateStatus(valid, dirty) {
  mode.textContent = device ? "Banner" : "Simulator";
  const target = pendingHandoff ?? rememberedDevice;
  const hosted = location.protocol === "https:";
  const disconnected = !device || !online;
  const canAdd = hosted && !device && !target;
  updateSetupGuide(canAdd, disconnected);
  const showFirst = hosted && (guidingSetup || needsPairing || !Boolean(device || target));
  const knownBanner = Boolean(device || rememberedDevice || localOrigin);
  const pendingOfflineDraft = Boolean(device && !online && dirty);
  const confirmHandoff = handoffNeedsConfirmation();
  const presentation = computeConnectionPresentation({
    canAdd,
    disconnected,
    pendingHandoff,
    needsPairing,
    connectError,
    localConnectError,
    onBannerHotspot,
    device,
    online,
    reading,
    connecting: Boolean(connectButton?.disabled),
    permissionState,
    confirmHandoff,
    hosted,
  });
  if (addBannerOpen) addBannerOpen.hidden = !canAdd;
  if (mainConnectionStatus) {
    if (mainConnectionStatus.tagName === "BUTTON") {
      mainConnectionStatus.hidden = false;
      if (mainConnectionStatus.dataset.state !== presentation.state) mainConnectionStatus.dataset.state = presentation.state;
      if (mainConnectionStatus.dataset.light !== presentation.light) mainConnectionStatus.dataset.light = presentation.light;
      const opensBanner = Boolean(localOrigin || device || rememberedDevice || pendingHandoff);
      const ariaText = `${presentation.label}${presentation.label.endsWith("…") ? " " : ". "}Open ${opensBanner ? "Banner settings" : "Add banner"}`;
      if (mainConnectionStatus.getAttribute("aria-label") !== ariaText) mainConnectionStatus.setAttribute("aria-label", ariaText);
      if (mainConnectionStatus.title !== presentation.label) mainConnectionStatus.title = presentation.label;
    } else if (mainConnectionStatus.dataset) {
      mainConnectionStatus.dataset.state = presentation.state;
    }
  }
  for (const summary of [connectionStateLabel, appConnectionSummary]) {
    if (!summary) continue;
    if (summary.dataset && summary.dataset.light !== presentation.light) summary.dataset.light = presentation.light;
    if (summary.textContent !== presentation.label) summary.textContent = presentation.label;
  }
  if (stageTitle && bannerNameForm) {
    const titleLabel = knownBanner ? (currentBannerName() || "LED Banner") : "LED Banner";
    if (stageTitle.textContent !== titleLabel) stageTitle.textContent = titleLabel;
  }
  if (bannerNameForm || bannerDetails) {
    if (bannerNameForm) bannerNameForm.hidden = !knownBanner || Boolean(pendingHandoff);
    if (disconnected && bannerReady) bannerReady.hidden = true;
    if (bannerDetails) bannerDetails.hidden = !knownBanner;
    if (bannerDetailAddress || bannerDetailHost) {
      const address = bannerDevice.address(deviceState?.address ?? "") ??
        [device?.origin, device?.fallback, rememberedDevice?.origin, rememberedDevice?.fallback]
          .find(origin => origin && !origin.endsWith(".local"));
      const host = bannerHostname();
      if (bannerDetailAddress) bannerDetailAddress.textContent = originHost(address) || "Unknown";
      if (bannerDetailHost) bannerDetailHost.textContent = originHost(host) || "Unavailable";
    }
  }
  if (messageDraftNote) messageDraftNote.hidden = !pendingOfflineDraft;
  if (offlineMode) offlineMode.hidden = !knownBanner || onBannerHotspot;
  if (offlineLanLink) {
    const lanOrigin = hosted && !showFirst ? homeBannerOrigin() ?? bannerHostname() : null;
    offlineLanLink.hidden = !lanOrigin;
    if (lanOrigin) offlineLanLink.href = lanOrigin + "/";
    else offlineLanLink.removeAttribute?.("href");
    if (offlineLanHostname) {
      const rememberedHost = (device ?? rememberedDevice ?? pendingHandoff)?.fallback;
      const hostname = disconnected && lanOrigin && rememberedHost?.endsWith(".local") && rememberedHost !== lanOrigin
        ? rememberedHost : null;
      offlineLanHostname.hidden = !hostname;
      if (hostname) offlineLanHostname.href = hostname + "/";
      else offlineLanHostname.removeAttribute("href");
    }
  }
  const host = originHost(device?.origin ?? localOrigin ?? target?.origin);
  let sourceLabel = !online ? "Offline simulation" : location.protocol === "https:" ? "Web app · Not connected" : "Browser only";
  let label = "Simulation only — no banner connected";
  let state = "sim";

  if (device) {
    const channel = onBannerHotspot ? "Direct · Banner Wi-Fi" : localOrigin ? "Direct local" : "Via web app";
    sourceLabel = !online ? `${channel} · Offline` : host ? `${channel} · ${host}` : channel;
    if (!online) {
      label = reading || connectButton.disabled ? "Connecting to banner…" : connectError || "Banner offline";
      state = "offline";
    } else if (newerEffectActive()) {
      label = deviceState.save === "failed"
        ? "Connected · read-only (newer effect) · could not save"
        : "Connected · read-only (newer effect)";
      state = "draft";
    } else if (!valid) {
      label = deviceState.save === "failed"
        ? "Message contains unsupported characters · could not save"
        : "Message contains unsupported characters";
      state = "draft";
    } else if (!supportsDraft(draft)) {
      label = "These settings require newer banner firmware";
      state = "draft";
    } else if (waitingForRetry) {
      label = !dirty && draftCompatibility
        ? "Live on banner · options adjusted to match"
        : writeError || "Reconnected · draft ready to apply";
      state = "draft";
    } else if (dirty || applying) {
      label = "Sending to banner…";
      state = "draft";
    } else if (deviceState.save === "failed") {
      label = "Live on banner · could not save";
      state = "draft";
    } else if (deviceState.save === "pending") {
      label = "Live on banner · saving…";
      state = "live";
    } else {
      label = localOrigin ? "Live on banner · direct offline-capable" : "Live on banner · saved";
      state = "live";
    }
  } else if (localOrigin) {
    sourceLabel = localConnectError ? "Direct local · Offline" : host ? `Direct local · ${host}` : "Direct local";
    if (localConnectError && !connectButton.disabled) {
      label = host ? `Banner offline (${host}) · editing local draft` : "Banner offline · editing local draft";
      state = "offline";
    } else {
      label = "Connecting to local banner…";
      state = "draft";
    }
  } else if (target || connectError) {
    sourceLabel = host ? `Via web app · ${host}` : "Via web app";
    if (connectButton.disabled) {
      label = "Connecting to banner…";
    } else if (permissionState === "denied") {
      label = "Allow Local network access in Chrome’s site settings, then reconnect.";
    } else if (connectError) {
      label = connectError;
    } else if (confirmHandoff) {
      label = `Switch saved banner from ${originHost(rememberedDevice.origin)} to ${originHost(pendingHandoff.origin)}?`;
    } else if (pendingHandoff) {
      label = permissionState === "prompt"
        ? "Connect to your banner. Chrome may ask for local network access."
        : "Connect to your banner.";
    } else {
      label = "Connect to your saved banner.";
    }
    state = connectError ? "offline" : "draft";
  } else if (!online) {
    label = "Offline simulation · edits previewed as a draft";
    state = "offline";
  } else if (waitingForRetry) {
    label = "Simulation reconnected · draft ready to apply";
    state = "draft";
  } else if (!valid) {
    label = "Message contains unsupported characters";
    state = "draft";
  }

  status.dataset.state = state;
  if (connectionBar) connectionBar.dataset.state = state;
  if (connectionSource && connectionSource.textContent !== sourceLabel) connectionSource.textContent = sourceLabel;
  if (status.textContent !== label) status.textContent = label;

  let badgeState = "sim";
  let pillText = "";
  let recoveryText = "";
  let showApplyDraft = false;
  let showUseBanner = false;
  let showRetrySave = false;
  let announceKey = "";
  let announceMessage = "";
  const appliedSummary = formatAppliedSummary(deviceState?.config ?? applied);

  if (!device && online && waitingForRetry) {
    badgeState = "draft";
    pillText = "Draft not sent";
    recoveryText = !valid
      ? "Fix unsupported characters in Message to apply your draft, or continue simulation."
      : `Simulation reconnected (${appliedSummary}). Your unsent draft is still open.`;
    announceKey = "sim-draft-offline";
    announceMessage = "Simulation reconnected — draft not sent";
    showApplyDraft = dirty;
  } else if (disconnected) {
    if (!device && !online) {
      announceKey = dirty ? "sim-offline-draft" : "sim-offline";
      announceMessage = dirty ? "Offline simulation — edits kept as draft" : "Offline simulation";
    } else if (needsPairing) {
      announceKey = "pairing";
      announceMessage = "Pairing needed";
    } else if (hosted && target && permissionState === "denied") {
      announceKey = "blocked";
      announceMessage = "Local network access blocked";
    } else if (confirmHandoff) {
      announceKey = "confirm-handoff";
      announceMessage = "Confirm switching to new banner";
    } else if (!online || localConnectError || connectError) {
      announceKey = pendingOfflineDraft ? "offline-draft" : "offline";
      announceMessage = pendingOfflineDraft ? "Draft not sent. Reconnect to apply your changes." : "Banner disconnected";
    }
  } else if (waitingForRetry) {
    badgeState = "draft";
    pillText = !dirty && draftCompatibility ? "Adjusted" : "Draft not sent";
    if (!valid) {
      recoveryText = `Fix unsupported characters in Message to apply your draft, or use the banner’s settings (${appliedSummary}).`;
    } else if (!supportsDraft(draft)) {
      recoveryText = `Connected firmware doesn’t support ${unsupportedFeatureLabel(draft)}. Choose a supported option or use the banner’s settings (${appliedSummary}).`;
    } else if (draftDecisionReason === "conflict") {
      recoveryText = `Banner changed to ${appliedSummary}. Your draft wasn’t sent.`;
      announceKey = "conflict";
      announceMessage = "Banner changed — draft not sent";
    } else if (draftDecisionReason === "offline") {
      recoveryText = `Banner reconnected (${appliedSummary}). Your unsent draft is still open.`;
      announceKey = "draft-offline";
      announceMessage = "Banner reconnected — draft not sent";
    } else if (draftDecisionReason === "invalid") {
      recoveryText = `${writeError || "The banner rejected these settings."} Banner is running ${appliedSummary}.`;
      announceKey = `invalid:${writeError}`;
      announceMessage = writeError || "Banner rejected these settings";
    } else if (!dirty && draftCompatibility) {
      recoveryText = `Banner is running ${appliedSummary}.`;
      announceKey = "draft-adjusted";
      announceMessage = "Connected to banner — options adjusted to match";
    } else {
      recoveryText = `Banner is running ${appliedSummary}. Your preview draft isn’t sent yet.`;
      announceKey = "draft-preconnect";
      announceMessage = "Connected to banner — draft not sent";
    }
    if (draftCompatibility) {
      recoveryText += dirty
        ? ` ${draftCompatibility.reason} Review the updated draft before applying.`
        : ` ${draftCompatibility.reason} Your draft now matches the banner.`;
    }
    showApplyDraft = dirty;
    showUseBanner = true;
    if (device && online && deviceState?.save === "failed") {
      const recovery = deviceState.saveRecovery;
      const saveFailureText = recovery === "unavailable"
        ? "Storage unavailable. Edits are temporary. Restarting may discard them and will check storage again."
        : recovery === "exhausted" ? "Live on banner. Automatic retries stopped. Save again before restarting."
        : recovery === "retrying" ? "Live on banner. Retrying the save automatically."
        : "Live on banner. Changes haven’t been saved for restart.";
      recoveryText += ` ${saveFailureText}`;
      showRetrySave = recovery !== "unavailable";
    }
  } else if (device && !valid) {
    badgeState = "error";
    const saveFailed = online && deviceState?.save === "failed";
    pillText = saveFailed ? "Not sent · save failed" : "Not sent";
    if (saveFailed) {
      const recovery = deviceState.saveRecovery;
      recoveryText = recovery === "unavailable"
        ? "Storage unavailable. Edits are temporary. Restarting may discard them and will check storage again."
        : recovery === "exhausted" ? "Live on banner. Automatic retries stopped. Save again before restarting."
        : recovery === "retrying" ? "Live on banner. Retrying the save automatically."
        : "Live on banner. Changes haven’t been saved for restart.";
      showRetrySave = recovery !== "unavailable";
      announceKey = "save-failed-" + (recovery ?? "unknown");
      announceMessage = "Could not save settings to banner. " + recoveryText;
    }
  } else if (device && !supportsDraft(draft)) {
    badgeState = "draft";
    pillText = "Not supported";
    recoveryText = `Connected firmware doesn’t support ${unsupportedFeatureLabel(draft)}. Choose a supported option or use the banner’s settings (${appliedSummary}).`;
    if (online && deviceState?.save === "failed") {
      const recovery = deviceState.saveRecovery;
      const saveFailureText = recovery === "unavailable"
        ? "Storage unavailable. Edits are temporary. Restarting may discard them and will check storage again."
        : recovery === "exhausted" ? "Live on banner. Automatic retries stopped. Save again before restarting."
        : recovery === "retrying" ? "Live on banner. Retrying the save automatically."
        : "Live on banner. Changes haven’t been saved for restart.";
      recoveryText += ` ${saveFailureText}`;
      showRetrySave = recovery !== "unavailable";
    }
    showUseBanner = true;
    announceKey = "unsupported";
    announceMessage = "These settings require newer banner firmware";
  } else if (deviceState?.save === "failed" && !applying) {
    badgeState = "error";
    pillText = "Save failed";
    const recovery = deviceState.saveRecovery;
    recoveryText = recovery === "unavailable"
      ? "Storage unavailable. Edits are temporary. Restarting may discard them and will check storage again."
      : recovery === "exhausted" ? "Live on banner. Automatic retries stopped. Save again before restarting."
      : recovery === "retrying" ? "Live on banner. Retrying the save automatically."
      : "Live on banner. Changes haven’t been saved for restart.";
    showRetrySave = recovery !== "unavailable";
    announceKey = "save-failed-" + (recovery ?? "unknown");
    announceMessage = "Could not save settings to banner. " + recoveryText;
  }

  if (device && online && deviceState?.save === "failed" && !announceKey.startsWith("save-failed-")) {
    announceKey += "-save-failed-" + deviceState.saveRecovery;
    announceMessage = (announceMessage ? announceMessage + ". " : "") + "Could not save settings to banner.";
  }
  if (previewLivePill) {
    previewLivePill.dataset.state = badgeState;
    previewLivePill.hidden = !pillText;
    if (previewLivePill.textContent !== pillText) previewLivePill.textContent = pillText;
  }
  if (previewRecovery) {
    const showRecovery = Boolean(recoveryText) && !newerEffectActive();
    previewRecovery.hidden = !showRecovery;
    previewRecovery.dataset.state = badgeState;
    if (previewRecoveryText && previewRecoveryText.textContent !== recoveryText) previewRecoveryText.textContent = recoveryText;
    if (previewApplyDraft) {
      previewApplyDraft.hidden = !showApplyDraft;
      previewApplyDraft.disabled = Boolean(!valid || !supportsDraft(draft) || applying || reading);
    }
    if (previewUseBanner) {
      previewUseBanner.hidden = !showUseBanner;
      previewUseBanner.disabled = Boolean(applying || reading);
    }
    if (previewRetrySave) {
      previewRetrySave.textContent = deviceState?.saveRecovery === "exhausted" ? "Retry save" : "Check save status";
      previewRetrySave.hidden = !showRetrySave;
      previewRetrySave.disabled = Boolean(reading || applying);
    }
  }

  const connectedOnline = Boolean(device && online);
  if (connectedOnline && !wasConnectedOnline && !waitingForRetry && deviceState?.save !== "failed" && supportsDraft(draft)) {
    announceKey = "connected";
    announceMessage = "Connected to banner";
  }
  wasConnectedOnline = connectedOnline;
  if (announceKey && announceKey !== lastStatusAnnounceKey) {
    if (announceConnection(announceMessage)) {
      lastStatusAnnounceKey = announceKey;
      deferredStatusAnnouncement = null;
    } else {
      deferredStatusAnnouncement = { key: announceKey, message: announceMessage };
    }
  } else if (!announceKey && deferredStatusAnnouncement?.key !== "saved") {
    lastStatusAnnounceKey = "";
    deferredStatusAnnouncement = null;
  }

  const canInstall = hosted && connectedOnline && Boolean(deferredInstallPrompt) && !isStandaloneMode();
  const hadInstallFocus = !canInstall && typeof document.activeElement !== "undefined" &&
    (document.activeElement === installApp || document.activeElement === settingsInstallApp);
  const installInSettings = hadInstallFocus && document.activeElement === settingsInstallApp;
  if (installApp) installApp.hidden = !canInstall;
  if (settingsInstallApp) settingsInstallApp.hidden = !canInstall;
  if (stageStatus) {
    stageStatus.hidden = !installApp || installApp.hidden;
  }
  if (hadInstallFocus) {
    if (installInSettings && settingsDialog?.open) {
      (!reconnect?.hidden && !reconnect?.disabled ? reconnect : connectionTitle)?.focus?.({ preventScroll: true });
    } else {
      focusStageFallback();
    }
  }

  if (firstLocalEditor) {
    const hostname = bannerHostname();
    const localTarget = homeBannerOrigin() ?? hostname;
    const discovery = document.querySelector("#card-discovery");
    if (discovery) discovery.hidden = Boolean(localTarget);
    firstLocalEditor.hidden = !localTarget;
    if (localTarget) firstLocalEditor.href = localTarget + "/";
    else firstLocalEditor.removeAttribute?.("href");
    if (firstLocalHostname) {
      firstLocalHostname.hidden = !hostname || hostname === localTarget;
      if (!firstLocalHostname.hidden) firstLocalHostname.href = hostname + "/";
    }
    if (!localOrigin && (!deviceAddress.value || deviceAddress.value === suggestedAddress)) {
      suggestedAddress = originHost(localTarget);
      deviceAddress.value = suggestedAddress;
    }
  }
  if (firstConnection) {
    firstConnection.hidden = !showFirst;
    if (connectionSummary) connectionSummary.hidden = showFirst;
    if (wifiSettings) wifiSettings.hidden = showFirst;
    if (connectHotspotName && showFirst) connectHotspotName.textContent = detectedHotspot || bannerHotspotName();
    if (firstConnectionError) {
      const pairingNotice = showFirst && (claimError || needsPairing)
        ? (claimError || "Pairing expired or was reset. Open the banner’s local editor to create a new link.")
        : "";
      firstConnectionError.hidden = !pairingNotice;
      if (firstConnectionError.textContent !== pairingNotice) firstConnectionError.textContent = pairingNotice;
    }
    if (connectHomeCopy) {
      connectHomeCopy.textContent = needsPairing
        ? "In the local editor, choose Banner settings → Pair the installed app → Open web app to get a new link."
        : "Open the banner’s local editor from a device on its home Wi-Fi. Choose Banner settings → Pair the installed app → Open web app.";
    }
  }
  if (permissionHelp) permissionHelp.hidden = Boolean(localOrigin || permissionState !== "denied" || connectedOnline || guidingSetup);
  if (deviceForm && !localOrigin && needsPairing) deviceForm.hidden = false;
  if (wifiRecovery) {
    wifiRecovery.hidden = !online || !deviceState?.features?.includes("wifi-recovery");
    wifiRecovery.disabled = changingWifi;
    wifiRecovery.textContent = onBannerHotspot ? "Retry home Wi-Fi" : "Change Wi-Fi";
  }
  if (wifiForget) {
    const available = online && deviceState?.features?.includes("wifi-forget");
    wifiForget.hidden = !available;
    wifiForget.disabled = changingWifi;
    wifiForgetConfirm.disabled = changingWifi || !available;
    if (!available) setWifiForgetConfirmation(false);
  }
  retry.hidden = newerEffectActive() || !online || !waitingForRetry || !dirty;
  retry.disabled = Boolean(!valid || !supportsDraft(draft) || applying || reading);
  if (settingsUseBanner) {
    settingsUseBanner.hidden = newerEffectActive() || !online || !waitingForRetry || !deviceState;
    settingsUseBanner.disabled = Boolean(applying || reading);
  }
  if (reconnect) {
    reconnect.hidden = !disconnected || (!device && !target && !localOrigin) || Boolean(needsPairing && !localOrigin);
    reconnect.disabled = Boolean(reading || connectButton.disabled);
    reconnect.textContent = reconnect.disabled ? "Connecting…"
      : confirmHandoff ? (permissionState === "prompt" ? "Allow access & switch banner" : "Switch to new banner")
      : hosted && target && permissionState === "prompt" ? "Allow local access"
      : pendingHandoff ? "Connect" : "Reconnect";
  }
  if (cancelHandoff) cancelHandoff.hidden = !confirmHandoff || Boolean(device);
  if (localAppLink) localAppLink.disabled = !localOrigin || !device || !online || openingApp;
  if (localOrigin) showPairing.disabled = !device || !online;
  else if (devicePanelLabel) devicePanelLabel.textContent = "Pair with a code";
  deviceSession.hidden = !rememberedDevice || Boolean(localOrigin);
  updateStickyPreviewClearance();
}

;
"use strict";

function newerEffectActive() { return Boolean(deviceState?.newerEffect); }

function applyPendingDraft() {
  if (newerEffectActive()) return;
  const hadRecoveryFocus = Boolean(
    previewRecovery && !previewRecovery.hidden &&
    typeof document.activeElement !== "undefined" &&
    previewRecovery.contains?.(document.activeElement)
  );
  const hadSettingsFocus = Boolean(
    settingsDialog?.open &&
    typeof document.activeElement !== "undefined" &&
    (document.activeElement === retry || document.activeElement === settingsUseBanner)
  );
  waitingForRetry = false;
  writeError = "";
  draftDecisionReason = "";
  draftCompatibility = null;
  if (device && online && validMessage(draft.message) && supportsDraft(draft)) {
    explicitDraftSubmission = true;
    announceConnection("Sending draft to banner");
  } else if (!device && online && validMessage(draft.message)) {
    announceConnection("Draft applied to simulation");
  }
  updateEditor();
  if (hadRecoveryFocus && previewRecovery?.hidden) {
    focusPreviewControl();
  } else if (hadSettingsFocus && retry?.hidden) {
    connectionTitle?.focus?.({ preventScroll: true });
  }
}

function useBannerSettings() {
  if (!deviceState || newerEffectActive()) return;
  const hadRecoveryFocus = Boolean(
    previewRecovery && !previewRecovery.hidden &&
    typeof document.activeElement !== "undefined" &&
    previewRecovery.contains?.(document.activeElement)
  );
  const hadSettingsFocus = Boolean(
    settingsDialog?.open &&
    typeof document.activeElement !== "undefined" &&
    (document.activeElement === retry || document.activeElement === settingsUseBanner)
  );
  invalidateDisplayWrite();
  localDraftEdited = false;
  waitingForRetry = false;
  writeError = "";
  draftDecisionReason = "";
  draftCompatibility = null;
  explicitDraftSubmission = false;
  pendingSaveAnnouncement = false;
  if (saveAnnounceTimer !== null) {
    clearTimeout(saveAnnounceTimer);
    saveAnnounceTimer = null;
  }
  if (sending !== null) {
    clearTimeout(sending);
    sending = null;
  }
  setControls(deviceState.config);
  applied = deviceState.config;
  updateEditor();
  if (hadRecoveryFocus && previewRecovery?.hidden) {
    focusPreviewControl();
  } else if (hadSettingsFocus && settingsUseBanner?.hidden) {
    connectionTitle?.focus?.({ preventScroll: true });
  }
  announceConnection("Loaded banner settings");
}

function invalidateDisplayWrite() {
  // A stale request's finally block cannot release controls owned by a later write.
  writeEpoch++;
  applying = false;
  if (applyingPower) quickPower.disabled = false;
  applyingPower = false;
}

async function applyDeviceDraft(retrySave = false, powerOnly = false) {
  const current = device;
  if (newerEffectActive() || !current || !online || applying || reading) return;
  if (retrySave) {
    if (deviceState.save !== "failed" || deviceState.saveRecovery !== "exhausted") return;
    pendingSaveAnnouncement = false;
  } else {
    if (waitingForRetry) return;
    if (!powerOnly && (!supportsDraft(draft) || !validMessage(draft.message) || sameConfig(draft, applied))) return;
  }
  const submitted = powerOnly ? { ...applied, enabled: !applied.enabled } : draft;
  const startEnabled = enabled.checked;
  const announceApplied = explicitDraftSubmission;
  explicitDraftSubmission = false;
  const epoch = writeEpoch;
  applying = true;
  applyingPower = powerOnly;
  if (powerOnly) quickPower.disabled = true;
  updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
  try {
    const result = retrySave ? await bannerDevice.retrySave(current, deviceState)
      : await bannerDevice.put(current, deviceState, submitted);
    if (device !== current || epoch !== writeEpoch) return;
    deviceState = result;
    if (result.newerEffect) {
      waitingForRetry = true;
      draftDecisionReason = "conflict";
      return;
    }
    applied = result.config;
    if (powerOnly && enabled.checked === startEnabled) enabled.checked = applied.enabled;
    pendingSaveAnnouncement = !result.message && sameConfig(draft, applied);
    if (result.message) {
      waitingForRetry = true;
      writeError = result.message;
      draftDecisionReason = "conflict";
    } else {
      draftDecisionReason = "";
      writeError = "";
      if (announceApplied) announceConnection("Draft applied to banner");
    }
  } catch (error) {
    if (device !== current || epoch !== writeEpoch) return;
    online = error.status === 400 || error.status === 503;
    pendingSaveAnnouncement = false;
    waitingForRetry = true;
    writeError = online ? error.message : "";
    if (error.status === 401) {
      needsPairing = true;
      draftDecisionReason = "offline";
      connectError = connectionAdvice(error);
      if (deviceForm && !localOrigin) deviceForm.hidden = false;
    } else {
      draftDecisionReason = online ? "invalid" : "offline";
    }
  } finally {
    if (device === current && epoch === writeEpoch) {
      applying = false;
      applyingPower = false;
      updateEditor();
    }
  }
}

function syncPowerControl(valid) {
  const blockedPower = device && online && (!valid || waitingForRetry || !supportsDraft(draft));
  quickPower?.setAttribute("aria-pressed", String(blockedPower ? applied.enabled : draft.enabled));
  if (quickPower) quickPower.disabled = Boolean(applyingPower || (blockedPower && (waitingForRetry || applying || reading)));
}

function readDevice(userGesture = false) {
  if (!device || applying) return;
  if (!reading) {
    reading = readCurrentDevice(device);
    // An online poll skips the full status refresh. Mirror the write guards
    // immediately, then readCurrentDevice's finally resyncs after either outcome.
    syncPowerControl(validMessage(draft.message));
    for (const button of [previewRetrySave, previewApplyDraft, previewUseBanner, retry, settingsUseBanner]) {
      if (button) button.disabled = true;
    }
  }
  if (userGesture || !online) updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
  return reading;
}

async function readCurrentDevice(current) {
  const epoch = sessionEpoch;
  const previous = deviceState;
  try {
    const [target, result] = await readTarget(current, !online, undefined, epoch);
    if (device !== current || epoch !== sessionEpoch) return;
    if (rememberedPersisted && !localOrigin && readRememberedDevice()?.key !== current.key) {
      syncRememberedConnection();
      return;
    }
    Object.assign(current, target);
    if (!rememberedPersisted || (readRememberedDevice()?.key ?? null) === current.key) {
      rememberDevice(current, result);
    }
    const dirty = (previous.newerEffect && waitingForRetry) || !sameConfig(draft, applied);
    const changed = previous.newerEffect !== result.newerEffect || result.revision !== previous.revision || result.instance !== previous.instance;
    if (dirty && !result.newerEffect && sameConfig(draft, result.config)) {
      // An apparently lost write may have committed before the connection dropped.
      waitingForRetry = false;
      writeError = "";
      draftDecisionReason = "";
    } else if (dirty && (changed || !online)) {
      waitingForRetry = true;
      writeError = changed ? "Banner settings changed · draft ready to apply" : "";
      draftDecisionReason = changed ? "conflict" : "offline";
    } else if (!dirty && changed && !result.newerEffect) {
      setControls(result.config, result.config.effect !== previous.config.effect);
      draftCompatibility = null;
      draftDecisionReason = "";
    } else if (!dirty && !writeError) {
      draftDecisionReason = "";
    }
    deviceState = result;
    if (!result.newerEffect) applied = result.config;
    online = true;
    needsPairing = false;
    connectError = "";
    claimError = "";
  } catch (error) {
    if (device !== current || epoch !== sessionEpoch) return;
    online = false;
    needsPairing = error.status === 401;
    if (needsPairing && deviceForm && !localOrigin) deviceForm.hidden = false;
    if (!localOrigin) {
      const permission = await bannerDevice.localNetworkPermission();
      if (device !== current || epoch !== sessionEpoch) return;
      permissionState = permission;
    }
    connectError = connectionAdvice(error);
  } finally {
    if (device === current && epoch === sessionEpoch) {
      reading = null;
      updateEditor();
    }
  }
}

async function readTarget(target, preferHostname = false, permissionTimeout, expectedEpoch = sessionEpoch) {
  const alternate = target.fallback && target.fallback !== target.origin
    ? { ...target, origin: target.fallback, fallback: target.origin } : null;
  const stable = preferHostname && alternate?.origin.endsWith(".local");
  const first = stable ? alternate : target;
  const second = stable ? target : alternate;
  try {
    const result = await bannerDevice.get(first, permissionTimeout);
    if (expectedEpoch !== sessionEpoch) throw new Error("Connection aborted");
    return [first, result];
  } catch (error) {
    if (expectedEpoch !== sessionEpoch || !second) throw error;
    try {
      const result = await bannerDevice.get(second, permissionTimeout);
      if (expectedEpoch !== sessionEpoch) throw new Error("Connection aborted");
      return [second, result];
    } catch (fallbackError) {
      if (expectedEpoch !== sessionEpoch) throw fallbackError;
      if (error.status === 401) throw error;
      throw fallbackError;
    }
  }
}

async function connectDevice(origin, key, options = {}) {
  if (connectButton.disabled) return;
  clearTimeout(sending);
  sending = null;
  const epoch = ++sessionEpoch;
  invalidateDisplayWrite();
  reading = null;
  pendingSaveAnnouncement = false;
  if (saveAnnounceTimer !== null) {
    clearTimeout(saveAnnounceTimer);
    saveAnnounceTimer = null;
  }
  const startingDraft = draft;
  const hadDevice = Boolean(device);
  const priorKey = rememberedDevice?.key ?? device?.key ?? null;
  const priorOrigin = rememberedDevice?.origin ?? device?.origin ?? null;
  const switching = Boolean(options.claim && rememberedDevice);
  let expectedSavedKey = rememberedPersisted ? priorKey : null;
  const priorApplied = applied ?? startingDraft;
  let checkDraftCompatibility = false;
  connectButton.disabled = true;
  if (origin === localOrigin) localConnectError = false;
  connectError = "";
  if (options.userGesture || switching) switchNotice = "";
  claimError = "";
  nextRetry = Date.now() + 10000;
  deviceFeedback.textContent = switchNotice || "Connecting to banner…";
  updateEditor();
  try {
    let preferHostname = Boolean(options.fallback);
    if (options.claim) {
      const host = options.fallback;
      if (host && host !== origin) {
        try {
          key = await bannerDevice.claim(host, options.claim);
          if (epoch !== sessionEpoch) return;
          options.fallback = origin;
          origin = host;
        } catch (error) {
          if (epoch !== sessionEpoch) return;
          if (!(error instanceof TypeError) && error.name !== "TimeoutError") throw error;
          preferHostname = false;
        }
      }
      if (!key) {
        key = await bannerDevice.claim(origin, options.claim);
        if (epoch !== sessionEpoch) return;
      }
      // A switch remains cancelable through the first display read. For initial
      // pairing retain the redeemed key so an interrupted read can be retried.
      if (!switching) {
        if (!options.replaceRemembered && (readRememberedDevice()?.key ?? null) !== expectedSavedKey) {
          clearHandoff();
          nextRetry = 0;
          return;
        }
        rememberDevice({ origin, key, ...(options.fallback ? { fallback: options.fallback } : {}) }, {});
        expectedSavedKey = rememberedPersisted ? key : null;
        clearHandoff();
      }
      permissionState = "granted";
    }
    const resolvedKey = key || await bannerDevice.pair(origin);
    if (epoch !== sessionEpoch) return;
    const timeout = options.userGesture && (permissionState === "prompt" || permissionState === "unsupported")
      ? 30000 : undefined;
    const [next, result] = await readTarget({
      origin, key: resolvedKey,
      ...(options.fallback ? { fallback: options.fallback } : {}),
    }, preferHostname, timeout, epoch);
    if (epoch !== sessionEpoch) return;
    if (!localOrigin && !options.replaceRemembered &&
        (readRememberedDevice()?.key ?? null) !== expectedSavedKey) {
      clearHandoff();
      nextRetry = 0;
      return;
    }
    device = next;
    reading = null;
    deviceState = result;
    if (!result.newerEffect) applied = result.config;
    online = true;
    if (!localOrigin) permissionState = "granted";
    localConnectError = false;
    clearHandoff();
    needsPairing = false;
    claimError = "";
    if (switching) switchNotice = "";
    rememberDevice(next, result);
    if (settingsDialog?.open && settingsDialog.dataset.view === "banner") {
      if (bannerReady && !currentBannerName()) bannerReady.hidden = false;
      if ((next.key !== priorKey || next.origin !== priorOrigin) &&
          bannerNameInput && document.activeElement !== bannerNameInput) {
        bannerNameInput.value = currentBannerName();
        if (bannerNameStatus) bannerNameStatus.textContent = "";
      }
    }
    const programmaticFileFixture = location.protocol === "file:" && !options.userGesture && !options.claim && !hadDevice;
    const hasDraftEdits = programmaticFileFixture
      ? (waitingForRetry || !sameConfig(startingDraft, draft))
      : (localDraftEdited || waitingForRetry || !sameConfig(priorApplied, draft) || !sameConfig(startingDraft, draft));
    const differsFromBanner = result.newerEffect || !sameConfig(draft, result.config);
    const keepDraft = hasDraftEdits && differsFromBanner;
    checkDraftCompatibility = keepDraft;
    draftCompatibility = null;
    localDraftEdited = false;
    waitingForRetry = keepDraft;
    draftDecisionReason = keepDraft ? (hadDevice ? "offline" : "preconnect") : "";
    writeError = keepDraft
      ? (hadDevice ? "Reconnected · banner running its own settings" : "Connected · banner running its own settings")
      : "";
    if (!keepDraft && !result.newerEffect) setControls(result.config);
    deviceKey.value = "";
    deviceForm.hidden = true;
    simulation.hidden = true;
    devicePanel.open = false;
    deviceFeedback.textContent = "";
    if (options.userGesture && !options.keepSettingsOpen && settingsDialog?.open) settingsDialog.close?.();
  } catch (error) {
    if (epoch !== sessionEpoch) return;
    if (!localOrigin) {
      const permission = await bannerDevice.localNetworkPermission();
      if (epoch !== sessionEpoch) return;
      permissionState = permission;
    }
    const rejectedClaim = Boolean(options.claim && (error.status === 403 || error.status === 400));
    if (switching) {
      clearHandoff();
      nextRetry = 0;
    } else if (rejectedClaim || error.status === 401) {
      clearHandoff();
      needsPairing = true;
    }
    if (rejectedClaim) {
      claimError = "That 5-minute pairing link expired or was already used. Open the banner’s local editor to create a new link.";
      connectError = claimError;
    } else {
      connectError = connectionAdvice(error);
    }
    if (switching) {
      switchNotice = "Switch failed. Keeping the saved banner. Open a fresh link to try again.";
      connectError = switchNotice;
    }
    deviceFeedback.textContent = connectError;
    if (origin === localOrigin && !device) localConnectError = true;
    if (needsPairing && deviceForm && !localOrigin) deviceForm.hidden = false;
  } finally {
    if (epoch === sessionEpoch) {
      connectButton.disabled = false;
      if (deviceFeedback.textContent === "Connecting to banner…") deviceFeedback.textContent = "";
      updateEditor(checkDraftCompatibility);
    }
  }
}

function disconnectDevice() {
  sessionEpoch++;
  invalidateDisplayWrite();
  device = null;
  deviceState = null;
  reading = null;
  connectButton.disabled = false;
  online = true;
  localConnectError = false;
  connectError = "";
  switchNotice = "";
  claimError = "";
  needsPairing = false;
  waitingForRetry = false;
  draftDecisionReason = "";
  draftCompatibility = null;
  explicitDraftSubmission = false;
  writeError = "";
  localDraftEdited = false;
  pendingSaveAnnouncement = false;
  if (saveAnnounceTimer !== null) {
    clearTimeout(saveAnnounceTimer);
    saveAnnounceTimer = null;
  }
  if (sending !== null) {
    clearTimeout(sending);
    sending = null;
  }
  rememberedDevice = null;
  rememberedPersisted = false;
  clearHandoff();
  if (preference("connection") !== null) savePreference("connection", null);
  deviceForm.hidden = false;
  deviceSession.hidden = true;
  simulation.hidden = false;
  deviceFeedback.textContent = "";
  updateEditor();
  initialPreviewConfig = cloneConfig(draft);
}

function connectKnownBanner(userGesture) {
  if (device && !needsPairing) return readDevice(userGesture);
  const options = { userGesture, keepSettingsOpen: true };
  if (localOrigin) return connectDevice(localOrigin, null, options);
  if (pendingHandoff) {
    if (!userGesture && handoffNeedsConfirmation()) return;
    return connectDevice(pendingHandoff.origin, null, {
      ...options, claim: pendingHandoff.code, fallback: pendingHandoff.fallback,
    });
  }
  if (rememberedDevice) {
    return connectDevice(rememberedDevice.origin, rememberedDevice.key, {
      ...options, fallback: rememberedDevice.fallback,
    });
  }
}

async function pollConnection() {
  syncRememberedConnection();
  if (device && !needsPairing) return readDevice();
  if (connectButton.disabled || Date.now() < nextRetry) return;
  if (localOrigin) return connectKnownBanner(false);
  if (location.protocol !== "https:" || needsPairing || !(rememberedDevice || pendingHandoff)) return;
  const epoch = sessionEpoch;
  const permission = await bannerDevice.localNetworkPermission();
  if (epoch !== sessionEpoch) return;
  if (permission !== permissionState) {
    permissionState = permission;
    updateEditor();
  }
  if (connectButton.disabled || Date.now() < nextRetry || (device && !needsPairing)) return;
  if (location.protocol !== "https:" || needsPairing || !(rememberedDevice || pendingHandoff)) return;
  if ((permission === "granted" || (permission === "unsupported" && rememberedDevice && !pendingHandoff)) &&
      !handoffNeedsConfirmation()) {
    await connectKnownBanner(false);
  }
}

;
"use strict";

function rgb(hex) {
  const color = Number.parseInt(hex.slice(1), 16);
  return [color >> 16, (color >> 8) & 255, color & 255];
}

function saturateRgb(channels, level) {
  if (!level) return channels;
  const high = Math.max(...channels);
  const low = Math.min(...channels);
  if (high === low) return channels;
  const factor = level === "low" ? 0.5 : level === "medium" ? 0.8 : 1;
  const span = high - low;
  return channels.map(channel => Math.round(high * (1 - factor * (high - channel) / span)));
}

const unlitLed = [24, 33, 25];

function mixRgb(first, second, amount) {
  return first.map((channel, index) => channel + (second[index] - channel) * amount);
}

function pixel(x, y, color, light) {
  if (x < 0 || x >= width || y < 0 || y >= height) return;
  context.fillStyle = `rgb(${color.map(channel => Math.round(channel * light)).join(",")})`;
  context.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
}

function trailPixel(x, y, color, weight, light) {
  if (x < 0 || x >= width || y < 0 || y >= height || weight <= 0) return;
  const rgbColor = unlitLed.map((floor, index) => {
    const target = Math.max(floor, color[index] * light);
    return Math.round(floor + (target - floor) * weight);
  });
  context.fillStyle = `rgb(${rgbColor.join(",")})`;
  context.fillRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
}

function messageGlyphColumns(text, left) {
  const columns = new Uint8Array(width);
  for (let index = 0; index < text.length; index++) {
    const start = left + index * 6;
    if (start + 5 <= 0 || start >= width) continue;
    const glyph = bannerFont[text[index]] ?? bannerFont["?"];
    for (let col = 0; col < glyph.length; col++) {
      const x = start + col;
      if (x >= 0 && x < width) columns[x] |= glyph[col];
    }
  }
  return columns;
}

function shimmerLight(cycle, x, y, strength) {
  const phase = (cycle + ((37 * x + 17 * y + 13 * x * y) & 63) / 64) % 1;
  const rise = 1 - Math.abs(2 * phase - 1);
  const glint = rise * rise * (3 - 2 * rise);
  return 1 - strength / 100 * (1 - glint);
}

function drawText(text, start, getColor, light, shifts) {
  for (let index = 0; index < text.length; index++) {
    const left = start + index * 6;
    if (left + 5 <= 0 || left >= width) continue;
    const glyph = bannerFont[text[index]] ?? bannerFont["?"];
    for (let x = 0; x < glyph.length; x++) {
      const column = left + x;
      if (column < 0 || column >= width || !glyph[x]) continue;
      const shift = shifts?.[column] ?? 0;
      for (let y = 0; y < height; y++) {
        if (glyph[x] & (1 << y)) pixel(column, Math.min(height - 1, y + shift), getColor(column, y, index), light);
      }
    }
  }
}

const inlineIconList = [
  { id: "heart", code: "h", symbol: "♥", label: "Heart",
    mono: [0b0110110, 0b1111111, 0b1111111, 0b0111110, 0b0011100, 0b0001000, 0],
    color: [".RR.RR.", "RPRRRRR", "RRRRRRR", ".RRRRR.", "..RRR..", "...R...", "......."] },
  { id: "arrow", code: "a", symbol: "→", label: "Arrow",
    mono: [0b0001000, 0b0000100, 0b0000010, 0b1111111, 0b0000010, 0b0000100, 0b0001000],
    color: ["...R...", "....R..", ".....R.", "RRRRRRR", ".....R.", "....R..", "...R..."] },
  { id: "snowflake", code: "f", symbol: "❄", label: "Snowflake",
    mono: [0b0010100, 0b0001000, 0b1001001, 0b0111110, 0b1001001, 0b0001000, 0b0010100],
    color: ["..I.I..", "...I...", "I..W..I", ".IWWWI.", "I..W..I", "...I...", "..I.I.."] },
  { id: "star", code: "s", symbol: "★", label: "Star",
    mono: [0b0001000, 0b0011100, 0b1111111, 0b0111110, 0b0110110, 0b1000001, 0],
    color: ["...Y...", "..YYY..", "YYYLYYY", ".YYLYY.", ".YY.YY.", "Y.....Y", "......."] },
  { id: "tree", code: "t", symbol: "🎄", label: "Tree",
    mono: [8, 28, 62, 28, 62, 127, 8],
    color: ["...Y...", "..GGG..", ".GRGYG.", "..GGG..", ".GGGRG.", "GGYGGGG", "...N..."] },
  { id: "gift", code: "g", symbol: "🎁", label: "Gift",
    mono: [34, 20, 127, 8, 62, 42, 62],
    color: [".Y...Y.", "..Y.Y..", "RRRYRRR", "...Y...", ".RRYRR.", ".R.Y.R.", ".RRYRR."] },
  { id: "bell", code: "b", symbol: "🔔", label: "Bell",
    mono: [8, 28, 34, 34, 34, 127, 8],
    color: ["...R...", "..YYY..", ".Y...Y.", ".Y...Y.", ".Y...Y.", "DDDDDDD", "...R..."] },
  { id: "ghost", code: "o", symbol: "👻", label: "Ghost",
    mono: [28, 62, 107, 107, 127, 127, 85],
    color: ["..SSS..", ".SSSSS.", "SS.S.SS", "SS.S.SS", "SSSSSSS", "SSSSSSS", "S.S.S.S"] },
  { id: "bat", code: "w", symbol: "🦇", label: "Bat",
    mono: [0, 34, 119, 127, 62, 20, 8],
    color: [".......", ".V...V.", "VV.V.VV", "VVEVEVV", ".VVVVV.", "..V.V..", "...V..."] },
  { id: "pumpkin", code: "p", symbol: "🎃", label: "Pumpkin",
    mono: [12, 8, 62, 85, 127, 85, 62],
    color: ["...GG..", "...G...", ".OOOOO.", "O.O.O.O", "OOOOOOO", "O.O.O.O", ".OOOOO."] },
];
const inlineIconById = Object.fromEntries(inlineIconList.map(icon => [icon.id, icon]));
const inlineIconByCode = Object.fromEntries(inlineIconList.map(icon => [icon.code, icon]));
const inlineIconBySymbol = Object.fromEntries(inlineIconList.map(icon => [icon.symbol, icon]));
const inlineIconColorPalette = {
  R: [255, 0, 0],
  P: [255, 200, 216],
  G: [0, 184, 32],
  N: [140, 59, 13],
  Y: [255, 208, 0],
  L: [255, 246, 160],
  D: [212, 138, 0],
  I: [102, 200, 255],
  W: [255, 255, 255],
  S: [245, 248, 255],
  V: [155, 77, 255],
  O: [255, 104, 0],
  E: [255, 224, 64],
};

function encodeMessageInput(displayText) {
  let out = "";
  for (const ch of String(displayText ?? "")) {
    const icon = inlineIconBySymbol[ch];
    out += icon ? `~${icon.code}` : ch;
  }
  return out;
}

function decodeMessageWire(wireText) {
  return String(wireText ?? "").replace(/~([hafstgbowp])/g, (_, code) => inlineIconByCode[code]?.symbol ?? `~${code}`);
}

function stripInlineIconsWire(wireText) {
  return String(wireText ?? "").replace(/~[hafstgbowp]/g, "");
}

function messageHasInlineIcons(wireText) {
  return /~[hafstgbowp]/.test(String(wireText ?? ""));
}

function uppercaseWireMessage(wireText) {
  const text = String(wireText ?? "");
  let out = "";
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "~" && i + 1 < text.length && inlineIconByCode[text[i + 1]]) {
      out += text[i] + text[i + 1];
      i++;
    } else {
      out += text[i].toUpperCase();
    }
  }
  return out;
}

function tokenizeWireMessage(wireText) {
  const text = String(wireText ?? "");
  const tokens = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "~" && i + 1 < text.length && inlineIconByCode[text[i + 1]]) {
      tokens.push({ type: "icon", icon: inlineIconByCode[text[i + 1]] });
      i++;
    } else {
      tokens.push({ type: "char", ch: text[i] });
    }
  }
  return tokens;
}

function inlineMessageWidth(wireText, includeIcons = true) {
  let total = 0;
  let any = false;
  for (const token of tokenizeWireMessage(wireText)) {
    if (token.type === "icon") {
      if (!includeIcons) continue;
      if (any) total += 1;
      total += paradeWidth;
      any = true;
    } else {
      if (any) total += 1;
      total += 5;
      any = true;
    }
  }
  return total;
}

function textWidth(text) {
  return text ? inlineMessageWidth(text, false) : 0;
}

const expressEngineWidth = 7;
const expressEngineOffset = expressEngineWidth + 2;

function expressLayout(state, text = state.message) {
  const words = stripInlineIconsWire(text).match(/[^ ]+/g) ?? [];
  const gap = state.settings.expressGap ?? 2;
  const carriageWidth = words.reduce((sum, word) => sum + textWidth(word), 0) +
    Math.max(0, words.length - 1) * gap;
  const engine = carriageWidth > 0 && (state.motion.speed > 0 || carriageWidth + expressEngineOffset <= width);
  const engineRight = state.motion.direction === "right";
  return {
    words, gap, carriageWidth, engine, engineRight,
    width: carriageWidth + (engine ? expressEngineOffset : 0),
    firstWordOffset: engine && !engineRight ? expressEngineOffset : 0,
  };
}

function hasLeadingIcon(state) {
  return bannerEffects.isParade(state.effect) ||
    (state.effect === "marquee" && (state.settings?.marqueeIcon ?? "none") !== "none");
}

function displayTextWidth(state, text = state.message) {
  if (state.effect === "north-pole-express") return expressLayout(state, text).width;
  if (state.effect === "marquee") {
    const pixels = inlineMessageWidth(text, true);
    if ((state.settings?.marqueeIcon ?? "none") !== "none") {
      return pixels ? pixels + paradeTextOffset : paradeWidth;
    }
    return pixels;
  }
  if (hasLeadingIcon(state) && !stripInlineIconsWire(text).trim()) return paradeWidth;
  const length = textWidth(text);
  if (hasLeadingIcon(state)) return length ? paradeTextOffset + length : paradeWidth;
  return length;
}

function usesRevealStages(effect) {
  return bannerEffects.isStageEffect(effect);
}

function textPagingFeature(effect) {
  if (usesRevealStages(effect)) return "reveal-paging";
  return effect === "marquee" || effect === "gradient" ? "paged-text" : null;
}

function advanceTextPage(state, count = 1) {
  if (animation.pages.length < 2) return;
  animation.pageIndex = (animation.pageIndex + count) % animation.pages.length;
  animation.textX = alignedTextX(state, animation.pages[animation.pageIndex]);
}

function splitTextPages(message) {
  const capacity = Math.floor((width + 1) / 6);
  const pages = [];
  let remaining = message.trim();
  while (remaining.length > capacity) {
    const space = remaining.lastIndexOf(" ", capacity);
    const end = space > 0 ? space : capacity;
    pages.push(remaining.slice(0, end).trimEnd());
    remaining = remaining.slice(end).trimStart();
  }
  if (remaining || !pages.length) pages.push(remaining);
  return pages;
}

function alignedTextX(state, text = state.message) {
  const space = width - displayTextWidth(state, text);
  if (state.motion.alignment === "left") return 0;
  if (state.motion.alignment === "right") return space;
  return Math.floor(space / 2);
}

;
"use strict";

function startAnimation(state) {
  return {
    time: 0,
    artTime: 0,
    artTravel: 0,
    textX: initialTextX(state),
    pages: [],
    pageIndex: 0,
    pagePhase: 0,
    snowPhase: 0,
    paradePhase: 0,
    canePhase: 0,
    treePhase: 0,
    gingerPhase: state.effect === "gingerbread-icing" && (state.settings?.gingerSpeed ?? 12) === 0 ? 0.55 : 0,
    bounceDirection: 1,
    passWait: null,
    turnHolding: false,
    turnElapsed: 0,
    rainbowPhase: 0,
    colorPulsePhase: 0,
    shimmerPhase: 0,
    breathPhase: 0,
    sinePhase: 0,
    counterPhase: 0,
    cipherProgress: 0,
    cipherHold: 0,
    cipherAges: Array(64).fill(-1),
    cipherUsingGate: false,
    scramblePhase: 0,
    typingCount: 1,
    typingStage: "typing",
    typingProgress: 0,
    typingCycle: 0,
    typingMistakeUsed: false,
    transitionPhase: paused ? "hold" : "enter",
    transitionProgress: 0,
    transitionHoldAge: 0,
    dropExitOrder: state.settings?.dropExitOrder ?? "together",
    radarPhase: paused ? "hold" : "enter",
    radarProgress: 0,
    radarEnterRight: state.settings?.radarDirection !== "left",
    rainPhase: paused ? "hold" : "enter",
    rainProgress: 0,
    rainCycle: 0,
    rainExitMode: state.settings?.rainExit ?? "dissolve",
    liquidStage: "fill",
    liquidProgress: 0,
  };
}

function typingTargetX(state, count = animation.typingCount, stage = animation.typingStage) {
  if (!canFollowTyping()) return alignedTextX(state);
  const cursor = state.settings.cursor;
  const cursorExtra = cursor === "hidden" ? -1 : cursor === "star" ? 5 : 3;
  // Reserve the final cursor throughout the pass. Only the ten-letter star drops its spacer.
  if (textWidth(state.message) <= width) {
    return Math.min(alignedTextX(state), Math.max(0, width - state.message.length * 6 - cursorExtra));
  }
  const visible = Math.min(state.message.length, count + (stage === "wrong" ? 1 : 0));
  if (stage === "gap" || visible <= 0) return 0;
  const needed = visible * 6 + cursorExtra;
  return needed > width ? width - needed : 0;
}

function initialTextX(state) {
  return state.effect === "typewriter" ? typingTargetX(state, 1, "typing") : alignedTextX(state);
}

function includeCipherTravel(travel, position, direction) {
  if (!travel) return;
  if (direction < 0) travel.left = Math.min(travel.left, position);
  else travel.right = Math.max(travel.right, position);
}

function turnPauseSeconds({ effect, motion, settings }) {
  return effect === "marquee" && motion.direction === "bounce" && motion.speed > 0
    ? (settings.turnPauseMs ?? 0) / 1000 : 0;
}

function advancePausedBounce(state, elapsed, pause) {
  const room = width - displayTextWidth(state);
  const left = Math.min(0, room);
  const right = Math.max(0, room);
  const speed = state.motion.speed;
  while (elapsed > 0) {
    if (animation.turnHolding) {
      const remaining = Math.max(0, pause - animation.turnElapsed);
      if (elapsed < remaining) {
        animation.turnElapsed += elapsed;
        return;
      }
      elapsed -= remaining;
      animation.turnHolding = false;
      animation.turnElapsed = 0;
    }

    // A live text edit can move the bounds. Travel to them without a visual jump.
    const nearest = Math.min(right, Math.max(left, animation.textX));
    if (animation.textX !== nearest) {
      const travel = Math.abs(nearest - animation.textX) / speed;
      if (elapsed < travel) {
        animation.textX += Math.sign(nearest - animation.textX) * speed * elapsed;
        return;
      }
      animation.textX = nearest;
      elapsed -= travel;
    }
    if (left === right) return;

    const edge = animation.bounceDirection > 0 ? right : left;
    const travel = Math.abs(edge - animation.textX) / speed;
    if (elapsed < travel) {
      animation.textX += animation.bounceDirection * speed * elapsed;
      return;
    }
    animation.textX = edge;
    elapsed -= travel;
    animation.bounceDirection = -animation.bounceDirection;
    animation.turnHolding = true;
  }
}

function advanceScroll(state, elapsed, travel) {
  const length = displayTextWidth(state);
  const { direction, speed } = state.motion;
  const step = speed * elapsed;
  if (direction === "left") {
    const edge = -length - 4;
    // Editing the text can shorten the offscreen part of the current pass.
    animation.textX = Math.max(edge, animation.textX) - step;
    if (animation.textX < edge) animation.textX += width - edge;
    animation.bounceDirection = -1;
    return;
  }
  if (direction === "right") {
    const edge = width + 4;
    animation.textX = Math.max(-length, animation.textX) + step;
    if (animation.textX >= edge) animation.textX -= edge + length;
    animation.bounceDirection = 1;
    return;
  }

  let current = animation.textX;
  let min = Math.min(0, width - length);
  let max = Math.max(0, width - length);
  if (travel && (!device || deviceState?.features?.includes("cipher-bounce-reveal"))) {
    const text = state.message.trim();
    if (text.length) {
      const firstCenter = (state.message.length - state.message.trimStart().length) * 6 + 2;
      const lastCenter = firstCenter + (text.length - 1) * 6;
      const gate = state.settings.cipherGate ?? 32;
      min = Math.min(min, gate - lastCenter - 1);
      max = Math.max(max, gate - firstCenter + 1);
    }
  }
  const span = max - min;
  const edge = Math.min(max, Math.max(min, animation.textX));
  const toEdge = edge - animation.textX;
  // New text can move the bounce boundary. Travel to it without a jump.
  if (Math.abs(toEdge) > step) {
    animation.textX += Math.sign(toEdge) * step;
    if (travel) travel.segments.push({ from: current, to: animation.textX });
    return;
  }
  if (toEdge !== 0) {
    if (travel) travel.segments.push({ from: current, to: edge });
    current = edge;
  }
  if (span === 0) {
    animation.textX = edge;
    if (travel && current !== edge) travel.segments.push({ from: current, to: edge });
    return;
  }
  const fromMin = edge - min;
  const phase = animation.bounceDirection > 0 ? fromMin : 2 * span - fromMin;
  const remaining = step - Math.abs(toEdge);
  if (travel) {
    let position = current;
    let directionSign = animation.bounceDirection;
    let budget = remaining;
    while (budget > 0) {
      const target = directionSign > 0 ? max : min;
      const distance = Math.abs(target - position);
      if (budget < distance) {
        const nextPosition = position + directionSign * budget;
        travel.segments.push({ from: position, to: nextPosition });
        position = nextPosition;
        budget = 0;
      } else {
        if (distance > 0) travel.segments.push({ from: position, to: target });
        position = target;
        budget -= distance;
        directionSign = -directionSign;
      }
    }
  }
  const next = (phase + remaining) % (2 * span);
  animation.textX = min + Math.min(next, 2 * span - next);
  animation.bounceDirection = next < span ? 1 : -1;
}

function advanceRepeatedScroll(state, elapsed) {
  const { direction, speed, pauseMs } = state.motion;
  const length = displayTextWidth(state);
  const leftward = direction === "left";
  const stepDirection = leftward ? -1 : 1;
  animation.bounceDirection = stepDirection;
  if (animation.passWait !== null) {
    animation.passWait += elapsed;
    const duration = pauseMs / 1000;
    if (animation.passWait < duration) return;
    elapsed = Math.min(elapsed, animation.passWait - duration);
    animation.passWait = null;
    animation.textX = leftward ? width : -length;
  }
  const edge = leftward ? -length : width;
  const untilExit = Math.max(0, (edge - animation.textX) * stepDirection) / speed;
  if (elapsed < untilExit) {
    animation.textX += stepDirection * speed * elapsed;
  } else {
    animation.textX = edge;
    animation.passWait = elapsed - untilExit;
  }
}

function advanceAnimation(state, elapsed) {
  animation.time += elapsed;
  if (state.effect === "holiday-heartbeat") {
    animation.artTime = (animation.artTime + elapsed * state.settings.pulseRate / 60) % 1;
    animation.artTravel = (animation.artTravel + elapsed * state.settings.borderSpeed) % 22;
  } else animation.artTime = (animation.artTime + elapsed) % 3600;
  if (state.effect === "toxic-slime") animation.artTravel = (animation.artTravel + elapsed * state.settings.dripSpeed) % 12;
  if (state.effect === "lightning") animation.artTravel = (animation.artTravel + elapsed * state.settings.strikeRate / 60) % 64;
  if (state.effect === "candy-corn") animation.artTravel = (animation.artTravel + elapsed * state.settings.flowSpeed) % (3 * state.settings.stripeWidth);
  if (state.effect === "aurora") animation.artTravel = (animation.artTravel + elapsed * state.settings.drift) % (1600 * Math.PI);
  if (state.effect === "comet") animation.artTravel = (animation.artTravel + elapsed * state.settings.travelSpeed) % (68 + state.settings.tailLength);
  if (animation.pages.length > 1 && !usesRevealStages(state.effect)) {
    animation.pagePhase += elapsed * 1000 / state.motion.pageMs;
    if (animation.pagePhase >= 1) {
      const pagesPassed = Math.floor(animation.pagePhase);
      animation.pagePhase -= pagesPassed;
      advanceTextPage(state, pagesPassed);
    }
  }
  const cipher = state.effect === "cipher";
  const positionReveal = cipher && usesCipherGate(state);
  const previousX = animation.textX;
  const wasWaiting = animation.passWait !== null;
  const travel = positionReveal ? { left: Infinity, right: -Infinity, segments: [] } : null;
  if (state.effect === "marquee") {
    animation.rainbowPhase = (animation.rainbowPhase + elapsed * (state.settings.colorSpeed ?? 24) / 60) % 1;
  } else if (state.effect === "rainbow-wave") {
    const direction = state.settings.waveDirection === "left" ? 1 : -1;
    const phase = animation.rainbowPhase + direction * elapsed * state.settings.waveSpeed / 60;
    animation.rainbowPhase = phase - Math.floor(phase);
  } else if (state.effect === "gradient") {
    animation.colorPulsePhase = (animation.colorPulsePhase + elapsed * 1000 / (state.settings.pulseMs ?? 2500)) % 1;
    animation.shimmerPhase = (animation.shimmerPhase + elapsed / 3.5) % 1;
    if (state.settings.pulse) {
      const breathMs = device && !deviceState?.features?.includes("gradient-breathing")
        ? Math.PI * 1000 : state.settings.breathMs ?? 3250;
      animation.breathPhase = (animation.breathPhase + elapsed * 1000 / breathMs) % 1;
    }
  } else if (state.effect === "sine-wave") {
    const { sineDirection, sineSpeed, counterSpeed } = state.settings;
    const direction = sineDirection === "left" ? 1 : -1;
    const phase = animation.sinePhase + direction * elapsed * sineSpeed / 60;
    const counter = animation.counterPhase - direction * elapsed * counterSpeed / 60;
    animation.sinePhase = phase - Math.floor(phase);
    animation.counterPhase = counter - Math.floor(counter);
  } else if (cipher) {
    if (positionReveal) {
      animation.scramblePhase = (animation.scramblePhase + elapsed * state.settings.scrambleRate) % 240;
    } else {
      const previous = animation.cipherProgress;
      advanceCipher(state.settings, elapsed);
      if (animation.cipherProgress < previous) animation.cipherAges.fill(-1);
    }
  } else if (bannerDevice.isTransition(state.effect)) {
    advanceTransition(state, elapsed);
  } else if (state.effect === "radar") {
    advanceRadar(state, elapsed);
  } else if (state.effect === "matrix-rain") {
    advanceMatrixRain(state, elapsed);
  } else if (state.effect === "liquid-fill") {
    advanceLiquidFill(state.settings, elapsed);
  } else if (state.effect === "snowfall") {
    animation.snowPhase = (animation.snowPhase + elapsed * state.settings.snowSpeed) % 10;
  } else if (bannerEffects.isParade(state.effect) && state.settings.paradeIcon === "rotate") {
    animation.paradePhase = (animation.paradePhase + elapsed / (state.settings.rotationSeconds ?? 3)) % paradeIcons.length;
  } else if (state.effect === "candy-cane") {
    animation.canePhase = (animation.canePhase + elapsed * state.settings.caneSpeed) % 240;
  } else if (state.effect === "tree-lights") {
    animation.treePhase = (animation.treePhase + elapsed * (state.settings.treeSpeed ?? 50) / 50) % 16;
  } else if (state.effect === "gingerbread-icing") {
    const next = animation.gingerPhase + elapsed * (state.settings.gingerSpeed ?? 12) / 60;
    animation.gingerPhase = next - Math.floor(next);
  }
  if (state.motion.speed > 0) {
    const pause = turnPauseSeconds(state);
    if (pause > 0) {
      advancePausedBounce(state, elapsed, pause);
    } else if (state.motion.repeat === "pause" && state.motion.direction !== "bounce") {
      advanceRepeatedScroll(state, elapsed);
    } else {
      advanceScroll(state, elapsed, travel);
    }
  } else if (state.effect === "typewriter" && state.message.length > 0) {
    advanceTypewriter(state, elapsed);
  }
  if (cipher && animation.passWait === null) {
    if (positionReveal && state.motion.direction !== "bounce") {
      const leftward = state.motion.direction === "left";
      const wrapped = state.motion.repeat === "continuous" &&
        (leftward ? animation.textX > previousX : animation.textX < previousX);
      if (wasWaiting || wrapped) animation.cipherAges.fill(-1);
      includeCipherTravel(travel, animation.textX, leftward ? -1 : 1);
    }
    updateCipherLocks(state, elapsed, travel);
  }
}

;
"use strict";

function setTypingStage(stage) {
  animation.typingStage = stage;
  animation.typingProgress = 0;
}

function restartTyping(state) {
  animation.typingCycle = (animation.typingCycle + 1) % 256;
  animation.typingCount = 1;
  animation.typingMistakeUsed = false;
  setTypingStage("typing");
  if (state) animation.textX = typingTargetX(state, 1, "typing");
}

function updateTypingFollow(state, elapsed) {
  const target = typingTargetX(state);
  if (!canFollowTyping() || state.settings.typingShift !== "smooth" || textWidth(state.message) <= width) {
    animation.textX = target;
    return;
  }
  const diff = target - animation.textX;
  if (Math.abs(diff) <= 0.12) {
    animation.textX = target;
    return;
  }
  const rate = Math.max(8, state.settings.speed * 2.4) * (animation.typingStage === "erasing" ? 1.54 : 1);
  animation.textX += diff * (1 - Math.exp(-rate * elapsed));
  if (Math.abs(target - animation.textX) <= 0.12) animation.textX = target;
}

function syncTypewriter(state) {
  const { message: text, settings } = state;
  if (!text.length) {
    animation.typingCount = 1;
    animation.typingMistakeUsed = false;
    setTypingStage("typing");
    animation.textX = alignedTextX(state);
    return;
  }
  animation.typingCount = Math.min(animation.typingCount, text.length);
  const stage = animation.typingStage;
  const pendingLetter = text[animation.typingCount] ?? "";
  if ((stage === "wrong" || stage === "correction") &&
      (settings.typingRhythm !== "human" || !/^[a-z]$/i.test(pendingLetter))) {
    setTypingStage("typing");
  } else if ((stage === "erasing" || (stage === "gap" && text.length > 1)) && settings.typingExit !== "backspace") {
    restartTyping(state);
  } else if (stage === "hold" && animation.typingCount < text.length) {
    setTypingStage("typing");
  }
  if (animation.typingStage === "typing" && animation.typingCount >= text.length) setTypingStage("hold");
}

function typingDuration(stage, settings, hash, previous) {
  const speed = settings.speed;
  switch (stage) {
    case "wrong": return Math.max(0.14, 0.9 / speed);
    case "correction": return Math.max(0.09, 0.65 / speed);
    case "hold": return 1.5;
    case "erasing": return 0.65 / speed;
    case "gap": return 0.25;
    default: {
      if (settings.typingRhythm !== "human") return 1 / speed;
      const punctuation = /[.,!?]/.test(previous ?? "") ? 1.1 : 0;
      return (0.75 + (hash % 11) * 0.05 + punctuation) / speed;
    }
  }
}

function advanceTypewriter(state, elapsed) {
  const { message: text, settings } = state;
  syncTypewriter(state);
  let chaseElapsed = elapsed;
  while (elapsed > 0) {
    const stage = animation.typingStage;
    const count = animation.typingCount;
    const hash = (count * 73 + animation.typingCycle * 37) % 101;
    const duration = typingDuration(stage, settings, hash, text[count - 1]);
    const remaining = Math.max(0, (1 - animation.typingProgress) * duration);
    if (elapsed < remaining) {
      animation.typingProgress += elapsed / duration;
      break;
    }
    elapsed -= remaining;
    switch (stage) {
      case "typing":
        if (settings.typingRhythm === "human" && !animation.typingMistakeUsed &&
            count >= 1 && hash % 10 === 5 && /^[a-z]$/i.test(text[count])) {
          animation.typingMistakeUsed = true;
          setTypingStage("wrong");
          break;
        }
        // A completed correction enters the intended letter just like a normal keystroke.
      case "correction":
        animation.typingCount++;
        setTypingStage(animation.typingCount >= text.length ? "hold" : "typing");
        break;
      case "wrong": setTypingStage("correction"); break;
      case "hold":
        if (settings.typingExit === "backspace") setTypingStage("erasing");
        else if (text.length === 1) setTypingStage("gap");
        else {
          restartTyping(state);
          chaseElapsed = elapsed;
        }
        break;
      case "erasing":
        animation.typingCount--;
        setTypingStage(animation.typingCount ? "erasing" : "gap");
        break;
      case "gap":
        restartTyping(state);
        chaseElapsed = elapsed;
        break;
    }
    syncTypewriter(state);
  }
  updateTypingFollow(state, chaseElapsed);
}

function advanceTransition(state, elapsed) {
  const { settings } = state;
  const duration = { enter: settings.enterMs / 1000, hold: settings.holdMs / 1000,
    exit: (settings.exitMs ?? settings.enterMs) / 1000, gap: 0.25 };
  const next = { enter: "hold", hold: settings.animatedExit ? "exit" : "gap", exit: "gap", gap: "enter" };
  if (!settings.animatedExit && animation.transitionPhase === "exit") {
    animation.transitionPhase = "gap";
    animation.transitionProgress = 0;
  }
  while (elapsed > 0) {
    const phase = animation.transitionPhase;
    const remaining = (1 - animation.transitionProgress) * duration[phase];
    const step = Math.min(elapsed, remaining);
    if (phase === "hold") animation.transitionHoldAge += step;
    if (elapsed < remaining) {
      animation.transitionProgress += step / duration[phase];
      return;
    }
    elapsed -= step;
    animation.transitionPhase = next[phase];
    animation.transitionProgress = 0;
    if (animation.transitionPhase === "hold") animation.transitionHoldAge = 0;
    if (state.effect === "drop-bounce" && animation.transitionPhase === "exit") {
      animation.dropExitOrder = settings.dropExitOrder ?? "together";
    }
    if (phase === "gap") advanceTextPage(state);
  }
}

function advanceRadar(state, elapsed) {
  const { settings } = state;
  const duration = {
    enter: (settings.enterMs ?? 1250) / 1000,
    hold: (settings.holdMs ?? 2500) / 1000,
    exit: (settings.exitMs ?? 1250) / 1000,
    gap: 0.25,
  };
  if (!settings.animatedExit && animation.radarPhase === "exit") {
    animation.radarPhase = "gap";
    animation.radarProgress = 0;
  }
  while (elapsed > 0) {
    const phase = animation.radarPhase;
    const remaining = Math.max(0, (1 - animation.radarProgress) * duration[phase]);
    if (elapsed < remaining) {
      animation.radarProgress += elapsed / duration[phase];
      return;
    }
    elapsed -= remaining;
    animation.radarProgress = 0;
    if (phase === "enter") {
      animation.radarPhase = "hold";
    } else if (phase === "hold") {
      animation.radarPhase = settings.animatedExit ? "exit" : "gap";
    } else if (phase === "exit") {
      animation.radarPhase = "gap";
    } else {
      animation.radarPhase = "enter";
      advanceTextPage(state);
      animation.radarEnterRight = settings.radarDirection === "alternate"
        ? !animation.radarEnterRight
        : settings.radarDirection !== "left";
    }
  }
}

function advanceMatrixRain(state, elapsed) {
  const { settings } = state;
  const duration = {
    enter: (settings.enterMs ?? 1500) / 1000,
    hold: (settings.holdMs ?? 2500) / 1000,
    exit: (settings.exitMs ?? 1250) / 1000,
    gap: 0.25,
  };
  while (elapsed > 0) {
    const phase = animation.rainPhase;
    const remaining = Math.max(0, (1 - animation.rainProgress) * duration[phase]);
    if (elapsed < remaining) {
      animation.rainProgress += elapsed / duration[phase];
      return;
    }
    elapsed -= remaining;
    animation.rainProgress = 0;
    if (phase === "enter") {
      animation.rainPhase = "hold";
    } else if (phase === "hold") {
      animation.rainExitMode = settings.rainExit ?? "dissolve";
      animation.rainPhase = animation.rainExitMode === "off" ? "gap" : "exit";
    } else if (phase === "exit") {
      animation.rainPhase = "gap";
    } else {
      animation.rainCycle = (animation.rainCycle + 1) & 0xffff;
      animation.rainPhase = "enter";
      advanceTextPage(state);
    }
  }
}

function liquidLevel() {
  switch (animation.liquidStage) {
    case "fill": return Math.min(1, Math.max(0, animation.liquidProgress));
    case "full-hold": return 1;
    case "drain": return 1 - Math.min(1, Math.max(0, animation.liquidProgress));
    case "base-hold": return 0;
  }
  return 0;
}

function advanceLiquidFill(settings, elapsed) {
  const holdTerminal = settings.fillEnd === "hold";
  const durations = {
    fill: (settings.fillMs ?? 2000) / 1000,
    "full-hold": (settings.fillHoldMs ?? 2000) / 1000,
    drain: (settings.drainMs ?? 1250) / 1000,
    "base-hold": 0.25,
  };
  const nextStage = {
    fill: "full-hold",
    "full-hold": "drain",
    drain: "base-hold",
    "base-hold": "fill",
  };
  while (elapsed > 0) {
    const stage = animation.liquidStage;
    if (stage === "full-hold" && holdTerminal) {
      animation.liquidProgress = 0;
      return;
    }
    const duration = durations[stage];
    const remaining = Math.max(0, (1 - animation.liquidProgress) * duration);
    if (elapsed < remaining) {
      animation.liquidProgress += elapsed / duration;
      return;
    }
    elapsed -= remaining;
    animation.liquidProgress = 0;
    animation.liquidStage = nextStage[stage];
  }
}

function usesCipherGate(state) {
  return state.motion.speed > 0 && supportsCipherPosition();
}

function cipherLockFadeSeconds(state) {
  return (state.settings.cipherLockMs ?? 220) / 1000;
}

function cipherRank(order, index, count) {
  const opposite = count - 1 - index;
  if (order === "outside-in") return Math.min(2 * index, 2 * opposite + 1);
  if (order === "reverse") return opposite;
  return index;
}

function updateCipherLocks(state, elapsed, travel) {
  const ages = animation.cipherAges;
  const gate = state.settings.cipherGate ?? 32;
  const count = travel ? 0 : state.message.replaceAll(" ", "").length;
  const completed = Math.floor(animation.cipherProgress * count);
  const bounce = state.motion.direction === "bounce";
  const fullBounce = !device || deviceState?.features?.includes("cipher-bounce-reveal");
  let index = 0;
  for (let slot = 0; slot < ages.length; slot++) {
    const glyph = state.message[slot];
    if (!glyph || glyph === " ") {
      ages[slot] = -1;
      continue;
    }
    const center = slot * 6 + 2;
    const locked = travel
      ? ages[slot] >= 0 || (bounce
        ? travel.segments.some(({ from, to }) => {
            const fromCol = Math.floor(from) + center;
            const toCol = Math.floor(to) + center;
            if (to < from) return fromCol >= gate + (fullBounce ? 0 : 1) && toCol <= gate;
            if (to > from) return fromCol <= gate - (fullBounce ? 0 : 1) && toCol >= gate;
            return false;
          })
        : Math.floor(travel.left) + center <= gate || Math.floor(travel.right) + center >= gate)
      : cipherRank(state.settings.cipherOrder, index, count) < completed;
    if (!locked) ages[slot] = -1;
    else if (ages[slot] < 0) ages[slot] = 0;
    else ages[slot] = Math.min(1.5, ages[slot] + elapsed);
    index++;
  }
}

function advanceCipher(settings, elapsed) {
  const duration = settings.decodeMs / 1000;
  const untilDecoded = (1 - animation.cipherProgress) * duration;
  let decoding = Math.min(elapsed, untilDecoded);
  animation.cipherProgress = elapsed >= untilDecoded ? 1 : animation.cipherProgress + decoding / duration;
  if (animation.cipherProgress === 1) {
    const holdBudget = elapsed - decoding;
    const untilRestart = Math.max(0, settings.holdMs / 1000 - animation.cipherHold);
    if (holdBudget >= untilRestart) {
      const nextDecode = holdBudget - untilRestart;
      decoding += nextDecode;
      animation.cipherProgress = nextDecode / duration;
      animation.cipherHold = 0;
    } else {
      animation.cipherHold += holdBudget;
    }
  }
  animation.scramblePhase = (animation.scramblePhase + decoding * settings.scrambleRate) % 240;
}

;
"use strict";

function rainbowColor(hue) {
  return [5, 3, 1].map(offset => {
    const channelPhase = (hue * 6 + offset) % 6;
    return 255 * (1 - Math.max(0, Math.min(channelPhase, 4 - channelPhase, 1)));
  });
}

function sineShiftAt(relative, settings) {
  const fullTurn = 2 * Math.PI;
  let wave = Math.sin(fullTurn * (relative + animation.sinePhase));
  if (settings.sineStyle === "ripple") {
    wave = 0.72 * wave + 0.28 * Math.sin(fullTurn * (2 * relative - animation.sinePhase));
  }
  return Math.round(settings.sineDepth * (0.5 + 0.5 * wave));
}

function drawSineWave(text, left, light, settings) {
  const color = rgb(settings.color);
  const shades = [];
  const shifts = [];
  const fullTurn = 2 * Math.PI;
  if (settings.sineWholeLetters) {
    const preserveGlyph = !device || deviceState?.features?.includes("sine-preserve-glyph");
    for (let index = 0; index < text.length; index++) {
      const glyphLeft = left + index * 6;
      let shift = sineShiftAt((glyphLeft + 2 - left) / settings.sineWidth, settings);
      if (preserveGlyph && shift) {
        const glyph = bannerFont[text[index]] ?? bannerFont["?"];
        const occupiedRows = glyph.reduce((mask, column) => mask | column, 0);
        const lastRow = 31 - Math.clz32(occupiedRows);
        shift = Math.min(shift, height - 1 - lastRow);
      }
      for (let offset = 0; offset < 5; offset++) {
        const x = glyphLeft + offset;
        if (x >= 0 && x < width) shifts[x] = shift;
      }
    }
  }
  for (let x = Math.max(0, left); x < Math.min(width, left + textWidth(text)); x++) {
    const relative = (x - left) / settings.sineWidth;
    if (!settings.sineWholeLetters) shifts[x] = sineShiftAt(relative, settings);
    if (settings.sineStyle === "counter") {
      const mix = settings.counterStrength / 100 * (0.5 + 0.5 * Math.cos(fullTurn * (relative + animation.counterPhase)));
      shades[x] = color.map(channel => channel + (255 - channel) * mix);
    }
  }
  drawText(text, left, x => shades[x] ?? color, light, shifts);
}

const cipherPools = { symbols: "?!*:.-", hex: "0123456789ABCDEF", digits: "0123456789" };

function drawCipher(text, left, light, state) {
  const settings = state.settings;
  const positionReveal = usesCipherGate(state);
  const count = text.replaceAll(" ", "").length;
  const completed = Math.floor(animation.cipherProgress * count);
  const resolved = rgb(settings.color);
  const lockColor = rgb(settings.cipherLockColor ?? "#bc85ff");
  const fadeSeconds = cipherLockFadeSeconds(state);
  const scrambled = rgb(settings.scrambleColor);
  const pool = cipherPools[settings.cipherSymbols];
  const step = Math.floor(animation.scramblePhase);
  const colors = [];
  let index = 0;
  const shown = Array.from(text, (glyph, position) => {
    if (glyph === " ") return glyph;
    const age = animation.cipherAges[position];
    const locked = positionReveal ? age >= 0 : cipherRank(settings.cipherOrder, index, count) < completed;
    const tint = settings.cipherAccent && supportsCipherPosition() && age >= 0
      ? 0.8 * Math.max(0, 1 - age / fadeSeconds) : 0;
    colors[position] = !locked ? scrambled : tint
      ? resolved.map((channel, component) => channel + (lockColor[component] - channel) * tint) : resolved;
    const symbol = pool[(index * 7 + step) % pool.length];
    index++;
    return locked ? glyph : symbol;
  }).join("");
  drawText(shown, left, (_, __, position) => colors[position], light);
}

function dropOffset(settings, index, first, last, phase, progress) {
  if (phase === "hold") return 0;
  const exiting = phase === "exit";
  const order = exiting ? animation.dropExitOrder : settings.dropOrder;
  const staggered = order !== "together" && last > first;
  const rank = order === "right" ? last - index : index - first;
  const spread = exiting ? 0.55 : settings.dropSpread === "tight" ? 0.25 : settings.dropSpread === "wide" ? 0.65 : 0.45;
  const step = staggered ? Math.max(0, Math.min(1, (progress - spread * rank / (last - first)) / (1 - spread))) : progress;
  if (exiting) return Math.round(8 * step ** 2);
  if (settings.dropLanding === "firm") return Math.round(-8 * (1 - step ** 2));
  if (step < 0.72) return Math.round(-8 * (1 - (step / 0.72) ** 2));
  return Math.round(-1.7 * Math.sin(Math.PI * (step - 0.72) / 0.28));
}

function drawZipper(text, start, light, settings) {
  const phase = animation.transitionPhase;
  if (phase === "gap") return;
  const amount = phase === "enter" ? animation.transitionProgress
    : phase === "exit" ? 1 - animation.transitionProgress : 1;
  if (amount <= 0) return;
  const left = Math.max(0, start);
  const right = Math.min(width, start + textWidth(text)) - 1;
  const span = Math.floor((right - left) / 2);
  const stagger = Math.max(1, span);
  const limit = amount * (4 * span + stagger);
  const outward = settings.zipperDirection === "outward";
  const checkerboard = settings.zipperPattern === "checkerboard";
  const columns = messageGlyphColumns(text, start);
  const color = rgb(settings.color);
  for (let x = left; x <= right; x++) {
    if (!columns[x]) continue;
    const depth = Math.min(x - left, right - x);
    const front = 4 * (outward ? span - depth : depth);
    for (let y = 0; y < height; y++) {
      const lane = (y + (checkerboard ? x : 0)) & 1;
      if ((columns[x] & (1 << y)) && front + lane * stagger <= limit) pixel(x, y, color, light);
    }
  }
}

function drawTransition(text, left, light, effect, settings) {
  const phase = animation.transitionPhase;
  if (phase === "gap") return;
  const progress = animation.transitionProgress;
  const color = rgb(settings.color);
  const drop = effect === "drop-bounce";
  const from = Math.max(0, left);
  const to = Math.min(width, left + textWidth(text));
  const first = Math.max(0, Math.ceil((-4 - left) / 6));
  const last = Math.min(text.length - 1, Math.floor((width - 1 - left) / 6));
  const sides = settings.curtainAxis === "sides";
  const seam = sides ? Math.floor((from + to) / 2) : 3;
  const distance = sides ? Math.max(seam - from, to - seam) : 5;
  const retreat = phase === "enter" ? 1 - progress : phase === "exit" ? progress : 0;
  const shift = Math.round(distance * retreat ** 2);
  const glow = effect === "curtain" && settings.seamGlow && phase === "hold"
    ? 0.25 * Math.max(0, 1 - animation.transitionHoldAge / 0.2) : 0;
  const accent = color.map((channel, index) => channel + ([255, 205, 142][index] - channel) * glow);

  for (let index = first; index <= last; index++) {
    const glyph = bannerFont[text[index]] ?? bannerFont["?"];
    const dy = drop ? dropOffset(settings, index, first, last, phase, progress) : 0;
    for (let column = 0; column < glyph.length; column++) {
      const x = left + 6 * index + column;
      if (x < from || x >= to) continue;
      const px = !drop && sides ? x + (x < seam ? -shift : shift) : x;
      if (px < from || px >= to) continue;
      for (let y = 0; y < height; y++) {
        if (!(glyph[column] & (1 << y))) continue;
        const py = !drop && !sides ? y + (y < seam ? -shift : shift) : y + dy;
        const position = sides ? x : y;
        pixel(px, py, position === seam - 1 || position === seam ? accent : color, light);
      }
    }
  }
}

const keyboardRows = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const asteriskCursor = [0x22, 0x14, 0x3e, 0x14, 0x22];

function nearbyLetter(letter) {
  const lower = letter.toLowerCase();
  const row = keyboardRows.find(keys => keys.includes(lower));
  if (!row) return letter;
  const index = row.indexOf(lower);
  const wrong = row[index === row.length - 1 ? index - 1 : index + 1];
  return letter === lower ? wrong : wrong.toUpperCase();
}

function drawTypewriter(text, left, light, settings) {
  if (animation.typingStage === "gap") return;
  const count = Math.min(text.length, animation.typingCount);
  let revealed = text.slice(0, count);
  if (animation.typingStage === "wrong" && count < text.length) revealed += nearbyLetter(text[count]);
  const color = rgb(settings.color);
  drawText(revealed, left, () => color, light);
  if (settings.cursor === "hidden" || animation.time % 0.8 >= 0.45) return;
  const cursor = { block: [0x7f, 0x7f, 0x7f], underline: [0x40, 0x40, 0x40], star: asteriskCursor }[settings.cursor];
  const tight = settings.cursor === "star" && text.length === 10 && revealed.length === 10;
  const cursorStart = left + revealed.length * 6 - (tight ? 1 : 0);
  const cursorColor = rgb(settings.cursorColor ?? settings.color);
  cursor.forEach((column, offset) => {
    for (let y = 0; y < 7; y++) {
      if (column & (1 << y)) pixel(cursorStart + offset, y, cursorColor, light);
    }
  });
}

;
"use strict";

const radarAfterglow = [1.0, 0.55, 0.35, 0.20, 0.10];
const classicRadarTrailColumns = 18;

function drawRadar(text, left, light, settings) {
  const phase = animation.radarPhase;
  if (phase === "gap" || !/\S/.test(text)) return;
  const columns = messageGlyphColumns(text, left);
  const textColor = rgb(settings.color);
  const beamColor = rgb(settings.radarBeamColor ?? "#50e7bf");
  const beamActive = phase === "enter" || phase === "exit";
  const classic = settings.radarLook === "classic";
  const afterglow = settings.radarTrail !== "sharp";
  const maxDist = afterglow ? 4 : 0;
  const enterRight = animation.radarEnterRight;
  const sweepRight = phase === "enter" ? enterRight : !enterRight;
  const step = Math.min(width - 1, Math.floor(Math.max(0, animation.radarProgress) * width));
  const headCol = sweepRight ? step : width - 1 - step;
  const warmGlow = [255, 196, 92];
  const exitGlow = classic && phase === "exit" ? mixRgb(textColor, warmGlow, 0.75) : null;

  for (let x = 0; x < width; x++) {
    const revealed = phase === "hold"
      || (phase === "enter" ? (enterRight ? x <= headCol : x >= headCol)
        : (enterRight ? x < headCol : x > headCol));
    const dist = sweepRight ? headCol - x : x - headCol;
    const hasBeam = beamActive && dist >= 0 && dist <= maxDist;
    const beamFactor = hasBeam ? radarAfterglow[dist] : 0;
    const bits = columns[x];
    if (classic) {
      const activeHead = beamActive && x === headCol;
      const glow = beamActive && afterglow && dist > 0 && dist <= classicRadarTrailColumns
        ? 0.88 * (1 - (dist - 1) / classicRadarTrailColumns) ** 2 : 0;
      const glyphColor = activeHead ? mixRgb(textColor, [255, 255, 255], 0.75)
        : glow > 0 ? mixRgb(textColor, warmGlow, glow) : textColor;
      for (let y = 0; y < height; y++) {
        if (bits & (1 << y)) {
          if (revealed || activeHead) pixel(x, y, glyphColor, light);
          else if (exitGlow && glow > 0) trailPixel(x, y, exitGlow, glow, light);
        } else if (activeHead) trailPixel(x, y, beamColor, 0.18, light);
      }
      continue;
    }
    for (let y = 0; y < height; y++) {
      const glyphLit = revealed && Boolean(bits & (1 << y));
      if (glyphLit) {
        pixel(x, y, hasBeam ? mixRgb(textColor, beamColor, dist === 0 ? 0.35 : 0.20 * beamFactor) : textColor, light);
      } else if (hasBeam) {
        if (dist === 0) pixel(x, y, beamColor, light);
        else trailPixel(x, y, beamColor, beamFactor, light);
      }
    }
  }
}

function dissolveRank(x, y, cycle) {
  let v = (((((y & 7) << 6) | (x & 63)) + ((cycle & 0xffff) * 197)) & 511);
  v ^= v >> 5;
  v = (v * 293) & 511;
  v ^= v >> 4;
  return (v * 173) & 511;
}

function drawMatrixRain(text, left, light, settings) {
  const phase = animation.rainPhase;
  if (phase === "gap" || !/\S/.test(text)) return;
  const columns = messageGlyphColumns(text, left);
  const textColor = rgb(settings.color);
  const rainColor = rgb(settings.rainColor ?? "#4bd173");
  const cycle = animation.rainCycle;
  const progress = Math.min(1, Math.max(0, animation.rainProgress));

  if (phase === "hold") {
    for (let x = 0; x < width; x++) {
      const bits = columns[x];
      if (!bits) continue;
      for (let y = 0; y < height; y++) {
        if (bits & (1 << y)) pixel(x, y, textColor, light);
      }
    }
    return;
  }

  if (phase === "exit") {
    if (animation.rainExitMode === "rain-down") {
      for (let x = 0; x < width; x++) {
        const bits = columns[x];
        if (!bits) continue;
        const delay = ((x * 29 + cycle * 17) & 15) * 0.024;
        const fall = Math.max(0, Math.min(1, (progress - delay) / 0.64));
        const shift = Math.floor(fall * (height + 2));
        const color = shift ? mixRgb(textColor, rainColor, Math.min(1, fall * 3)) : textColor;
        for (let y = 0; y < height; y++) {
          const source = y - shift;
          if (source >= 0 && (bits & (1 << source))) pixel(x, y, color, light);
          else if (shift && source >= -1 && (bits & (1 << (source + 1)))) trailPixel(x, y, rainColor, 0.45, light);
          else if (shift && source >= -2 && (bits & (1 << (source + 2)))) trailPixel(x, y, rainColor, 0.2, light);
        }
      }
      return;
    }
    if (animation.rainExitMode === "dissolve") {
      const threshold = Math.floor(progress * 512);
      for (let x = 0; x < width; x++) {
        const bits = columns[x];
        if (!bits) continue;
        for (let y = 0; y < height; y++) {
          if ((bits & (1 << y)) && dissolveRank(x, y, cycle) >= threshold) {
            pixel(x, y, textColor, light);
          }
        }
      }
      return;
    }
    if (animation.rainExitMode === "wash-out") {
      const sweep = progress * 10;
      const clearY = Math.floor(sweep);
      const washWeights = [0.50, 0.35, 0.18];
      for (let x = 0; x < width; x++) {
        const bits = columns[x];
        const washCol = bits !== 0 || (((x * 13 + cycle * 7) & 7) < 2);
        if (!bits && !washCol) continue;
        const stagger = ((x * 29 + cycle * 17) % 3) * 0.35;
        const dropY = Math.floor(sweep - stagger);
        for (let y = 0; y < height; y++) {
          if ((bits & (1 << y)) && y >= clearY) {
            pixel(x, y, textColor, light);
          } else if (washCol) {
            const dist = dropY - y;
            if (dist >= 0 && dist < washWeights.length) {
              trailPixel(x, y, rainColor, washWeights[dist], light);
            }
          }
        }
      }
    }
    return;
  }

  const density = settings.rainDensity ?? "medium";
  const baseHead = new Int8Array(width).fill(-1);
  const baseDone = new Uint8Array(width);
  const trails = Array.from({ length: width }, () => new Float32Array(height));
  const addTrail = (col, row, weight) => {
    if (row >= 0 && row < height && weight > trails[col][row]) trails[col][row] = weight;
  };
  for (let x = 0; x < width; x++) {
    const lane = x & 7;
    const slot = (((x >> 3) * 5) + lane * 3 + cycle * 7) & 7;
    const laneOffset = (lane * 5 + cycle * 3) & 7;
    const start = (laneOffset + slot * 9) / 80;
    const dur = 9 / 80;
    const localP = (progress - start) / dur;
    if (localP >= 1) {
      baseDone[x] = 1;
    } else if (localP >= 0) {
      const headRow = Math.floor(localP * 10);
      baseHead[x] = headRow;
      const colHash = (x * 29 + cycle * 17) & 7;
      const showTrail = columns[x] !== 0 || density === "high" ||
        (density === "medium" ? colHash < 5 : colHash < 2);
      if (showTrail) {
        addTrail(x, headRow, 1.0);
        addTrail(x, headRow - 1, 0.50);
        addTrail(x, headRow - 2, 0.17);
      }
    }
  }
  const extraLanes = density === "low" ? 0 : density === "high" ? 16 : 8;
  for (let k = 0; k < extraLanes; k++) {
    const offset = (k * 5 + cycle * 3) & 7;
    for (let w = 0; w < 4; w++) {
      const dStart = (offset + w * 18) / 80;
      const dDur = 18 / 80;
      const dLocalP = (progress - dStart) / dDur;
      if (dLocalP >= 0 && dLocalP < 1) {
        const col = (k * 17 + w * 23 + cycle * 13) & 63;
        const headRow = Math.floor(dLocalP * 10);
        addTrail(col, headRow, 1.0);
        addTrail(col, headRow - 1, 0.50);
        addTrail(col, headRow - 2, 0.17);
      }
    }
  }
  for (let x = 0; x < width; x++) {
    const bits = columns[x];
    for (let y = 0; y < height; y++) {
      const revealed = Boolean(bits & (1 << y)) && (baseDone[x] || (baseHead[x] >= 0 && y < baseHead[x]));
      if (revealed) {
        pixel(x, y, textColor, light);
      } else {
        const weight = trails[x][y];
        if (weight >= 1) pixel(x, y, rainColor, light);
        else if (weight > 0) trailPixel(x, y, rainColor, weight, light);
      }
    }
  }
}

function drawLiquidFill(text, left, light, settings) {
  if (!/\S/.test(text)) return;
  let minRow = height;
  let maxRow = -1;
  for (let index = 0; index < text.length; index++) {
    if (text[index] === " ") continue;
    const glyph = bannerFont[text[index]] ?? bannerFont["?"];
    for (let col = 0; col < glyph.length; col++) {
      const bits = glyph[col];
      if (!bits) continue;
      for (let y = 0; y < height; y++) {
        if (bits & (1 << y)) {
          if (y < minRow) minRow = y;
          if (y > maxRow) maxRow = y;
        }
      }
    }
  }
  if (maxRow < minRow) return;
  const base = rgb(settings.color);
  const fill = rgb(settings.fillColor);
  const level = liquidLevel();
  if (level <= 0) {
    drawText(text, left, () => base, light);
    return;
  }
  if (level >= 1) {
    drawText(text, left, () => fill, light);
    return;
  }
  const rows = maxRow - minRow + 1;
  const waterHeight = level * rows;
  if (settings.fillStyle === "swish") {
    const amplitude = Math.min(1.7, waterHeight, rows - waterHeight);
    const phase = animation.liquidProgress;
    const turn = 2 * Math.PI;
    const surface = Array.from({ length: width }, (_, x) => {
      const localX = x - left;
      const wave = 0.7 * Math.sin(turn * (localX / 27 - 1.6 * phase))
        + 0.3 * Math.cos(turn * (localX / 47 + 0.85 * phase));
      return waterHeight + amplitude * wave;
    });
    drawText(text, left, (x, y) => mixRgb(base, fill, Math.min(1, Math.max(0, surface[x] - (maxRow - y)))), light);
    return;
  }
  const rowColors = Array.from({ length: height }, (_, y) => {
    const mix = Math.min(1, Math.max(0, waterHeight - (maxRow - y)));
    return mixRgb(base, fill, mix);
  });
  drawText(text, left, (_, y) => rowColors[y], light);
}

function drawSnowfall(state, light) {
  const count = { low: 6, medium: 12, high: 18 }[state.settings.snowDensity];
  const strength = light * state.settings.snowLight / 100;
  const color = [245, 248, 255];
  for (let index = 0; index < count; index++) {
    const x = (index * 23 + 11) % width;
    const position = (animation.snowPhase + (index * 17 % 31) * 10 / 31) % 10 - 1;
    const y = Math.floor(position);
    const fraction = position - y;
    trailPixel(x, y, color, 1 - fraction, strength);
    trailPixel(x, y + 1, color, fraction, strength);
  }
}

function drawParadeIcon(left, state, light) {
  const { paradeIcon, iconColor } = state.settings;
  const pack = bannerEffects.packFor(state.effect);
  const names = pack ? Object.keys(pack.icons) : ["heart", "arrow", "snowflake"];
  const index = paradeIcon === "rotate" ? Math.floor(animation.paradePhase)
    : names.indexOf(paradeIcon);
  const color = rgb(iconColor);
  const rows = pack ? pack.icons[names[index]] : paradeIcons[index];
  rows.forEach((row, y) => {
    for (let x = 0; x < paradeWidth; x++) {
      if (row & (1 << (paradeWidth - 1 - x))) pixel(left + x, y, color, light);
    }
  });
}

;
"use strict";

function artColor(effect, x, y, t, colors, a, b) {
  const mix = (first, second, ratio) => first.map((value, i) => value + (second[i] - value) * ratio);
  const wave = phase => 0.5 + 0.5 * Math.sin(phase);
  const wrap = (value, period) => value - period * Math.floor(value / period);
  if (effect === "ribbon") {
    const christmas = colors[0][0] === 255 && colors[0][1] === 0 && colors[2][1] === 255;
    const u = wrap((x + 2 * Math.sin(y * .55 + t) - 6 * t) / a, 3);
    const index = Math.floor(u) % 3;
    const cut = christmas ? .8 : .6;
    const span = christmas ? .2 : .4;
    const edge = Math.max(0, (u - index - cut) / span);
    const base = mix(colors[index], colors[(index + 1) % 3], edge * edge * (3 - 2 * edge));
    const peak = Math.max(...base);
    if (christmas) {
      const pulse = .82 + .18 * (wave(x * .4 + y * .8 - t * 3) ** 6) * (b / 30);
      return base.map(value => value / peak * 255 * pulse);
    }
    const vivid = base.map(value => value / peak * 245);
    return mix(vivid, [255, 250, 225], b / 100 * wave(x * .4 + y * .8 - t * 3) ** 6);
  }
  if (effect === "pumpkin") {
    const flame = .62 * wave(t * 4.3 + x * .34) + .38 * wave(t * 7.1 - x * .19 + y * .5);
    const warmth = .48 + (y - 3) * b / 1000 + (flame - .5) * a / 125;
    return mix(colors[0], colors[1], Math.min(1, Math.max(0, warmth)));
  }
  if (effect === "aurora") {
    const u = (x + animation.artTravel) / 8;
    const ridge = 3.5 + b * (.31 * Math.sin(u) + .19 * Math.sin(u * 1.6 - .7 * t));
    const sky = mix(colors[0], colors[2], wave(u * .63 - .44 * t + y * .52));
    const glow = Math.exp(-((y - ridge) ** 2) * .48);
    return mix(sky, colors[1], glow).map(value => value * (.62 + .38 * glow));
  }
  if (effect === "comet") {
    const behind = wrap(animation.artTravel + 22, 68 + b) - x - (y - 3) * .6;
    const tail = Math.max(0, 1 - Math.abs(behind) / (behind < 0 ? 2 : b));
    return mix(mix(colors[0], colors[1], tail * tail), colors[2], Math.max(0, 1 - Math.abs(behind) / 2));
  }
  if (effect === "holiday-heartbeat") {
    const beat = Math.max(0, 1 - Math.abs(t - .15) * 8, .65 - Math.abs(t - .39) * 7);
    const edge = Math.max(0, 1 - Math.abs(wrap(x + y * .6 - animation.artTravel + 11, 22) - 11) / 2.5);
    return mix(colors[0].map(channel => channel * (.52 + .48 * beat)), colors[1], edge);
  }
  if (effect === "toxic-slime") {
    const gap = Math.abs(wrap(y - animation.artTravel + (x * 7 % 12) + 6, 12) - 6);
    return mix(colors[0], colors[1], .24 + .76 * Math.max(0, 1 - gap / (b + 1)));
  }
  if (effect === "lightning") {
    const strike = Math.floor(animation.artTravel);
    const phase = (animation.artTravel - strike) * 60 / a;
    const column = (30 + strike * 23) % 64 + (y * 3 % 5 - 2) * .6;
    const envelope = Math.max(0, 1 - Math.abs(phase - .32) / .32);
    const bolt = Math.max(0, 1 - Math.abs(x - column) / 4);
    return mix(colors[0], colors[1], bolt * envelope * b / 100);
  }
  if (effect === "candy-corn") {
    const stripe = wrap((y - animation.artTravel) / a, 3);
    const band = Math.floor(stripe) % 3;
    return mix(colors[band], colors[(band + 1) % 3], Math.max(0, (stripe - band - .75) * 4));
  }
  return colors[0];
}

// Extend only the bottom of each glyph column so the drips preserve counters.
function drawDrips(text, left, colors, size, light) {
  for (let index = 0; index < text.length; index++) {
    const columns = bannerFont[text[index]] ?? bannerFont["?"];
    for (let i = 0; i < 5; i++) {
      const x = left + index * 6 + i;
      if (!columns[i] || x < 0 || x >= width) continue;
      const bottom = 31 - Math.clz32(columns[i]);
      const length = Math.floor((animation.artTravel + x * 5) % 12);
      if (length > size) continue;
      for (let j = 1; j <= length && bottom + j < height; j++)
        pixel(x, bottom + j, colors[Number(j === length)], light);
    }
  }
}

function supportsSeasonalPrimaries(effect) {
  return !device || !deviceState?.effects?.includes(effect) ||
    deviceState.features?.includes("seasonal-primary-colors");
}

const candyCanePalettes = {
  classic: ["#ff0000", "#fffcf6"].map(rgb),
  peppermint: ["#ff0000", "#fffcf6", "#00c900", "#fffcf6"].map(rgb),
  "frost-blue": ["#3698ea", "#e6f7ff"].map(rgb),
};
const previousCandyCanePalettes = {
  ...candyCanePalettes,
  classic: ["#f33245", "#fff2e5"].map(rgb),
  peppermint: ["#f33245", "#fff2e5", "#34c98b", "#fff2e5"].map(rgb),
};

function drawCandyCane(text, left, light, settings) {
  const palettes = supportsSeasonalPrimaries("candy-cane") ? candyCanePalettes : previousCandyCanePalettes;
  const stops = palettes[settings.canePalette] ?? palettes.classic;
  const bandWidth = Math.max(1, settings.caneWidth ?? 2);
  drawText(text, left, (x, y) => {
    const band = Math.floor(((x - left) + y - animation.canePhase) / bandWidth);
    const stop = ((band % stops.length) + stops.length) % stops.length;
    return stops[stop];
  }, light);
}

const treeDeepForest = rgb("#004a10");
const treeClassicPine = rgb("#008008");
const treeBrightEmerald = rgb("#1cc828");
const treePalettes = {
  multicolor: ["#ff0000", "#00ff00", "#4285ff", "#ffe62e", "#ff8a26", "#bf54ff"].map(rgb),
  "warm-white": ["#ffd491"].map(rgb),
  frost: ["#8cd7ff", "#f5fcff"].map(rgb),
};
const previousTreeMulticolor = ["#ff3e53", "#53f351", "#4285ff", "#ffe62e", "#ff8a26", "#bf54ff"].map(rgb);
const legacyTreeMulticolor = ["#ff5757", "#ffd166", "#6cc8ff", "#ff81cc"].map(rgb);

function treeEvergreenColor(greenShade = 50) {
  if (greenShade <= 50) return mixRgb(treeDeepForest, treeClassicPine, greenShade / 50);
  return mixRgb(treeClassicPine, treeBrightEmerald, (greenShade - 50) / 50);
}

function supportsTreeFeature(feature) {
  return !device || !deviceState?.effects?.includes("tree-lights") || deviceState.features?.includes(feature);
}

function drawTreeLights(text, left, light, settings) {
  const palette = Object.hasOwn(treePalettes, settings.treePalette) ? settings.treePalette : "multicolor";
  const sixColors = palette === "multicolor" && supportsTreeFeature("tree-six-colors");
  const primaries = sixColors && supportsSeasonalPrimaries("tree-lights");
  const evergreen = treeEvergreenColor(settings.treeGreenShade ?? 50);
  const textColor = supportsTreeFeature("tree-text-headroom") ? evergreen.map(channel => channel * 0.8) : evergreen;
  let stops = treePalettes[palette];
  if (palette === "multicolor" && !primaries) stops = sixColors ? previousTreeMulticolor : legacyTreeMulticolor;
  const density = settings.treeDensity ?? "balanced";
  const glow = (settings.treeGlow ?? 75) / 100;
  let eligibleOrdinal = 0;
  for (let i = 0; i < text.length; i++) {
    const glyph = bannerFont[text[i]] ?? bannerFont["?"];
    const lit = [];
    for (let y = 0; y < height; y++) {
      for (let col = 0; col < glyph.length; col++) {
        if (glyph[col] & (1 << y)) lit.push([col, y]);
      }
    }
    const litCount = lit.length;
    const eligible = litCount >= 3;
    const ordinal = eligible ? eligibleOrdinal++ : -1;
    const glyphX = left + i * 6;
    if (glyphX + 5 <= 0 || glyphX >= width) continue;

    const bulbPixels = new Map();
    if (eligible && (density !== "sparse" || ordinal % 2 === 0)) {
      const p0 = (13 * i + 7) % litCount;
      const selected = [p0];
      const maxBulbs = density === "full"
        ? (litCount >= 15 ? 3 : litCount >= 10 ? 2 : 1)
        : density === "balanced" ? (litCount >= 16 ? 2 : 1) : 1;
      const minDist = density === "full" ? 2 : 3;
      for (let target = 1; target < maxBulbs; target++) {
        const start = (p0 + target * Math.ceil(litCount / maxBulbs)) % litCount;
        for (let step = 0; step < litCount; step++) {
          const idx = (start + step) % litCount;
          const [c1, r1] = lit[idx];
          const farEnough = selected.every(prev => {
            const [c0, r0] = lit[prev];
            return Math.abs(c1 - c0) + Math.abs(r1 - r0) >= minDist;
          });
          if (farEnough) {
            selected.push(idx);
            break;
          }
        }
      }
      for (let b = 0; b < selected.length; b++) {
        const cycle = animation.treePhase * (3 + (i + 2 * b) % 3) / 16 + ((7 * i + 5 * b) % 16) / 16;
        const p = (1 - Math.cos(2 * Math.PI * cycle)) / 2;
        const blend = glow * (0.15 + 0.85 * p * p);
        // Each pair of eligible glyphs introduces both halves of the palette. Sparse keeps the first of each pair.
        const colorIndex = palette === "multicolor" ? Math.floor(ordinal / 2) + 3 * (ordinal % 2) + 2 * b : i + Math.floor(i / 2) + b;
        const stop = stops[colorIndex % stops.length];
        const weight = Math.min(1, 1.4 * blend);
        const gain = 0.50 + 0.50 * blend;
        const color = textColor.map((base, channel) => base + (stop[channel] * gain - base) * weight);
        bulbPixels.set(selected[b], color);
      }
    }

    for (let k = 0; k < litCount; k++) {
      const [col, y] = lit[k];
      const column = glyphX + col;
      if (column < 0 || column >= width) continue;
      pixel(column, y, bulbPixels.get(k) ?? textColor, light);
    }
  }
}

const gingerCookieDefault = "#a84a10";
const gingerPalettes = {
  vanilla: rgb("#fff2db"),
  mint: rgb("#a9ffd5"),
  berry: rgb("#ff96c3"),
};
const gingerSprinkleColors = ["#ff0000", "#00ff00"].map(rgb);
const previousGingerSprinkleColors = ["#ff334c", "#47f65a"].map(rgb);

function drawGingerbreadIcing(text, left, light, settings) {
  const gingerCookie = rgb(settings.gingerCookieColor ?? gingerCookieDefault);
  const icingColor = gingerPalettes[settings.gingerPalette] ?? gingerPalettes.vanilla;
  const sprinkleColors = supportsSeasonalPrimaries("gingerbread-icing") ? gingerSprinkleColors : previousGingerSprinkleColors;
  const wantSprinkles = Boolean(settings.gingerSprinkles);
  let nonSpaceOrdinal = 0;

  for (let i = 0; i < text.length; i++) {
    if (text[i] === " ") continue;
    const ordinal = nonSpaceOrdinal++;
    const glyph = bannerFont[text[i]] ?? bannerFont["?"];

    const candidates = [];
    for (let col = 0; col < glyph.length; col++) {
      const bits = glyph[col];
      for (let y = 0; y < height; y++) {
        if ((bits & (1 << y)) && (y === 0 || !(bits & (1 << (y - 1))))) {
          candidates.push(col * height + y);
        }
      }
    }

    let sprinkleCell = -1;
    if (wantSprinkles) {
      let litCount = 0;
      for (let y = 0; y < height; y++) {
        for (let col = 0; col < glyph.length; col++) {
          const bits = glyph[col];
          if (!(bits & (1 << y))) continue;
          litCount++;
          if (sprinkleCell === -1 && y > 0 && (bits & (1 << (y - 1)))) {
            sprinkleCell = col * height + y;
          }
        }
      }
      if (litCount < 12) sprinkleCell = -1;
    }

    const glyphX = left + i * 6;
    if (glyphX + 5 <= 0 || glyphX >= width) continue;

    const raw = animation.gingerPhase + (ordinal % 6) / 24;
    const localPhase = raw - Math.floor(raw);
    let activeCount;
    let icingBlend;
    let sprinkleBlend;
    if (localPhase < 0.50) {
      activeCount = Math.floor((localPhase / 0.50) * candidates.length);
      icingBlend = 1;
      sprinkleBlend = 0;
    } else if (localPhase < 0.80) {
      activeCount = candidates.length;
      icingBlend = 1;
      sprinkleBlend = 1;
    } else {
      activeCount = candidates.length;
      const t = (localPhase - 0.80) / 0.20;
      const s = t * t * (3 - 2 * t);
      icingBlend = 1 - s;
      sprinkleBlend = icingBlend;
    }

    const activeIcing = new Set(candidates.slice(0, activeCount));
    const icingStepColor = icingBlend === 1 ? icingColor : mixRgb(gingerCookie, icingColor, icingBlend);
    const sprinkleColor = sprinkleColors[ordinal % 2];
    const sprinkleStepColor = sprinkleBlend === 1 ? sprinkleColor : mixRgb(gingerCookie, sprinkleColor, sprinkleBlend);

    for (let col = 0; col < glyph.length; col++) {
      const column = glyphX + col;
      if (column < 0 || column >= width) continue;
      const bits = glyph[col];
      for (let y = 0; y < height; y++) {
        if (!(bits & (1 << y))) continue;
        const cellKey = col * height + y;
        let color = gingerCookie;
        if (activeIcing.has(cellKey)) color = icingStepColor;
        else if (cellKey === sprinkleCell && sprinkleBlend > 0) color = sprinkleStepColor;
        pixel(column, y, color, light);
      }
    }
  }
}

const expressPalettes = {
  classic: ["#ff0000", "#00ff00", "#ffe62e"].map(rgb),
  frost: ["#4285ff", "#7fe8ff", "#e8faff"].map(rgb),
  candy: ["#ff4672", "#ff96c3", "#fff2db"].map(rgb),
};
const previousExpressClassic = ["#ff3e53", "#53f351", "#ffe62e"].map(rgb);
const expressEngine = [
  ".......",
  ".2...11",
  ".2..131",
  ".111111",
  "3111111",
  "1111111",
  ".2...2.",
  ".......",
];

function drawExpress(text, state, left, light) {
  const layout = expressLayout(state, text);
  if (!layout.carriageWidth) return;
  const classic = supportsSeasonalPrimaries("north-pole-express") ? expressPalettes.classic : previousExpressClassic;
  const colors = state.settings.expressPalette === "classic" ? classic : expressPalettes[state.settings.expressPalette] ?? classic;
  const wheelStep = Number(left % 2 !== 0);
  if (layout.engine) {
    const engineLeft = left + (layout.engineRight ? layout.carriageWidth + 2 : 0);
    const enginePixel = (x, y, color) => {
      pixel(engineLeft + (layout.engineRight ? expressEngineWidth - 1 - x : x), y, color, light);
    };
    expressEngine.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== ".") enginePixel(x, y, colors[Number(row[x]) - 1]);
      }
    });
    enginePixel(1 + wheelStep, height - 1, colors[2]);
    enginePixel(5 + wheelStep, height - 1, colors[2]);
    if (state.settings.expressSteam) {
      const steamBright = [245, 248, 255];
      const steamTrail = [220, 230, 240];
      enginePixel(1, 0, steamBright);
      enginePixel(2, 0, steamBright);
      enginePixel(3 + wheelStep, 0, steamTrail.map(v => v * 0.65));
      if (wheelStep) {
        enginePixel(4, 0, steamTrail.map(v => v * 0.65));
        enginePixel(2, 1, steamTrail.map(v => v * 0.65));
      } else {
        enginePixel(3, 1, steamTrail.map(v => v * 0.65));
      }
    }
    if (state.settings.expressCouplers ?? true) {
      const couplerStart = layout.engineRight ? engineLeft - 2 : engineLeft + expressEngineWidth;
      for (let dx = 0; dx < 2; dx++) pixel(couplerStart + dx, 5, colors[2], light);
    }
  }

  let carLeft = left + layout.firstWordOffset;
  layout.words.forEach((word, index) => {
    const carWidth = textWidth(word);
    if (index > 0 && (state.settings.expressCouplers ?? true)) {
      for (let dx = 0; dx < layout.gap; dx++) pixel(carLeft - layout.gap + dx, 5, colors[2], light);
    }
    if (carLeft + carWidth > 0 && carLeft < width) {
      drawText(word, carLeft, () => colors[index % colors.length], light);
      const farWheel = carWidth - 2;
      const nearWheel = Math.floor(farWheel / 4);
      for (const offset of [nearWheel + wheelStep, farWheel - nearWheel + wheelStep]) {
        const glyph = bannerFont[word[Math.floor(offset / 6)]] ?? bannerFont["?"];
        const col = offset % 6;
        if (col === 5 || !(glyph[col] & (1 << (height - 1)))) {
          pixel(carLeft + offset, height - 1, colors[2], light);
        }
      }
    }
    carLeft += carWidth + layout.gap;
  });
}

;
"use strict";

function drawMarqueeIconById(iconId, left, state, light) {
  const icon = inlineIconById[iconId];
  if (!icon) return;
  if ((state.settings?.marqueeIconColorMode ?? "single") === "full") {
    icon.color.forEach((row, y) => {
      for (let x = 0; x < paradeWidth; x++) {
        const code = row[x];
        if (code !== ".") pixel(left + x, y, inlineIconColorPalette[code], light);
      }
    });
    return;
  }
  const color = rgb(state.settings?.marqueeIconColor ?? "#ff778f");
  icon.mono.forEach((row, y) => {
    for (let x = 0; x < paradeWidth; x++) {
      if (row & (1 << (paradeWidth - 1 - x))) pixel(left + x, y, color, light);
    }
  });
}

function drawMarqueeInline(wireText, left, state, light) {
  const { settings } = state;
  const leading = (settings.marqueeIcon ?? "none") !== "none";
  if (leading) drawMarqueeIconById(settings.marqueeIcon, left, state, light);
  let cursorX = leading ? left + paradeTextOffset : left;
  const rainbow = settings.colorMode === "rainbow";
  const solidColor = rgb(settings.color);
  const tokens = tokenizeWireMessage(wireText);
  tokens.forEach((token, itemIndex) => {
    if (token.type === "icon") {
      drawMarqueeIconById(token.icon.id, cursorX, state, light);
      cursorX += paradeWidth + 1;
      return;
    }
    if (cursorX + 5 > 0 && cursorX < width && token.ch !== " ") {
      const color = rainbow ? rainbowColor(animation.rainbowPhase + itemIndex / 12) : solidColor;
      const glyph = bannerFont[token.ch] ?? bannerFont["?"];
      for (let col = 0; col < glyph.length; col++) {
        const x = cursorX + col;
        if (x < 0 || x >= width || !glyph[col]) continue;
        for (let y = 0; y < height; y++) {
          if (glyph[col] & (1 << y)) pixel(x, y, color, light);
        }
      }
    }
    cursorX += 6;
  });
}

function drawEffect(text, state, light) {
  const { settings, effect } = state;
  const left = Math.floor(animation.textX);

  const style = bannerEffects.styleFor(effect);
  if (style) {
    const colors = style.colors[style.palettes.indexOf(settings.artPalette)].map(rgb);
    const [a, b] = style.controls.map(([key]) => settings[key]);
    if (effect === "toxic-slime") drawDrips(text, left, colors, b, light);
    drawText(text, left, (x, y) => artColor(effect, x, y, animation.artTime, colors, a, b), light);
    return;
  }
  if (effect === "marquee") {
    drawMarqueeInline(text, left, state, light);
    return;
  }
  if (effect === "gradient") {
    const start = rgb(settings.start);
    const end = rgb(settings.end);
    const colorSpan = Math.max(textWidth(text) - 1, 1);
    const breath = settings.pulse
      ? 1 - (settings.breathDepth ?? 70) / 100 * (1 - Math.cos(animation.breathPhase * 2 * Math.PI)) / 2 : 1;
    const colorPulse = settings.direction === "color-pulse"
      ? (1 - Math.cos(animation.colorPulsePhase * 2 * Math.PI)) / 2 : null;
    const fixed = settings.gradientAnchor === "display";
    drawText(text, left, (x, y) => {
      const ratio = colorPulse ?? (settings.direction === "vertical" ? Math.min(y / 6, 1)
        : fixed ? x / (width - 1) : (x - left) / colorSpan);
      const glint = settings.gradientShimmer ? shimmerLight(animation.shimmerPhase, x, y, settings.shimmerStrength) : 1;
      return start.map((component, index) => (component + (end[index] - component) * ratio) * glint);
    }, light * breath);
    return;
  }
  if (effect === "rainbow-wave") {
    const saturation = settings.waveSaturation / 100;
    const anchor = settings.waveAnchor === "display" ? 0 : left;
    const hueOffset = (settings.waveOffset ?? 0) / 360;
    drawText(text, left, x => rainbowColor(animation.rainbowPhase + hueOffset + (x - anchor) / settings.waveWidth)
      .map(component => 255 + (component - 255) * saturation), light);
    return;
  }
  if (effect === "multi-color") {
    const count = settings.colorCount;
    const saturation = !device || deviceState?.features?.includes("multi-color-saturation")
      ? settings.colorSaturation ?? "high" : null;
    const colors = Array.from({ length: count }, (_, index) =>
      saturateRgb(rgb(settings["color" + (index + 1)]), saturation));
    const mirror = settings.colorPattern === "mirror";
    const period = mirror ? 2 * count - 2 : count;
    let colorIndex = -1;
    let followsSpace = true;
    const letters = Array.from(text, glyph => {
      const space = glyph === " ";
      if (!space && (followsSpace || settings.colorGrouping === "letter")) colorIndex++;
      followsSpace = space;
      const step = Math.max(0, colorIndex) % period;
      return colors[mirror && step >= count ? period - step : step];
    });
    drawText(text, left, (_, __, index) => letters[index], light);
    return;
  }
  if (effect === "sine-wave") {
    drawSineWave(text, left, light, settings);
    return;
  }
  if (effect === "cipher") {
    drawCipher(text, left, light, state);
    return;
  }
  if (bannerDevice.isTransition(effect)) {
    if (effect === "zipper") drawZipper(text, left, light, settings);
    else drawTransition(text, left, light, effect, settings);
    return;
  }
  if (effect === "radar") {
    drawRadar(text, left, light, settings);
    return;
  }
  if (effect === "matrix-rain") {
    drawMatrixRain(text, left, light, settings);
    return;
  }
  if (effect === "liquid-fill") {
    drawLiquidFill(text, left, light, settings);
    return;
  }
  if (effect === "snowfall" || bannerEffects.isParade(effect)) {
    if (bannerEffects.isParade(effect)) drawParadeIcon(left, state, light);
    if (!bannerEffects.isParade(effect) || text.trim()) {
      const color = rgb(settings.color);
      drawText(text, bannerEffects.isParade(effect) ? left + paradeTextOffset : left, () => color, light);
    }
    return;
  }
  if (effect === "candy-cane") {
    drawCandyCane(text, left, light, settings);
    return;
  }
  if (effect === "tree-lights") {
    drawTreeLights(text, left, light, settings);
    return;
  }
  if (effect === "gingerbread-icing") {
    drawGingerbreadIcing(text, left, light, settings);
    return;
  }
  if (effect === "north-pole-express") {
    drawExpress(text, state, left, light);
    return;
  }

  drawTypewriter(text, left, light, settings);
}

// A synchronous snapshot uses the same drawing code, with its own clock and surface.
function lookThumbnail(look) {
  const sample = document.createElement("canvas");
  sample.width = canvas.width;
  sample.height = canvas.height;
  sample.className = "look-thumbnail";
  sample.setAttribute("aria-hidden", "true");
  const surface = sample.getContext?.("2d");
  if (!surface) return null;
  const live = { context, animation };
  try {
    const state = { ...look.appearance, enabled: true, brightness: 100, allCaps: false,
      message: look.message?.trim() ? look.message : "Banner" };
    context = surface;
    animation = startAnimation(state);
    for (let i = 0; i < 18; i++) advanceAnimation(state, 0.05);
    if (state.motion?.speed > 0) {
      animation.textX = Math.max(0, Math.floor((width - textWidth(state.message)) / 2));
      animation.passWait = null;
    }
    paint(state);
    return sample;
  } finally {
    ({ context, animation } = live);
  }
}

function paint(display = previewState()) {
  if (!context) return;
  context.fillStyle = "#080c09";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#182119";
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      context.fillRect(x * cell + 3, y * cell + 3, 6, 6);
    }
  }

  if (display.effect === "cipher" && usesCipherGate(display) && display.enabled && display.brightness > 0) {
    context.fillStyle = "#667486";
    context.fillRect((display.settings.cipherGate ?? 32) * cell + cell / 2, 0, 1, canvas.height);
  }
  const page = animation.pages[animation.pageIndex] ?? display.message;
  const rawText = display.effect === "marquee" ? page : stripInlineIconsWire(page);
  const text = display.allCaps ? uppercaseWireMessage(rawText) : rawText;
  if (!display.enabled || display.brightness === 0) return;
  // Give dim pixels contrast on screen before applying fades and relative effect brightness.
  const light = Math.sqrt(display.brightness / 100);
  if (display.effect === "snowfall") drawSnowfall(display, light);
  const showContent = text.length || hasLeadingIcon(display) || (display.effect === "marquee" && messageHasInlineIcons(page));
  if (showContent && animation.passWait === null) drawEffect(text, display, light);
}

function animate(timestamp) {
  const elapsed = lastTick === 0 ? 0 : Math.min(0.1, (timestamp - lastTick) / 1000);
  lastTick = timestamp;
  if (!paused) {
    advanceAnimation(previewState(), elapsed);
    if ((!hasCombinedPreview || previewMode === "preview") && timestamp - lastPaint >= 16) {
      paint();
      lastPaint = timestamp;
    }
  }
  window.requestAnimationFrame(animate);
}

;
"use strict";

const width = 64;
const height = 8;
const cell = 12;

const editor = document.querySelector("#editor");
const message = document.querySelector("#message");
const count = document.querySelector("#count");
const messageError = document.querySelector("#message-error");
const brightness = document.querySelector("#brightness");
const allCaps = document.querySelector("#all-caps");
const enabled = document.querySelector("#enabled");
const canvas = document.querySelector("#matrix");
let context = canvas.getContext("2d");
const previewEl = document.querySelector(".preview");
const previewHeading = document.querySelector("#preview-heading");
const previewDimensions = document.querySelector("#preview-dimensions");
const previewEditPanel = document.querySelector("#preview-edit-panel");
const previewCanvasPanel = document.querySelector("#preview-canvas-panel");
const studioFamily = document.querySelector("#studio-family");
const studioFamilyInput = document.querySelector("#studio-family-input");
const stageTitle = document.querySelector("#stage-title");
const stageStatus = document.querySelector("#stage-status");
const status = document.querySelector("#status");
const mainConnectionStatus = document.querySelector("#main-connection-status");
const connectionStateLabel = document.querySelector("#connection-state-label");
const appConnectionSummary = document.querySelector("#app-connection-summary");
const appConnectionOpen = document.querySelector("#app-connection-open");
const bannerNameForm = document.querySelector("#banner-name-form");
const bannerNameInput = document.querySelector("#banner-name-input");
const bannerNameStatus = document.querySelector("#banner-name-status");
const bannerReady = document.querySelector("#banner-ready");
const bannerDetails = document.querySelector("#banner-details");
const bannerDetailAddress = document.querySelector("#banner-detail-address");
const bannerDetailHost = document.querySelector("#banner-detail-host");
const forgetBanner = document.querySelector("#disconnect-device");
const forgetBannerConfirmation = document.querySelector("#disconnect-confirmation");
const settingsTitle = document.querySelector("#settings-title");
const connectionAnnouncer = document.querySelector("#connection-announcer");
const installApp = document.querySelector("#install-app");
const previewLivePill = document.querySelector("#preview-live-pill");
const previewRecovery = document.querySelector("#preview-recovery");
const previewRecoveryText = document.querySelector("#preview-recovery-text");
const previewApplyDraft = document.querySelector("#preview-apply-draft");
const previewUseBanner = document.querySelector("#preview-use-banner");
const previewRetrySave = document.querySelector("#preview-retry-save");
const quickPower = document.querySelector("#quick-power");
const quickCaps = document.querySelector("#quick-caps");
const messagePreviewNote = document.querySelector("#message-preview-note");
const messageDraftNote = document.querySelector("#message-draft-note");
const effectCapabilityNote = document.querySelector("#effect-capability-note");
const firstConnection = document.querySelector("#first-connection");
const firstConnectionError = document.querySelector("#first-connection-error");
const connectPathHome = document.querySelector("#connect-path-home");
const connectPathSetup = document.querySelector("#connect-path-setup");
const cardSuffix = document.querySelector("#card-suffix");
cardSuffix?.addEventListener("input", () => {
  const link = document.querySelector("#card-editor");
  if (!link) return;
  const suffix = cardSuffix.value.trim().toLowerCase();
  link.hidden = !/^[0-9a-f]{4}$/.test(suffix);
  if (link.hidden) link.removeAttribute("href");
  else link.href = "http://banner-" + suffix + ".local/";
});
const connectHomeStep = document.querySelector("#connect-home-step");
const connectHomeCopy = document.querySelector("#connect-home-copy");
const firstLocalEditor = document.querySelector("#first-local-editor");
const firstLocalHostname = document.querySelector("#first-local-hostname");
const connectSetupStep = document.querySelector("#connect-setup-step");
const connectHotspotName = document.querySelector("#connect-hotspot-name");
const connectionSummary = document.querySelector("#connection-summary");
const wifiSettings = document.querySelector("#settings-wifi");
const permissionHelp = document.querySelector("#permission-help");
const wifiRecovery = document.querySelector("#wifi-recovery");
const wifiRecoveryFeedback = document.querySelector("#wifi-recovery-feedback");
const wifiForget = document.querySelector("#wifi-forget");
const wifiForgetConfirmation = document.querySelector("#wifi-forget-confirmation");
const wifiForgetCancel = document.querySelector("#wifi-forget-cancel");
const wifiForgetConfirm = document.querySelector("#wifi-forget-confirm");
const connectionBar = document.querySelector("#connection-bar");
const connectionTitle = document.querySelector("#connection-title");
const connectionSource = document.querySelector("#connection-source");
const connection = document.querySelector("#connection");
const retry = document.querySelector("#retry");
const settingsUseBanner = document.querySelector("#settings-use-banner");
const reconnect = document.querySelector("#reconnect");
const cancelHandoff = document.querySelector("#cancel-handoff");
const settingsInstallApp = document.querySelector("#settings-install-app");
const pause = document.querySelector("#pause");
const scrollSpeed = document.querySelector("#scroll-speed");
const scrollSpeedValue = document.querySelector("#scroll-speed-value");
const scrollDirection = document.querySelector("#scroll-direction");
const alignment = document.querySelector("#alignment");
const longText = document.querySelector("#long-text");
const pageHold = document.querySelector("#page-hold");
const pageHoldNote = document.querySelector("#page-hold-note");
const repeatOptions = document.querySelector("#repeat-options");
const repeatMode = document.querySelector("#repeat-mode");
const repeatPauseField = document.querySelector("#repeat-pause-field");
const repeatPause = document.querySelector("#repeat-pause");
const repeatPauseValue = document.querySelector("#repeat-pause-value");
const turnPauseField = document.querySelector("#turn-pause-field");
const turnPause = document.querySelector("#turn-pause");
const turnPauseValue = document.querySelector("#turn-pause-value");
const marqueeColorModeField = document.querySelector("#marquee-color-mode-field");
const marqueeColorField = document.querySelector("#marquee-color-field");
const marqueeRainbowField = document.querySelector("#marquee-rainbow-field");
const marqueeIconTrayField = document.querySelector("#marquee-icon-tray-field");
const marqueeIconSelect = document.querySelector("#marquee-icon");
const marqueeIconTray = document.querySelector("#marquee-icon-tray");
const marqueeIconColorField = document.querySelector("#marquee-icon-color-field");
const marqueeIconColorModeField = document.querySelector("#marquee-icon-color-mode-field");
const marqueeClearLeading = document.querySelector("#marquee-clear-leading");
const expressCouplersField = document.querySelector("#express-couplers-field");
const treeGreenShadeField = document.querySelector("#tree-green-shade-field");
const gingerCookieColorField = document.querySelector("#ginger-cookie-color-field");
const ribbonChristmasOption = document.querySelector('#ribbon-palette option[value="christmas"]');
const gradientPulseField = document.querySelector("#gradient-pulse-field");
const gradientBreathControls = document.querySelector("#gradient-breath-controls");
const gradientAnchorField = document.querySelector("#gradient-anchor-field");
const gradientShimmerField = document.querySelector("#gradient-shimmer-field");
const gradientShimmerControls = document.querySelector("#gradient-shimmer-controls");
const gradientCapabilityNote = document.querySelector("#gradient-capability-note");
const gradientDirection = document.querySelector("#gradient-direction");
const gradientPulseOption = document.querySelector('#gradient-direction option[value="color-pulse"]');
const waveAnchorField = document.querySelector("#wave-anchor-field");
const waveAnchor = document.querySelector("#wave-anchor");
const waveOffsetField = document.querySelector("#wave-offset-field");
const sineWholeLettersField = document.querySelector("#sine-whole-letters-field");
const sineCounterFields = document.querySelector("#sine-counter-fields");
const cipherModeNote = document.querySelector("#cipher-mode-note");
const cipherGateField = document.querySelector("#cipher-gate-field");
const cipherTimedControls = document.querySelector("#cipher-timed-controls");
const cipherAccentField = document.querySelector("#cipher-accent-field");
const cipherLockControls = document.querySelector("#cipher-lock-controls");
const dropSpreadField = document.querySelector("#drop-spread-field");
const dropExitField = document.querySelector("#drop-exit-field");
const dropCapabilityNote = document.querySelector("#drop-capability-note");
const curtainExitField = document.querySelector("#curtain-exit-field");
const zipperExitField = document.querySelector("#zipper-exit-field");
const radarExitField = document.querySelector("#radar-exit-field");
const radarCapabilityNote = document.querySelector("#radar-capability-note");
const rainExitField = document.querySelector("#rain-exit-field");
const rainCapabilityNote = document.querySelector("#rain-capability-note");
const liquidDrainControls = document.querySelector("#liquid-drain-controls");
const typingRhythmField = document.querySelector("#typing-rhythm-field");
const typingExitField = document.querySelector("#typing-exit-field");
const typingCursorColorField = document.querySelector("#typing-cursor-color-field");
const typingShiftField = document.querySelector("#typing-shift-field");
const typingShiftNote = document.querySelector("#typing-shift-note");
const multiColorCount = document.querySelector("#multi-color-count");
const multiColorCapabilityNote = document.querySelector("#multi-color-capability-note");
const multiColorSaturationField = document.querySelector("#multi-color-saturation-field");
const paletteSlots = [...document.querySelectorAll('[data-effect-panel="multi-color"] .palette-slot')];
const extraSwatches = ["third", "fourth", "fifth"].map(slot => document.querySelector("#multi-color-" + slot));
const multiColorPattern = document.querySelector("#multi-color-pattern");
const scrollOptions = document.querySelector("#scroll-options");
const scrollDirectionField = document.querySelector("#scroll-direction-field");
const alignmentField = document.querySelector("#alignment-field");
const quickPlacementControls = document.querySelector("#quick-placement-controls");
const moreMotionOptions = document.querySelector("#more-motion-options");
const longTextField = document.querySelector("#long-text-field");
const mode = document.querySelector("#mode");
const devicePanel = document.querySelector("#device-panel");
const devicePanelLabel = devicePanel.querySelector("summary");
const deviceForm = document.querySelector("#device-form");
const deviceAddress = document.querySelector("#device-address");
const deviceKey = document.querySelector("#device-key");
const connectButton = document.querySelector("#connect-device");
const deviceFeedback = document.querySelector("#device-feedback");
const deviceSession = document.querySelector("#device-session");
const localPairing = document.querySelector("#local-pairing");
const showPairing = document.querySelector("#show-pairing");
const pairingField = document.querySelector("#pairing-field");
const pairingCode = document.querySelector("#pairing-code");
const simulation = document.querySelector("#simulation");
const settingsButton = document.querySelector("#settings-button");
const addBannerOpen = document.querySelector("#add-banner-open");
const settingsDialog = document.querySelector("#settings-dialog");
const settingsClose = document.querySelector("#settings-close");
const layoutTheme = document.querySelector("#layout-theme");
const layoutDescription = document.querySelector("#layout-description");
const colorScheme = document.querySelector("#color-scheme");
const localAppLink = document.querySelector("#local-app-link");
const offlineMode = document.querySelector("#offline-mode");
const offlineDialog = document.querySelector("#offline-dialog");
const offlineClose = document.querySelector("#offline-close");
const offlineNetworkName = document.querySelector("#offline-network-name");
const offlineLanLink = document.querySelector("#offline-lan-link");
const offlineLanHostname = document.querySelector("#offline-lan-hostname-link");
const previewUpdateDraftKey = "banner-studio.preview-update.v1";
const offlineHotspotStatus = document.querySelector("#offline-hotspot-status");
const localOrigin = location.protocol === "http:" ? bannerDevice.address(location.origin) : null;
const onBannerHotspot = localOrigin === "http://192.168.77.1";
const defaultHotspotName = "Banner-Setup-XXXX";
const setupOrigin = "http://192.168.77.1";
const effectPanels = [...document.querySelectorAll("[data-effect-panel]")];
const motionByEffect = new Map(effectPanels.map(panel => [panel.dataset.effectPanel, {
  speed: Number(panel.dataset.scrollDefault ?? 0), direction: "left", alignment: "left",
  repeat: "continuous", pauseMs: 1500,
}]));
const effectDefaults = { colorMode: "solid", colorSpeed: 24, marqueeIcon: "none", marqueeIconColor: "#ff778f",
  marqueeIconColorMode: "single",
  pulseMs: 2500, waveAnchor: "text",
  waveOffset: 0, color4: "#b995ff", color5: "#76e3bf", colorSaturation: "high", sineWholeLetters: false, cipherGate: 32, cipherAccent: false,
  cipherLockColor: "#bc85ff", cipherLockMs: 220, dropSpread: "standard",
  typingRhythm: "robotic", typingExit: "restart", typingShift: "snap", breathMs: 3250, breathDepth: 70,
  radarBeamColor: "#50e7bf", radarDirection: "right", radarTrail: "afterglow", radarLook: "full",
  rainColor: "#4bd173", rainDensity: "medium", rainExit: "dissolve",
  fillColor: "#2fe8d0", fillStyle: "level", fillMs: 2000, fillEnd: "drain", fillHoldMs: 2000, drainMs: 1250,
  zipperPattern: "rows", zipperDirection: "inward", gradientAnchor: "text", gradientShimmer: false, shimmerStrength: 15,
  canePalette: "classic", caneWidth: 2, caneSpeed: 4,
  treePalette: "multicolor", treeDensity: "balanced", treeSpeed: 50, treeGlow: 75, treeGreenShade: 50,
  gingerPalette: "vanilla", gingerSpeed: 12, gingerSprinkles: false, gingerCookieColor: "#a84a10",
  expressPalette: "classic", expressGap: 2, expressSteam: false, expressCouplers: true };
const choiceBindings = [];
const palettePresets = [];
const expandedEffects = bannerEffects.advertised;
const secondsSettings = ["pulseMs", "breathMs", "decodeMs", "enterMs", "holdMs", "exitMs", "fillMs", "fillHoldMs", "drainMs"];
const paradeIcons = [
  [0b0110110, 0b1111111, 0b1111111, 0b0111110, 0b0011100, 0b0001000, 0],
  [0b0001000, 0b0000100, 0b0000010, 0b1111111, 0b0000010, 0b0000100, 0b0001000],
  [0b0010100, 0b0001000, 0b1001001, 0b0111110, 0b1001001, 0b0001000, 0b0010100],
];
const paradeWidth = 7;
const paradeTextOffset = paradeWidth + 2;
const layoutDescriptions = {
  relaxed: "Balanced spacing with controls beside the preview on wide screens.",
  compact: "Tighter spacing so more controls fit without scrolling.",
};

let activeEffect;
let previewMode = "preview";
let savedMessageSelection = null;
let settingsOpener = null;
const hasCombinedPreview = Boolean(previewEditPanel && previewCanvasPanel);
let draft = readEditor();
let initialPreviewConfig = null;
let applied = draft;
let online = true;
let waitingForRetry = false;
let draftDecisionReason = "";
let draftCompatibility = null;
let explicitDraftSubmission = false;
let paused = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
let animation = startAnimation(draft);
let lastTick = 0;
let lastPaint = 0;
let device = null;
let deviceState = null;
let reading = null;
let applying = false;
let applyingPower = false;
let sending = null;
let writeError = "";
let localDraftEdited = false;
let localConnectError = false;
let connectError = "";
let switchNotice = "";
let claimError = "";
let permissionState = "prompt";
let needsPairing = false;
let openingApp = false;
let changingWifi = false;
const handoffStorageKey = "banner-studio.handoff";
let pendingHandoff = readHandoff();
let rememberedDevice = readRememberedDevice();
let rememberedPersisted = Boolean(rememberedDevice);
let suggestedAddress = "";
let nextRetry = 0;
let writeEpoch = 0;
let sessionEpoch = 0;
let cancelSettingsEscapeUntil = 0;
let deferredInstallPrompt = null;
let lastStatusAnnounceKey = "";
let lastConnectionAnnouncement = "";
let deferredStatusAnnouncement = null;
let wasConnectedOnline = false;
let pendingSaveAnnouncement = false;
let saveAnnounceTimer = null;

for (const link of document.querySelectorAll("[data-latest-app]")) {
  link.addEventListener("click", () => {
    link.search = "?launch=" + Date.now().toString(36);
  });
}


editor.addEventListener("submit", event => event.preventDefault());
editor.addEventListener("input", () => {
  if (!device && initialPreviewConfig) localDraftEdited = !sameConfig(readEditor(), initialPreviewConfig);
  updateEditor(false, true);
});
quickPower?.addEventListener("click", () => {
  if (device && online && (!validMessage(draft.message) || !supportsDraft(draft))) {
    void applyDeviceDraft(false, true);
    return;
  }
  enabled.checked = !enabled.checked;
  if (typeof Event === "function" && enabled.dispatchEvent) {
    enabled.dispatchEvent(new Event("input", { bubbles: true }));
  } else {
    if (!device && initialPreviewConfig) localDraftEdited = !sameConfig(readEditor(), initialPreviewConfig);
    updateEditor(false, true);
  }
});
quickCaps?.addEventListener("click", () => allCaps?.click());
pause.addEventListener("click", () => {
  paused = !paused;
  updateEditor();
  announceConnection(paused ? "Preview paused" : "Preview playing");
});
for (const eventName of ["input", "keyup", "mouseup", "select"]) {
  message?.addEventListener?.(eventName, rememberMessageSelection);
}
document.addEventListener?.("selectionchange", () => {
  if (document.activeElement === message) rememberMessageSelection();
});
let pointerLeavingMessage = false;
document.addEventListener?.("pointerdown", event => {
  pointerLeavingMessage = previewMode === "edit" && event.target !== message;
}, true);
document.addEventListener?.("pointercancel", () => {
  pointerLeavingMessage = false;
}, true);
document.addEventListener?.("keydown", () => {
  pointerLeavingMessage = false;
}, true);
message?.addEventListener("focusout", () => {
  rememberMessageSelection();
  // Let an outside click complete before resizing the sticky preview.
  if (!pointerLeavingMessage) finishMessageEdit();
});
document.addEventListener?.("click", event => {
  if (pointerLeavingMessage && event.target !== message) {
    pointerLeavingMessage = false;
    setTimeout(() => {
      if (document.activeElement !== message) finishMessageEdit();
    }, 0);
  }
}, true);
message?.addEventListener("keydown", event => {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  finishMessageEdit({ focusMatrix: true });
});
previewCanvasPanel?.addEventListener("click", () => {
  if (!hasCombinedPreview || previewMode !== "preview") return;
  pointerLeavingMessage = false;
  previewMode = "edit";
  syncPreviewMode();
  updateStickyPreviewClearance();
  message?.focus?.({ preventScroll: true });
  if (savedMessageSelection && message && message.value === savedMessageSelection.value) {
    try {
      message.setSelectionRange?.(
        savedMessageSelection.start,
        savedMessageSelection.end,
        savedMessageSelection.direction ?? "none",
      );
    } catch {}
  }
});
connection.addEventListener("click", () => {
  online = !online;
  waitingForRetry = online && !sameConfig(applied, draft);
  writeError = "";
  draftDecisionReason = waitingForRetry ? "offline" : "";
  updateEditor();
});
retry.addEventListener("click", applyPendingDraft);
previewApplyDraft?.addEventListener("click", applyPendingDraft);
previewUseBanner?.addEventListener("click", useBannerSettings);
settingsUseBanner?.addEventListener("click", useBannerSettings);
previewRetrySave?.addEventListener("click", () => deviceState?.saveRecovery === "exhausted"
  ? applyDeviceDraft(true) : readDevice());
connectPathHome?.addEventListener("click", () => setConnectPath("home"));
connectPathSetup?.addEventListener("click", startSetupGuide);
reconnect?.addEventListener("click", async () => {
  const restoreFocus = typeof document.activeElement !== "undefined" && document.activeElement === reconnect;
  await connectKnownBanner(true);
  if (!restoreFocus || !settingsDialog?.open ||
      (document.activeElement !== document.body && document.activeElement !== reconnect)) return;
  const done = document.querySelector("#setup-done");
  const next = !reconnect.hidden ? reconnect : !retry.hidden && !retry.disabled ? retry :
    done && !done.hidden ? done : connectionTitle;
  next?.focus?.();
});
cancelHandoff?.addEventListener("click", () => {
  const hadFocus = typeof document.activeElement !== "undefined" && document.activeElement === cancelHandoff;
  // Invalidate late claim and display responses without forgetting the saved device.
  sessionEpoch++;
  connectButton.disabled = false;
  nextRetry = 0;
  deviceFeedback.textContent = "";
  clearHandoff();
  finishingSetup = false;
  if (settingsDialog.open) applySettingsView("banner");
  claimError = "";
  connectError = "";
  updateEditor();
  if (hadFocus && settingsDialog?.open) {
    const next = !reconnect?.hidden ? reconnect : connectionTitle;
    next?.focus?.({ preventScroll: true });
  }
});
deviceForm.addEventListener("submit", event => {
  event.preventDefault();
  const origin = bannerDevice.address(deviceAddress.value);
  const key = deviceKey.value.trim().toLowerCase();
  if (!origin || !bannerDevice.validKey(key)) {
    deviceFeedback.textContent = "Enter a local banner address and the 16-character pairing code.";
    return;
  }
  connectDevice(origin, key, { userGesture: true });
});
settingsButton?.addEventListener("click", () => {
  settingsOpener = settingsButton;
  openSettings();
});
addBannerOpen?.addEventListener("click", () => {
  settingsOpener = addBannerOpen;
  openGuidedConnect();
});
mainConnectionStatus?.addEventListener("click", () => {
  settingsOpener = mainConnectionStatus;
  openGuidedConnect();
});
appConnectionOpen?.addEventListener("click", () => showGuidedConnect());
bannerNameForm?.addEventListener("submit", event => {
  event.preventDefault();
  if (!localOrigin && !rememberedDevice) return;
  const name = cleanBannerName(bannerNameInput.value);
  if (localOrigin) {
    savePreference("local-banner-name", name || null);
  } else {
    rememberedDevice = { ...rememberedDevice, name };
    savePreference("connection", JSON.stringify(rememberedDevice));
  }
  bannerNameInput.value = name;
  const saved = localOrigin ? currentBannerName() : (readRememberedDevice()?.name ?? "");
  bannerNameStatus.textContent = saved === name ? "Banner name saved." : "This browser couldn’t save the banner name.";
  bannerReady.hidden = true;
  updateEditor();
});
installApp?.addEventListener("click", promptInstall);
settingsInstallApp?.addEventListener("click", promptInstall);
for (const link of [firstLocalEditor, firstLocalHostname]) {
  link?.addEventListener("click", () => settingsDialog.close());
}
wifiRecovery?.addEventListener("click", async () => {
  if (!device || !online || changingWifi) return;
  changingWifi = true;
  updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
  try {
    await bannerDevice.wifiRecovery(device, onBannerHotspot);
    wifiRecoveryFeedback.textContent = onBannerHotspot
      ? "The banner is trying home Wi-Fi. You can keep using this editor while connected to its hotspot."
      : "The banner hotspot is open. Join it in Wi-Fi settings, then choose Open Wi-Fi setup.";
  } catch (error) {
    wifiRecoveryFeedback.textContent = connectionAdvice(error);
  } finally {
    changingWifi = false;
    updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
  }
});

function setWifiForgetConfirmation(open) {
  if (!wifiForgetConfirmation || !wifiForget) return;
  const hadFocus = !open && typeof document.activeElement !== "undefined" &&
    wifiForgetConfirmation.contains?.(document.activeElement);
  wifiForgetConfirmation.hidden = !open;
  wifiForget.setAttribute?.("aria-expanded", String(open));
  if (hadFocus) {
    const next = !wifiForget.hidden && !wifiForget.disabled ? wifiForget
      : document.querySelector("#setup-launch");
    next?.focus?.({ preventScroll: true });
  }
}

settingsDialog?.addEventListener?.("keydown", event => {
  if (event.key === "Escape" && forgetBannerConfirmation && !forgetBannerConfirmation.hidden) {
    event.preventDefault();
    setBannerForgetConfirmation(false);
    forgetBanner?.focus?.({ preventScroll: true });
    return;
  }
  if (event.key !== "Escape" || !wifiForgetConfirmation || wifiForgetConfirmation.hidden) return;
  cancelSettingsEscapeUntil = Date.now() + 300;
  event.preventDefault();
  event.stopPropagation();
  setWifiForgetConfirmation(false);
  wifiForget?.focus?.({ preventScroll: true });
});
settingsDialog?.addEventListener?.("cancel", event => {
  if (forgetBannerConfirmation && !forgetBannerConfirmation.hidden) {
    event.preventDefault();
    setBannerForgetConfirmation(false);
    forgetBanner?.focus?.({ preventScroll: true });
    return;
  }
  if (Date.now() < cancelSettingsEscapeUntil || (wifiForgetConfirmation && !wifiForgetConfirmation.hidden)) {
    cancelSettingsEscapeUntil = 0;
    event.preventDefault();
    if (wifiForgetConfirmation && !wifiForgetConfirmation.hidden) {
      setWifiForgetConfirmation(false);
      wifiForget?.focus?.({ preventScroll: true });
    }
  }
});

wifiForget?.addEventListener("click", () => {
  setWifiForgetConfirmation(true);
  wifiForgetCancel?.focus?.();
});
wifiForgetCancel?.addEventListener("click", () => {
  setWifiForgetConfirmation(false);
  wifiForget?.focus?.();
});
wifiForgetConfirm?.addEventListener("click", async () => {
  if (!device || !online || changingWifi) return;
  const current = device;
  const epoch = sessionEpoch;
  invalidateDisplayWrite();
  const hotspot = bannerHotspotName();
  changingWifi = true;
  wifiRecoveryFeedback.textContent = "Clearing the banner’s saved Wi-Fi…";
  updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
  try {
    await bannerDevice.forgetWiFi(current);
    if (device !== current || epoch !== sessionEpoch) return;
    setWifiForgetConfirmation(false);
    document.querySelector("#setup-launch")?.focus?.();
    wifiRecoveryFeedback.textContent = `Home Wi-Fi cleared. Join ${hotspot}, then choose Open Wi-Fi setup.`;
    online = false;
  } catch (error) {
    if (device !== current || epoch !== sessionEpoch) return;
    wifiRecoveryFeedback.textContent = connectionAdvice(error);
  } finally {
    changingWifi = false;
    updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
  }
});

function bannerHotspotName() {
  const suffix = /^banner-([\da-f]{4})\.local$/i.exec(originHost(bannerHostname()))?.[1];
  return suffix ? `Banner-Setup-${suffix.toUpperCase()}` : defaultHotspotName;
}

async function openOfflineGuide() {
  if (offlineDialog.open) return;
  offlineNetworkName.textContent = bannerHotspotName();
  const canStartHotspot = device && online && !changingWifi && deviceState?.features?.includes("wifi-recovery");
  offlineHotspotStatus.textContent = canStartHotspot ? "Opening the banner hotspot…" : "";
  offlineDialog.showModal();
  if (!canStartHotspot) return;
  changingWifi = true;
  updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
  try {
    await bannerDevice.wifiRecovery(device, false);
    offlineHotspotStatus.textContent = "The banner hotspot is ready.";
  } catch {
    offlineHotspotStatus.textContent = "Couldn’t open the hotspot. Hold BOOT on the running banner for 3 seconds.";
  } finally {
    changingWifi = false;
    updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
  }
}
offlineMode?.addEventListener("click", openOfflineGuide);
offlineClose?.addEventListener("click", () => offlineDialog.close());
offlineDialog?.addEventListener?.("close", flushDeferredStatusAnnouncement);
settingsClose?.addEventListener("click", () => {
  settingsDialog.close();
  focusAfterSettingsClose(settingsDialog.dataset.view === "add" && !isVisibleControl(settingsOpener));
});
settingsDialog?.addEventListener?.("close", () => {
  if (settingsDialog.open) return;
  setBannerForgetConfirmation(false);
  setWifiForgetConfirmation(false);
  if (settingsOpener !== null || (typeof document.activeElement !== "undefined" &&
      (!document.activeElement || document.activeElement === document.body ||
       settingsDialog.contains?.(document.activeElement)))) {
    focusAfterSettingsClose(settingsDialog.dataset.view === "add" && !isVisibleControl(settingsOpener));
  }
  flushDeferredStatusAnnouncement();
});
localAppLink?.addEventListener("click", async () => {
  if (!localOrigin || !device || !online || openingApp) return;
  openingApp = true;
  localAppLink.disabled = true;
  try {
    location.assign(await bannerDevice.appLink(localOrigin));
  } catch {
    deviceFeedback.textContent = "Couldn’t open the web app. Try again or show the pairing code.";
    openingApp = false;
    localAppLink.disabled = false;
  }
});
function setBannerForgetConfirmation(open) {
  if (!forgetBannerConfirmation || !forgetBanner) return;
  forgetBannerConfirmation.hidden = !open;
  forgetBanner.setAttribute("aria-expanded", String(open));
}

forgetBanner?.addEventListener("click", () => {
  setBannerForgetConfirmation(true);
  document.querySelector("#disconnect-cancel")?.focus?.();
});
document.querySelector("#disconnect-cancel")?.addEventListener("click", () => {
  setBannerForgetConfirmation(false);
  forgetBanner?.focus?.();
});
document.querySelector("#disconnect-confirm")?.addEventListener("click", () => {
  setBannerForgetConfirmation(false);
  disconnectDevice();
  settingsDialog.close?.();
  focusAfterSettingsClose(true);
});
showPairing.addEventListener("click", () => {
  const visible = pairingField.hidden;
  pairingField.hidden = !visible;
  pairingCode.value = visible ? device?.key ?? "" : "";
  showPairing.textContent = visible ? "Hide pairing code" : "Show pairing code";
  if (visible) pairingCode.select();
});

bindChoices();
bindMarqueeIconTray();
bindPalettePresets();
bindPaletteReorder();
const effectLibrary = createEffectLibrary(editor, previewEl);
bindSavedLooks();
applyAppearance(layoutTheme, "layout");
bindStudioName(studioFamily, studioFamilyInput);
applyAppearance(colorScheme, "palette");
syncPreviewMode();
updateEditor();
initialPreviewConfig = cloneConfig(draft);
if (document.querySelector('meta[name="banner-hosted-app"]')) {
  try {
    const stored = sessionStorage.getItem(previewUpdateDraftKey);
    if (stored) {
      sessionStorage.removeItem(previewUpdateDraftKey);
      const previewDraft = JSON.parse(stored);
      if (effectPanels.some(panel => panel.dataset.effectPanel === previewDraft?.effect) &&
          validMessage(previewDraft.message) && previewDraft.motion && previewDraft.settings) {
        setControls(previewDraft);
        updateEditor();
        localDraftEdited = !sameConfig(initialPreviewConfig, draft);
      }
    }
  } catch {
    // Storage may be disabled or the old draft may be unusable in the new build.
  }
  document.addEventListener?.("banner-app-before-update", event => {
    if (!validMessage(draft.message) || waitingForRetry ||
        (device && (applying || sending !== null || !sameConfig(draft, applied) || deviceState?.save !== "saved"))) {
      event.preventDefault();
      return;
    }
    if (event.detail?.reloading && pendingHandoff && !preserveHandoff(pendingHandoff)) {
      event.preventDefault();
      return;
    }
    if (event.detail?.reloading && !device && localDraftEdited) {
      try {
        sessionStorage.setItem(previewUpdateDraftKey, JSON.stringify(draft));
      } catch {
        event.preventDefault();
      }
    }
  });
}
updateStickyPreviewClearance();
if (typeof ResizeObserver === "function" && previewEl) {
  new ResizeObserver(updateStickyPreviewClearance).observe(previewEl);
}
if (typeof ResizeObserver === "function") {
  for (const dialog of [settingsDialog, offlineDialog, document.querySelector("#saved-looks-dialog")]) {
    const header = dialog?.querySelector?.(".settings-header");
    if (!header) continue;
    new ResizeObserver(() => {
      const height = header.getBoundingClientRect().height;
      if (height > 0) dialog.style.setProperty("--settings-header-clearance", `${Math.ceil(height + 8)}px`);
    }).observe(header);
  }
}
window.addEventListener?.("resize", () => {
  updateStickyPreviewClearance();
  effectLibrary.revealKeyboardChoice();
});
window.addEventListener?.("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
});
window.addEventListener?.("appinstalled", () => {
  deferredInstallPrompt = null;
  updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
});
if (localOrigin) {
  devicePanel.hidden = onBannerHotspot;
  localPairing.hidden = onBannerHotspot;
  deviceForm.hidden = true;
  devicePanel.querySelector("summary").textContent = "Pair the installed app";
  showPairing.disabled = true;
  connectDevice(localOrigin);
} else if (location.protocol === "https:") {
  devicePanel.hidden = false;
  bindSetupGuide();
  pollConnection();
  if (pendingHandoff) {
    openGuidedConnect();
    updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
  }
}
setInterval(pollConnection, 2500);
window.addEventListener?.("online", pollConnection);
window.addEventListener?.("pageshow", () => {
  if (!openingApp) return;
  openingApp = false;
  updateStatus(validMessage(draft.message), !sameConfig(applied, draft));
});
window.addEventListener?.("storage", event => {
  if (event.key === "banner-studio.connection" || event.key === null) pollConnection();
});
document.addEventListener?.("visibilitychange", () => {
  if (!document.hidden) pollConnection();
});
window.requestAnimationFrame(animate);
