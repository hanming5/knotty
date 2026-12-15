# Current screen rules

Start with the [brand](brand/README.md) and [visual north star](north-star/README.md). This guide explains how those decisions affect a task. The [numbered history](decisions-history.md) keeps the evidence, alternatives and earlier designs.

## Across screens

- Reserve vermilion for the primary action. Mark a selection in ink, with a check, fill or hatching. Mark a warning with a symbol and a heavy rule so it cannot be mistaken for the selected option. See [UI-93](decisions-history.md#ui-93) and the [tokens](../src/ui/system/tokens.css).
- Keep the furniture dimensions in catalog order (width × depth × height). A cut has its own two dimensions even when rotated on a sheet. See [UI-94](decisions-history.md#ui-94) and [UI-95](decisions-history.md#ui-95).
- Give controls a [full touch target](README.md#screen-sizes-and-targets) and an accessible name. Keep errors outside the label and associate them with the input through [Field](../src/ui/system/Field.tsx). Use [native radios](../src/ui/system/RadioCard.tsx) for mutually exclusive choices. See [UI-41](decisions-history.md#ui-41), [UI-47](decisions-history.md#ui-47) and [UI-54](decisions-history.md#ui-54).
- Preserve the destination and focus when motion is reduced. [Page changes](../src/ui/system/pageTransition.ts) can skip the transition. The next decision in Materials must still land below the header. See [B-1](decisions-history.md#b-1) and [UI-95](decisions-history.md#ui-95).

## Catalog and room

The [catalog](../src/ui/capture/Home.tsx) lets someone start from a piece they can already see. On a phone, keep creation above search in the page flow so it leaves every plate reachable. See [UI-79](decisions-history.md#ui-79) and [UI-94](decisions-history.md#ui-94).

[Adjusting a base](../src/ui/capture/AdjustBase.tsx) uses the last entered measurements for both Studio and the room. An empty field keeps the base dimension. If a value is unreadable or the minimum exceeds the available space, lead back to the field. Only the explicit shortcut discards the adjustments. See [UI-96](decisions-history.md#ui-96).

In the [room](../src/ui/room/Room.tsx), keep rotate, duplicate and remove together near the selected piece. These actions change its placement or presence in the room. See [UI-86](decisions-history.md#ui-86) and [UI-89](decisions-history.md#ui-89).

## Studio

Separate looking at the furniture from changing it. Camera and furniture state belong to the view controls. Exterior and Interior enter editing. Size the controls to the space left for the drawing so they clear the dimension labels. Show [one status](../src/ui/studio/StatusChip.tsx) at a time. See [UI-67](decisions-history.md#ui-67), [UI-74](decisions-history.md#ui-74) and [K2](decisions-history.md#k2).

The [Studio layout](../src/ui/studio/Studio.tsx) makes two separate decisions. The drawing can fit beside the panel before the step names and values fit across the top.

| Available space | Exterior steps | Where to finish editing |
|---|---|---|
| Phone | Numbered rows in the sheet below the drawing | Sheet header |
| Tablet | Numbered rows beside the drawing | Panel header |
| Wide screen | [Ruled strip](../src/ui/studio/StepStrip.tsx) with current values | Studio header |

Every cabinet opening selectable on the drawing must also be selectable from the panel by keyboard, including after a split. See [UI-96](decisions-history.md#ui-96).

A piece touched on the furniture offers its own edge profiles in its part's step, under «Tocaste …». See [UI-97](decisions-history.md#ui-97).

Keep the active step when the layout changes. Leaving with a draft offers apply, discard or keep editing in the [edit panel](../src/ui/studio/EditPanel.tsx). See [UI-76](decisions-history.md#ui-76), [UI-92](decisions-history.md#ui-92) and [UI-95](decisions-history.md#ui-95).

## Materials

On narrow screens show pending decisions before the estimate. In [Materials](../src/ui/studio/Materials.tsx) the primary action leads to the next decision, including an unknown wall type when anchoring is required. Once those decisions are settled it opens the guide. The question can be above or below the button. Leave its heading visible and focus the selected answer when one exists. See [UI-90](decisions-history.md#ui-90), [UI-91](decisions-history.md#ui-91) and [UI-94](decisions-history.md#ui-94).

Keep the numbering consistent between the [cut list](../src/ui/studio/CutList.tsx) and the [sheet](../src/ui/studio/SheetDiagram.tsx). Hatch the chosen cut and repeat its number, name and dimensions below the sheet so it can be read without zooming. See [UI-82](decisions-history.md#ui-82) and [UI-95](decisions-history.md#ui-95).

Keep the wall answer editable in place and the manual copy field clear of sticky controls. Preserve centavos on unit prices and subtotals. The [printed index](../src/ui/takeaway/workshop.css) gives each role its own row so a long label stays within its cell. See [UI-96](decisions-history.md#ui-96).

## Recording a change

1. Add the next unused `UI-<n>` to the [history](decisions-history.md) with a matching lowercase anchor. Keep the observation, the decision and its reason together. Append a dated outcome when a finding is resolved or refined. Keep existing IDs and earlier reasoning intact.
2. If a decision changes how a screen should work, update the relevant rule here in the same PR and link its ID. Keep implementation values in the linked source.
3. Record changes to the visual direction in the [north star](north-star/README.md). Its open questions distinguish what still needs evaluation from past observations.
