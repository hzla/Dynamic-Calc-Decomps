# Refresh Hardlove Gold

The calc and Dex both come from a pinned checkout of
[`kumakuma1/hardlove`'s `beta_hardlove` branch](https://github.com/kumakuma1/hardlove/tree/beta_hardlove).
Git, Node.js, and Python 3 are enough; no ROM build is needed. Keep the source
checkout clean so the recorded `sourceRevision` describes the data being read.

## Inputs and scripts

- [Calc exporter](update_hardlove_from_source.cjs) reads the upstream
  data tables and emits the calc backup and trainer links.
- [Trainer order](data/hardlove-trainer-order.txt) is the curated
  route with rival variants, tag partners, and opening conditions. It is the
  default input, not an upstream trainer-ID sort. Update it when the author
  supplies a new route. To try another list, pass its path after the checkout.
- [Dex generator](hardlove-ddex.cjs) is used by the same exporter.
  It runs upstream's `scripts/build_learnsets.py` and decodes its TM/tutor
  compatibility bitfields. The raw learnset JSON is not a substitute for that
  step.
- `ddex/scripts/install-hardlove-dex.mjs` installs the overrides and regenerates
  the search index. The index can be byte-identical when searchable names and
  types did not change.

The calc exporter also reads the current tracked backup for established
trainer labels and encounter names. Review renamed or repurposed trainers
against upstream before changing route labels. Rival groups are defined in the
exporter; update them if the upstream trainer IDs change.

## Regenerate both datasets

If you need a source checkout, clone it first:

```sh
git clone --depth=1 --single-branch --branch beta_hardlove https://github.com/kumakuma1/hardlove.git /path/to/hardlove
```

Then run the refresh from the calc repo root, with the sibling `ddex` checkout
in `../ddex`:

```sh
HARDLOVE=/path/to/hardlove
git -C "$HARDLOVE" fetch origin beta_hardlove
git -C "$HARDLOVE" checkout --detach FETCH_HEAD
git -C "$HARDLOVE" rev-parse HEAD
git -C "$HARDLOVE" status --short

node scripts/update_hardlove_from_source.cjs "$HARDLOVE"
DEX_JSON=$(mktemp "${TMPDIR:-/tmp}/hardlove-dex.XXXXXX")
node scripts/update_hardlove_from_source.cjs "$HARDLOVE" --ddex "$DEX_JSON"
node ../ddex/scripts/install-hardlove-dex.mjs "$DEX_JSON"
```

The first export updates `backups/hardlove.js` and
`backups/trainer_orders/hardlove.js`. The installer updates
`ddex/data/overrides/hardlove.js` and `hardlove_searchindex.js`.
Confirm both backups record the same upstream SHA.

## Verify before publishing

1. Review the generated diff, including trainer IDs, route links, opening
   conditions, and starter/partner variants. Leave the existing order intact
   unless the route changed.
2. Bump the Hardlove backup cache key in `js/initialize.js` and its script
   version in `index.html`. If the trainer-order file changed, bump its cache
   key too. In the Dex, bump `HARDLOVE_OVERRIDE_VERSION` in `js/overrides.js`
   and its script version in `index.html`.
3. Run the Dex's `node --test tests/hardlove.test.mjs` after refreshing its pinned
   revision. If you have the local-only Cypress suite, run
   `cypress/e2e/calc-ui/hardloveGold.cy.js` too. For Dex browser checks, run
   `npm run build` in ddex and serve the generated `dist/`. Check a changed
   species, move, or encounter in both apps and confirm Prev/Next follows the route.
