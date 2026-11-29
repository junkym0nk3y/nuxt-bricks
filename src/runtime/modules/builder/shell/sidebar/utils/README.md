# builder/shell/sidebar/utils

| File                          | Purpose                                                                                                                                                                           |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `componentCategories.ts`      | Grouping the library components by category for the sidebar (a Map, so that a category never becomes a key of an object)                                                          |
| `itemFields.ts`               | Reading the `fields` of a list editor (switches for the gallery, the editor of each accordion field) and showing a stored HTML value as plain text for a plain field              |
| `jsonHighlight.ts`            | The lexer of the JSON highlight layer of the property editor (tokens as data, never an HTML string)                                                                               |
| `normalizeVariantProps.ts`    | Normalizing the data of a variant into the props of an editor component (select/switch/the base shape + min/max/step/unit)                                                        |
| `propertyEditorComponents.ts` | The map "a property type → an editor component" for the properties panel (three of them static: mixed imports)                                                                    |
| `propertyFormatters.ts`       | Formatting the property values for display                                                                                                                                        |
| `propertyRange.ts`            | Clamping a numeric property value to the optional min/max bounds it declares (no rounding: the spacing editor rounds after the clamp, the grid size editor must not round at all) |
| `propertyValueCoercion.ts`    | Coercing the string input into the types of the property values (arrays of primitives and the like)                                                                               |
| `variantBuilders.ts`          | The registry of the property variant builders (`VARIANT_BUILDERS`) + the select heuristic and the input fallback                                                                  |
