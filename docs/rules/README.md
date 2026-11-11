# Rules

Rules are independent functions over the manifest and style data. Each rule has
a stable code, severity, confidence, and an optional fix. Every rule can be
switched off or remapped in configuration.

## MVP rules

- [Hardcoded token match](token-hardcoded-match.md)
- [Near token match](token-near-match.md)
- [Undefined CSS variable](token-undefined-var.md)

## Rule page template

Each rule page covers:

1. Code and one-sentence purpose.
2. Why it matters.
3. Bad and good examples.
4. When it fires, and when it deliberately does not.
5. Severity and confidence.
6. Whether an automatic fix exists.
7. How to configure or mute it.

## Principles

- Few, actionable warnings.
- Confidence labels on every finding.
- Baseline support so existing issues do not drown new ones.
- False-positive rate measured on the fixture corpus every release.
- Rules never depend on another rule's output.

## Related

- [Concepts](../concepts.md)
- [Configuration](../config.md)
