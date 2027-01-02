---
'snoop-ui': minor
---

The States tab lists reproducible states of the selected component (loading, disabled, error, empty, selected, and status or state unions), each labelled Extracted (from the prop type) or Inferred (from a name or array type), with the prop values that reproduce it. States that props cannot reproduce, such as data from a promise or a query hook, are listed with the reason. A new Compare states mode shows the default plus up to four checked states side by side, one isolated canvas frame per tile. Nothing is written to disk or source.
