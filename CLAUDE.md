# CLAUDE.md

## Language & Rules
- Всегда отвечай и объясняй свои действия строго на русском языке.
- Отвечай кратко, без лишних вступлений.


This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Running and validation

The application is entirely contained in `TF2_калькулятор_обновлённый_v10 (1).html`. It uses native browser HTML/CSS/JavaScript with no dependencies, backend, package manager, or build step.

Open it in the default browser from PowerShell:

```powershell
Start-Process ".\TF2_калькулятор_обновлённый_v10 (1).html"
```

Reload the browser after editing. There are no configured lint commands, automated tests, or single-test runner. Validate changes in the browser, including affected calculator/converter modes and persistence after reload. Individual calculation checks can be run in browser DevTools, for example:

```javascript
console.assert(refToWeap(0.04) === 0);
console.assert(refToWeap(0.99) === 18);
console.assert(weapToRef(18) === '1.00');
console.assert(evalMoney('2к 3реф', 'ref', true) === 2 * getKeyWeaps() + refToWeap(3));
```

## Architecture

The HTML contains an inline stylesheet, tab and modal markup, and one classic inline script. UI text is Russian. Functions and state live at script scope; markup calls functions through inline event handlers, while dynamically generated elements also use `addEventListener`. Keep handler names and referenced DOM IDs coordinated. There is no router: `openTab` toggles `.active` on panels and navigation buttons.

### Shared money model

All money calculations normalize to integer weapon counts (`weaps`): 18 weapons per refined metal, 6 per reclaimed metal, and 2 per scrap. TF2 metal notation is not ordinary decimal arithmetic: `0.11 ref` denotes one scrap, `0.05 ref` denotes one weapon, and `0.99 ref` normalizes to one refined. `refToWeap`, `recToWeap`, `scToWeap`, and `weapToRef` implement this notation and quantization; do not replace them with simple decimal scaling.

`evalMoney(raw, defUnit, implicitPlus)` is a tokenizer and recursive-descent arithmetic parser, not JavaScript evaluation. It handles parentheses, unary signs, arithmetic precedence, Russian/English unit aliases from `UNIT_ALIASES`, and the distinction between currency amounts and scalar multipliers. `defUnit` controls bare amounts; mixed mode uses refined metal and custom input uses preset counts. `implicitPlus` permits adjacent amounts such as `2к 3реф` for purchase prices; calculator and preset price parsing do not enable it. Weapon amounts with decimal notation are rejected by the parser.

The calculator stores its latest normalized total in `lastTotalWeaps`; output-mode changes call `renderCalcResult` without reparsing. The converter separately implements input/output dispatch in `convert`, so changes to supported units or formatting often affect both paths. Key and earbuds rates are read from converter inputs by shared conversion helpers; earbuds are priced in keys, keys in refined metal. Rates are entered manually, not fetched remotely.

### Presets and purchase history

Custom presets contain `{ id, name, priceStr, weaps, url }`. They serve three consumers: calculator input counts, calculator output counts with remainder, and converter options rebuilt by `syncConverterPresets`. Input and output preset selections are separate state.

Purchase records contain `{ id, name, url, priceStr, weaps, date }`. Prices are normalized when saved, so changing exchange rates does not reprice saved purchase or preset weapon values. History displays saved refined totals and a key/ref equivalent using the current key rate. Its catalog picker shares the item datasets and war-paint URL helper with the main catalog; `lotCatalog()` caches its derived searchable entries.

State is browser-local via these `localStorage` keys:

- `tf2_saved_key_rate`: raw key-rate input.
- `tf2_saved_earbuds_rate`: raw earbuds-rate input.
- `tf2_custom_presets`: JSON preset array.
- `tf2_purchase_history`: JSON purchase array.

`window.onload` assigns site links and image sources, restores rates and presets, synchronizes converter options, renders the catalog, and loads/renders history. Browser origin/file-location changes may affect access to saved data.

### Catalog and assets

Catalog data is embedded in `TF2_TAUNTS`, `TF2_TAUNT_RU`, `TF2_PAINTS`, and `TF2_WAR_PAINTS`. Canonical English names construct Backpack.tf URLs; Russian names are display/search labels. War paints are grouped by collection with entries encoded as `English|Russian|optional,wear,codes`. `WEAR_LIST` maps wear codes to English URL names and Russian labels. Both the main catalog modal and purchase picker honor restricted wears through this shared data and `bpWarPaintUrl`.

Despite its name, `renderTauntCatalog` renders taunts, paint cans, and war paints. Filtering combines search text, selected categories, and selected classes through card `data-*` attributes. Multiple selections within a filter group are ORed; the groups and search are ANDed. Hats and other-category checkboxes currently have no corresponding generated items.

Icons resolve through `IMAGES` first (currently an empty object between `/*IMAGES_START*/` and `/*IMAGES_END*/`), then the absolute `IMG_FOLDER` fallback `file:///C:/Users/Home/Pictures/tf2calc/`; missing images hide via `onerror`. The help dialog describes this fallback. The application does not require the icons to function.

User-entered content is rendered using DOM `textContent` or escaped with `esc` in HTML templates. `safeUrl` allows only HTTP(S) URLs for saved links; retain these helpers when extending preset/history rendering.
