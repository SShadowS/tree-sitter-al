# Deferred work

Open items carried past 4.0.0, with **how each one was established** so the next
person can tell a measurement from a recollection. Nothing here is a "known
limitation" in the sense the project philosophy forbids — every item is a defect
with a known shape, parked because the release shipped, not because it was judged
unfixable.

**Re-verify before acting on any of these.** They were measured against the 4.0.0
tree; several touch areas the release itself changed. An item whose probe no longer
reproduces is finished — say so and delete the entry.

---

## The instrument these items depend on

Most items below are "does the AL compiler accept this?" questions, and the answer
is only trustworthy from `al compile` (see CLAUDE.md, *Validating AL Syntax
Questions*). One extra rule applies to every `#if`-related probe:

**alc does not parse inactive branches.** A file with `#if FOO` … `#else` … `#endif`
must therefore be compiled **four** ways before a verdict means anything:

| config | what it proves |
|---|---|
| flat, symbol undefined | the else-branch text is valid on its own |
| flat, symbol defined | the then-branch text is valid on its own |
| split, symbol undefined | alc accepts the split file taking the else branch |
| split, symbol defined | alc accepts the split file taking the then branch |

`python -m tools.alc_probe run <case.al>` runs all four (all 2^n for n symbols) and
reports a broken project as `BROKEN` rather than a rejection; see item 7.
`preprocessorSymbols` in `app.json` selects the config. A single-config probe is
worthless and has already produced one false ACCEPT and one false REJECT in this
project's history — one of which reached a committed fixture before it was caught
(`ef4cc7e`). `AL1021` appears in the log of successful runs too; judge by whether
`out.app` was produced, not by the log being empty.

---

## 1. Separator positions without a preprocessor host: audited by B7a (2026-10-07) — INDEX, not a work item (its open parts are items 36, 37, 44, 45, 46 and the matrix)

**Established:** B7a, a fresh audit (`python -m tools.b7_audit`, spec
`docs/superpowers/specs/2026-10-06-b7a-separator-continuation-audit-design.md`): 24,355 cells over every separator,
terminator and continuation site the grammar census finds, each judged against `alc` 18.0.41 and the config oracle.
Totals: GAP 14,692, SILENT 1,362, MIXED 3,981, REJECTED/over-accepts 3, UNCHECKED 117, REJECTED 144, CONSISTENT 4,056.
The matrix `docs/b7-separator-continuation-matrix.md` is the record; the 4.0.0 six-site list below is superseded by it. In the matrix, by family
(GAP unless noted; `sites` = production sites (matching shapes): the production walk's (host, class) counts that match
the family's defective placements, 0 for all but a few):

- `parameter-list` (the `;`-led form): GAP, 0 weighted sites (45 terminated-unit sites, unweighted)
- `implements`: GAP, 0 sites
- `option-members`: GAP, 6 sites, owner B13 (items 37, 38)
- `link-list` (GAP, OVERACCEPT) and `link-list-comma-leading`: owner B12 / B7b+ with `link-property-ambiguity` as its
  dependency; the G11 reproducer is the seed `g11-item1-link-comma-leading__comma_leading_link`
- `key-fields`: GAP, 0 sites
- `ml-pairs`, `namespace-pairs`: GAP, 0 sites
- `argument_list` stays RESOLVED for the shapes the old record pinned; the matrix still finds `arguments` GAP (1 site) and
  SILENT at other placements

The audit found far more than six: 15 SILENT families, the largest `empty-statement-ownership` (825 cells, an arm's lone
`;` read as an `empty_statement` in a host the oracle cannot lower; ruling first, B7b decides who owns the `;`) and
`statement-terminator` (303 cells), then GAP families led by `split-call` and `split-if-begin` (17 matching sites each)
(Section 'Ranked fix list' of the matrix, proposed B7b+ order in the roadmap row B7). Every defect group has a pinned
witness: an alc probe in `tools/alc_probe/cases/b7-audit/` and a `test/corpus/b7_gap_*_test.txt` case (GAP
witnesses use the corpus `:error` attribute, syntax over-accepts witnesses are pinned as trees; 792 of the 854 cases
carry `:error`), or a `tools/b7_audit/tests/test_silent.py` case (SILENT).

**Ruling (user, Option A, 2026-10-07) and B7b-0:** a statement's `;` alone in an `#if` arm (`I := 1` / `#if X` / `;` /
`#endif`) is its own `empty_statement` inside the conditional; today's tree is correct. B7b-0 made the oracle agree in
every statement run (normalisation `arm-terminator`: the selected arm's `;` is lowered as the preceding statement's
separator; no tree change) and rewrote the 825 ruling rows of `assertions.tsv` to accept the arm's `empty_statement`.
The `empty-statement-ownership` family is gone (789 cells CONSISTENT, 36 MIXED now ranked by their over-acceptance in
`split-if-begin` / `guarded-statement`); `split-code-block` SILENT is gone too; `statement-terminator` SILENT keeps 213
cells (if/while/case hosts, where a bare call `Bar` owns its `;` in the flat reading). Totals after B7b-0: GAP 14,692,
SILENT 468, MIXED 3,981, REJECTED/over-accepts 3, UNCHECKED 123, REJECTED 144, CONSISTENT 4,944. The sites column now
classifies each defective cell's own split tree with the production walk's classifier (`report.cell_shape`); 18,157
defective cells yield no class and are listed, not weighted: 17,758 `error-recovered tree` (controller ruling: a split
tree with an error is never matched) and 399 `no class`. Template GAP entries still match every weighted class of their
host (over-weighted; the matrix notes it).

**Evidence alc identity (B7b-2 Task 6, 2026-10-20):** `tools/b7_audit/evidence.jsonl.gz` was re-measured on Linux, so
its header records the Linux alc launcher sha256 (`d68b7d21...`; same alc 18.0.41 and CodeAnalysis dlls, every verdict
identical to the Windows run). On Windows `run --only` therefore refuses (another alc identity) and `run --check`
needs `--accept-tool`; a full `run` re-records the Windows identity.

**B7b order:** B7b-1 list separators, B7b-2 expression continuations, B7b-3 terminators; property-value runs stay with
B12/B13.

**B7b-1 DONE (2026-10-07, spec `docs/superpowers/specs/2026-10-07-b7b-1-strict-conditional-lists-design.md`):** eight
strict lists (seven host conversions) take an `#if` group at any separator (`implements`, key / fieldgroup / `addlast` field lists, the `sorting`
and `OrderBy`-item inner lists, move elements after the fixed `;`, array dimensions, attribute arguments, variable names,
also attributed). The frozen manifest `tools/b7_audit/b7b1-manifest.tsv` gates it (`manifest --check` 0 problems): all
1,404 admitted cells reach their verdict (867 CONSISTENT, 537 MIXED with alc-rejected configurations as over-accepts),
164 excluded and 24 deferred cells unchanged. Totals after B7b-1: GAP 13,807, SILENT 468, MIXED 3,981,
REJECTED/over-accepts 3, UNCHECKED 123, REJECTED 144, CONSISTENT 5,829. Families `implements`, `key-fields`, `sorting`,
`array-dimensions`, `attribute-arguments` and `var-names` have no GAP group left; `order-by` keeps the outer list (B12,
item 36) and `move-modification` the fixed `;` and target cells (B7b-3, item 46). What stays: over-acceptances (item 44),
four pre-existing attribute/group gaps (item 45, resolved 2026-11-09; mixed-target shapes are item 76), the remaining list families B7b-1c..g (item 46; B7b-1b
parameter-list done 2026-11-08). Two notes on the
fixed hosts:
- **An empty group before a declaration attaches by context.** At `var_body` top level, with or without a preceding
  attribute, `#if X` / `#endif` / `A: Integer;` gives a sibling `preproc_conditional_var` and a plain declaration; inside a
  `preproc_conditional_var` arm, in a split var section tail, or nested in a group at top level the empty group is the
  next declaration's leading `preproc_conditional_var_names`. Both readings are clean, `prec.dynamic(-1)` on the
  var-names group chooses; pinned by `test/corpus/strict_conditional_var_names_test.txt` (Task 11 fix round),
  `test/corpus/strict_conditional_var_names_attr_test.txt` (the attributed top-level case) and by the incremental tests
  in `tools/config_oracle/tests/test_strict_lists_incremental.py`.
- **Attribute arguments: 9 of the 19 placements have no manifest cell** (sep-before, nested and others the B7a generator
  does not produce for this host). `test/corpus/strict_conditional_attribute_args_test.txt` cases 11-19 cover them; no
  audit cell gates them.

**Next step:** B7b-1b..g per item 46, then B7b-2; each fix flips its group's witnesses. After a grammar change run `assert --refresh`, a FULL `run` (warm cache: minutes; `run --only
<family>` re-observes every cell but compiles only the slice, and exits 2 when the change moved a cell outside the
slice into a tier that needs an uncached compile) and `report`.

**Owner:** B7b+ (B12 / B13 for the families named above).

### Old record, as written (4.0.0)

**Established:** an audit that enumerated all 26 separator sites in `grammar.js`,
mapped each to its owning rule, and probed the unhosted ones against `alc`. Done
during 4.0.0, after the run/group rework in `812ace7`. Not re-run since.

`812ace7` made every comma-separated list a sequence of **runs** with preproc
**groups** between them, which is what lets a `#if` branch supply the separator its
neighbour is missing. Five families got that treatment. These six positions did not,
so a `#if` at the separator is an `ERROR` here while `alc` accepts the file:

- `argument_list` — **RESOLVED** (BC 29 family I): `preproc_conditional_arguments`,
  both sides of the comma pinned by `test/corpus/split_comma_lists_test.txt`
- `parameter_list` (the `;`-led form)
- `implements_clause`
- `option_member_list`, **comma-leading** shape (see item 2)
- `link_value_list`, **comma-leading** shape. Reproducer:
  `SubPageLink = B = field(A) #if X , D = field(C) #endif , F = field(E);`
  (each directive on its own line). It ERRORs at `3c6ca40` (pre-G8), `a9a170d`
  and after G11 (`5f3f6b9`); alc accepts it in all four configurations (G11
  review probe, 2026-09-28). Cause not traced.
- key field list
- `ml_value_list`

Per-host enumeration is still the tractable approach at this count — the
scanner-classification design sketched during the release is an architecture
upgrade, not a prerequisite.

## 2. A rule existing is not the same as the shape being covered — CLOSED 2026-11-09 (a principle, absorbed into item 1 and the B7a gate)

**Established:** B7a (2026-10-07) turned this into a gate: every registry row whose template supports them is probed at
BOTH comma placements and at every other placement of the §6.1 table (`lead-optional`, `holes-lead`, `holes-mid`,
`holes-trail`, `trail`, `one-elem`, `empty-list`, ...). Not every host is probed at every placement: a placement is
skipped where the template cannot form it (too few elements, a positional first element, a fixed arity, a token-only
hole), qualifier rows get none, and the matrix section 'Not probed' lists each skipped row with its real reason
(`placements.skipped_for`). A rule's existence is no longer read as coverage; a cell is CONSISTENT only with a holding
assertion or an oracle pass.
The matrix `docs/b7-separator-continuation-matrix.md` lists per (family, base placement) which placement is GAP, SILENT or CONSISTENT.
`option-members` shows the original shape: `X, #if FOO Y #endif` versus `X #if FOO , Y #endif` are separate
placements with separate verdicts.

**Next step:** none separate; resolved into item 1 and the matrix.

**Owner:** B7b+.

### Old record, as written

**Established:** by construction, during the same audit. This is the reason item 1
says "shape" rather than "site".

`preproc_conditional_option_members` exists and handles

```al
X, #if FOO Y #endif
```

and **errors** on

```al
X #if FOO , Y #endif
```

Same program, same `alc` verdict, different side of the comma. Every host needs
**both** placements pinned by a fixture, or the next audit will read the rule's
existence as coverage — as this one nearly did.

## 3. The dangling-operator residual — RESOLVED 2026-10-01

**Established:** measured directly; resolved by roadmap B3 (branch
`fix/b3-dangling-operator`). Step 0 found 0 sites of either shape in BC.History, DC,
BC 28.1 and BCApps 29.0.

**Shape 1, an incomplete condition.** `#if FOO and` with the operand on the following
line was absorbed into `condition: (preproc_and_expression FOO BAR)` with zero `ERROR`
nodes; alc rejects it in every configuration (AL0629). The newline terminator could not
fire while the condition was grammatically incomplete. **Fix:** the scanner's
`opener_line_is_malformed` (the B2 check on the rest of an `#if`/`#elif` line) also
refuses a line whose last condition word before any `//` is `and`/`or`/`not`, or whose
parentheses do not balance, so `_malformed_directive` makes the line an ERROR. alc
evidence: `probe_alc.py` `dangling_*`, `unbalanced_*_paren_rejected` and three accepted
controls. The tripwire fixture became
`test/corpus/preproc_dangling_operator_negative_test.txt` (11 deliberate negatives).
**An empty condition is the same class, and B3 at first missed it** (fix round 1, review
I1): `#if`, `#if ` or `#if // c` (or `#elif`) with `A` on the next line parsed clean as
`condition: A`, read across the newline, and alc rejects all four with AL0629 (probe_alc
`empty_*_next_line_rejected`). The earlier note here, that an empty condition "was already
an ERROR", held only when the next line could not be read as a condition, and even then
it was a hidden-only MISSING that `tree-sitter parse` does not show. The check now starts
from "dangling", so a line with no condition word is incomplete. 0 production sites.

**Shape 2, an operator alone in an arm** (found 2026-09-29, A3 review):
`i := 1` / `#if X` / ` +` / `#endif` / ` 2;`. alc: X undefined REJECT (AL0104, AL0111),
X defined ACCEPT, split and flat (`tools/alc_probe/cases/oracle-negative/split-operator.al`).
The parser ERRORed in every configuration. **Fix:** `preproc_conditional_expression_tail`
gained a second form whose arms each hold ONE operator, the operand after `#endif`, through
the hidden complete unit `_preproc_operator_arms`. Same node type, fields and hosts, so the
oracle's `expression_tail` lowering is unchanged; `node-types.json` is byte-identical.
Measured: STATE_COUNT 15,870 -> 15,973 (+0.65%; the same arms spelled inline cost +260),
no new conflict, `tools.perf ab` over DC 24 rounds 1.006 (CI 0.992-1.019). The fixture is
now the positive `test/corpus/preproc_split_operator_test.txt` (4 cases, fields pinned);
the X=0 configuration of its first case is classified `negative` in `fixture-classes.tsv`,
and the `debt(B3)` line is gone. Shape 2 also fixed a silent wrong tree:
`i := 7 #if X mod #endif 2;` (and `xor`) parsed clean with `mod`/`xor` as an identifier
STATEMENT and the operand a loose statement; fixture case 5 pins the tail tree (alc:
probe_alc `split_keyword_operator_*`). An arm mixing the two forms
(`#if X + #else + 3 #endif 2`) still ERRORs; one configuration of it is invalid AL anyway.

## 4. `_expression_statement` accepts any expression as a statement — RESOLVED 2026-10-06

**Resolved by B6** (`8217c85` narrowing and de-inlining, `9dbf281` reserved set `code_names`; evidence `9dcd7c9`,
fixtures `46da22e`, `bb97903`, audit `b576b60`, oracle `be4d14c`, `c74b55e`; spec
`docs/superpowers/specs/2026-10-06-expression-statement-narrowing-design.md`). The rule is an invocation (call,
member, bare or quoted name, `Order`/`Table`) and is no longer in `inline`; the lead below was right. Literal,
unary, operator-led, comparison, parenthesised and subscript statements now ERROR, as alc rejects them (AL0104,
AL0117). STATE_COUNT 23,186 -> 23,213; valid trees byte-identical in BC.History, DC and BC28.1, and in BCApps two
files that already hold an ERROR change their recovery (`docs/b6-audit.md`). Left open: items 39 (B7 gaps) and 40.
The record below is kept as written.

**Established:** two measured attempts, both reverted. Their diffs are stashed with
the messages `failed: _expression_statement restriction (BC 35.7%)` and
`failed: fail-loud backstop (BC 33.3%)` — find them by message, since `stash@{N}`
indices shift whenever any stash is dropped.

`_expression_statement: $ => $._expression` lets a bare literal stand where a
statement belongs. Narrowing it to call/member forms dropped BC.History to 35.7%;
a wider set with `prec(20)` and a declared conflict gave 33.3%. The unexplored lead,
recorded in the rule's own comment in `grammar.js`, is that the rule sits in the
`inline` array — removing it there changes what the conflict resolution can see.
Both prior attempts left it inlined.

## 5. Gate self-test: 5 of 23 cases had never been green on a runner — RESOLVED 2026-09-09

**Established:** output captured from run `31548406743`, job `93965657846`
(`gh run view <id> --job <id> --log`). Final line: `gate-selftest: 17 passed,
5 failed, 1 skipped, of 23 selected`. The five fell into two clusters — the whole
step-6 AL-parsing path dead on the runner (3 cases, including the harness's own
control `step6-clean-corpus-passes`), and both ts-lock guard cases reporting
`holder A never acquired the lock`.

**Resolved:** the two clusters were **one cause**, not two bugs. Four scripts were
committed as mode 100644: `parse-al-parallel.sh`, `tools/ts-lock.sh`,
`tools/gate-fixtures/ts-lock-release-guard.sh` and
`tools/gate-fixtures/json-offsetting-loss/tree-sitter`. The harness runs each gate
through `bash`, so the gates themselves did not need the bit — but
`validate-grammar.sh` Step 6 execs `./parse-al-parallel.sh` directly (Linux:
`Permission denied`, exit 126 → "no readable summary" → cluster A), the ts-lock guard
execs `../ts-lock.sh` with stderr silenced (holder A never creates the lock → cluster
B), and PATH lookup skips a 100644 shim (the real `tree-sitter` runs, nothing is
injected, `pap-offsetting-loss` exits 0). None of it reproduces on Windows, where the
repo is written: `core.fileMode=false`, so index modes are invisible to `ls`, to
`git status` and to Git Bash, which runs a 644 script. The same class had already
hit `tools/check-wasm-fresh.sh` once (bed960a) and was fixed for that one file.

Established by reproducing in a fresh Linux clone (WSL, tree-sitter 0.27.0), which
checks out index modes: byte-identical failure messages to CI, then 21/23 passing
after `git update-index --chmod=+x` on every tracked `*.sh` and shim. The control
still exited 1 for a second reason hidden behind the first: Step 9 (WASM freshness,
added in 4.0.1 after this harness) failed in the scratch copy with
`missing tree-sitter-al.wasm`, because the scratch never carried the wasm or its
stamp. Both are copied now, and Step 9 gained its own mutation case,
`step9-wasm-stale`. Final: 23 passed, 1 skipped (no C toolchain), of 24.

The assertions were not relaxed. The gate for the class is `tools/check-exec-bits.sh`
(validate-grammar.sh Step 10, and its own CI step): it reads the git index, so it
answers the same on every platform. Full write-up in the CHANGELOG entry for the
release after 4.1.0.

## 6. Three uncovered bytes: a doubled UTF-8 BOM — RESOLVED 2026-11-08 (not a defect)

**Established:** measured at the 4.0.1 release with a leaf-walking gap scanner
over both corpora — 36,852 files, exactly 3 non-whitespace bytes covered by no
leaf, all in
`DO.Support/BC/BaseApp/Test/Tests-VAT/ERMVATServCharge.Codeunit.al`. BC.History is
clean at 0.

The file opens with **two** UTF-8 BOMs, at offsets 0 and 3. The first is file
preamble and correctly belongs to no node; the second is equally not AL source,
but it is not at offset 0, so nothing excludes it and no node claims it. Strictly,
the CST is not lossless over those 3 bytes.

Deliberately not "fixed" by widening the scanner's BOM exclusion: that would hide
it rather than decide it. The open question is what the tree *should* do with a
second BOM — alc's verdict on the file has not been probed, and that verdict
decides whether this is an extra to absorb or text to surface.

**alc verdict (2026-11-08, alc 18.0.41): ACCEPT.** A codeunit opening with two BOMs
(`EF BB BF EF BB BF`) compiles, and so does one with a U+FEFF at the start of a line between
two declarations. Probes: `tools/alc_probe/cases/item6-doubled-bom/` (`doubled_bom.al`,
`mid_file_bom.al`). Making them committable needed one fix in `tools/alc_probe/matrix.py`:
`read_text` keeps a leading BOM, so the header reader never saw the `// expect:` lines of a
BOM-initial case; it now strips U+FEFF before the `//` test.

**Resolution: the grammar already agrees.** U+FEFF is its own `extras` entry (`grammar.js`,
`/﻿/`) and in the scanner's extra-space set, and the comment at the BOM extra records
that a BOM at file start or between statements parses cleanly (alc rejects one glued to a
keyword or inside an identifier, which is why it is not plain whitespace everywhere). Both
probes parse with no ERROR: the second BOM is skipped as an extra, as whitespace is. "No leaf
claims it" is what an extra is; only the old leaf-walking gap scanner counted those bytes, and
`tools/validate_al_file.py`'s `_significant()` already strips every EF BB BF. Not a defect.

Two traps that any re-measurement will hit, both of which produced a wrong answer
first:

- **Excluding the leading BOM is mandatory.** Without it, 1,788 BC.History files
  report 3 bytes each (5,364 total) and the corpus looks broken.
  `tools/validate_al_file.py`'s `_significant()` excludes it for the same reason.
- **An `ERROR` node covers its own bytes**, so feeding the scanner deliberately
  broken AL produces *no gap* and proves nothing. The control that works is a
  build that ignores anonymous leaves: it must report gaps on a file the real
  scanner calls clean (22 bytes on a 6-line codeunit, 213 on a real
  PermissionSet).

## 7. Adopt the split-matrix probe tooling under `tools/` — RESOLVED 2026-09-29

**RESOLVED 2026-09-29 (roadmap A2, commits `a9b0431`, `282aa1b`, `74fe12e`; fix round 1 `fc22ba2`).**
`python -m tools.alc_probe run <case.al|dir> [--check] [--json OUT]` compiles every
symbol assignment of a case split and flat (the oracle resolver's text), after a valid
and a garbage control, in isolated projects with a fresh `.app`, and records the
compiler's identity. A broken project (no error located in a `.al` file) is `BROKEN` and exits 2; a flat/split
disagreement is `MISMATCH`. The compile core, `tools/alc_probe/core.py`, is shared
with `tools/config_oracle/probe_alc.py`. The BC 29 and G11 probes (items 1, 17, 18,
19) are committed under `tools/alc_probe/cases/` and reproduce every recorded
verdict. Format and exit codes: `tools/alc_probe/README.md`. The text below is the
original entry.

**Still separate:** `tools/precedence/probe.sh` compiles its 196 cases through its own
bash loop, and reads any missing `.app` as a REJECT (its four controls are the only
guard against a broken rig). Porting it to `tools/alc_probe/core.py` means a Python
rewrite that keeps the `alc-results.tsv` first-error-message format, and re-validating
all 196 rows against a BC 28 symbol-package cache, since those results were taken with
alc 18.0.37. Not done in A2.

**Established:** the method (see *The instrument*, above) exists and works; the
tooling that automates it was written ad hoc during the release and never landed.

Automating the four-way compile is what makes items 1–3 cheap to re-verify. It
caught one of its own case-construction bugs during the release — a probe that
would otherwise have been filed as "alc rejects Implementation splits", which is
false.

## 8. `var_body` admits body elements: procedures land inside the global var section — RESOLVED 2026-09-28

**Resolution:** `var_body` no longer admits `preproc_split_procedure`, and
`preproc_conditional_var`'s branches admit only `variable_declaration` and
`var_attribute_item`. The conditional/split procedures now parse at body level,
as siblings of the var section. The one real crossing (a branch that continues
the var section and then starts procedures, `AOAIDeploymentsImpl.Codeunit.al:28`)
gets a new sibling rule, `preproc_split_var_section_tail`, whose `variables`
field holds the continued declarations. Measured after the fix:
- BC.History, DC and BC 28.1: 0 ERROR/MISSING nodes.
- tree-harness: exactly 59 BC.History files changed. Across them the only node
  changes are re-spanned `var_section`/`var_body` and 116 `preproc_conditional_var`
  -> 115 body-level `preproc_conditional` + 1 `preproc_split_var_section_tail`.
- Config-oracle quick tier: discrepancies 9 -> 1 (the remaining one is the known
  mid-file-BOM oracle false positive), pass 246 -> 264.
- STATE_COUNT 14,661 -> 13,902.
- Three fixtures had asserted the defect (a `protected var` section nested in
  another var section's body; procedures inside `var_body`) and were corrected.
- The oracle lowering for `preproc_split_var_section_tail` is milestone-2 work
  (a cross-sibling merge into the preceding var_section); it is registered
  `unsupported` until then.

The original finding follows.

**Established:** config-oracle quick tier, 2026-09-28 (milestone-1 results,
`docs/superpowers/plans/2026-09-27-config-oracle-milestone-1-results.md`), grammar
sha `61299ce05fb988e7`, HEAD `1243f8c`. Production census and alc probe the same day.

Two grammar paths let a `var` section absorb what follows it:

1. **Split shape.** `var_body: repeat1(choice(..., $.preproc_split_procedure))` lists the
   split procedure directly, so a `var` section followed by an `#if`-split procedure
   signature swallows the whole procedure and its attribute.
2. **Conditional shape.** `preproc_conditional_var` (the next rule after
   `var_attribute_item`) accepts `$.attribute_item` and `$._body_element` in every arm,
   so a COMPLETE `#if … procedure … #endif` after a global `var` section is swallowed
   too. Minimal repro:

   ```al
   codeunit 50100 P
   {
       var
           G: Integer;

   #if not CLEAN24
       procedure X()
       begin
       end;
   #endif
   }
   ```

   parses as `var_section > var_body > (variable_declaration) (preproc_conditional_var
   (preproc_if …) (procedure …) (preproc_endif …))`.

In both, the tree claims a procedure is a member of the var section. No configuration
of the text has that shape: the single-configuration reference ends `var_section` at
its last `variable_declaration` and puts the attribute and procedure in
`declaration_body` as siblings.

**Census** (every tree of the 2,386 `#if` files in the three roots, counting direct
`var_body` children that hold a non-variable body element; `pragma`-only conditionals
excluded, they are extras):

| corpus | split shape | conditional shape with procedure(s) | procedures inside | other |
|---|---|---|---|---|
| BC.History | 1 node / 1 file | 115 nodes / 58 files | 227 | 1 (`protected var` section nested in `var_body`, `Sales/Pricing/SalesPrice.Table.al:275`) |
| BC 28.1 | 0 | 66 nodes / 24 files | 212 | 0 |
| DC | 0 | 2 nodes / 2 files | 20 | 1 (procedure attribute alone in the `#if`, `Cloud Migration/CDCCloudMigrationMgt.Codeunit.al:16`) |
| **total** | **1** | **183 nodes / 84 files** | **459** | 2 |

Example sites (1-based rows):

- split: `BC.History/BaseApp/Source/Base Application/Foundation/Shipping/ShippingAgent.Table.al:87`
  (`GetTrackingInternetAddr`).
- conditional: `BC.History/System Application/Source/System Application/Password/src/PasswordDialogManagement.Codeunit.al:20`
  (its `var_section` spans rows 17–92 and holds five procedures).
- conditional: `H:/Git/BC28.1/Application Test Library/Source/Application Test Library/LibraryPatterns.Codeunit.al:390`
  (`var_section` rows 11–396).
- conditional: `DC/Cloud/.dependencies/DC/Codeunit/CDCCaptureRTCLibrary.Codeunit.al:23`
  (19 procedures in one conditional; `var_section` rows 8–213).

**Why the oracle reported only 8 of these.** The quick tier's 8 discrepancies are all
the split shape: `attribute_preproc_procedure.txt#0` (CLEAN24=0/1),
`preproc_interrupted_var_section.txt#0` (CLEAN24=0/1), `#1` (CLEAN25=0/1), `#2`
(CLEAN24=0/1); both files pin the wrong nesting as expected output. The conditional
shape is invisible for now: `preproc_conditional_var` has no lowering handler in
milestone 1, so every configuration containing one is `cannot-validate:
lowering:unsupported-type` (22 quick-tier configurations). The resolve tier does no
lowering and cannot see either shape.

**alc probe** (four-way; `tools/config_oracle/probe_alc.compile_probe`, not committed
as a script). The probe did **not** compile the table fixture or ShippingAgent: it used
an Integer-typed codeunit copy of the split fixture, so it needs no symbols:

```al
codeunit 50100 Probe
{
    var
        GlobalVar: Integer;

#if not CLEAN24
    [Obsolete('Field length will be increased', '24.0')]
    procedure TestProc(Param: Text[30]) Result: Text
#else
    procedure TestProc(Param: Text[50]) Result: Text
#endif
    var
        LocalVar: Text;
    begin
        Result := Param;
    end;
}
```

Flat undefined (the `#if not CLEAN24` arm with its directive lines removed), flat
defined (the `#else` arm), split with `[]` and split with `["CLEAN24"]`: all four
ACCEPT. Controls in the same session: `unit("        Message('x');")` ACCEPT and
`unit("        GARBAGE!! ;;; }{")` REJECT (AL0104, AL0111, AL0183, AL0198). The
conditional shape was not probed separately; its flat configurations are an ordinary
var section followed by procedures.

**Fix direction (not attempted):** `var_body`, and the arms of `preproc_conditional_var`
when it sits in `var_body`, admit only `variable_declaration`, `var_attribute_item` and
their own conditionals. A split or conditional procedure, and a procedure-level
attribute, then end the `var_section` and attach as its sibling in `declaration_body`
(which already hosts `preproc_split_procedure` and `preproc_conditional`). If
`preproc_conditional_var` still needs body elements elsewhere, split it into a
var-only form for `var_body`. The two fixtures' expected trees change and must be
re-derived from `tree-sitter parse`, not `-u`'d; the census above is the
before-measurement.

## 9. `&&` and `||` in `#if` conditions: the grammar accepts what alc rejects — RESOLVED 2026-10-01

**Established:** `tools/config_oracle/probe_alc.py` probes `ampamp_rejected` and
`pipepipe_rejected` (AL0631; `docs/preproc-directive-semantics.md`), against
grammar.js `preproc_or_expression` / `preproc_and_expression`, which each take
`choice(kw('or'|'and'), '||'|'&&')`.

The parser builds a clean `preproc_and_expression` over `#if A && B`; the compiler
refuses the file. The config oracle's resolver follows the compiler and reports
such a file as `cannot-validate: resolver:unsupported-condition-token`, so the
oracle cannot compare it. Production impact: zero — no `#if`/`#elif` line in
BC.History, DC or BC 28.1 uses `&&` or `||` (grep, 2026-09-28). Per "parse
structure, don't validate" this may be kept on purpose; if so, say so here and
close the item, otherwise remove the two string alternatives.

**Fixed (roadmap B2, decision 3):** 1d01707 removes both alternatives from
`preproc_or_expression`/`preproc_and_expression` and the `"&&"`/`"||"` captures from
`queries/highlights.scm`. `#if A && B` is now an ERROR in the condition, pinned by two
cases of `test/corpus/directive_line_rejected_negative_test.txt`. The resolver's
`unsupported-condition-token` refusal keeps its classification (fixture-classes.tsv).
Production: still 0 sites in the four corpora; tree-harness: all 15,358 BC.History trees
byte-identical.

## 10. Split `add*` headers whose bodies stay open over `#endif` (EDocumentDE)

**Established:** by measurement on 2026-09-28, during the BC 29 family-E work
(`docs/bc29-parse-gaps.md`). alc accepts both configurations.

```al
#if not CLEAN27
    addafter(A) { group(X) { Caption = 'X';
#else
    addlast(B) { group(Y) { ShowCaption = false;
#endif
        field(F; Rec.F) { } } }
```

The one-level form fails too: `#if addafter(A) { #else addlast(B) { #endif … }`.
The only file is `Apps/DE/EDocumentDE/app/src/EDocumentServiceDE.PageExt.al`.
(Item 112 records the other header-and-`{` splits, where a table field's arms cost only +22 states.)
A `preproc_split_layout_open` rule parses it. Its cost against 14,630 states:

| attempt | STATE_COUNT |
|---|---|
| depth 1, branch `add*(…) {` only | +835 |
| depth 1, branch `add*(…) { <layout elements>` | +1,508 |
| depth 1, branch body as the shared `layout_body` | +2,270 |
| depths 1 and 2 (the real file) | `generate` still running after 600 s CPU; stopped |

**Why it costs this much.** After `#if add*(…) {`, `preproc_conditional_layout`
reads the same text as a complete `add*_modification`, until the `#else`. So
two nonterminals share the whole layout-body prefix, and LR must copy that
automaton for each. The same mechanism made the recursive `begin` arm of
`preproc_split_open_statement` cost +2,540 (family G). There, a narrower arm
solved it. Here no narrower arm exists: the headers and braces are the
construct.

**What would fix it cheaply.** The general answer to crossing constructs is a
configuration-aware parse: parse each configuration and merge the trees. This
is the same answer recorded for family H. The configuration-consistency oracle
already resolves configurations, so its resolver is a starting point. This is
an architecture change, not a rule, and it is not filed as a known limitation.

State review C1 (2026-11, `#endif` a grammar regex) changed this file's recovery tree only; it still ERRORs (row in `tools/perf/delta-reviewed.tsv`).

## 11. A one-pair ML value parses as a comparison (G9) — RESOLVED 2026-10-04

**Resolution (7dea427, c3858ff, roadmap B4):** the compiler's 13 ML names and
`Namespaces` are keyed by name in the scanner (`ML_PROPERTY_NAME`,
`NAMESPACES_PROPERTY_NAME`), like CalcFormula. A one-pair ML value is `ml_value_list`,
flat and in a whole-value `#if` arm with either `;` placement; `Namespaces` is
`namespace_value_list`. The strict xfail below now passes and is no longer an xfail.
Correction to the text below: the keyed set is **the compiler's 13**, read from alc's
own tables, not "every name ending in `ML`" (`FooML`, `CaptionMLX` stay generic).
Spec: docs/superpowers/specs/2026-10-01-pair-list-property-keying-design.md.

**Established:** 2026-09-28, config-oracle milestone 2 Task 18, while fixing G8.
alc accepts `CaptionML = ENU='c';` (probe: a table with that property compiles;
`CaptionML = ENU=;` is rejected with AL0219).

```al
CaptionML = ENU='c';            // (property_expression (comparison_expression ...))
CaptionML = ENU='a', DAN='b';   // (ml_value_list (ml_value_pair ...) (ml_value_pair ...))
```

With one pair, `ENU='c'` is also a complete expression, and the flat parse takes
`property_expression`. Nothing in the value tells the two apart: `Visible = A = 'b';`
really is a comparison. Only the property NAME does, which makes this the
`CalcFormula` situation (CLAUDE.md: the one property keyed by name, "do not
generalise this"). A fix is therefore a design decision, not a rule: key the ML
properties (`CaptionML`, `ToolTipML`, `OptionCaptionML`, ... every name ending in
`ML`) by name in the scanner, as `CALC_FORMULA_PROPERTY_NAME` does, or accept the
expression reading.

Production impact: zero. ML properties occur in 6 files over BC.History, DC,
BC 28.1 and BCApps 29.0 (`grep -rlE '^\s*\w+ML\s*='`), and every one has two or more
pairs. The config oracle sees it in exactly one shape: a whole-value `#if` whose
arm is a one-pair ML value with the `;` after `#endif` (the arm is `ml_value_list`
before the directive, the flat parse is a comparison before `;`). That shape is a
strict xfail, `test_single_pair_ml_arm_before_endif` in
`tools/config_oracle/tests/test_property_value_conditional.py` (moved there from
`test_table_relation.py` by G6, unchanged). **Still open after G6**: G6 renamed
the whole-value conditional (`preproc_conditional_property_value`) and did not
touch its arms, so the xfail still fails for the same reason.

---

## 12. Hidden MISSING tokens are invisible to `tree-sitter parse`, `--json-summary` and parse-al-parallel.sh — RESOLVED 2026-09-29

**Resolution (308f64c, roadmap A1):** `tools/has_error_sweep.py` classifies each
input as clean / visible / hidden-only and exits 1 on either error class, 2 when
it cannot run. It runs as validate-grammar.sh Step 3b (corpus fixtures) and
Step 6b (`--full`), and in CI over the fixtures and `tools/gate-fixtures/al-corpus`.
Measured: the 673528e^ parser gives hidden-only on 5 of the 8
`test_directive_eol.py` inputs (`tree-sitter parse --json-summary`: 8 of 8
successful). BC.History, DC, BC 28.1 and BCApps 29.0 have 0 hidden-only files.
BCApps has 2 visible (EDocumentDE, APAC ERMPurchaseReportsIII).
**Correction to the text below:** `tree-sitter test` is not blind. Its actual tree
prints `(MISSING _directive_eol)`, so a corpus fixture that holds the triggering
input fails Step 2. The blind tools are `tree-sitter parse`, `--json-summary` and
parse-al-parallel.sh.


**Established:** 2026-09-28, milestone 2 whole-branch review, then the
`_directive_eol` fix (`673528e`). Before it, `#if A` followed by `\f\n`, `\v\n`,
` ﻿\n` or `\r\r\n` gave a MISSING `_directive_eol`. py-tree-sitter's
`root_node.has_error` was True (`tools/config_oracle/tests/test_directive_eol.py`,
5 of 8 cases failing on the old scanner).

A MISSING node for a HIDDEN (`_`-prefixed) token is not printed. So
`tree-sitter parse` shows no `MISSING`, `--json-summary` reports `successful`,
and `parse-al-parallel.sh` counts the file as parsed OK. (`tree-sitter test` does
print `(MISSING _directive_eol)`, so a corpus case holding the input would fail;
none did.) The config oracle's replay 3 was the same class:
"CLI-silent, not API-silent".

Proposal: a gate that sweeps a corpus with py-tree-sitter and fails on any file
whose `root_node.has_error` is True while it has no visible ERROR/MISSING node.
The loader (`tools/query_coverage/loader.py`) and `ir.from_tree`'s
`has-error@` fallback already exist, so it is a small script plus a
`validate-grammar.sh --full` step. Until then, a fix touching a hidden token
needs a `has_error` pytest, not a corpus fixture.

---

## 13. Candidate G10: `Visible = Rec.A #if X and B #endif ;` ERRORs — RESOLVED 2026-10-05

**Resolution (e0f9e8c, roadmap B5):** `TableRelation` is keyed by name and a dotted value
of any other property is an expression, so `Visible = Rec.A #if X and B #endif ;` parses as
the expression continued across the `#if`, like the flat `Visible = Rec.A and B;`. Spec:
docs/superpowers/specs/2026-10-04-table-relation-keying-design.md. The text below is the
original finding.

**Established:** 2026-09-28, milestone 2 whole-branch review. Reproduced at
`673528e` (page field, `has_error` True). The review found it predates this branch.

```al
Visible = Rec.A
#if X
 and B
#endif
;
```

Flat, `Visible = Rec.A and B;` is `property_expression(logical_expression)` and
`Visible = Rec.A;` is `table_relation_value`. With the `#if` the
`table_relation_value` reading wins: the tree is `table_relation_value` holding a
`preproc_conditional_table_relation` whose arm is `ERROR (identifier)` for `and`.
Unchanged by G6 (re-parsed after it): this is the relation-continuation route,
which keeps `preproc_conditional_table_relation`. Item 15 is the root question.
G5's `preproc_conditional_expression_tail` would be
the flat-shaped reading; why it loses here is not yet traced. Production sites:
not measured. alc four-way probe not
yet run.

---

## 14. The resolve and full tiers exit 1 on production corpora — RESOLVED 2026-09-29

**Established:** 2026-09-28, milestone 2 Task 17 and the P6 runs (results doc,
"Resolve sweep" and "Run 3"). `runner.run` exits 0 only when every non-`pass`
record is classified, and only the quick tier loads a classification file
(`tools/config_oracle/fixture-classes.tsv`, fixtures only). Production records
that cannot validate (the 7 BCApps `reference-error:error` records of invalid
source, the milestone-3 `unsupported-type` records) are classified in the results
doc, not in any file the runner reads, so every production run exits 1 even when
it is clean. Needed before the full tier can gate: a production classification
file, keyed like `fixture-classes.tsv`, loaded by `--tier resolve|full`.

**2026-09-29 (roadmap A3):** the quick tier had the same defect. `fixture-classes.tsv`
listed nothing, so `run --tier quick` exited 1 on every clean tree. Its 150
cannot-validate records are now classified there, as `negative`, `invalid-config` or
`debt(C1)`, and the quick tier exits 0 and gates (Step 5e, CI). The production half
is still open (A4).

**2026-09-29 (roadmap A4): RESOLVED** in d4e32aa. `--tier resolve|full` load
`tools/config_oracle/production-classes.tsv`: 434 exact entries (debt(C1, M3) 413,
debt(F1, F1) 14, invalid-source 7, the last backed by `tools/alc_probe/cases/production-invalid/`).
Measured on all four corpora: full exits 0 (1,295 s; 14,228 pass, 434 classified, 0 stale,
0 discrepancies), resolve exits 0 (476 s; 14,655 pass, 7 classified). A classified
configuration still counts as not validated.

---

## 15. Dotted property references are classified as table relations — RESOLVED 2026-10-05

**Resolution (e0f9e8c, roadmap B5):** correction to the root question below: the compiler
answers it with per-host dispatch. It reaches its relation grammar
(`ParseTableRelationPropertyValue`) through the one property name `TableRelation` and
nothing else, so the fix is the CalcFormula route after all: name-keying that one name
(`TABLE_RELATION_PROPERTY_NAME`), with no neutral node. A relation target is one
`qualified_name`; 14,011 dotted values of other properties became expressions. Spec §2.1.
The text below is the original finding.

**Established:** 2026-09-28, G6 design review (gpt-6-astra, section 2E). Not
probed with alc; nothing here is a parse error.

`Visible = Rec.A;` is `table_relation_value(table_relation_expression(
simple_table_relation table: (member_expression)))`: an ordinary dotted
expression, claimed to be a table relation and fielded `table`. Renaming
`table_relation_value` alone would not help, because its descendants still say
`simple_table_relation` and `table`. Reachability from every property is not
the defect -- a relation-shaped value may be recognised without validating the
name -- the misclassification is. A fix needs one neutral representation for
an ambiguous dotted reference that the flat form AND the split forms (item 13,
G10) both give, or contextual parsing keyed by the property name (the
`CalcFormula` route, which CLAUDE.md says not to generalise lightly). G6 left
this open on purpose: it is a property-grammar redesign, not a rename.

---

## 16. `CalcFormula` has no whole-value conditional — RESOLVED 2026-10-05

**RESOLVED 2026-10-05 (roadmap B8).** alc accepts the whole-value `#if` in every shape probed
(`tools/alc_probe/cases/calcformula-conditional`, 10 cases, 48 compiles); a `tableextension`
`modify` host is rejected (AL0171) and gets no grammar. `_calc_formula_value` adds a keyed
conditional (`keyedValueConditional`, arms `value:` `aggregate_formula` / `lookup_formula`, the
ML pattern with an optional arm `;`), `_property_with_terminator_in_if` gains a CalcFormula arm
for the `;`-in-the-arms placement, and an all-empty `#if` before the formula is an unfielded
prefix inside the property. Pinned by `test/corpus/calcformula_conditional_test.txt` and
`tools/config_oracle/tests/test_calcformula_incremental.py`. The text below is the original report.

**Established:** 2026-09-28, G6 design review (section 2F). Read from the
grammar, not probed.

`preproc_conditional_property_value` is reached through `_property_value`, and
the `CalcFormula` arm of `property` takes `_calc_formula_expression` instead,
so `CalcFormula = #if X sum(T.A) #else count(T) #endif;` does not get the new
node. Support, if alc accepts the form, must keep formula-shaped arms
(`aggregate_formula` / `lookup_formula`), not route them through
`_property_value`, where a no-`where` aggregate is a call (issue #21).

---

## 17. `_property_with_terminator_in_if` has no host parity: valid AL ERRORs at two hosts — RESOLVED 2026-09-28

**RESOLVED 2026-09-28 (G11, commit `04af3f6`).** `grammar.js` lists
`$.property` directly at exactly three hosts: `_body_element`,
`_action_element` and `assembly_body` (every other property host reaches it
through `_body_element`). The two without the variant now take
`_property_whole_value_in_if`: the whole-value form of
`_property_with_terminator_in_if`, without its relation form. Measured: the
full variant at both hosts cost +217 states (action +161, assembly +61), the
whole-value one +89 (action +66, assembly +28), with one conflict needed at
the action host. No relation property is valid at either host: alc rejects
`TableRelation` there (AL0124), and also `Permissions`, flat and split, so
`permissions_property` has no parity gap either. Pinned by
`test/corpus/property_terminator_in_if_hosts_test.txt` (area, assembly, and
an action group, which always parsed; alc four-way ACCEPTs all three) and
`test_semicolon_inside_arms_at_direct_property_hosts` in
`tools/config_oracle/tests/test_property_value_conditional.py`
(cannot-validate before, pass after). The text below is the original report.

**Established:** 2026-09-28, G6 design review (section 2F), then a four-way alc
probe in G6 fix round 1 (X defined/undefined x split/flat, runtime 15.0, no
symbol packages). The probe discriminated: `OptionMembers = A B;` and an
assembly `Version =` split whose arms lack the `;` were both rejected (AL0104)
in the same project.

The variant whose `;` sits inside a `#if` arm (`ToolTip = #if X 'a'; #else 'b';
#endif`, no `;` after `#endif`) is aliased to `property` only in
`_body_element`. Two hosts list `$.property` alone:

| host | probe | alc, all 4 configurations | this parser, split form |
|---|---|---|---|
| `_action_element`, via `action_body` (an `area(...)` in `actions`) | RoleCenter page, `area(Embedding) { ToolTip = #if X 'a'; #else 'b'; #endif action(A) { RunObject = page P; } }` | ACCEPT (exit 0, app written), flat and split | **ERROR** (3 ERROR nodes, from the `#if` line through `#endif`) |
| `assembly_body` | `dotnet { assembly(mscorlib) { Version = #if X '4.0.0.0'; #else '2.0.0.0'; #endif Culture = ...; PublicKeyToken = ...; type(System.DateTime; MyDateTime) { } } }` | ACCEPT, flat and split | **ERROR** (1 ERROR node over the conditional) |

The review also saw `Caption = #if X 'a'; #else 'b'; #endif` directly in
`area(Processing)` give a MISSING `;`. That form is not valid AL anyway:
AL0124, Caption cannot be used on an action area. ToolTip on `area(Embedding)`
is the production shape: 5 sites in BC.History, e.g.
`AccPayablesCoordinatorRC.Page.al:175`, all flat.

The after-`#endif` placement works everywhere `property` does. A property
inside `action(...) { }` or `group(...) { }` is unaffected: those bodies are
`declaration_body` or include `_body_element`. Production sites of the split
form at these two hosts: 0 (every file parses clean). To fix: add
`alias($._property_with_terminator_in_if, $.property)` to `_action_element`
and `assembly_body`, then measure the conflicts and states that adds.

---

## 18. A `#if` that opens a link list is split off as a whole value (G8 regression); an opening option-member `#if` ERRORs — RESOLVED 2026-09-28

**Link list: RESOLVED 2026-09-28 (G11, commit `28c601f`).** Traced:
`link_value_list`'s `prec.left(6)` beat
`_link_value_branch` (prec 0) in a reduce/reduce, which tree-sitter settles by
precedence before `conflicts`, so the list-internal reading was dropped at
generation time (measured: with only the arm `;` required, the unquoted form
ERRORed instead of misparsing). Fix: prec 6 on the arm plus a declared
conflict, and the `;`-inside-the-arms whole value
(`_property_value_conditional_in_if`) now requires each nonempty arm's `;`, so
it can no longer end a property with no terminator. alc four-way ACCEPTs the
unquoted, quoted and `RunPageLink` forms; all three now match pre-G8
(`3c6ca40`). Pinned by `test/corpus/link_list_opening_conditional_test.txt`
and `tools/config_oracle/tests/test_list_opening_conditional.py`.

**Option-member list: RESOLVED 2026-09-28 (G11, commit `6fed757`).**
`option_member_list` gained a head alternative, `preproc_conditional_option_members`
then a REQUIRED member, so a `#if` that opens the list and is continued after
`#endif` gives `option_member_list(preproc_conditional_option_members ...)`,
the mid-list shape. alc four-way ACCEPTs `A, #endif B, C;`, `A, #endif B;`,
both arms prefixes, quoted members, and an opening `#if` followed by a
mid-list one (X, Y all four); `A, #endif B C;` is rejected (AL0104). +68
states, eight conflicts. Pinned by
`test/corpus/option_list_opening_conditional_test.txt` and the oracle witness
above. A configuration that leaves ONE member is a bare leaf flat
(`OptionMembers = B;` is `value: identifier`), which the list cannot also be,
so the oracle gains a named rewrite, **option-member-list-unwrap**
(`lowering/engine.py`, with a mutant test). The history below is kept as it
was established.

**Established:** 2026-09-28, G6 acceptance fixtures, corrected in G6 fix round 1
after review. Trees below re-parsed at G6 (`e842a75`); the review found the same
at `def2879`. alc accepts every form here with the symbol defined and undefined
(probe discriminated: `OptionMembers = A B;` rejected in the same project).

**Link list, unquoted field names: a SILENT misparse, no ERROR.**

```al
SubPageLink =
#if X
    A = field(B),
#endif
    B = field(A);
```

gives TWO properties:

```
(property name: (property_name)                 ; SubPageLink, no `;`
  value: (preproc_conditional_property_value
    (preproc_if ...) value: (link_value_list (link_value ...)) (preproc_endif ...)))
(property name: (property_name)                 ; `B`
  value: (property_expression (call_expression function: (identifier) ...)))
```

The first is `_property_with_terminator_in_if` (whole-value arm, no
terminator); the second reads `B = field(A);` as a new property named `B`
whose value is a call. The tree has no ERROR and no MISSING, so
`parse-al-parallel.sh`, `validate-grammar.sh` and the corpus error-count gates
all report it as clean. `RunPageLink` inside an `action(...)` behaves the same
(review). At `3c6ca40`, the commit before G8, it was one
`link_value_list(preproc_conditional_link_values ...)`: a **G8 regression**.

**Link list, quoted field names: ERROR.**

```al
SubPageLink =
#if X
    "A" = field(B),
#endif
    "C" = field(D);
```

gives `property` holding `ERROR(preproc_conditional_property_value ...)` then
`value: link_value_list` (ERROR over the `#if` ... `#endif` lines). A quoted
name cannot start a property, so the split reading is not available and the
parse errors instead. At `3c6ca40` this form was
`link_value_list(preproc_conditional_link_values ...)` (measured).

The likely mechanism for both, NOT traced: since G8 a whole-value arm may be any
`_property_value`, so `A = field(B),` also reduces to `link_value_list`, and
that rule's `prec.left(6)` decides the reduce/reduce against
`_link_value_branch` statically; GLR never keeps the list-internal reading.

**Option-member list: ERROR, and never supported.**

```al
OptionMembers =
#if X
    A,
#endif
    B;
```

gives `property value: (preproc_conditional_property_value ... value:
(option_member_list (option_member (identifier))) ...)` with no terminator,
then `ERROR (identifier)` for `B` and an `empty_statement` for the `;`. It
ERRORed at `3c6ca40` too: `option_member_list` admits a conditional only after
a comma, so there is no list-internal reading to lose.

The permission form (`Permissions = #if X tabledata A = R, #endif tabledata B =
R;`) is unaffected and stays list-internal (pinned in
`test/corpus/property_value_conditional_node_test.txt`, as are the mid-list
link and option forms). Production sites: 0 for the ERROR forms; the silent
form is invisible to the error-count gates, but the G8 and G6 tree-harness runs
were byte-identical, so no BC.History or BC 28.5 file changed tree. None of
the opening forms is asserted by a fixture: the fixture would bless a defect.

---

## 19. A relation continued into a `#if` with the `;` after `#endif` loses its terminator — RESOLVED 2026-09-28

**RESOLVED 2026-09-28 (G11, commit `824fcf4`).** `table_relation_value`
gained a third form, `table_relation_expression preproc_conditional_table_relation`,
so the flat `property` holds the continuation and its `;`. alc four-way
ACCEPTs the `#if/#else` form, the no-`#else` form and an `else` before the
`#if` (the last always parsed); `else Resource Customer` is rejected (AL0104).
+31 states, one conflict. Pinned by
`test/corpus/table_relation_continuation_semicolon_after_test.txt` and
`test_else_join_with_semicolon_after_endif_every_config` in
`tools/config_oracle/tests/test_table_relation.py` (discrepancy before, pass
after). The text below is the original report.

**Established:** 2026-09-28, G6 acceptance fixtures; reproduced at `def2879`,
before G6.

```al
TableRelation = if (Type = const(Item)) Item
#if X
    else Resource
#else
    else Customer
#endif
    ;
```

No ERROR, but the `;` is an `empty_statement` sibling of the `property`, not
its terminator. `table_relation_value` is `choice(expression, conditional)`, so
the flat `property` cannot hold `expression conditional`; only
`_property_with_terminator_in_if` (via `_table_relation_split_value`) can,
and that variant takes no `;`. The flat parse of either configuration keeps the
`;` in the property. Not asserted by a fixture. alc not probed.

---

## 20. `#endif;`: the grammar accepts a token after `#endif` that alc rejects — RESOLVED 2026-10-01

**Established:** 2026-09-29, A3 (config-oracle gate) review and fix rounds 1-2. Manual
alc 18.0.41 compiles, each with X defined and undefined, runtime 15.0, no symbols
packages:

| input | alc |
|---|---|
| `TableRelation = #if X T; #else T; #endif;` (property) | REJECT, AL0631, both configurations |
| `begin #if X Message('a'); #endif; end;` (code block) | REJECT, AL0631, both configurations |
| the same two without the `;` after `#endif` (controls) | ACCEPT |
| `#endregion;` | ACCEPT (region lines take free text) |

**What the grammar does:** no ERROR, no MISSING (`has_error` is false, checked with
py-tree-sitter). `preproc_close` covers `#endif` alone, and the `;` is parsed as
something else in each of the two shapes:
- in a property it becomes the property's `;` terminator;
- in a code block it becomes an empty statement.

This is the same class as item 9 (the grammar accepts what alc rejects). Four positive
fixtures had this typo until A3 fix round 1 (45660ac) corrected them. So no fixture
exercises the shape now, and this item is its only record.

**Production impact:** 0 `#endif` lines with a trailing token in BC.History, DC,
BC 28.1 W1 (`H:/Git/BC28.1`) and BCApps 29.0 (`H:/Git/BCApps-29.0`). Measured with
`grep -rniE '^\s*#\s*endif\s*[^[:space:]/]' --include=*.al`. The two production
directive lines that do end in `;` are `#endregion;` (the Continia connector's
`ContiniaAPIRequests.Codeunit.al:882`, in BC 28.1 and BCApps 29.0), which alc
accepts.

**Owner:** roadmap B2 (directive-word boundaries, and what may follow a directive
word).

**Not pinned by alc_probe.** The oracle's resolver, which `alc_probe` uses for
discovery, refuses a token after `#endif` (`resolver:trailing-token`), so no
`alc_probe` case can hold this input. It is the same limit as the 13
resolver-refused deliberate negatives in `fixture-classes.tsv`. C2's raw-compile
mode, which skips the resolver, is what can pin it. Until then the table above is the
evidence. B2 should add a negative fixture asserting the ERROR once it is fixed.

**Fixed (roadmap B2):** 1d01707. The scanner's `#` dispatch checks the rest of an
`#endif`/`#else` line after `mark_end`: anything but spaces and a `//` comment makes the
line the hidden external `_malformed_directive`, which no rule takes, so it is an ERROR.
The same dispatch rejects prefix forms (`#elsewhere`, `#regionx`, AL0621) and a block
comment on an `#if`/`#elif` line. Pinned now: `tools/config_oracle/probe_alc.py`
`endif_semicolon_rejected`, `endif_trailing_word_rejected`, `else_semicolon_rejected`
(probe_alc.py compiles raw, past the resolver that keeps these out of alc_probe), and
`test/corpus/directive_line_rejected_negative_test.txt`. `#endregion;` stays clean
(`directive_line_accepted_test.txt`, probe `endregion_semicolon_accepted`).

## 21. The MSVC-built native library parses ~2x slower than clang -O2

**Established:** 2026-09-30, A5 (performance baselines) and its independent review.

**Evidence:**
- `tree-sitter build -v` shows the library every local tool loads (`al.dll`, via
  `tools/query_coverage/loader.ensure_library`) is built by MSVC 19.44 with
  `-nologo -MD -O2 -Brepro -std:c11 -W4 -LD -utf-8`: an optimised build, not a debug one.
- The reviewer built the same `src/parser.c` and `src/scanner.c` with `zig cc -shared -O2`
  (clang), loaded both DLLs into one py-tree-sitter process and timed DC (1,352 files)
  single-threaded, three interleaved passes after a warm-up, timing only `parse()`:
  MSVC 1.527-1.538 s, clang 0.741-0.749 s, i.e. **2.06x**. The two DLLs produce identical
  `rows()` trees on every DC file. Same runtime (`.pyd`) in both, so the difference is the
  grammar DLL's own code (generated lexer and parse tables, scanner), not call overhead; it
  holds on the largest files too.
- WASM (emscripten, clang) sits between the two: 1.009 s on DC. So "WASM is faster than
  native", which the first baseline reported, holds only against MSVC.
- `python -m tools.perf native --cc zig` reproduces the comparison over all four corpora;
  `docs/performance-baselines.md` ("Compiler sensitivity") has the recorded figures.

**Who ships MSVC code:** the Python wheels built on `windows-latest` in
`.github/workflows/publish-pypi.yml` (setuptools' MSVC defaults plus `/std:c11 /utf-8`
from `setup.py`), and every Windows `npm install` (no prebuilds are published;
node-gyp compiles `binding.gyp` with MSVC on the user's machine). So Windows consumers of
both bindings get this code generation.

**Answered by the compiler spike, 2026-09-30/10-01.** The report is
`.superpowers/sdd/spike-cc/spike-report.md`; the table is in `docs/performance-baselines.md`,
"Compiler sensitivity: the compiler spike". Every speed figure below is an `ab` ratio against
MSVC `-O2`.

- **Tree identity.** 33 builds were checked against MSVC's complete `rows()` trees on all four
  corpora (70,355 files), and all 33 are identical. No compiler-dependent parse was found.
- **The compiler decides; flags do not.**
  - MSVC `/Ox`, `/Ob3`, `/GL`+`/LTCG`, the setuptools wheel flags and the node-gyp Release
    flags (`/Ox /Ot /Ob2 /Oy /Oi /Gy /MT`; no LTCG, since `node_with_ltcg` is false) all
    measure **1.00x**.
  - clang-cl `/O2` measures **2.07x** on DC and **2.05x** on BC.History. clang `-O2`/`-O3`,
    `-flto` and `-march=native` all come out at 2.04-2.07x.
  - zig cc is about 1.5% behind clang-cl, and gcc 13 about 5% behind.
  - With the wheel's own flags, swapping MSVC for clang-cl gives **2.04x** on BC.History. With
    node-gyp's flags it gives 2.09x on DC.
- **PGO.**
  - MSVC PGO reaches 2.0x, about 2% behind plain clang-cl (two 24-round runs agree).
  - clang PGO adds 0-3% on top of clang-cl, which `ab` cannot resolve. The gap between
    training on the measured set and on a disjoint set is also below resolution.
- **Why (a hypothesis, not proven).**
  - In every slow MSVC build, `ts_lex_keywords` has a **14,952-byte stack frame**. At `-O1` it
    is 9,224 bytes, at `-Od` 232 bytes, and clang's is 32 bytes. The PGO builds have none.
  - Speed follows the frame: `-O2` 1.00x, `-O1` 1.11x, `-Od` **1.68x**, PGO 2.0x.
  - Removing the `__chkstk` probe (`-Gs32768`) changed nothing, so the likely cost is how
    MSVC's optimiser spills in that giant function.
  - It is not jump-table lowering: `-Od` has the same single jump table as `-O2`.
- **Build time** for `parser.c` + `scanner.c`: MSVC takes 11.3 s at `-O2` (13.3 s at `-O1`);
  clang, clang-cl and gcc take 2.7-2.8 s.
- **Tools.**
  - `tree-sitter build` and `tree-sitter test` honour `CC`.
  - `tree-sitter test` rewrites the mtimes of `src/*.c` on every run here, so it always
    recompiles: 11.9 s with MSVC, 3.2 s with `CC=clang-cl`.
  - ccache and sccache cannot cache `tree-sitter build`, which compiles both files in one call.
    They do help per-file builds: for example sccache+cl takes 0.8 s on a hit, across
    worktrees, and a `scanner.c`-only edit becomes 0.2-0.9 s. They do not help the CI wheel
    job or the grammar loop, because every grammar edit regenerates `parser.c`.

**Recommended action (E3):**
1. Build the Windows wheels with clang-cl: a `build_ext` override that sets the compiler
   executable, since setuptools ignores `CC` on Windows, keeping MS `link.exe`. Verify that
   LLVM is on the runner, and `ab` the built wheel's library before release.
2. Publish clang-cl-built Windows prebuilds for the Node binding. `node-gyp-build` already
   loads them. Keep the MSVC compile as the fallback. Do not set `msbuild_toolset: ClangCL`,
   which would make source installs need the VS clang component.
3. Document `CC=clang-cl` for the local dev loop. The fallback without LLVM is `-0`.
   **DONE 2026-10-01 (6fd1f36, 77fb11d):** clang-cl is now the default CC on Windows when LLVM
   is installed and `CC` is unset (`tools/default-cc.sh`, `loader.build_env`); opt out with
   `TS_AL_NO_CLANG=1`. BC.History trees are byte-identical between the two libraries
   (tree-harness). E3 still owns 1, 2 and 4.
4. Take `tools.perf` baselines with `CC=clang-cl`, and keep an MSVC-against-clang-cl `ab` row
   as a canary.

Rejected, with the reasons measured above:
- MSVC flag tuning: no effect.
- MSVC PGO: slower than clang-cl, and it needs a training step and a profile refresh on every
  grammar change.
- clang PGO: gain unresolved, same upkeep.

**Owner:** roadmap E3 (artifact verification), because shipped Windows wheels are affected;
D2 measures (its thresholds must be set per compiler: `tools/perf compare` warns when the
compiler or flags differ). Do not tune the grammar against MSVC numbers alone (D1).

## 22. `case_else_branch` has two shapes: a sibling of `case_body`, or inside it under `#if` — RESOLVED 2026-11-09 (option (a), breaking)

**Established:** 2026-10-01, A6, while closing
[`improvements-for-owned-ir-consumer.md`](improvements-for-owned-ir-consumer.md) issue 2.
The consumer's request is satisfied: `case_else_branch` has a single `body`
(`statement_block`), as `case_branch` does. This item is a consistency candidate that the
reconciliation turned up, not an open request.

**The two shapes.** A plain `else` is a direct child of `case_statement`, beside `case_body`
(`case_statement` has `optional($.case_else_branch)` after `field('body', $.case_body)`). An
`else` inside `#if` is a child of `preproc_conditional_case`, which sits inside `case_body`
(`grammar.js`, `preproc_conditional_case`, about line 4961: every branch takes
`optional($.case_else_branch)`). Parsed with this branch's library (py-tree-sitter 0.25.0,
both `has_error` False):

```
case X of 1: A(); else B(); end;          case X of 1: A();
                                          #if C
                                          else B();
                                          #endif
                                          end;

case_statement                            case_statement
  body: case_body                           body: case_body
    case_branch ...                           case_branch ...
  case_else_branch                            preproc_conditional_case
    else_keyword                                preproc_if ...
    body: statement_block                       case_else_branch
  end_keyword                                     else_keyword
                                                  body: statement_block
                                                preproc_endif ...
                                            end_keyword
```

**Production.** BC.History has 1,470 `case_else_branch` nodes: 1,468 as direct children of
`case_statement` (826 files), and 2 under `preproc_conditional_case`
(`Sales/Receivables/ApplyCustomerEntries.Page.al:1241`, an `else` that exists only under
`#if not CLEAN25`, and `Inventory/Availability/ItemAvailabilityLineList.Page.al:156`). So a
consumer that looks for the else only beside `case_body` misses 2 in BC.History. One that
looks only inside `case_body` misses the other 1,468.

**Options for the spec.** (a) Put every else under `case_body`, which moves 1,468 nodes in
826 files. (b) Give `case_statement` an `else` field, and let the `#if` form keep its node
inside the conditional, documented as the one place it appears. (c) Keep both shapes and
pin them in `tools/check-field-types.py` and the docs. Any option other than (c) is a
tree-shape change and needs E2's consumer migration check.

**Owner:** Phase B, roadmap row B10 (a tree-shape spec). It waits for user approval like
B4 to B6.

**Decision (owner, 2026-11-09): option (a), every `case_else_branch` inside `case_body`.**
Grounds:
- **The Business Central docs** list `[else <Statement n+1>;]` as the last alternative of the value-set list,
  indented with the value sets, "used as the default"
  ([AL control statements](https://learn.microsoft.com/en-us/dynamics365/business-central/dev-itpro/developer/devenv-al-control-statements)).
- **Every grammar checked** keeps the default branch in the same container as the other branches:
  - tree-sitter-c: `default:` is a `case_statement` in the switch's `body`;
  - C#: `default:` is a `switch_section` in `switch_body`;
  - Ruby and Pascal: `else` is a sibling of the `when`/`caseCase` children under `case`.
- **None puts it outside a body wrapper, as ours does.** A conditional `else` must stay in its
  `preproc_conditional_case`, and that group is already a member of `case_body`. With the traversal helper
  splicing the group, a conditional `else` is a `case_body` member while a plain one is not; (b) and (c) keep
  that split. After (a), the rule has no exception: the branches and the `else` are the members of
  `case_body`, conditional groups spliced.
- **Cost:** 1,468 nodes in 826 BC.History files change parent (same type, same content).
  `case X of else B; end;` gets a `case_body` holding only the else.

**Consumer check (E2), asked of al-sem 2026-11-09 via the owner:**
- What changes: in `case_statement`, `case_else_branch` moves from a sibling after `body: (case_body)` to the
  last child of that `case_body`, and the `body` field becomes present for a case with only an `else`.
- The question: does al-sem read `case_else_branch` as a child of `case_statement` anywhere, and can it take
  the move in the next release (a breaking tree change, with a CHANGELOG note)? Or does it need a
  transition (for example both shapes for a release)?
  (The ask said "minor"; the project's semver makes a tree-shape change a MAJOR bump, so it ships in 5.0.0.)

**al-sem's answer** (`q-20261109T134534-a4df37b7`, from reading its code):
- **Ready:** take it, no transition needed. Its one direct-child read is the `lower_case_body` fallback;
  `collect_case_branches_in` already accepts the else as a `case_body` child.
- **CI:** al-sem's CI hash-checks our `node-types.json`, so it goes red until al-sem upgrades and drops the
  fallback. **Tell al-sem when this lands.**
- **Scope:** `preproc_split_case_statement_end` is unaffected; its body never held an else.

**Implemented 2026-11-09** (branch `item22/case-else-in-body`):
- **Grammar:** `case_body` is `seq(_case_body_items, optional(case_else_branch)) | case_else_branch`, and
  `preproc_split_case_statement_end` keeps the else-free `alias(_case_body_items, case_body)`.
- **Conflict:** the `[$.case_body]` conflict was reported unnecessary and is removed.
- **Oracle:** `case_else_branch` is now an arm member, so a conditional else validates;
  `check_else_ownership` reads the else from `case_body`.
- **Field-type invariants:** `case_body` and `case_statement` children pinned.
- **Fixtures:** 43 expected trees moved by a script that only re-parents the else, plus
  `test/corpus/case_else_in_case_body_test.txt` (fielded; shown to fail with a renamed field).
- **Production:** 10,443 moves in 4,085 files over the four corpora, each tree equal to main's with the else
  (and the 66 comments and 2 `#pragma` lines directly before it, which tree-sitter attaches to the enclosing
  node) moved into `case_body`; 0 other differences.
- **Oracle:** the 11 production and 2 fixture configurations classified cannot-validate for a conditional else
  now pass; their classifications are removed.
- **B7a:** `preproc_split_case_statement_end` became a census host of 7 `case_body` keys through the alias. They
  are on the `case_body` rows with an equivalence reason, and on the two retired rows that alias them.
- **Size:** STATE_COUNT −31.


## 23. A `Permissions` list ending inside an `#if` arm ERRORs when a split procedure follows — RESOLVED 2026-11-09

**Tree-shape change found in review (batch 3).** The fix's `prec.dynamic(-1)` on the list arm of
`_property_value_branch` also moves `Permissions = #if X #endif #if A tabledata T2 = i #else tabledata T3 = m #endif ;`
(an empty decoration, then one group with no `;` in its arms): from a whole-value conditional to one
`tabledata_permission_list` holding the group, the tree the undecorated input already had (0 production sites).
Pinned by the last case of `test/corpus/item_23_permissions_semi_arm_follower_test.txt`. The reviewer compared 3,108
generated permission-list variants main vs branch: 591 ERROR → clean, these 3 changed while both clean (2 of them
invalid in every configuration), every other case byte-identical.

**Resolved 2026-11-09 (branch batch3/item23).** Traced with `tree-sitter parse -d`: after the
`#endif` of the group whose arms carry the `;`, the lookahead `#if` was decided statically,
before its content was seen, in two places. (1) A reduce/reduce between `_property_value`
(the ordinary `property`, whose value may take a suffix `_value_decoration`, an empty `#if`)
and `permissions_property` (whose value ends there), which `permissions_property`'s
`prec(-1)` gave to `property`; (2) a shift/reduce between one more list group
(`_permission_more`) and ending the list, which `prec.right` on `tabledata_permission_list`,
`_permission_more` and `_permission_list_empty_open` gave to the shift. One parse version
survived and ERRORed at `procedure`. It was never specific to a split procedure: any `#if`
group that opens no permission (`#if X procedure ... #endif`, `#if X var ... #endif`) did
the same. alc accepts all of them (`tools/alc_probe/cases/item23/`, five probes; one, valid
only when X, is the `invalid-config` evidence for its other configuration).

Fix: `tabledata_permission_list` left `_property_value` and is listed at its three hosts
(`property`, `_property_value_branch`, the generic `valueRunRules` value) WITHOUT a suffix
decoration (it was dead there: the list's own `_permission_more` always took a trailing
`#if`), which removes (1) without touching the static `prec(-1)`; the three `prec.right` are
gone and `[tabledata_permission_list]`, `[_permission_list_empty_open]` are declared
conflicts, so (2) forks and the reading whose `#if` holds no permission dies. All four
corpora byte-identical (tree harness), no fixture moved; +21 states.

Two GLR ties the fork exposed, both pinned in
`test/corpus/item_23_permissions_semi_arm_follower_test.txt`:
- `Permissions = #if X a #else b #endif ;` is a list opened by its element conditional and a
  whole-value `preproc_conditional_property_value`. main gave it the list by subtree
  comparison (symbol order); moving the list flipped that, so the list arm of
  `_property_value_branch` carries `prec.dynamic(-1)` and the list tree stays.
- An empty `#if Y #endif` after a `;`-arm group is a list element or body content. It
  stays a list element (main's tree, by the runtime's tie-break, not by precedence).
  `prec.dynamic(1)` per list group would decide it but outweighed the B11 `;`-inside
  sequence and broke two fixtures. For the generic families B11 rules such a group body
  content; the oracle cannot validate the list reading (`Terminator not from the last
  child`, debt(C1) in fixture-classes.tsv), so flipping it is an open option, 0 production sites.

**Established:** 2026-10-01, during F0 plan drafting. Reproduced with
`./tools/ts-lock.sh tree-sitter parse` at 0a8e220: the repro below gives 4 ERROR/MISSING
nodes. The same file without the split procedure gives 0.

```al
codeunit 50101 X
{
    Permissions = tabledata Customer = r,
#if CLEAN25
                  tabledata Vendor = r;
#else
                  tabledata Item = r;
#endif

#if CLEAN25
    procedure A()
#else
    procedure A(B: Integer)
#endif
    begin
    end;
}
```

Each configuration on its own is ordinary AL: a permissions list, then one procedure. The
failure comes from the interaction between the permissions split, whose `;` sits inside
the arms, and the `preproc_split_procedure` that follows it. It has 0 production sites:
all four corpora parse with 0 errors.

**Owner:** roadmap B7, the separator and continuation audit.

**Before fixing:** probe both configurations with `tools/alc_probe`.


## 24. F0 traversal helper: residuals from the final review — points 1–4 RESOLVED 2026-11-08

**Resolved 2026-11-08 (branch batch1/item24):** (1) `split_info` excludes each `#endif`
line, `#` to its line end, in Python, JS and Rust; `cross_node.al` now has
`#endif // c-endif` and `test_split.py` asserts `shared` is only the `end_keyword` (it
listed the comment before the fix); (2) the correction is in the CHANGELOG
[Unreleased] section, verified with `require.resolve` (`.../grammar` fails,
`.../grammar.js`, `.../bindings/node` and `.../traversal` resolve); (3) and (4)
`docs/traversal.md` fixed. The polish list below stays open.

**Established:** 2026-10-01. These are the final whole-branch review and scoped
re-review of F0 (merge f557dc7). The SDD process allows one fix wave, and the user
chose to merge with these open.

1. **A trailing comment on an `#endif` line is listed in a split node's `shared`.**
   - The same comment on an `#if`, `#elif` or `#else` line is excluded, because
     `split_info` excludes each opener's directive line.
   - Spec §3.3 treats all four directive kinds the same: the masked line includes any
     trailing `//`.
   - Repro: in `tests/traversal/fixtures/cross_node.al`, write `#endif // c-endif`.
     `preproc_split_block_close_after_endif.shared` then lists the comment.
   - Why it matters: `shared` is public API in the next major, so changing it after the
     release is breaking.
   - Fix: in `split_info`, add `(closer.start, line_end(closer))` to the excluded ranges
     in Python, JS and Rust. Add an `#endif // c` case inside an assembler and regenerate
     the expected files.
2. **The CHANGELOG over-claims.**
   - It says the `exports` map "keeps every existing deep path open", and it calls the
     package change "additive".
   - Deep imports that relied on extension or directory lookup no longer resolve.
     `bindings/node` and `traversal` are the exceptions.
   - Fix: add a Changed/breaking line saying that deep imports must name the file,
     extension included.
3. **`docs/traversal.md:65` describes `shared` wrongly.** It says `shared` lies "outside
   every directive line". Correct it together with point 1.
4. **Nit: the dedupe snippet in `docs/traversal.md`** calls `collect(v.node, None)`, so a
   piece walked before its `SplitInfo` loses its arm attribution. Use `v.arms`.

These were parked as polish, with no dependent work:
- Rust `Policy` has no `alias_to` accessor.
- The runtimes raise different error types for a malformed policy, and all three accept
  an empty policy.
- A node from another tree is accepted silently.
- API naming differs beyond what the docs table covers.

**Owner:** E1/E3 release gating. Points 1–3 must be fixed before the next major is
published.

## 25. `#if not A and B` grouped as `not (A and B)` (roadmap B1) — RESOLVED 2026-10-01

**Established:** 2026-09-28 (grep, all four corpora) and reproduced at 6b3ee0b:
`preproc_not_expression` had no precedence, so the tree read `not (A and B)` where alc
reads `(not A) and B` (`docs/preproc-directive-semantics.md`, probes `prec_*`). A silent
wrong tree: no ERROR, and no gate looked at condition grouping.

**Fixed:** 81076bf makes `not` `prec(3)`, above `and` (2) and `or` (1). STATE_COUNT
15870 before and after, no new conflict. Production impact re-measured: 0 `not X and/or Y`
sites in the four corpora; tree-harness over BC.History: all 15,358 trees byte-identical.
`test/corpus/preproc_condition_precedence_test.txt` pins 11 cases (4 failed before), and
`lossless_keyword_nodes_test.txt`, which asserted the defect, was corrected by hand.

**Gated:** 9733550 adds the config oracle's condition-structure stage, which evaluates the
tree's grouping per configuration against the resolver's. The B1 review (I1) showed that a
truth table alone is blind under an in-file `#define` (`#define B` above `#if not A and B`:
every reached configuration evaluates both groupings alike), so the stage also requires the
tree's condition AST to equal the resolver's, parentheses dropped. Replays 7 and 8
(81076bf^, 8 is that `#define` case) catch the old grammar; gate_selftest `oracle-quick-condition-structure` and
`step5e-oracle-condition-structure` revert the prec and go red.

## 26. A directive after code on the same line parses clean; alc rejects it (AL0620)

**Established:** 2026-10-01, B2 fix-round-2 re-review (N1), against 675e626 and 39626c7
(same behaviour at both, so not a B2 regression). alc 18.0.41 verdicts:

| input (in a trigger body) | alc | parser |
|---|---|---|
| `Message('t'); #if A` | REJECT AL0620 (probe `if_after_code_rejected`) | clean |
| `#if A` / `Message('b'); #endif` | REJECT AL0620 (probe `endif_after_code_rejected`) | clean |
| `Message('t'); #else`, `…; #region R`, `…; #pragma …` | REJECT, same rule (re-review's own compiles) | clean |

`docs/preproc-directive-semantics.md`'s first "Directive lines" row: a directive must be
the first token on its line.

**Why B2 does not catch it:** the scanner's `#` dispatch decides from the directive word and
the REST of its line. At a `#` it cannot see what started the line, because the scanner
holds no column or "line has code" state and tree-sitter hands it no context. It needs
its own design: for example a serialized "last token ended on this line" flag, or a check in
the token BEFORE the `#` (every statement terminator would have to look ahead), and both
change the scanner's state contract.

**Production impact:** 0 sites in BC.History, DC, BC 28.1 and BCApps 29.0 (grep for a
directive word after non-blank, non-`//` text on a line, excluding `#` inside quoted
strings and the BOM-prefixed first line; 2026-10-01).

**Sibling, fixed in B2 fix round 2:** a second directive on an `#if`/`#elif` line
(`#if A #region R`, `#if A #pragma …`, `#elif A #region R`; AL0631) parsed clean too. The
dispatch now refuses any `#` before a `//` on an opener line (`opener_line_is_malformed`);
pinned by three cases of `test/corpus/directive_line_rejected_negative_test.txt`.

**Owner:** unassigned (a B-row candidate). A fix must add AL0620 negatives and keep
`#endregion;`, trailing `//` comments and indented directives clean.

## 27. `identifier` has two shapes: a `TableData` option member keeps an anonymous `"tabledata"` child — RESOLVED 2026-11-08

**Resolution 2026-11-08 (branch `batch2/item27`).** The two option-member sites (`option_member` and
`_option_values_lone`, the OptionMembers value rules batch 1 added) take one hidden
`_tabledata_identifier: alias(kw('tabledata'), $.identifier)` instead of aliasing
`tabledata_keyword`. Generated with no conflict; STATE_COUNT -5, SYMBOL_COUNT +1, `parser.c` +0.02%.
It is ONE rule because the generator names an unnamed token after its most-used alias: two
inline `alias(kw('tabledata'), $.identifier)` sites (measured: STATE_COUNT -59) outvoted the
keyword's one use and changed the keyword child's `grammar_name` to `identifier` in 10,875
production files. `snip.py --census` flags 0 on all four roots (DC and BCApps-29.0 had 5 and 1).
The tree harness is byte-identical on all four (70,354 files) because CLI trees omit anonymous
nodes. `python -m tools.perf delta --corpus all` shows exactly the 6 sites in 5 files (4 DC,
1 BCApps), each losing the anonymous child, its `identifier` now `grammar_name 'tabledata'` (as
an `and` option member is `'and'`); 0 other changes. `tools/tests/test_identifier_leaf.py` fails
on the pre-fix library. `Permissions = tabledata X = R` keeps `tabledata_keyword` with its child.
`Description = TableData;` (a generic value read as an option list) had the same child and is a
leaf now too. The CLAUDE.md and rules-file sentences about a hidden `_tabledata_keyword` named
below were already gone; the rules file and `docs/keyword-shape-audit.md` now describe the fix.

**Established:** 2026-10-01, by the shape census added on `chore/workflow-tools`
(`python tools/snip.py --census --root DIR`, which flags any `*_keyword`/`*identifier` type
with more than one `(named, anonymous)` child shape):

| root | `identifier` named=0 anon=0 | named=0 anon=1 | exit |
|---|---|---|---|
| BC.History | (one shape) | 0 | 0 |
| DC | 399,599 | 5 | 1 |
| BCApps-29.0 | 17,762,156 | 1 | 1 |
| BC28.1 | (one shape) | 0 | 0 |

Every one of the 6 is an option member spelled `TableData`, in a variable's
`Option TableData,"Table",Form,…` (DC: `CDCCaptureEngine.Codeunit.al:25`,
`CDCCaptureUIHandling.Codeunit.al:42`, `CDCContiniaLicenseMgt.Codeunit.al:13` and `:63`,
`CDCSustainabilityMgt.Codeunit.al:41`) or an `OptionMembers = TableData,…` property
(BCApps: `Layers/NL/BaseApp/Local/Bank/Reconciliation/ImportProtocol.Table.al:27`).

**Cause:** `option_member` reaches `tabledata_keyword` through `alias(…, $.identifier)`, and
`tabledata_keyword` is `alias(kw('tabledata'), 'tabledata')`, so the aliased "identifier"
keeps the visible anonymous `"tabledata"` child. Every other `identifier` is a leaf. That is
the two-shape defect `.claude/rules/contextual-keywords.md` forbids ("demote the named ones"
for an outer node that claims to be an `identifier`). The comment above `tabledata_keyword`
in `grammar.js` (around lines 1616-1633) calls the child deliberate ("merely gives it the
anonymous "tabledata" child"). It argues that one rule must serve both sites to avoid two
competing reductions, which is a constraint on the fix, not a reason for the shape.

**Also to correct with the fix:** CLAUDE.md ("`_tabledata_keyword` is deliberately
excluded: it is a *hidden* … token helper") and `.claude/rules/contextual-keywords.md`
("`_tabledata_keyword` is not in these counts: it is a *hidden* … token helper") describe a
rule that no longer exists. It is the visible `tabledata_keyword` now, and the
`option_member` use is exactly this defect.

**Owner:** roadmap B (grammar correctness). A fix must keep `Permissions = tabledata X = R`
and `OptionMembers = TableData,…` both clean, and end with the census at 0 flagged on all
four roots.

## 28. `Visible = Where;` ERRORs; alc accepts it — RESOLVED 2026-11-08 (branch `batch2/item28`)

**Resolved:** `_value_start_keyword_name` (the `table`/`order` names-at-value-start rule, item
40 / issue #27) gained a third arm, `prec(-1, $._where_token)`. `Visible = Where;` is now
`value: (identifier)`, and the expression forms `Enabled = Where = false;` / `Editable = Where
and ShowIt;` parse as comparison/logical expressions with an `identifier` left operand; a
`where(` at value start is still a `where_clause`. Why not a reserved set (the original next
step): reserved words only make a keyword WIN over `identifier`, and here the keyword already
wins (its `where_clause` arm gives it actions at value start); the fix needs the opposite.
The `prec(-1)` resolves the one reduce/reduce at `(` (where_clause vs a call named `Where`)
statically for the where_clause, so there is no new conflict and no GLR fork at the ~3,500
`= where(` production lines.

**Evidence:** tree harness byte-identical on all four corpora (BC.History 15,358, DC 1,352,
BC28.1 16,928, BCApps-29.0 36,716 trees); a scratch probe of `Where` as a name in code,
table and page positions (assignment, `if`, `case`, `for`, call, member, `::`, subscript,
`in`, attribute argument, `const(Where)`, `field(Where)`, key fields, option members; 52
occurrences on 41 lines, 0 ERROR) gives trees byte-identical to the same text with a plain name; STATE_COUNT +59 (+0.20%), parser.c
+0.95%. Fixture `test/corpus/value_start_where_name_test.txt`. New probes in
`tools/alc_probe/cases/item28-visible-where/`: `visible_where_expression.al` (accept),
`visible_where_call.al` and its control `control_plain_call.al` (both reject AL0322).

**Remaining (not a defect):** `Visible = Where();` at value start is still an ERROR (the `(`
goes to where_clause). alc rejects it with AL0322 (a call is not a valid client expression),
exactly as it rejects the plain-name control `Visible = ShowIt();`.

**Original record:**

**Established:** 2026-10-05, found in the B5 Task 4 review. Pre-existing at the B4 merge
(`6b15b9b`) and not caused by B5.

A property value that is the single word `where` ERRORs: `where_keyword` wins the lexer at
value start, where no keyword can be an identifier in the generic value position, so the
word never becomes an `identifier`. Whether alc accepts `Visible = Where;` was not probed.

**Production sites:** 0 in all four corpora, measured with
`./tools/corpus-grep.sh -P -i -c '^\s*\w+\s*=\s*where\s*;'` (BC.History, DC, BC28.1,
BCApps-29.0: 0 lines, 0 files each).

**alc verdict (2026-11-08, alc 18.0.41, branch `batch1/probes`): ACCEPT.** On a page
field, `Visible = Where;` with a global `Where: Boolean;` compiles, exactly as the control
`Visible = ShowIt;` does; with no variable named `Where` alc rejects with AL0118/AL0208,
so it really resolves `Where` as a name (the word is not a keyword there). Probes:
`tools/alc_probe/cases/item28-visible-where/` (`control_plain_name.al`, `visible_where.al`,
`visible_where_undeclared.al`).

**Next step (done, see Resolved above):** alc accepts, so the grammar should parse it: `Where`
at generic property value start must become an `identifier`.

**Owner:** batch 2 (`batch2/item28`).

## 29. Four `TableRelation` shapes with `#if` inside the chain ERROR — RESOLVED 2026-11-09

**Resolved on branch `batch3/item29`.** alc 18.0.41 ACCEPTS all four shapes in every configuration, split and
flat (probes `tools/alc_probe/cases/item29-relation-chain/`, plus `s2b`: the where arm inside an if chain with a
shared `else` after it). The grammar gives each a clean tree in the family's existing sibling form (fixtures
`test/corpus/table_relation_item29_test.txt`): `_table_relation_rooted` takes a shared `else` after a conditional
tail (shape 1) and a shared `where_clause` after a conditional head (shape 3); a conditional arm may be a
`where_clause` alone (shape 2); `if_table_relation`'s `then_relation` may be a `preproc_conditional_table_relation`
(shape 4). +4 parser states, no new conflicts, all four corpora byte-identical. The oracle validates every
configuration: `engine._join_relation_where` puts a sibling or arm `where_clause` into the open
`simple_table_relation` before it, `engine._lower_relation_item` joins a direct `else_table_relation_fragment`
child (which also clears the B5 "conditional head with a shared else tail" debt rows), and at
`if_table_relation:then_relation` the arm's `simple_table_relation` takes the field. Not covered: a shared `where`
followed by a further `else` after a conditional head (`#if X A #else B #endif where(..) else C`), not probed. The
record below is kept as written.

**Established:** 2026-10-05, found in the B5 final review with `python tools/snip.py --raw`
inside a table field. Not B5 regressions (the shapes ERROR the same way before B5). alc
validity was not probed. Production sites: 0.

| shape (`TableRelation = ...;`) | tree today |
|---|---|
| `if (A = const(X)) Item #if X else if (A = const(Y)) Vendor #endif else Customer` | ERROR on `else Customer` (mid-chain `#if` plus a shared `else`) |
| `Customer #if X where(A = const(1)) #endif` | one ERROR spanning the whole value |
| `#if X Item #else Resource #endif where(A = const(1))` | one ERROR spanning the whole value |
| `if (A = const(X)) #if X Item #else Vendor #endif` | ERROR on `#if X` and on `#else Vendor #endif;` |

**Next step:** the four-way alc probe (`python -m tools.alc_probe run`) on each shape; fix
only the ones alc accepts.

**Owner:** unassigned.

## 30. A trailing comma in a link list is accepted (`RunPageLink = A = field(B),;`)

**Established:** 2026-10-05, B5b. alc 18.0.41 REJECTS it (AL0104, AL0107, AL0292; probe
`tools/alc_probe/cases/link-keying/decide-trailing-comma.al`). The grammar accepts it as a clean
`link_value_list` (`_link_value_run`'s `optional(',')`, the separator placement). Production sites
in the link properties: 0 (`./tools/corpus-grep.sh -P -i -c '(SubPageLink|RunPageLink|LinkFields|DataItemTableFilter|ColumnFilter|DataItemLink)\s*=[^;]*,\s*;'`, single-line form).

**Next step:** roadmap B7 (separator audit), with the comma-leading link list it already carries.

**B7a cross-reference (2026-10-07):** the matrix cells are family `link-list`, OVERACCEPT, base placements `trail` (6 cells),
`holes-trail` (6) and the seed `link-keying__decide-trailing-comma` (witness
`tools/alc_probe/cases/b7-audit/link-list__seed-link-keying__decide-trailing-comma__overaccept.al`); owner B12.

**Owner:** B7.

## 31. `filter((1|2)&3)` ERRORs — RESOLVED 2026-10-06

**Resolved by `4c61c96`** (evidence `43b824a`, `tools/alc_probe/cases/deferred-31-32-34`). `filter_value` gains a recursive
`filter_group` (`(` `filter_value` `)`), shared by the link and `where` hosts; unbalanced parentheses stay an ERROR, as alc
rejects them (AL0104). The record below is kept as written.

**Established:** 2026-10-05, B5b. alc ACCEPTS `RunPageLink = Amount = filter((1|2)&3);` (probe
`decide-filter-parenthesized.al`). `filter_value` has no parentheses, so the grammar ERRORs; the rule
is shared with `where_clause`, so a fix covers both hosts. Production sites: 0
(`./tools/corpus-grep.sh -P -c 'filter\s*\(\s*\('`).

**Next step:** parenthesised groups in `filter_value`, checked against both hosts.

**Owner:** unassigned.

## 32. `chartpart` has no grammar rule — RESOLVED 2026-10-06

**Resolved by `4c61c96`.** `chartpart_section` (fields `name`, `source`) and `chartpart_keyword` join `_layout_element`
beside `part`/`systempart`. alc rejects chartpart in a repeater (AL0376), a host rule the parser does not enforce, as for `part`.
`chartpart` is reserved in alc (AL0104 as a name) but still parses as an identifier, unchanged. The record below is kept as written.

**Established:** 2026-10-05, B5b. A bare `chartpart(C; "Sales Chart") { }` in a page layout is ERROR in
the grammar (pre-existing, not a B5b regression). alc ACCEPTS it (probe in the B5b Task 6 session:
split and flat ACCEPT on alc 18.0.41; committed as `tools/alc_probe/cases/link-keying/decide-chartpart-bare.al`). `SubPageLink` inside a chartpart is rejected by alc (AL0171,
`tools/alc_probe/cases/link-keying/decide-chartpart-subpagelink.al`), so that is not the reason to add it. Production sites: 0
(`./tools/corpus-grep.sh -P -i -c '^\s*chartpart\s*\('`).

**Next step:** a `chartpart` rule beside `part`/`systempart`, with the hosts the compiler allows.

**Owner:** unassigned.

## 33. A generic property whose value follows an empty `#if` block parses clean, with the wrong shape — RESOLVED 2026-10-06

**Resolved by B11** (`de14527`, `ee410df`, `1a7caaa`, `4d6f6dd` generic, Permissions and Implementation, including a nested
empty prefix; `fbeb24b` ML; `33e1b49` Namespaces, TableRelation, CalcFormula). An empty `#if` before the value is a
decoration of the value in every family: a value plus an unfielded prefix, one property. Spec
`docs/superpowers/specs/2026-10-05-property-value-runs-design.md` 3.4. The record below is kept as written.

**Established:** 2026-10-05, B5b. `Visible =` / `#if X` / `#endif` / ` false;` in a page field is
ACCEPTED by alc for both X assignments (split and flat). The grammar gives no ERROR but the value is an
`option_member_list` holding a `preproc_conditional_option_members` (the empty `#if ... #endif`) and an
`option_member (boolean)`: the generic `_in_if` route reads the empty prefix as a split list, not as
a transparent block before one value. Same family as the B5b G11 empty-prefix shapes, which the keyed
link rules handle. Production sites: 0 in all four corpora (a multi-line scan for
`Name =` followed by `#if` and an immediate `#endif`/`#else`/`#elif`). Probe:
`tools/alc_probe/cases/link-keying/decide-generic-empty-prefix-visible.al` (accept, X=0 and X=1, split and flat).

The milder-looking `Visible` case is the `option_member_list` shape. The same pattern under
`Implementation` is worse, a silent split into TWO properties, `has_error` False, identical at the
pre-B5b base library: `Implementation =` / `#if X` / `#endif` / `IFoo = FooImpl;` in an enum value
parses as a `property` `Implementation` whose value is an empty `preproc_conditional_property_value`,
followed by a separate `property` named `IFoo`. alc ACCEPTS it for both X assignments, split and flat
(`tools/alc_probe/cases/link-keying/decide-generic-empty-prefix-implementation.al`). Production sites: 0
(`./tools/corpus-grep.sh -P -i` for a line ending in a link-family name or `Implementation`, 16 hits over the four
corpora, none followed on the next line by `#if`).

**Also, observed in B8 (2026-10-05), not probed:** `CaptionML =` / `#if X` / `#endif` / ` ENU='a';`
splits silently the same way, the ML keyed conditional (B4) allowing all arms absent: a `property`
whose value is the empty conditional, then a property `ENU`. CalcFormula (B8) does not split: its
keyed value takes an all-empty `#if` as an unfielded prefix inside the property, a template for the
keyed families here.

**Next step:** decide with an alc four-way probe whether the generic value should treat an empty
arm as transparent; fix only if a production shape needs it.

**Owner:** unassigned.

## 34. `where(B = const(-1))` ERRORs — RESOLVED 2026-10-06

**Resolved by `4c61c96`.** `where_condition`'s const value is `_const_numeric`, as in a link's const, so `const(-1)`,
`const(1.5)` and `const(1000L)` parse, a signed number as one `unary_expression`. The record below is kept as written.

**Established:** 2026-10-05, found in the B5b Task 3 review; pre-existing. `where_condition`'s `const`
takes no signed number, so `TableRelation = Cust."No." where(Amount = const(-1));` ERRORs on the `-1`.
alc ACCEPTS it (probe `tools/alc_probe/cases/link-keying/decide-where-const-negative.al`, split and flat). Link `const` arguments were fixed
in B5b; the `where` const was not. Production sites: 0 (`./tools/corpus-grep.sh -P -i -c 'where\s*\([^)]*=\s*const\s*\(\s*-'`).

**Next step:** reuse the `_const_negative` rule in `where_condition`'s const.

**Owner:** unassigned.

## 35. Two sequential conditionals forming one link value split silently — RESOLVED 2026-10-06

**Resolved by B11** (`fbeb24b`). The unquoted reproducer below is now one `SubPageLink` property whose value is a
`preproc_conditional_property_value_sequence` of two `link_value_list` groups, `has_error` False. The quoted form
(`"No." = field(B)`) ERRORed at the base library and is the same tree now (spec 1, 2.2). Both measured on 2026-10-06.
The record below is kept as written.

**Established:** 2026-10-05, B5b final review; pre-existing, the same tree at the pre-B5b base
library. Both conditionals are valid AL in every configuration (alc ACCEPTS X defined and undefined,
split and flat: `tools/alc_probe/cases/link-keying/decide-two-conditionals-one-link.al`):

```al
SubPageLink =
#if X
    A = field(B);
#endif
#if not X
    A = field(C);
#endif
```

At HEAD, `has_error` is False and the tree is silently wrong: the `SubPageLink` property holds a
`preproc_conditional_property_value` with the first arm's `link_value_list`, and the second `#if not X`
arm becomes a separate `preproc_conditional` holding a `property` `A` whose value is a
`property_expression` (`field(C)`, a call). The spec 3.2 witness covers the shapes it names
(nested, nested-after, nested-mixed, empty-prefix, exhaustive-elif-not, independent-no-else) but not
this third shape, a second, separate conditional continuing a value the first one opened.
Production sites: 0 (the oracle full tier is clean; a scan of every link-family name ending a line
with `=`, 16 hits over four corpora, none followed by `#if`).

**Next step:** decide whether a conditional after a conditional-terminated link value continues it,
with an alc four-way probe, in the link rules (`_link_whole_conditional_in_if`).

**Owner:** unassigned.

## 36. Configuration-dependent property boundaries (roadmap B12)

**Established:** 2026-10-06, B11 (spec 3.4 and the revision 1 blocker). alc does not parse inactive arms, so where a property
ends can depend on the configuration:

```al
Visible =
#if X
    true;
#endif
#if X
    Caption = 'x';
#else
    false;
#endif
```

X defined is `Visible = true; Caption = 'x';`, two properties. X undefined is `Visible = false;`, one. No single tree is every
configuration's flat tree. The grammar reads a run as one value (a sequence), the only reading under which every arm parses,
so the tree is exact for the configurations consistent with that reading and the oracle refuses the others.

**Continuation absorption** (spec 3.4 amendment 7) is the same residue seen from the other side. A non-terminated `;`-inside
group followed by a conditional block whose arms also parse as properties is read as a continuation of the value:
`Caption = #if X 'a'; #endif #if Y Editable = false; #endif` is one sequence, and the complementary three-group run
(`Caption = #if X 'a'; #endif #if not X 'b'; #endif #if Y Visible = true; #endif`) one three-group sequence. That is a
one-reading guess, wrong in the Y=1 configurations (there the earlier group already ended the property, and the last group
is a property of its own); it is chosen because without condition evaluation it cannot be told from the ML and link
continuations B11 fixes (`ENU='b';` parses as a property too).

**Evidence:** alc accepts each configuration flat (`tools/alc_probe/cases/value-runs/boundary-complementary-three.al`,
`boundary-mixed-after.al`, `boundary-visible-caption.al`: accept in every configuration;
`continuation-absorption-editable.al`: accept with X defined). Fixtures:
`test/corpus/property_value_run_test.txt` ("configuration-dependent boundary (spec 3.4)", the complementary three-group run),
`test/corpus/property_value_run_review_test.txt` (the `Editable` absorption case).
Oracle, debt(B12) records in `tools/config_oracle/fixture-classes.tsv` (`production-classes.tsv` has none, since the corpora
hold no such site), never a discrepancy:
- **2 hook records (b1).** A `;`-inside site whose configuration selects no terminator (`Caption = #if X 'a'; #endif #if Y
  #endif ;` at X=0, which lowers to `Caption = ;`) is refused by the property-level hook `_check_site_boundary` in
  `tools/config_oracle/lowering/engine.py` as `lowering:one-reading`. The hook decides from the selection: a selected
  terminator that does not end the property is `contract-shape`, a lowering defect, never this debt.
- **4 `value_run_select` records.** A second value, or a value after a selected terminator, in a sequence
  (`assemblers.value_run_select`): the Visible/Caption boundary (X=1), the complementary three-group run (X=0,Y=1 and
  X=1,Y=1; reason "one-reading guess, wrong in Y=1 configurations") and the `Editable` absorption (X=1,Y=1).
Ruling-1 configurations (a terminated group, an empty block, then `;`) are `invalid-config` instead: the oracle refuses them as
`reference-error` and alc rejects them (AL0104, AL0124).

**Alternatives considered:**
- **Condition text in the scanner.** The scanner would evaluate `X`/`not X` to decide where a property ends. Rejected: the
  grammar has no symbol table, `#define` is per file and configuration is external input, so the tree would depend on
  something the parser does not have.
- **A multi-configuration tree.** One tree per configuration, or a tree holding every boundary. That is roadmap F1 (the
  representation decision, A7), not a grammar change.

**The outer `OrderBy` list (B7b-1, 2026-10-07)** belongs here too: a group between two `order_by_item`s
(`OrderBy = ascending(K) #if X , descending(N) #endif ;`) is property-value routing, so B7b-1 excluded it (manifest route
`occ:order_by_list:0.1.0.0`, 90 excluded cells, owner B12) and only the lists inside `ascending( )` / `descending( )` take
groups. It stays an ERROR: `test/corpus/b7_gap_order_by_test.txt` (8 `:error` cases, alc probes
`tools/alc_probe/cases/b7-audit/order-by__<base>__gap.al`) and `test/corpus/strict_conditional_order_by_fields_negative_test.txt`
(2 `:error` cases, debt(B12) rows in `fixture-classes.tsv`).

**Next step:** decide with F1. Until then the sequence is a one-reading construct and the refusals stay classified.

**Owner:** unassigned.

## 37. Conditional value fragments (roadmap B13) — the `OptionMembers` shapes RESOLVED 2026-11-08, the ML / Namespaces pair shapes 2026-11-10; the other seven stay open

**OptionMembers is keyed by name (2026-11-08, branch batch1/item37).** The scanner emits
`OPTION_MEMBERS_PROPERTY_NAME` (`_option_members_property_name`, externals [20]) for `OptionMembers` before `=`, in
the one read and all three guards, only where `valid_symbols` offers it (else `PROPERTY_NAME`). The compiler's
table is the authority: `OPTIONMEMBERS` is the only `OptionValues` property (`ParseOptionValuesPropertyValue`, hosts
Field and ReportColumn, `tools/alc_facts/property-hosts.tsv`). Its value (`_option_values_property_value`) keeps the
flat shapes (a lone bare member is its leaf, a keyword member a one-member list; 146 production sites of the first
kind) and adds a list that takes `#if` groups at any separator: a run of members, `,` and
`preproc_conditional_option_members` groups (members, blank slots, nested groups) with no two members adjacent. Not
`strictListBody`: blank slots are ordinals, so `item (sep item)*` does not fit. The property arms and `;`-inside
groups are the link family's (`valueRunRules` / `afterGroupRules`, `listValue`). Tree moves: a directive-only group
next to the list is the list's own element group, not a decoration (link rule); `OptionMembers = -1, 0;` is an
`option_member_list`, not a `signed_integer_list`; the group may nest itself (`node-types.json`). Cost: STATE_COUNT
28,398 -> 29,154 (+756, +2.66%), LARGE +325, SYMBOL +28, `parser.c` +2.59%, 18 conflicts entries (the link family's
fifteen, plus three for an arm read as a whole value or as a list element group). Production: the tree harness is byte-identical on all four corpora (70,354 files;
0 production `OptionMembers` sites hold a `#if`).

Measured effect: the B7a `option-members` GAP family went 1,111 -> 436 cells (every remaining old cell is the
`X: Option ...` variable type, `option_type`, which has no property name to key on, plus the bare-`;` seed below);
4,332 evidence records went from ERROR to clean and none the other way; 6 new census keys, 54 registry rows and 438
new cells, whose ERRORs match the link family's analogous cells placement for placement (B7b+ terminator debt) and
none of which the base parser parsed clean. 33 cells whose class assertion describes a whole-value or decoration
shape got cell assertions of their (correct) element-group tree; no new SILENT cell. Fixtures:
`test/corpus/option_members_keyed_test.txt` (11 cases, four of them the former B7a GAP witnesses `empty`,
`holes-mid`, `sep-after`, `trail`), `option_members_keyed_negative_test.txt`; probes
`tools/alc_probe/cases/value-runs/b13-optionmembers-*.al` (all `--check` clean). Items 38 (resolved) and 65 (not:
`Visible` is generic; a measured attempt is recorded there) were expected to fall out of this.

Item 73 (`integer-list / sep-after`, recorded on main after this branch's base) is NOT changed by the keying: its
representative is `OptionOrdinalValues = -1, #if X 0, #endif 1;` inside an arm, a generic property, read as an
`option_member_list` of integers where flat parses give a `signed_integer_list` (the node type is the defect; the
oracle pins it at TPL=1,X=1). Its "6" production sites are all `IncludedPermissionSets = ..., #if not CLEAN28
"Satisfaction Survey - Read", #endif ...` in three System Application permission sets (BC28.1 and BCApps 29), whose
option-list trees are right: 0 production sites hold the defective token sequence (an integer list with a group).
The fix would be keying `OptionOrdinalValues` (`CommaSeparatedIdentifierOrLiteral`, shared with `ValuesAllowed`) or
element groups in `signed_integer_list`; not attempted.

Still open for OptionMembers: the bare-`;` arm (`#if X ; #else A; #endif`, X=0 GAP; X=1 is AL0153) and a
group between two members without a separator (`A #if X B #endif C`), which parses, as in every strict list, and is
the oracle's per configuration. The other nine shapes in the table below stay open.

**Established:** 2026-10-06, B11. A run whose groups are fragments of ONE value, not alternative values, cannot be told from the
generic union without prefix/suffix-compatible states over the whole `_property_value` (spec 3.1 step 5). These shapes are valid AL
(alc accepts X defined; the X undefined configuration leaves `N = ;` and is rejected for some) and stay visible ERRORs. Every one
is a case in `test/corpus/property_value_run_b13_gap_test.txt` (9 cases since the OptionMembers one moved to
`option_members_keyed_test.txt`), pinned as an ERROR with its probe in
`tools/alc_probe/cases/value-runs/`:

| shape | probe |
|---|---|
| generic `Caption`, two groups, `;` after the last `#endif` | `caption-seq-after.al` |
| RunObject `Page` then `CustList` across groups | `b13-runobject-page-p.al` |
| call `Format` then `(1)` | `b13-call-f-paren.al` |
| decimal range `0 :` then `5` | `b13-decimal-range.al` |
| SourceTableView `sorting()` then `where()` | `b13-sorting-where.al` |
| ~~ML pairs joined by `,` across groups~~ RESOLVED 2026-11-10 (B7b-1c, item 46) | `b13-ml-pairs-comma.al` |
| ~~Namespaces pairs joined by `,` across groups~~ RESOLVED 2026-11-10 (B7b-1c, item 46) | `b13-namespaces-pairs-comma.al` |
| Caption `'a',` then `Locked = true` | `b13-caption-locked.al` |
| ~~comma-free `OptionMembers` alternatives, `;` after (`#if X A #endif #if not X B #endif ;`)~~ RESOLVED 2026-11-08 (keyed) | `b13-optionmembers-comma-free.al` |
| ML conditional terminator (`#if X ENU='a' #else ENU='b'; #endif #if X #if Y #endif ; #endif`) | `b13-ml-conditional-terminator.al` |

Also not supported, outside the gap file:
- **Bare `;` arms.** alc accepts `CaptionML = #if X ; #else ENU='a'; #endif` and the Namespaces equivalent in every
  configuration (an empty ML or Namespaces value is valid; `bare-semi-arm-captionml.al`, `bare-semi-arm-namespaces.al`), and
  the grammar does not admit an arm holding only `;` (it ERRORs). Every other family rejects the active bare-`;` arm, so only
  ML and Namespaces are gaps.
- ~~**A `,` after a conditional member, outside the group.** `OptionMembers = #if X A #endif , B;` ERRORs; alc accepts both
  configurations (`b13-optionmembers-trailing-after-comma.al`).~~ RESOLVED 2026-11-08 (keyed).

The comma-free `OptionMembers` form is a spec 3.1 step-3 deviation: `OptionMembers` reaches the grammar through the generic
`_property_value`, so without the property name the run cannot be told from the generic step-5 run. Keying `OptionMembers` by name
in the scanner would lift it, as it did for the five other families.

The arm-site shape of a nested group, a decoration, then `;` is NOT a gap: it parses and is pinned
(`nested-empty-semi-arm-*.al` probes, accepted for the configurations where the arm is not active).

**Deferred by the controller (B11 final review, Minor 1): `OptionMembers` adjacency over-acceptance.**
`OptionMembers = #if X A, #endif #if Y B, #endif C D;` parses clean at head (an ERROR at the base library) although it is
invalid AL in every configuration (`C D` are two members without a separator). The structural over-acceptance comes from the
entirely conditional `OptionMembers` form (spec 3.1 step 3). The oracle catches it: every configuration's flat parse ERRORs, so
each is `reference-error:error`, never a silent pass (measured 2026-10-06; no fixture, 0 production sites). Keying `OptionMembers` by name (above) is where it would be fixed.
**Fixed 2026-11-08 by the keying:** `C D` is an ERROR again (`option_members_keyed_negative_test.txt`, alc AL0104 in
all four configurations, `b13-optionmembers-adjacent-members.al`).

**Next step:** a generic prefix/suffix-compatible value state set, or per-family keying, whichever the state budget allows (D1 first).

**Owner:** unassigned.

## 38. An all-comma conditional `OptionMembers` run reads as a `tabledata_permission_list` — RESOLVED 2026-11-08 (B13 keying)

**Resolved by item 37's keying (branch batch1/item37).** `OptionMembers` reaches only its own option-values rule, so the run is
now an `option_member_list` of two `preproc_conditional_option_members` (each arm a blank slot). The fixture in
`test/corpus/property_value_run_audit_test.txt` is renamed and pins the new tree; the oracle now validates all four
configurations (`pass`, X=0,Y=0 through `list-value-empty`), so its four `negative` classifications in
`tools/config_oracle/fixture-classes.tsv` are gone. The text is still invalid AL in every configuration (AL0153, semantic: no
member); the tree no longer claims a permission list. Production sites: 0. The original record follows.

**Established:** 2026-10-06, B11 precedence audit. `OptionMembers = #if X , #endif #if Y , #endif ;` parses as a
`tabledata_permission_list` of two `preproc_conditional_permissions`. The reading is pre-existing (the base library gives the
identical tree, controller A/B) and the text is invalid AL in every configuration (alc AL0153,
`optionmembers-blank-slots-only.al`). It is pinned in `test/corpus/property_value_run_audit_test.txt` as a change detector for the
`prec.dynamic(-1)` that preserves base trees, and not endorsed. Production sites: 0.

**Next step:** none required; revisit if `OptionMembers` is keyed by name (item 37), which would remove the ambiguity.

**Owner:** unassigned.

## 39. Two valid split shapes that B6 made a loud ERROR (roadmap B7) — shape 1 RESOLVED 2026-10-21 (B7b-2)

**Shape 1 resolved by B7b-2 (Phase B, `repeat_statement.condition` is a region root).** The case is now the positive
fixture "B7b-2 repeat-until / item 39 shape 1" in `test/corpus/b7b2_repeat_until_test.txt`, and the `B7_GAP` list of
`tools/config_oracle/tests/test_expression_statement.py` keeps only shape 2. **Shape 2 stays open**, owner B7
terminators (with items 47 and 48): B7b-2 spec section 9 excludes `;` inside continuation arms (RC7; 45 `semi-in-arms`
rows excluded in `tools/b7_audit/b7b2-manifest.tsv`, owner B7). The text below is the original record.

**Shape 2 in a property value (2026-10-25, small-correctness fixes Task 3 review).** A tail whose arms hold the
property's `;` ERRORs, with or without a leading prefix: an action's `Visible = Ok #if Y or Ok; #else ; #endif` and
`Visible = #if X Ok and #endif Ok #if Y or Ok; #else ; #endif` (each directive on its own line). alc accepts every
configuration, split and flat (`tools/alc_probe/cases/b7b-2/tails/tail-arm-holds-semicolon.al` and
`prefix-tail-arm-holds-semicolon.al`, `--check` 0 drift). Both ERROR on main too, so it is pre-existing and not a
regression of item 62's fix; the recovery tree differs between main and after it. A property's tail, like the
assignment's, takes only arms whose `;` comes after `#endif`. 0 production sites.

**Established:** 2026-10-06, B6. Both are valid AL in every configuration, parsed clean and wrong before B6, and ERROR
since:

1. A repeat-until condition continued by a keyword-operator `#if` arm: `repeat Foo(); until C` / `#if X` / `and (C)` /
   `#endif` / `;`. Before B6 the continuation read as a call to a function named `and`; `code_names` now reserves the
   word. alc accepts both configurations (`tools/alc_probe/cases/expression-statement/torn-until-and.al`).
   `repeat ... until` has no continuation facility.
2. An assignment continued with `;` inside every arm: `B := A` / `#if X` / `+ 1;` / `Foo();` / `#else` / `;` /
   `#endif`. Before B6 `+ 1` was a unary statement; a statement is now an invocation. alc accepted both configurations
   (`tools/alc_probe/cases/expression-statement/b7-gap-assign-semicolon-in-arms.al`). The assignment's tail takes only `;`-after-`#endif` arms.

Pinned in `test/corpus/expression_statement_b7_gap_test.txt` (listed in `tools/deliberate-negatives.txt`) and in the
`B7_GAP` list of `tools/config_oracle/tests/test_expression_statement.py`; the oracle classifies both `debt(B7)`.
Production sites: 0 (tree-harness over the four corpora shows no valid tree changed).

**Next step:** B7 gives both hosts a continuation, moves the two cases to a positive fixture, and inverts
`test_b7_gap_is_loud_not_silent` (has_error must become False).

**B7a cross-reference (2026-10-07):** shape 1 is family `repeat-until` GAP (the `chain`, `consecutive`, `first`, `nested`,
`op-only`, `suffix` ... groups, 864 cells, `sites` 293); shape 2 is family `assignment` GAP, base placement `semi-in-arms`
(40 cells), with `op-only` OVERACCEPT beside it. Both are ranked in the matrix (#23 and #21/#22), witnesses in
`test/corpus/b7_gap_repeat_until_test.txt` and `test/corpus/b7_gap_assignment_test.txt`. (2026-10-21: the
repeat-until witnesses moved to the positive fixtures of `test/corpus/b7b2_repeat_until_test.txt` and
`b7_gap_repeat_until_test.txt` was deleted in B7b-2 Task 12; the shape 2 witness is still in
`test/corpus/b7_gap_assignment_test.txt`, case "B7a GAP: assignment / semi-in-arms".)

**Owner:** B7.

## 40. A bare parenless call has two shapes: `Bar;` and `Order;` — RESOLVED 2026-10-08

**Established:** 2026-10-06, B6 Task 4; pre-existing, not changed by B6. `Bar;` parses as
`(call_statement function: (identifier))`, but `Bar` before `end` (no `;`) and `Order;` give a bare `(identifier)`
statement: `call_statement` takes only identifier and quoted-identifier tokens, and `Order` arrives through
`_value_start_keyword_name`. Pinned in `test/corpus/expression_statement_test.txt` as current behaviour, not a contract.

**Resolved 2026-10-08, B7b-3 (`3955dbf`).** `call_statement` no longer owns its `;` and takes `identifier`,
`quoted_identifier` and `Order`/`Table` (`alias($._value_start_keyword_name, $.identifier)`), so `Bar;`, `Bar` before
`end` / `else` / `until`, `"My Proc";`, `Order;` and `Table;` all give `(call_statement function: ...)`; the `;` is the
enclosing host route's. The item-40 pin in `test/corpus/expression_statement_test.txt` flipped (7 cases), and
`test/corpus/b7b3_call_terminator_test.txt` pins the shape with hand-written fields. Production: 29 bare names in DC
became calls (`tools.perf delta`, class E3), BC.History, BC28.1 and BCApps-29.0 had none outside an already-erroring file.
Spec `docs/superpowers/specs/2026-10-08-b7b-3-statement-terminators-design.md` section 3.

**Owner:** B7b-3 (done).

## 41. An `as`/`is` continuation across `#if` arms is torn into separate statements silently (B7a) — RESOLVED 2026-10-21 (B7b-2)

**Resolved by B7b-2 Phase A (RC4).** `in`/`is`/`as` are typed arms of `_expression_continuation`
(`operator: (as_keyword)`, `operand: (type_specification)`), and the assignment root's tail production
(`prec.dynamic(11)`) beats the torn statement group. Pinned by "B7b-2 tie-break row 2: tail with as beats a statement
group of parenless calls" (`test/corpus/b7b2_tie_break_test.txt`, losing-tree mutation recorded in the spec's Task 4
amendment) and by the three SILENT witnesses of `tools/b7_audit/tests/test_silent.py` (`consecutive`, `nested`,
`suffix`), now inverted to `tree`. The oracle passes every configuration. The text below is the original record.

**Established:** 2026-10-07, B7a Task 10 (`tools/b7_audit/tests/test_silent.py`, family `type-test`, group `consecutive`, cell
`bnd:as_expression:left:end@as_expression#consecutive/type-test`; also `nested` and `suffix`). `Intf2 := Intf #if X as IFoo
#endif #if Y as IFoo #endif as IFoo;` parses clean, but the arms are not a continuation of the assignment: the tree holds
separate statements, and the oracle reports a discrepancy at `X=0,Y=0`. `as`/`is` have no continuation facility. The bare
`(identifier)` statement in that tree is only the symptom: B6 accepts a bare identifier as a statement by design (spec
`2026-10-06-expression-statement-narrowing-design.md` 3.1), so that part is not a defect. See also item 40.

**Next step:** none (resolved above).

**Owner:** none open.

## 42. 117 UNCHECKED cells in the B7a matrix: generator imprecisions (audit debt; item 60 is the same kind of debt and is tracked here)

**Established:** 2026-10-07, B7a Task 10. The 117 cells all carry `representative vector mismatch`: alc disagreed with the
generator's intended vector (the cell's class representative is not a valid instance of the intent), so the judge returns
UNCHECKED before any assertion: `permissions` 96 (AL0393), `arguments` 12 (AL0135), `integer-list` 6 (AL0456),
`statement-terminator` 3 (`;` before `end`). They are listed in the matrix section 'UNCHECKED' and never ranked, so none
is a known defect and none is known clean.

The 117 are where a larger generator imprecision blocks a verdict. In all, 3,091 cells carry
`vector_mismatch` (alc's acceptance differs from the intended vector; matrix section 'Generator imprecisions'), all of
them alc-measured: MIXED 2,564, GAP 261, REJECTED 128, CONSISTENT 78, SILENT 60. The 117 UNCHECKED above are not among
them: they are class-sampled, carry no alc verdict of their own, and inherit their representative's mismatch. By base
placement: `trail` 1,011, `empty-list` 264, `holes-lead` / `holes-mid` / `holes-trail` 261 each,
`op-only` 248, `nested` 89, `consecutive` 49, `sep-before-end` 48, `whole-operand` 46, `lead-optional` 42, `elif` 42,
then 20 placements under 40 each. By family the largest are `permissions` 360, `property-value` 326,
`caption-subfields` 324, `ml-pairs` 183, `integer-list` 165. Verdicts use alc's actual acceptance, so these cells are
judged correctly; the mismatch means the intended vector (the generator's validity model per placement, mostly the
trailing-separator and holes rules) is wrong for that family, which only matters for class sampling.

**Next step:** fix the four templates in `tools/b7_audit/registry.tsv` (a valid filling per vector), re-run
`run --only permissions|arguments|integer-list|statement-terminator`, close the cells with assertions, `report`.

**Owner:** unassigned.

## 43. `; else` after a statement parses clean with `else` as an identifier statement (silent over-acceptance) — PARTLY RESOLVED 2026-11-08 (the flat over-acceptance is fixed; the valid split form is item 74)

**Resolution 2026-11-08 (branch `batch1/item43`).** `$._else_token` is in the `code_names` reserved set, the edit
fix round 1 reverted. The recorded blocker is gone: the 6 B7a cells it named
(`occ:preproc_split_if_then_begin:0.5.0.0@preproc_split_code_block_end#first-replace`, `..._else_shared:0.15.0.0@...`,
each +comments, +not) already ERROR on main (`parser_has_error` true in every configuration of the committed evidence)
since the #41 scanner check made a stray `end` a `MALFORMED_DIRECTIVE`, so the reservation cannot change them. Measured:
+0 states (parser.c +6,013 B); tree harness byte-identical on all four corpora (BC.History 15,358, DC 1,352, BC28.1 16,928,
BCApps-29.0 36,716); B7a `run` over all 24,439 cells (alc 100% cache hits): 0 of 128,674 records change
`parser_has_error` or oracle status, `assert --refresh` 0 flips, the matrix differs only in the parser.c hash. The three
flat inputs ERROR and are deliberate negatives (`:error`) in `test/corpus/b7b3_orphan_else_overaccept_test.txt`. The
valid split input of the I2 update below (`Bar #if X ; #endif else Baz`, alc accepts X=0) is no longer a silent wrong
tree but a visible ERROR (`else` at the ERROR): a GAP, pinned by `test_else_after_a_semicolon_group_is_not_a_clean_tree`
in `tools/config_oracle/tests/test_lowering_select.py`. Parsing it right (the `else` belongs to the if when the `;` that
would end it is in a group) is the remaining open part, now item 74 (B12); 0 production sites.

**Established:** 2026-10-07, B7b-0 review, observed with `tree-sitter parse` (not caused by B7b-0, no grammar change
there). Flat `if C then I := 1 ; else I := 2;` parses with no ERROR: the `if_statement` ends at `I := 1`, then the
statement block holds a bare `(identifier)` statement for `else` and an `assignment_statement` for `I := 2`. alc rejects
`; else` (a `;` before `else` ends the `if`). Likely B6 territory: `else` is not reserved in code; the reserved set
`code_names` covers only the operator words.

**Update 2026-10-08 (B7b-3 Task 4).** Since `call_statement` stopped owning its `;`, the orphan `else` is no longer a
bare `identifier` but `(call_statement function: (identifier))`, so `highlights.scm` captures it as `@function.call` and
`tags.scm` emits a call named `else`. Inputs (alc AL0110, `tools/alc_probe/cases/b7b3/calls/{bar,assign}-semi-else-rejected.al`,
`bar-newline-else-rejected.al`): `if C then Bar; else Baz;`, `if C then X := 1; else X := 2;`, `Bar` newline `else`.
Pinned as they parse today in `test/corpus/b7b3_orphan_else_overaccept_test.txt`.
**Tried and reverted (fix round 1):** adding `$._else_token` to the `code_names` reserved set. It generates (+0 states),
makes all three ERROR and changes no production tree (`tools.perf delta`, four corpora, 0 files), but 6 alc-accepted B7a
cells go from clean to ERROR: `occ:preproc_split_if_then_begin:0.5.0.0@preproc_split_code_block_end#first-replace`
and `occ:preproc_split_if_then_begin_else_shared:0.15.0.0@...#first-replace` (+comments, +not), where the parser
already misreads a split block's `end` and `end else` as parenless calls (a silent wrong tree today). The ruling admits
the reservation only if no valid tree changes, so the shape is pinned instead. The real fix needs those split-block
hosts to read `end else` before `else` can be reserved.

Same review, same tool: `case I of 1: I := 1` followed by a lone-`;` arm (`#if X` / `;` / `#endif`) and then `2: ...`
had errors in the split tree (`has_error`); the B7a statement-terminator case-branch cells were GAP for this reason.
**Fixed in B7b-3 (`e085ac8`):** a `preproc_conditional_case` arm may hold an `empty_statement`, and the oracle attaches
the selected `;` to the preceding branch (`case-terminator-attach`); `test/corpus/b7b3_case_separator_test.txt`.
The orphan `else` itself stays open (owner: the B12 split-block work, see above).

**Update 2026-10-08 (B7b-3 final review I2): a VALID split input gives the same wrong tree.**
`if C then Bar #if X ; #endif else Baz;` and its assignment twin `if C then I := 1 #if X ; #endif else I := 2;`
(each directive on its own line). alc accepts X=0 (`if C then Bar else Baz;`) and rejects X=1 with AL0110 (Phase 0
probe `tools/alc_probe/cases/b7b3/calls/bar-group-else-semi.al`). The split tree has no ERROR: the `if_statement` ends at
`Bar`, the group holds an `empty_statement`, and `else` and `Baz` follow as two `call_statement`s, so in the one
configuration alc accepts the `else` is read as a call instead of the if's else. On main `else` was a bare
`(identifier)`; since B7b-3 it is a `call_statement`, captured as `@function.call` and tagged as a call named `else`.
The config oracle reported a discrepancy at X=0 (not laundered); a test in `tools/config_oracle/tests/test_lowering_select.py`
pinned that (since 2026-11-08 it pins the ERROR instead, see the resolution above). 0 production sites.
The grammar fix belongs with the B12 split-block / `else` work above (the `else` must stay the if's when the `;` that
would end the if is in a group).

**Owner:** unassigned.

## 44. B7b-1 over-acceptances: conditional list forms invalid in every configuration parse clean — DECIDED known limit 2026-11-08 (al-sem does not need them rejected)

**Decision (2026-11-08, al-sem's answer, relayed by the owner through kraken coord, question
`q-20261108T212902-ba39458a`).** al-sem does not need these forms rejected; a clean parse is fine. (a) Its real
inputs are code alc already builds (the pinned CDO baseline, workspace apps, dependency sources); only the editor
(LSP) sees half-typed code between keystrokes, and al-sem does not check or report syntax (alc does). (b) Its lowerer
reads `#if` groups the same way every time (the union of the arms for lists and declarations; the first arm for split
headers such as `preproc_split_key`), so a missing separator gives at worst one extra or merged list item in code that
will not compile anyway; no analysis result depends on ERROR nodes for invalid code. What al-sem DOES need is
unchanged: every form valid in some configuration must keep parsing into the right shape. So per-arm separator
tracking is not worth its cost; the oracle's `reference-error` classification stays the record. The forms below are
kept as the inventory.

**Established:** 2026-10-07, B7b-1 Tasks 4-12 (reviews and reports), each form re-measured in Task 14 with py-tree-sitter:
`has_error` True on main (250898c), False on the branch. A strict list's seam helpers (spec section 3) let a group stand
at any separator but do not track separators per arm, so a group whose arms supply no separator, or one too many, still
parses. Every configuration's flat text fails to parse, so the oracle reports each configuration as `reference-error`
(never a discrepancy). By controller ruling (Task 6) spec section 3's regression clause scopes to the manifest cells it
names, so these are classified over-acceptances, not regressions. alc was not run on them except where noted; each is an
alc syntax error by the same rule as its flat configurations.

| host | forms |
|---|---|
| `implements` | `implements IFoo #if X IBar #endif`, `IFoo #if X IBar #else IBaz #endif`, `IFoo , #if X , IBar #endif`, `IFoo , #if X #endif`, `implements #if X #endif` |
| `extends` (interface parents, issue #43) | `extends IFoo #if X IBar #else IBaz #endif`, `extends IFoo , #if X , IBar #endif`, `extends IFoo , #if X #endif`, `extends IFoo #if X , #else , #endif` (alc rejects each in every configuration: AL0104/AL0198 for a missing comma, AL0301 for a trailing comma, even where the group is empty; probes `tools/alc_probe/cases/issues43/i43_extends_missing_comma_arms.al`, `..._double_comma_group.al`, `..._trailing_comma_group.al`, `..._comma_only_arms.al`; unlike `implements`, `extends #if X #endif` and a bare `extends` are valid since alc accepts an empty list) |
| field list | `key(PK; A #if X B #else C #endif)`, `key(PK; A, #if X , #else , #endif B)` |
| sorting / order-by | `sorting(K #if X N #endif)`, `sorting(K #if X N #else B #endif)`, `sorting(K , #if X , N #endif)`, `ascending(K #if X N #endif)` |
| move | `moveafter(A1; A2 #if X A3 #endif)`, `moveafter(A1; A2 #if X A3 #else A4 #endif)`, `moveafter(A1; A2 , #if X , A3 #endif)`, `moveafter(A1; A2 , #if X #endif)`, `moveafter(A1; #if X #endif)` (empty list, AL0319 semantic) |
| array | `array[2 #if X 3 #endif]`, `array[2 #if X 3 #else 4 #endif]`, `array[2 , #if X , 3 #endif]`, `array[2 , #if X #endif]`, `array[#if X #endif]`, `array[#if X #else #endif]` (empty, AL0367 semantic) |
| attribute args | `[A(1 #if X 2 #else 3 #endif)]`, `[A(1 #if X 2 #endif #if not X 3 #endif)]`, `[A(1 , #if X , 2 #endif)]`, `[A(1 , #if X #endif)]`, `[A(#if X , #else , #endif 1)]`, `[A(1 , #if X , #else , #endif 2)]` |
| var names | `A #if X B #else C #endif : Integer;`, `A #if X B #endif #if not X C #endif : Integer;`, `A , #if X , B #endif : Integer;`, `A , #if X #endif : Integer;`, `#if X , #else , #endif A: Integer;`, `A , #if X , #else , #endif B: Integer;`, `#if X #else #endif : Integer;` (no name at all; alc AL0104/AL0198) |
| attributed var names | the first six var-name forms after `[NonDebuggable]`; the no-name form stays an ERROR there (the scanner's recognizer needs a name) |

Every directive stands on its own line in the measured inputs. Related, pre-existing or widened by the shared rules:
- `addfirst(DropDown; N #if X , B #endif) { }` in tableextension fieldgroups parses clean (it ERRORed on main). alc
  rejects every `addfirst` there, even without a group (AL0104, B7b-1 Task 2), so the shared `field_list` change widened
  an existing over-acceptance; recorded in the manifest route row `route:occ:field_list:1.0.0@addfirst_fieldgroup_modification`
  and pinned by case 47 of `test/corpus/strict_conditional_field_list_items_test.txt`.
- `member_expression` attribute arguments are accepted, as before; alc rejects them (AL0242, B7a evidence).
- Since item 75 (batch 4): a shared `where … else` after a conditional `TableRelation` head of plain targets
  (`#if X A #else B #endif where(..) else C`, alc AL0149 in every configuration, probe
  `tools/alc_probe/cases/item29-relation-chain/s6-conditional-target-head-shared-where-else.al`), and after a head
  whose arms are already complete `if … else` relations (an `else` with no `if` in every configuration), parse clean.
- Since item 78 (batch 5): the same over a conditional `else` group, `#if X A #else B #endif where(..) #if Y else C;
  #else else D; #endif` (AL0149 in every configuration, probe `s10-*`), parses clean. A one-arm `else` group after a
  conditional if-head, `… where(..) #if Y else Customer; #endif` (AL0104 without Y, split and flat), parses clean too;
  main already accepted it after a plain if-head (item 78's review).
- Since items 81/84 (batch 6): item 84's complete group after a conditional head of plain targets and a shared
  `where`, `#if T Item #else Resource #endif where(..) #if X ; #else else Customer; #endif`, parses clean; alc rejects
  the configurations whose `else` arm is active (AL0149; probe `tools/alc_probe/cases/item81/o-plainhead-item84.al`;
  72 of the 536 newly clean field-host shapes of the review's differential are this form, `reference-error` in those
  configurations, 0 discrepancy). Main already accepts an all-`else` group there (the item 78 bullet above).
- Since item 68 (batch 5): a one-arm split block end after statements, `B(); #if A C(); end; #endif` (no `#else`:
  without A the block has no `end`), parses clean, as the form without statements (`B(); #if A end; #endif`) already
  did.
- Since item 81 (batch 6): main parses a head whose arms end in `;` followed by item 78's else group with an empty
  or missing arm clean (`#if T Item; #else Resource; #endif #if Q #else else Customer; #endif`), the else group
  pulled into the value; the oracle reports the configurations alc accepts as `cannot-validate`
  (Terminator-not-last-child), not as a discrepancy. Item 81 lets a relation arm end in a complete `;` group, so the
  same follower now also parses clean after such an arm (`#if T Item #if Q2 ; #else ; #endif #else Resource; #endif`),
  with main's tree (batch 6 round-2 review: 1,440 shapes; probes `rv3/probes2/m19`, `m22`, `m24`, `m25`, alc accepts
  Q=1).
- `Z, Key: Text;` (`Key` as a non-first variable name): alc AL0104/AL0105/AL0107 (Task 2), the parser accepts it, on
  main too; also after an attribute.

**B7b-3 additions (2026-10-08, Task 6 fix round 1, `39cfe92`).** The case-separator rules (B7b-3 spec 4.2.4) have the same
property: an arm of `preproc_conditional_case` may hold `empty_statement`s, and nothing checks that a `;` follows an
unterminated branch in every configuration. Five shapes invalid in every configuration (alc AL0104 and AL0224, all but
one also AL0111) now parse clean; each is pinned with its CLI tree in `test/corpus/b7b3_case_separator_negative_test.txt`,
has an alc probe `tools/alc_probe/cases/b7b3/case/overaccept-*.al` and a `negative` row in `fixture-classes.tsv`:

| probe | shape |
|---|---|
| `overaccept-leading-semi-group` | `case I of #if X ; #else ; #endif 1: B; end;` (a `;` group at the start of the case run) |
| `overaccept-leading-semi-ext-arm` | `case I of #if X ; 1: #else ; 2: #endif B; end;` (a `;` opening every arm of a `preproc_split_case_extended`; its arms take the case group items since B7b-3) |
| `overaccept-leading-semi-then-branch-arms` | `case I of #if X ; 1: B; #else ; 2: B; #endif end;` |
| `overaccept-semi-group-after-terminated` | `1: A; #if X ; #else ; #endif 2: B;` (a `;` group after a terminated branch) |
| `overaccept-semi-after-terminated-in-arm` | `#if X 1: A; ; #else 1: A; ; #endif` (a terminated branch then `;` in every arm) |

Unchanged from main: flat `1: ;;` is accepted (the body is the first `;`, the branch owns the second). On the move header,
spec 5.4's two classified routes-2-3 over-acceptances (`moveafter(T #if X , A #endif)`, a `,` where the `;` belongs, and a
group holding two targets) are pinned in `test/corpus/b7b3_move_args_test.txt` with probes
`tools/alc_probe/cases/b7b3/move/over-comma-for-semi.al` and `group-two-targets.al`.

**B7b-2 additions (2026-10-21, Tasks 2 and 12).** Two classes of the same kind: one split tree for configurations alc
accepts and configurations it rejects, so a parser that refused them would refuse the valid configuration too.
- **`op-only`, 157 cells (RC8).** `E #if X op #endif F` is invalid AL at X=0 (alc AL0104); classified, not fixed, by
  B7b-2 spec section 9. The 157 cells are `excluded`, owner `classified`, by cell id in
  `tools/b7_audit/b7b2-manifest.tsv` (the already-clean OVERACCEPT cells; an `op-only` GAP was in scope and is fixed).
- **An operand group with no `#else` arm, 36 cells in 6 matrix OVERACCEPT groups.** Since Phase C an operand group
  may stand where an operand is required, and it parses whether or not an arm is active, so `#if X K #endif` alone in
  an operand position leaves an empty operand at X=0, which alc rejects (AL0104/AL0224): `column(K ; #if X K #endif)`,
  `[1, #if X 2 #endif]`, `Ok ? 1 : #if X 2 #endif`. Witnesses (probe = `tools/alc_probe/cases/b7-audit/<g>__trail__overaccept.al`,
  `alc_probe --check` 0 mismatch): `column-header` 9 cells, `field-header` 3, `layout-header` 3, `list-literal` 15,
  `split-call` 3, `ternary` 3. The matrix verdict of the rejected configuration is `REJECTED/syntax/over-accepts`;
  the manifest's `expected_oracle` lists only the accepted configurations, and none is a discrepancy.
  These are B7b+ / B7b-1c cells (`b7b2-manifest.tsv`, re-recorded GAP -> UNCHECKED or MIXED:REJECTED,UNCHECKED in
  Task 12). Fixing them would mean an arm-presence check per configuration (a group that may be empty must not fill a
  required operand), which a CFG cannot express without duplicating every operand position.
- **Case `;` after a group (item 47, 2026-11-09).** The sibling `empty_statement` after a `preproc_conditional_case`
  in `case_body` (spec 4.2.3 as amended) also takes a `;` that no configuration gives to a branch:
  `#if X #endif ; 1: Bar;` (formerly a deliberate negative) and `1: Bar; #if X #endif ;` parse clean; alc rejects
  every configuration (AL0104/AL0224). Known over-acceptance cases in
  `test/corpus/b7b3_case_separator_negative_test.txt`; the oracle reports every configuration as a reference ERROR.

**Issue #44 F1 additions (2026-11-15, `preproc_split_paren_close`, item 110).** Two forms of a call closed inside
`#if` arms parse clean although alc rejects a configuration; neither is a corpus tree (SILENT-style record; the
oracle reports the rejected configurations as `reference-error`, never a discrepancy):
- A trailing `,` before an arm's `)`: `V(1, #if A 2,); #else 3); #endif` (alc AL0301 with A, accepts without;
  probe `tools/alc_probe/cases/issue44/f1/overaccept_trailing_comma_in_arm.al`). The arm reuses
  `_argument_branch_run`, whose trailing `,` joins a run to an argument after `#endif` in
  `preproc_conditional_arguments`; here a `)` always follows. B7a records the key as `na`
  (`occ:_argument_branch_run:2.0` @ `argument_list` and @ `semi_argument_list`).
- An arm with no argument after a `,`: `V(1, #if A ); #else 2); #endif` (`V(1, );` with A, alc AL0301; probe
  `tools/alc_probe/cases/issue44/f1/overaccept_empty_arm_after_comma.al`). The leading arm shape's run is optional
  because the group may be the whole list (`Foo( #if A 1) #else ) #endif`, `Foo()`); after a `,` an empty arm is
  never valid. 60 of the review differential's 2,474 newly clean shapes are this form in every arm
  (`reference-error` in every configuration; the differential has no trailing-comma arm before a `)`).
A `;` in the arms of a call that does not end its statement (`if F1(1 #if A ); #else ); #endif then`, alc AL0104)
parsed clean on the first F1 design and ERRORs since the review: the arms' `;` is taken only on the statement route
(`tools/alc_probe/cases/issue44/f1/negative_semicolon_mid_statement.al`, a `:error` case of
`test/corpus/issue44_f1_gap_test.txt`).

**Next step:** only if a consumer needs it: per-arm separator tracking (each arm records whether it starts or ends with a
separator) would make the forms ERROR, at a cost the spec chose not to pay. Until then the oracle keeps them visible.

**Owner:** unassigned.

## 45. Four variable-attribute shapes with a group ERROR; alc accepts them (pre-existing) — RESOLVED 2026-11-09

**Resolved on branch `batch4/item45`, in the scanner only (`src/scanner.c` `var_name_list_follows`; grammar.js and
parser.c unchanged).** Re-probed 2026-11-09: alc 18.0.41 accepts all four shapes in every configuration, split and
flat. The grammar already had their home (`var_attribute_item` in `var_body` and in `preproc_conditional_var` arms);
only the recognizer declined. It now requires every path the attribute can precede to reach a variable's `:`: it
skips an attribute where a declaration may start, settles a group arm at a `:` inside it and skips the rest of the arm
(a group counts only if every arm settles and it has `#else`, otherwise the scan goes on after its `#endif`), and
crosses the `#endif` (skipping remaining arms after `#elif`/`#else`) of a group opened before the `[`, bounded by
`ScannerState.depth` (read only). The procedure attribute before a conditional header still declines, and so does an
attribute whose target is a variable in one configuration and a procedure in another (item 76). Each shape is a clean
tree in `test/corpus/var_attribute_group_shapes_test.txt` (15 cases: the four, seven more group placements, a local
var section, three procedure-attribute preservation cases); extra probes `tools/alc_probe/cases/item45/` (`--check`
0 drift). One tree changed on valid input that was clean before: an attribute before a var-section tail group whose
every arm starts with a declaration (`colon_in_group_tail.al`) was a procedure `attribute_item` sibling and is now a
`var_attribute_item` at the end of the `var_body`. Production trees byte-identical in all four corpora.
`pa__nested.al` (the procedure counterpart listed below) still ERRORs, and not from the recognizer, which declines
there as it should: a nested `#if` choosing a procedure header ERRORs with or without the attribute (item 77). The
record below is kept as written.

**Established:** 2026-10-07, B7b-1 Task 12 review; probes committed in the Task 12 fix round, each `expect: * accept`
(alc accepts every configuration), each `has_error` True on main and on the branch (Task 14). The scanner's
`var_attribute_open` lookahead reads a conditional NAME stream ending at `:`; these shapes put something else in the group:

- `tools/alc_probe/cases/b7b1/colon_in_group.al`: `[NonDebuggable]` then whole declarations in the arms
  (`#if X` / `A: Integer;` / `#else` / `B: Integer;` / `#endif`); the lookahead declines at the `:` inside the group.
- `tools/alc_probe/cases/b7b1/attr_in_group_var.al`: a second attribute inside a group before the name; declines at `[`.
- `tools/alc_probe/cases/b7b1/attr_endif_name.al`: an attribute alone in a group, the name after `#endif`; the
  attribute's lookahead meets `#endif` with no `#if`.
- `tools/alc_probe/cases/b7b1/attr_after_directive_line.al`: an attribute, an empty group, then a second attribute
  before the name; the first attribute's lookahead passes the group and declines at the second `[` (B7b-1 final review
  M4, alc accepts both configurations).
- `tools/alc_probe/cases/b7b1/pa__nested.al`: the procedure-attribute counterpart, a nested `#if` choosing the procedure
  header after `[NonDebuggable]`.

`tools/config_oracle/tests/test_var_attribute_scanner.py` pins the colon-in-group shape only as the recognizer's
contract (no `var_attribute_open`, set `ACCEPTED`), never that the input errors.

**Next step:** decide whether the attribute lookahead may accept a whole-declaration group (the attribute then belongs to
every arm's first declaration), and give attributes inside groups a grammar home; alc first for each.

**Owner:** unassigned (B7b-1d is the nearest sub-project).

## 46. The remaining list families: B7b-1b..g (the move fixed `;` is done, B7b-3)

**Established:** B7b-1 spec section 2 (2026-10-07) and the B7a matrix after B7b-1. Each family keeps its GAP witnesses
(`:error`) until its sub-project converts it; cell counts are matrix cells, production sites 0 unless noted.

| owner | family (matrix) | cells | witnesses |
|---|---|---|---|
| B7b-1b (**DONE 2026-11-08**, branch `batch2/item46b`) | `parameter-list` (the `;`-led form, attribute bundles, empty list): `strictListBody($, 'parameters', ';')`, item = attribute bundle + parameter, group `preproc_conditional_parameters`; census key `occ:parameter_list:2.0.0` aliased to `1.0.0` (`tools/b7_audit/key-aliases.tsv`); oracle family `parameters` (`Family.prefix_kinds` for the attribute bundle) | GAP 90 -> 0: CONSISTENT 54, OVERACCEPT 18 (holes-lead, holes-mid: doubled/leading `;`, item 44), MIXED 18 | removed: `b7_gap_parameter_list_test.txt` (10) became the first 10 cases of `test/corpus/strict_conditional_parameters_test.txt` |
| B7b-1c (**pair interiors DONE 2026-11-10**, branch `batch6/item46c`, spec `docs/superpowers/specs/2026-11-10-b7b-1c-pair-lists-design.md`) | `ml-pairs`, `namespace-pairs`: the list separators (`strictListBody` families `ml_pairs`, `namespace_pairs`; hosts the keyed ML names, a TextConst variable, `Namespaces`; the generic property's list stays flat, `_ml_value_list_flat`). Left: the `_ml_arm_t` / `_namespaces_arm_t` terminator cells (item 90). `list-literal` (GAP 388, OVERACCEPT 4) needs a whole-value ownership table first (a group in `[...]` is also an expression region's); this change did not produce it, so it stays open | ML GAP 825 -> 360, NS GAP 288 -> 135 (72 OVERACCEPT: the holes placements, item 44's limit); the remaining GAP cells are the 360 + 135 terminator cells; list-literal unchanged | the moved witnesses are the first cases of `test/corpus/strict_conditional_pair_lists_test.txt`; `b7_gap_ml_pairs_test.txt` and `b7_gap_namespace_pairs_test.txt` keep the five terminator placements each; `b7_gap_list_literal_test.txt` (31) unchanged |
| B7b-1d (**DONE 2026-11-10**, branch `batch6/item46d`, spec `docs/superpowers/specs/2026-11-10-b7b-1d-label-tails-design.md`) | `label-attributes`, `caption-subfields`: `strictConditionalList` items are heterogeneous `seq`s; the tail is `strictListBody` with the first item (the text) fixed; labels also take the text inside a value-slot group (one-elem/empty-list/holes-lead); caption keeps a trailing empty group as a sibling (`emptyNeverLast`, `prec.dynamic`); oracle: no FAMILIES entry (items are not one node), `caption-value-unwrap` | GAP 408, 1,080 -> 0, except caption holes-lead (72 MIXED cells, item 86); item 87 records the `;` in a tail arm; holes-mid, label holes-lead stay OVERACCEPT (item 44's limit). Side effects: `label-declaration / empty` flipped CONSISTENT; `var-declaration / empty` flipped only the Label arm's 9 of 36 cells (key `0.0.5`), 27 stayed GAP (TextConst, name list, regular variable); with B7b-1c merged (batch 6) the TextConst arm's 9 parse too, 18 stay GAP. Also item 88 (text-bearing group after a non-Label type) | removed: `b7_gap_label_attributes_test.txt`, the `label-declaration / empty` witness; `b7_gap_var_declaration_test.txt`'s `empty` witness re-seated on `occ:variable_declaration:1.0.4` (27 cells), then at batch 6's merge on `2.0.4` (18 cells remain); `b7_gap_caption_subfields_test.txt` keeps holes-lead (item 86) and pins item 87; positive and shape-change cases in `test/corpus/strict_conditional_label_caption_tails_test.txt` |
| B7b-1e (**option-type part DONE 2026-11-09**, branch `batch5/item46e`, spec `docs/superpowers/specs/2026-11-09-b7b-1e-option-members-design.md`) | `option-members` (holes, witness policy; B13 overlap, matrix owner B13, items 37/38). The `Option` type got its own list (`_option_type_members`, aliased `option_member_list`; arms are the keyed OptionMembers run, so blank slots stay: not `strictListBody`); every host of a type (variable, parameter, return type, interface procedure). Left: the 135 `_option_values_arm_t` terminator cells (a `;` group inside a whole-value arm: the keyed `;`-after families' shared terminator debt, not a list separator) and item 37's bare-`;` seed; items 79, 80 (ERROR as on main) | GAP 1,111 -> 436 (item 37) -> 136; the 300 option-type GAP cells are gone (0 production sites; the four corpora's trees byte-identical) | 15 option-type witnesses became the first 15 cases of `test/corpus/strict_conditional_option_members_test.txt`; `b7_gap_option_members_test.txt` keeps the bare-`;` seed (1) |
| B7b-1f | `permissions`, `link-list` (B12 overlap), `link-list-comma-leading` (dependency `link-property-ambiguity`) | GAP 355 / 98 / 297; OVERACCEPT 69 / 41 / 15 | `b7_gap_permissions_test.txt` (17), `b7_gap_link_list_test.txt` (21), `b7_gap_link_list_comma_leading_test.txt` (9) |
| B7b-1g | `type-arguments`: `Dictionary of [K, V]` / `List of [T]` are fixed-arity positional slots (`key_type`, `value_type`), not a list; needs a fixed-arity slot adapter | GAP 24, all 24 manifest cells `deferred`, cardinality `unknown` (not probed by alc) | `b7_gap_type_arguments_test.txt` (8) |
| B7b-3 (**DONE 2026-10-08**, `28dfdbc`, `a576506`) | `move-modification`: a group that supplies or replaces the fixed `;` or the target. Routes 2-3 and `preproc_conditional_move_args`; the 72 cells are the B7b-1 manifest's transfer set, admitted and passing in `tools/b7_audit/b7b3-manifest.tsv`. B7b-3 also did the `statement-terminator` family (parenless calls, case-branch separators), which was never a B7b-1 row | GAP 72 -> 0 | removed: `b7_gap_move_modification_test.txt` (6) and `strict_conditional_move_elements_negative_test.txt` (2) became positive cases in `b7b3_move_args_test.txt`; flat negatives in `b7b3_move_args_negative_test.txt` |

**Option-members, a `not` arm before a comma-led member (2026-10-25, small-correctness fixes Task 2 review).**
`OptionMembers = #if X not #endif ,B;` (each directive on its own line) ERRORs on main and after item 61's fix. alc
accepts both configurations, split and flat (X=1 is `OptionMembers = not,B;`;
`tools/alc_probe/cases/b7b-2/prefixes/option-members-not-arm.al`, `--check` 0 drift). It is not specific to `not`:
the same input with a name arm (`#if X Foo #endif ,B`) ERRORs identically on both, so it is this family's
group-then-comma-led-member gap, B7b-1e. After item 61's fix the recovery reads the `not` arm as a unary-only prefix
before the ERROR; on main it read as a conditional member group. Both are recovery trees on input that ERRORs.
0 production sites. **Resolved:** at the keyed `OptionMembers` property since item 37 (2026-11-08); at the `Option`
type by B7b-1e (2026-11-09: `V: Option #if X not #endif ,B;` and the name arm parse as an `option_member_list` whose
group holds the member; probe `tools/alc_probe/cases/b7b1e/option_type_not_arm.al`, fixture "a not arm before a
comma-led member (item 46)" in `test/corpus/strict_conditional_option_members_test.txt`).

**Parameter list, what B7b-1b left (2026-11-08).** An arm holds whole parameters and `;` only, so an attribute alone
in a group before its parameter (`A: Integer; #if X [NonDebuggable] #endif B: Integer`) still ERRORs, as on main.
alc accepts only the configuration without the attribute: every parameter attribute is a syntax error (AL0104,
`tools/alc_probe/cases/b7b1b/param_attribute_flat.al`; the shape is `attr_alone_in_group.al`), and the grammar's
parameter `attribute_item` bundle is itself an over-acceptance kept as it was. 0 production sites (no corpus has a
parameter attribute). The B7a generator produces 10 placements for this family; sep-before, sep-after, nested,
adjacent groups, `#elif`, first-replace, comments and the event/interface hosts are pinned only by
`test/corpus/strict_conditional_parameters_test.txt` (positive alc probe `tools/alc_probe/cases/b7b1b/group_attr_var_param.al`).

All witness files are under `test/corpus/` and listed in `tools/deliberate-negatives.txt`. Also outside B7b-1 and
unassigned within B7b: the header families `key-header` (GAP 18, `b7_gap_key_header_test.txt`) and `fieldgroup-header`
(GAP 36, OVERACCEPT 4 incl. the new trail group `fieldgroup(Brick ; , N)`, `b7_gap_fieldgroup_header_test.txt`). The outer
`OrderBy` list is B12 (item 36).

**Next step:** one sub-project per row, each with its own spec, manifest and gates, using the B7b-1 generator where the
list is homogeneous (CLAUDE.md, "Strict conditional lists (B7b-1)").

**Owner:** as listed.

## 47. Six case shapes alc accepts still ERROR (B7b-3) — RESOLVED 2026-11-09 (batch 4: shapes 3, 6, then 1, 2, 4, 5 by owner ruling)

**Established:** 2026-10-08, B7b-3 Task 6 (`e085ac8`, `task-6-report.md`). The case-separator rules (spec 4.2) take a `;`
from a group only as an arm item or before a branch's own `;`; these three put the `;` where neither rule reaches. Each
is an `:error` case in `test/corpus/b7b3_case_separator_negative_test.txt` (title `B7b-3 case known gap: ...`) with a
`debt(B7)` row in `tools/config_oracle/fixture-classes.tsv`:

1. `1: Bar; #if X 2: Baz #endif ;`: the group's last branch takes its `;` after `#endif` (alc accepts X; probe
   `tools/alc_probe/cases/b7b3/case/group-branch-then-semi.al`).
2. `1: Bar #if X ; 2: Baz #endif ;`: the `;` after `#endif` closes whichever branch the configuration ends with (alc
   accepts both configurations; `group-semi-then-branch-closing.al`).
3. An empty group before the header of a `preproc_split_case_extended`: `#if X 1: A; #if Y #endif 2: #else 2: #endif B;`
   (ERRORs on main too; `ext-header-after-empty-group.al`).

Three more from the B7b-3 final review (M1), same file and title prefix, each with an alc probe whose verdicts were
measured with `tools.alc_probe` (each directive on its own line in the real input):

4. `1: Bar #if X ; #endif ; 2: Baz;`: X=0 is `1: Bar ; 2: Baz;` (alc accepts; X=1 AL0104/AL0111/AL0224); the bare `;`
   after a `;` group has no slot and ERRORs (`semi-group-then-semi.al`).
5. `1: Bar #if X ; #endif #if Y #endif ;` before `end`: X=0 accepted (X=1 AL0104/AL0224); same missing slot, with an
   empty group between (`semi-group-empty-group-semi.al`).
6. `1: Bar #if X #endif #if Y ; #endif 2: Baz;`: Y=1 is `1: Bar; 2: Baz;` (alc accepts; Y=0 AL0111); the empty group is
   taken as the next branch's pattern group and the `;` group breaks it, so spec 4.2.2's "empty groups after a branch
   with no `;` following stay sibling nodes" does not hold when a `;` group follows (`empty-group-then-semi-group.al`).

Shapes 1 and 2 need a `;` after `#endif` that belongs to a branch inside the group, a configuration-dependent owner
(B12-like); shape 3 needs a decoration before a split header; shapes 4 and 5 need a `;` after a `;` group read as an
empty statement only where the group supplied the separator (the case analogue of item 48); shape 6 needs an empty group
before a `;` group to stay a decoration. All visible ERRORs, 0 production sites.

**Next step:** decide per shape whether a split tree can hold it without a one-reading guess; alc first.

**Owner:** B7.

**Batch 4 (2026-11-09, branch `batch4/item47`).** All six verdicts re-measured with `tools.alc_probe` (alc 18.0.41,
`--check`, 0 drift): unchanged.

- **Shapes 3 and 6: FIXED.** One root cause: `preproc_split_case_branch` was a whole-rule `prec(25)`, so at
  `#if … #endif • <pattern or #if>` the shift into that rule's pattern group beat every reduce of the empty group
  statically and GLR never forked; an empty group followed by a pattern-starting token was always a split branch's
  pattern group. Shape 6 ERRORed at the `;` (and so did an empty group before ANY group: `1: A; #if X #endif #if Y 3: C;
  #endif 2: B;`), shape 3 at the `#else` after the header (and in the `#else` arm). The boundary after `#endif` is now a
  `prec(0)` block (`prec(0, seq(preproc_endif, _case_pattern))`); a declared conflict
  `[preproc_split_case_branch, preproc_conditional_case_patterns]` lets the token after the pattern decide. Trees, each
  configuration-independent: shape 6 is spec 4.2.2's reading (two sibling `preproc_conditional_case` nodes; the oracle
  attaches the selected `;` to `1: Bar`, every configuration passes); shape 3's empty group is the header's
  `preproc_conditional_case_patterns` (an empty group immediately before patterns joins them, as `#if Y #endif 2: B;` is
  a split branch's pattern group in `case_body`; the oracle keeps `preproc_split_case_extended`'s C1 refusal). The two
  B7a GAP witnesses `case-patterns / holes-lead` and `lead-optional` at `preproc_split_case_extended` (a pattern group
  opening an extended header) parse for the same reason. Fixtures: `test/corpus/item_47_case_empty_group_test.txt`
  (8 cases, the moved shapes 3 and 6 and the two witnesses among them); probes `tools/alc_probe/cases/item47/`.
  Measured alternatives: `prec.dynamic(25)` or `prec.dynamic(1)` on the rule instead changed B7b-2 operand-group trees
  (`b7b2_ladder_positions_test`, tie-break row 7) or the `;` of `#if X 1: A; #if Y #endif 2: B; #endif`; not used.
  STATE_COUNT unchanged, parser.c +48,639 B; no production tree changed (four corpora). The block moved two B7a keys
  (`key-aliases.tsv`: `occ:preproc_split_case_branch:0.6` -> `0.5`, `0.8.0.1` -> `0.7.0.1`).
- **Fix round (review of that commit, 2026-11-09).** Its "no tree change on input that parsed before" was wrong, and
  its readings were picked by a GLR tie-break (`ts_subtree_compare`'s symbol order), not on purpose. A variant sweep
  (main-built vs branch-built library over 54,266 generated case bodies: an empty group of five forms before an
  extended header in every arm, with and without a preceding branch; every `case_body` of up to four items over a
  14-fragment palette, alone, inside a group arm and inside both arms of an extended split) found two changed
  families, all alc-valid: (1) an empty `#elif` / `#elif` + `#else` group directly before a
  `preproc_split_case_extended` header: main a sibling `preproc_conditional_case` in the header's arm, the commit the
  header's pattern group (the review's family); (2) two or more empty groups before a split branch: main the split
  branch's own group plus pattern groups, the commit sibling groups (missed by the review's 342 variants; a
  regression). **Owner ruling: an empty group directly before patterns is their pattern group, in every form** (the
  B7b-3 fixture "an empty group before a branch is that branch's pattern group"). Implemented as dynamic precedence,
  so wherever GLR keeps several complete readings the sum decides: `preproc_conditional_case` -2,
  `preproc_conditional_case_patterns` -1, a split branch's own group 0 (`prec.dynamic` on preproc_split_case_branch
  instead changed the `;` of `#if X 1: A; #if Y #endif 2: B; #endif` into an arm `empty_statement`; measured, not
  used). Result vs main, the **tree-shape changes** (0 production sites; CHANGELOG): family (1) is the header's pattern
  group; (2') three or more empty groups before a branch, the first an `#elif` / `#else` group, were one sibling group
  plus a split branch and are all the split branch's groups; family (2) is main's tree again. Every changed clean tree
  in the sweep is one of these and has fewer sibling groups. STATE_COUNT unchanged. Fixtures: 13 more field-labelled
  cases in `test/corpus/item_47_case_empty_group_test.txt` (plain / `#elif` / `#elif`+`#else` x `#if` / `#else` arm x
  with / without a preceding branch, the `#elif` arm, families 2 and 2'); probes
  `tools/alc_probe/cases/item47/ext-header-after-empty-elif-group.al`, `ext-else-header-after-empty-elif-else-group.al`,
  `elif-group-then-empty-groups-then-branch.al` (alc accepts every configuration).
- **Shapes 1, 2, 4, 5: FIXED (fix round), owner ruling: option (a).** `case_body` takes
  `seq(preproc_conditional_case, optional(empty_statement))`; spec 4.2.3 amended. The oracle marks that `;` CASE_SEMI
  (`case_terminators.mark_body_semis`, keyed by the original case_body's direct children so arm `;`s keep
  branch_select's marking and its provenance mutation test) and `attach` gives it to an immediately preceding
  unterminated branch: every accepted configuration of the four passes, every rejected one is a reference ERROR
  (`tools/config_oracle/tests/test_case_terminators.py`, incl. a mutation test). STATE_COUNT +2, no conflict. A
  decoration `1: A #if X #endif ;` keeps its tree (the sibling group's -2 loses to it; sweep: no decoration changed).
  The over-acceptance, item 44's decided limit: a `;` after a group where no configuration has an unterminated
  branch before it parses clean (`#if X #endif ; 1: Bar;`, the former deliberate negative, and `1: Bar; #if X #endif
  ;`); both are `known over-acceptance` cases in `test/corpus/b7b3_case_separator_negative_test.txt` with `negative:`
  rows (probes `b7b3/case/empty-group-then-semi-at-start.al`, `item47/overaccept-empty-group-semi-after-terminated.al`).
  The four shapes moved to `test/corpus/item_47_case_empty_group_test.txt`. The analysis as measured before the ruling:
  each needs a `;` directly after a group in `case_body`, where
  spec 4.2.3 allows none; its owner is the preceding surviving item AFTER selection, so it differs per configuration
  (shape 2: `Bar` at X=0, `Baz` at X=1). Options measured on this branch, none committed:
  (a) a sibling `empty_statement` after a `preproc_conditional_case` in `case_body`
  (`seq(preproc_conditional_case, empty_statement)`): STATE_COUNT +2, no conflict; all four parse, the tree is
  configuration-independent, but the oracle does not mark that bare `;` as `CASE_SEMI`, so every accepted configuration
  of the four is a discrepancy until `case_terminators` marks it (an oracle change), and the deliberate negative
  `#if X #endif ; 1: Bar;` (no branch owns the `;`, invalid in every configuration) parses clean, an item 44
  over-acceptance; (b) the `;` inside the group's last arm item, a one-reading tree (B12-like) that is wrong in the
  other configuration; (c) keep the visible ERROR (today). Spec 4.2.3 needs an amendment for (a).

## 48. A configuration-independent orphan `;` around empty groups (B7b-3, grammar)

**Established:** 2026-10-08, B7b-3 Task 10 review (C1) and fix round (`cca9985`, `07d1e9c`). Two split-tree shapes are
wrong in EVERY configuration, and the oracle must not normalise them:

1. A `;` before a group: `x := 1; #if A ; #endif ;`. The arm's lone `;` is an `empty_statement` inside the group; the
   outer `;` stays a bare `;` of the block, where every configuration reads an `empty_statement` for it.
2. An empty group before a `;`: `begin #if X #endif ; end`, `x := 1; #if A #endif ; ;`, `#if TPL2 #if X #endif ; #endif`.
   The empty group takes the statement slot and the `;` is a bare terminator; every configuration reads an
   `empty_statement`.

The oracle reports these as discrepancies (visible SILENT cells). An earlier, broader `orphan-terminator` rewrite
normalised them into agreement in every configuration and was narrowed (review C1): it now fires only on a bare `;`
whose original preceding sibling is a `preproc_conditional_statement` with an arm ending in a statement without its own
`;` (`engine.orphan_candidates`). That test is narrower than its rule ("a group leaves a statement without its own `;`
in some configuration"): `#if A x := 1 #if B #endif #endif ;` and `#if A x := 1 #endif #if B #endif ;` satisfy the rule
but not the test and give a discrepancy at A=0. Two more natural shapes miss it the same way (final review M2):
`x := 1 #if A ; #endif ;` and `if C then Bar #if X ; #endif ;`. The group follows an UNTERMINATED statement and its arm's
last item is the lone `;`, so `_ends_unterminated` (which reads each arm's last item) says no; at A=1 / X=1 the flat
text `x := 1; ;` is valid and the outer `;` an empty statement, and the oracle reports a false discrepancy. All four
fail loud, never mask; 0 production sites (the engine.py docstring lists them). The rewrite was deliberately not
widened.

Cells: 18, `deferred`, owner B7, in `tools/b7_audit/b7b3-manifest.tsv`: `occ:empty_statement:@{preproc_conditional_statement,
preproc_split_code_block_end, preproc_split_else_begin_over_endif, statement_block}#empty*` (12) and
`occ:empty_statement:@preproc_split_block_{close_after_endif,end_in_else}#empty*` (6, previously deferred B12). Matrix
group `statement-terminator / empty`, SILENT 18, witness in `tools/b7_audit/tests/test_silent.py`
(`test_configuration_independent_orphan_is_not_normalised` in `tools/config_oracle/tests/test_lowering_select.py` pins
the review's inputs).

**Next step:** a decoration-aware `_statement` terminator in the grammar (an empty group before a `;` is a decoration,
not a statement), as B7b-3 did for case branches. It touches `_statement`, so every statement; measure conflicts and
states first.

**Owner:** B7.

## 49. B7b-3 manifest cells deferred by host limitation (C1, B12, B7a) — oracle-lowering debt (C1); its grammar parts are items 48, 50, 64

**Established:** 2026-10-08, B7b-3 Task 2 (`7a42b3a`, variant-test ruling): a cell whose oracle refusal is the same with
the B7b-3 mechanism taken out (a parenless call replaced by `Bar()`, or the preceding statement by an assignment) is a
limitation of its host, not of B7b-3, and is `deferred` to the host's owner. Measured from
`tools/b7_audit/b7b3-manifest.tsv` at the end of B7b-3, after the final fix wave added families `case-branch` and
`split-call` to its scope (2,699 entries, 1,251 admitted, 1,448 deferred, `manifest --check` 0 problems):

| owner | cells | verdicts | what |
|---|---|---|---|
| C1 | 964 | CONSISTENT 937, MIXED 15, SILENT 12 | hosts the oracle cannot lower (`lowering:unsupported-type`, `lowering:empty-node`): `preproc_guarded_statement`, `preproc_split_if_statement`, `preproc_split_if_else_statement`, `preproc_split_open_statement`, `preproc_split_if_begin_asymmetric`, `preproc_split_if_begin_else`, `preproc_split_if_then_begin`, `preproc_split_if_then_begin_else_shared`, `preproc_split_code_block_over_endif`, `preproc_fragmented_else_tail`, `preproc_conditional_controladdin`; and 409 `split-call` cells, `preproc_split_call_statement` (spec 3.3), 399 of them repaired by B7b-3 and closed by assertion rows (final fix wave) |
| B12 | 72 | CONSISTENT 72 | `preproc_split_block_{close_after_endif,end_in_else}`: pass at TPL2=0, `lowering:one-reading` at TPL2=1 |
| B7 | 66 | SILENT 18, GAP 48 | items 48 and 50 (50: 18 `statement-terminator` cells and 30 `case-branch` cells of the same end-branch shape) |
| B7b+ | 340 | GAP 297, MIXED 43 | pre-existing parse gaps in `case-branch` (90) and `split-call` (250) shapes B7b-3 does not touch (B7a matrix route owner) |
| B7a | 6 | UNCHECKED 6 | `statement_block#trail`: representative vector mismatch (item 42) |

Most C1 cells are CONSISTENT through assertion rows; their configured validation waits for C1. The 60 SILENT cells
Task 2 deferred are now: 42 `occ:call_statement:0.1@preproc_split_block_*` cells repaired by the call change and
re-recorded `admitted` (`326a6d4`, pass at TPL2=0, one-reading at TPL2=1); 6 split-block `#empty` cells moved to item 48
(`07d1e9c`); 12 still SILENT, `occ:empty_statement:@{preproc_guarded_statement, preproc_split_if_else_statement,
preproc_split_if_statement, preproc_split_open_statement}#adjacent-compl*` (C1; matrix group `statement-terminator /
adjacent-compl` SILENT 12, its witness refused with the named `lowering:unsupported-type`).

Related, outside the two B7b-3 families: the six split-if-begin groups inside case branches parse since B7b-3 Task 6
and are SILENT (matrix family `split-if-begin` SILENT 111 cells): `preproc_split_if_begin_asymmetric` is not lowered by the oracle
(C1), and in one configuration its `end` is the case's (a one-reading boundary, B12). Pinned as representation fixtures
in `test/corpus/b7b3_case_separator_split_if_begin_test.txt`, witnesses in `test_silent.py`.

**Case-branch GAP: worse error locality since the empty-tail-arm fix (2026-10-25, recorded).** Found in the review of
small-correctness fixes Task 1b (F5; `_tail_group` lets an arm be empty when another is not). Three of the B7b+
`case-branch` GAP witnesses in `test/corpus/b7_gap_case_branch_test.txt` still ERROR, but their ERROR grew:
- case-branch / elif, representative `occ:case_branch:0.1@case_body#elif`;
- case-branch / nested, representative `occ:case_branch:0.1@case_body#nested`;
- case-branch / sep-only, representative `occ:case_branch:0.1@case_body#sep-only` (39 cells each).

On main the ERROR covered the `case` statement inside the `code_block` (43-64 bytes) plus a 3-byte one at the
procedure's end. Now one ERROR of 307-328 bytes starts at the procedure's return type and swallows its `var` section
and `begin` (py-tree-sitter 0.25; case-branch / adjacent-compl already had that shape on main). The inputs are
alc-accepted gap input, and the verdicts are GAP before and after: no verdict moved (full B7a run and verdict dump,
small-correctness fixes Task 4). Same principle as the D1 recovery decision (item 64). The fix is the gap itself:
when these case-branch shapes parse, the recovery tree goes away.

**Next step:** C1 (lowering for the split hosts) and B12 (one-reading boundaries); re-run `manifest --check` after
either and re-record the cells that pass.

**Owner:** C1, B12, B7a as listed.

## 50. A `;` group beside a split case's end branch has no slot (B7b-3) — RESOLVED 2026-11-09 (batch 3)

**Follow-up from review.** `tools/b7_audit/b7b3-manifest.tsv`: the 63 rows re-recorded with `--rerecord` now record
verdict CONSISTENT with every oracle outcome `pass`, but their status still reads `deferred` and their reason still
says the sibling `;` group ERRORs. Update those rows' status and reason. **Done 2026-11-09 (batch 4):** the 48 B7 rows
(18 statement-terminator, 30 case-branch) are `admitted` with an empty reason (`manifest --admit --owner B7 --new-owner
B7`, which admitted exactly those 48 and kept the 18 SILENT item-48 rows); the 15 split-call rows stay `deferred`, now
owner C1 with the C1 split-call reason every other assertion-closed split-call row carries (the family is deferred by
design, spec 3.3). Also: a directive-only decoration (before the
branch's own `;`) and the new sibling group (after it) are both unfielded `preproc_conditional_case` children of
`preproc_split_case_end_branch`; only their position relative to the `;` tells them apart.

**Established:** 2026-10-08, B7b-3 Task 6 fix round 1 / Task 7 (`ede9509`). `preproc_split_case_end_branch` became the
fourth decoration host (spec 4.2.2 amendment 6): an empty group before its own `;` is a decoration. A group that holds a
`;` beside the end branch, before the case's `end`, has no host slot and ERRORs; alc accepts the configurations. Cells:
18, `deferred`, owner B7 (`occ:call_statement:0.1@preproc_split_case_end_branch#*` 15, `occ:empty_statement:@preproc_split_case_end_branch#*`
3); matrix family `statement-terminator` GAP 18 (adjacent-compl 6, elif 3, nested 3, sep-only 3, trail 3).

The same shape appears under the `case-branch` family's own keys:
`occ:preproc_split_case_end_branch:{1.0,3}@preproc_split_case_statement_end#{adjacent-compl,elif,nested,sep-only,trail}*`
(30 cells, GAP, deferred B7 in the B7b-3 manifest since the final fix wave scoped that family; witness
`b7_gap_case_branch_test.txt`, case-branch / trail).

**Witnesses (final fix wave, review M4):** one `:error` case per placement (adjacent-compl, elif, nested, sep-only,
trail), each the group's representative `occ:call_statement:0.1@preproc_split_case_end_branch#<placement>` cell, in
`test/corpus/b7_gap_case_branch_test.txt` (title `B7a GAP: statement-terminator / <placement> ...`, a deliberate negative
already listed in `tools/deliberate-negatives.txt`, classified `debt(B7)` in `tools/config_oracle/fixture-classes.tsv`);
the matrix-witness probes `tools/alc_probe/cases/b7-audit/statement-terminator__<placement>__gap.al` now carry that cell,
its recorded alc split verdicts and a `// Fixture` line naming the case.

**Next step:** a slot for a `;` group in `preproc_split_case_end_branch` (or in `preproc_split_case_statement_end`), alc
first.

**Owner:** B7.

**FIXED 2026-11-09 (batch 3, branch `batch3/item50`).** alc accepts every configuration of the five statement-terminator
witnesses and the case-branch / trail one (re-run, alc 18.0.41), and of three wider shapes: a group holding a `;` and a
further branch, a directive-only group before the case's `end`, and a decoration before the branch's own `;` followed by
a group of branches (`tools/alc_probe/cases/item50/`, where the six former `b7-audit/*__gap.al` witnesses moved).
`preproc_split_case_end_branch` gains `repeat(preproc_conditional_case)` after the optional decorations-and-`;`, before
the case's `end`: the `case_body` slot the split tears away, so the tree is the same unfielded sibling group as in a
`case_body`. Three declared conflicts (`[preproc_conditional_case, _case_empty_group]` and the two wider sets: an empty
group after the body is a decoration or a sibling until the token after `#endif`). The oracle's
`split_case_statement_end` assembler appends those groups to the assembled `case_body` after the final branch, so
`case_terminators.attach` gives a selected `;` to that branch as in any case run; every configuration of the nine
fixtures (`test/corpus/item_50_split_case_end_group_test.txt`) passes. The six `:error` witnesses left
`b7_gap_case_branch_test.txt` (they parse now) with their `fixture-classes.tsv` rows. The case's own `;` after `end`
moved from member 3 to 4 (`key-aliases.tsv`). B7a: 78 GAP cells at `preproc_split_case_end_branch` /
`preproc_split_case_statement_end` are now CONSISTENT: the 48 of this item, plus the same `;`-group shapes after a
`preproc_split_if_then_begin_else_shared` body (15, split-if-begin) and a `preproc_split_call_statement` body (15,
split-call; oracle refusal `unsupported-type` there, closed by the cell assertion); 75 cell assertion rows pin the
group in the end branch (each fails on the main-built parser). The 15 `preproc_split_if_then_begin:0.5.0.0` end-branch
cells stay GAP (item 64's shape). No production tree changed (tree harness, four corpora). STATE_COUNT +67. Known
looseness: the traversal policy keys hosts by slot, so
`preproc_split_case_end_branch:<children>` still reads `decoration` for a sibling group there too (policy reason notes it).

## 51. Three `in`/`is`/`as` continuation shapes alc accepts still ERROR (B7b-2 Phase A scope) — RESOLVED 2026-11-09

**Established:** 2026-10-20, B7b-2 Task 4 (spec execution amendments, Task 4 item 6) and its fix round 1. B7b-2 Phase
A makes `in`/`is`/`as` typed arms of `_expression_continuation` (the right side is a list or a type, not an
`_expression`) and adds typed operand prefixes whose arms are exactly `list in` / `Type is|as`. The untyped
`_continuation_operator` set, used by the B3 operator-only form and the generic prefix arm, has no keyword operator.
Three shapes alc accepts in every configuration therefore ERROR:
- operator-only `in`: `B := Ok #if X in #else in #endif [true];` (`tools/alc_probe/cases/b7b-2/keyword_ops/in-operator-only.al`);
- a generic prefix arm ending in a keyword operator: `B := Ok and #if X I in #else J in #endif [1];`
  (`in-ends-generic-prefix.al`);
- a typed prefix arm with a continuation before its keyword: `B := Ok in #if X [true] and Ok in #endif [false];`
  (`in-prefix-with-continuation.al`).

No B7a cell covers them (the A-owned `prefix/membership` cells are all the `[list] in` shape). Witnesses: the three
`:error` cases of `test/corpus/b7b2_scope_gap_test.txt` (a deliberate negative).

**Update 2026-10-21 (B7b-2 Task 10):** shapes 1 and 2 now parse (the B3 form's `_typed_operator_arms`, and
`_dangling_operand`'s `repeat(_dangling_tail_item)`); they are positive cases in `test/corpus/b7b2_operand_group_test.txt`.
Shape 3 is still the one `:error` case of `b7b2_scope_gap_test.txt`: the `in` shift's static precedence (5) beats the
`and` reduce (4) before any dynamic precedence applies; a change was measured and reverted (spec execution amendments,
Task 10, "Item 51"). Owner now: a B7b-2 follow-up.

**Next step:** shape 3 only: let a typed prefix arm's continuation reduce before its dangling `in` (the arm's last
binary binds looser than the keyword operator), without the measured-and-reverted precedence change of Task 10. The
operand prefixes of spec 6.3 landed in Phase C.

**Room after D1 (shape 3):** 28,770 − 26,968 = 1,802 STATE / 10,723 − 9,389 = 1,334 LARGE under the ceilings. Measure
this item's real cost against `437215c` (D1 spec §10). Correctness wins over the ceilings (USER DECISION 2026-10-22).

**Resolution 2026-11-09 (batch 4, branch `batch4/item51`): shape 3 parses, with no precedence change.** The typed
prefix arms `_in_dangling_operand` (`[list] in`) and `_type_dangling_operand` (`Type is|as`) take
`repeat($._dangling_tail_item)` between their operand and their dangling keyword, as the generic `_dangling_operand`
already did for shape 2. A `_dangling_tail_item`'s operand is `prec(10)`, so in `[true] and Ok in` the item `and Ok`
reduces before the `in` shift (10 against 5); the conflict Task 10 hit (the `in` shift at 5 against an `and` reduce
at 4) never arises, because the arm's `and Ok` is no `logical_expression` waiting to reduce. Tree: the prefix holds
`operand: (list_literal) operator: "and" operand: (identifier) operator: (in_keyword)`, the generic prefix's layout.
`node-types.json` unchanged; no conflict; STATE_COUNT −2, LARGE +2, parser.c +40,909 B. The ladder fixtures and the
production trees of all four corpora are unchanged. alc accepts every configuration of the original probe and of two
new ones, `keyword_ops/in-prefix-with-continuation-arms.al` (continuations in every arm, an `in` item among them) and
`keyword_ops/is-prefix-with-continuation.al` (the `is` variant, which ERRORed too). Positive cases:
`test/corpus/b7b2_operand_group_test.txt` ("a typed in prefix arm with a continuation before its keyword", "typed in
prefix arms with continuations in every arm", "a typed is prefix arm with a continuation before its keyword"); the
`:error` witness left `b7b2_scope_gap_test.txt`. B7a: 14 equiv registry rows for the new routes (no new cells).

**Owner:** none open.

## 52. N consecutive `#if` groups at a root after which a host group can start parse in quadratic time (assignment, argument, repeat-until, range left, list element, split-call argument, ternary condition, Phase C `mixed`; B7b-2, known limit) — DECIDED known limit (owner; longest real run is 3)

**Established:** 2026-10-20, B7b-2 Task 4 review (Important 1) and fix round 1, measured on f6182928 with
`tools.perf.strict_lists_scaling.measure` (fastest of 5 timed batches; N = 10 ... 1,280, each group `#if X + i #endif`):

| series | N=160 | N=320 | N=640 | N=1,280 | fitted / last ratio per doubling |
|---|---|---|---|---|---|
| root `r := 1 <N groups>;` | 2.23 ms | 7.44 ms | 27.5 ms | 105 ms | 2.98 / 3.82 |
| argument `Foo(1 <N groups>, 2)` | 2.38 ms | 7.87 ms | 28.1 ms | 108 ms | 2.90 / 3.85 |
| root, `+ 1` between groups | 4.01 ms | 14.5 ms | 54.8 ms | 215 ms | 3.21 / 3.93 |

Spec 8.5's limit is 2.5 per doubling. The reviewer measured the same (~3.4-4x root, ~3.2-3.5x argument). Linear
controls (ratio ~2.0): the same N groups as siblings inside one arm (2.70 ms at 1,280), N nested groups (2.61 ms), a
root tail followed by N plain continuations (0.98 ms), and the same N consecutive groups at the `exit` (2.11 ms) and
`if` condition (2.16 ms) roots.

**Cause (measured, not traced):** the consecutive step is right-recursive (spec 5.1 amendment: a consecutive group is
the last child of the group before it), so at group k the k-1 earlier tails are still open on the stack; at every
`#endif • #if` the declared fork `[preproc_conditional_expression_tail]` keeps a second version in which all open tails
end and the host's own group starts (a statement group after an assignment, an argument group in an argument list).
That version reduces the whole open chain, O(k) per group, O(N²) in total. The `exit` and `if` roots are linear
because no host group can start there. Any tree with the approved nested shape keeps the open chain, so the cost is
inherent to the shape plus that fork. Two linear alternatives were prototyped in fix round 1 and not taken: the
consecutive groups as siblings inside the first tail (-14 states, changes 2 fixtures: N >= 3 groups and a trail after
a consecutive group), and siblings at the host (`repeat1(tail)`, -51 states, 4 more declared conflicts, changes 16
fixtures).

**Evidence that it does not matter in practice:** the longest back-to-back `#if` run in all four corpora (BC.History,
DC, BC28.1, BCApps-29.0) is 3, and 1-2 in expression contexts; the four corpora hold no tails at all today.

**Decision (user, 2026-10-20):** not fixed; a measured known limit. Plan Task 6 adds the `root_tails` and
`argument_tails` scaling series and classifies these shapes as an explicit exception, not a failure.

**Phase B roots that joined the exception (B7b-2 Task 9, 2026-10-21):** `root_slots/repeat_until`,
`root_slots/range_left`, `root_slots/list_element`, `root_slots/split_call_argument` and
`ternary_condition_consecutive` (one ternary condition with N consecutive groups, a Phase A root). Measured with
`tools/perf/strict_lists_scaling.py` on the Phase B library (39d377a5), fitted / last ratio per doubling: 3.21 / 3.68,
3.37 / 4.04, 3.35 / 4.03, 3.05 / 4.01, 3.22 / 3.98 (each timed out at 5,120 or 10,240). Evidence for the same cause:
a reduction census at N = 40 (py-tree-sitter logger, counting `reduce sym:`) shows `preproc_conditional_expression_tail`
reduced 820 = 40·41/2 times, the open chain reduced again at every group, plus one host-level reduction per group,
the version in which the tails end and a host group starts: `repeat_statement` 41 / `statement_block` 42 (a
statement group after `until C`), `preproc_conditional_arguments` 40 (an argument group, as `argument_tails`),
`_region_root_list_element` 40 / 39 (`list_literal`'s `preproc_conditional_list_elements` after an element; for
range left `1 <tails>` is also a whole element until `..`), `assignment_statement` 41 (a statement group after
`x := C <tails>` before `?`). The reference `root_tails` shows 820 and `assignment_statement` 41. The nine other
Phase B roots (case expression, split case end, ternary then, parenthesized, for start, subscript 2nd index, with
record, foreach iterable, split-if head) are linear (fitted 1.87-1.97) and pass; `case_expression`'s census has one
tail reduction per group and a single version.

**Phase C series that joined the exception (B7b-2 Task 12, 2026-10-21):** `mixed`, `r := 1` followed by N parts
`+ #if X i * #endif #if X i #else i #endif #if X - i #endif` (a prefix, an operand group and a tail each). The tail
of part k is not closed by the `+` after it: the rest of the expression continues inside it after its `#endif`
(spec 5.1), so the N tails form the same open right-nested chain as N consecutive groups. Census (CLI
`parse --debug=normal`, counting `reduce sym:`): `preproc_conditional_expression_tail` 820 at N = 40 and 3,240 at
N = 80 (N·(N+1)/2), `assignment_statement` 41 / 81, while the prefixes and operand groups reduce once each (40 / 80)
and at most 4 versions are alive; the reference `root_tails` at N = 40 shows 820 and 41. Timed out at 5,120 (fitted /
last 2.88 / 3.47, a loaded machine). The `operand_groups` (N groups joined by `+`, no tails) and
`nested_operand_groups` series are linear and pass.

**The exception set, checked against the code (B7b-2 Task 13, 2026-10-21).** `SCALING_EXCEPTIONS` in
`tools/perf/strict_lists_scaling.py` names 8 length series for this item (`argument_tails`, `root_tails`,
`root_slots/repeat_until`, `root_slots/range_left`, `root_slots/list_element`, `root_slots/split_call_argument`,
`ternary_condition_consecutive`, `mixed`), the 8 roots of this item's title, and 1 for item 53 (`ternary_parts`).

**The gate is noisy under host load.** Each non-excepted series is judged by its fitted ratio and its LAST doubling
step. On the shared Linux host (load 4-65) Task 12's run exited 1 in 5 of 5 runs and its review's re-runs gave exit 1,
1, 0: each failure was a last step just over 2.5 on a series that passed in the other runs, with a fitted ratio of
1.90-2.19 (fieldgroup-fields depth, addlast-fields depth, case-decoration, with_record, move-spanning,
case_expression, ternary_then, nested_operand_groups). Ruling (B7b-2 controller): a series is noise only if it passes
on a re-run AND its fitted ratio is under the limit; the gate's code is unchanged. Re-run on an idle host before
reading an exit 1 as a regression.

**Owner:** none open; revisit if real code shows long consecutive runs.

## 53. A tail on a nested ternary's condition parses a ternary chain in quadratic time (B7b-2, known limit) — DECIDED known limit

**Established:** 2026-10-21, B7b-2 Task 9 (scaling series `ternary_parts`), measured on 39d377a5.

`ternary_parts` is an else-chained ternary of N parts, a tail on every condition and then value
(`x := C1 #if X and D1 #endif ? 1 #if X + 1 #endif : C2 ... : 0;`): fitted / last ratio per doubling 3.18 / 4.03,
838 ms at N = 2,560, timeout (10 s) at 5,120. Spec 8.5's limit is 2.5. Controls on the same library, ms at
N = 160 / 320 / 640 / 1,280:

| input | 160 | 320 | 640 | 1,280 |
|---|---|---|---|---|
| plain chain `C ? 1 : ...` | 0.2 | 0.4 | 0.8 | 1.7 |
| then-value tails only | 0.5 | 1.0 | 2.1 | 4.4 |
| condition tails only | 4.0 | 14.1 | 54.5 | 207.6 |
| condition tails, condition parenthesized `(C #if X and D #endif) ? 1 :` | 0.6 | 1.2 | 2.6 | 5.2 |
| N separate statements, each with a condition tail | 1.0 | 2.0 | 4.0 | 8.1 |

The quadratic term needs a tail on a NESTED ternary's condition; each part has one group, so this is not item 52's
consecutive-group shape. A reduction census at N = 40 shows `_ternary_else` and `ternary_expression` reduced 820 =
40·41/2 times each and no host group reduced.

**Suspected cause (not traced):** at `: Ck #if X and D #endif` the tail can belong to the outer ternary's else root
(`_ternary_else`) or to the inner ternary's condition (`_ternary_condition`); the else-root version reduces the whole
open, right-recursive ternary chain, O(k) per part.

**Origin:** Phase A (Task 4's `_ternary_condition` / `_ternary_else` roots): the Phase A library gives 4.4 / 15.6 /
59.4 / 234.2 ms for the condition-tails control; on main these inputs ERROR.

**Evidence that it does not matter in practice:** the four corpora (BC.History, DC, BC28.1, BCApps-29.0) hold no
real chained ternary: every `? .. : .. ?` match of `tools/corpus-grep.sh -P '\?[^;?]*:[^;?]*\?'` (44 lines, 26
files) is inside a Label string or a `///` comment.

**Decision (coordinator ruling, 2026-10-21, on the user's decision for item 52's class):** not fixed; a measured
known limit. `ternary_parts` is in `SCALING_EXCEPTIONS` (waives the limits and the timeout, never a parse error).

**Owner:** none open; revisit if real code shows chained ternaries with conditional condition tails.

## 54. B7b-2 costs about 4% parse time on DC (speed pass, roadmap D1/D2)

**Established:** 2026-10-21, B7b-2 Task 12, `python -m tools.perf ab` (24 rounds, ABBA, pinned, same session),
A = main at the B7b-3 merge, B = the final B7b-2 library. Median `ratio_a_over_b` (time A / time B):

| corpus | runs | gate (>= 0.97) |
|---|---|---|
| bc-history | 0.997, 0.981 (`tools/perf/ab_accept.py` exit 0 on both) | pass |
| dc | 0.964, 0.957, 0.963 | below |

The cost accumulated over the phases (Phase A 0.979 against main on DC; Phase C 0.98-0.99 against Phase B; Phase B
library against final on DC 0.990). Grammar size: STATE_COUNT 23,737 -> 28,742, LARGE_STATE_COUNT 7,482 -> 10,562,
parser.c 51.5 -> 65.5 MiB, declared conflicts 230 -> 272. Production trees are unchanged (`tools.perf delta` 0
files in BC.History, DC and BC28.1), so the cost is in parse-table size and GLR forks, not in different trees.
Recorded in `docs/performance-baselines.md` (B7b-2 section).

**Decision (user, 2026-10-21):** "Accept, record it": DC is report-only (spec 8.5 lists it as "also").

**Next step:** a speed pass under roadmap D1 (state reduction, `docs/state-reduction-method.md`) and D2
(performance). Candidates measured during B7b-2: the hidden-root factoring (Task 7 departure 1, -2,348 STATE against
inlining) shows where shared hidden units pay; the `[preproc_conditional_expression_tail]` fork of item 52 is kept
alive at every `#endif • #if`. Measure with `tools.perf ab` against main, never against a baseline file.

**Owner:** roadmap D1/D2.

## 55. The oracle does not check grouping inside an expression region (B7b-2 contract) — DECIDED (contract by design, guarded by the ladder fixtures)

**Established:** 2026-10-21, B7b-2 Task 11 review (minor M1), by design of spec 3.2. Inside a region that contains
a group, the nesting of binary and unary nodes is not a grouping claim (`docs/expression-regions.md`), so the region
assembler (`tools/config_oracle/lowering/regions.py`) flattens the region, splices the active arm and regroups by the
ladder before it compares. A hand-built WRONG tree with the same atoms and operators therefore passes: the review's
witness W2, `(a+g)*b` where the flat reading is `a+(g*b)`, passes every configuration. The oracle still catches a
missing or extra atom, a torn arm and a non-alternating list (Task 11 fix rounds 1-2).

**What guards grouping instead:** the ladder fixtures `test/corpus/b7b2_ladder_matrix_test.txt` (21 cases, 66
statements: every level against itself and its neighbours, the group first, middle and last) and
`test/corpus/b7b2_ladder_positions_test.txt` (10 cases, 104 items: every expression position), whose expected trees
come from an operator-precedence generator, not from parser output; and the B7a structural assertions
(`tools/b7_audit/assertions.tsv`).

**Next step:** only if a consumer starts relying on the nesting inside a region: the contract would have to change
first (spec 3.3: a flat region node changes the 3 production prefix trees).

**Owner:** none open (contract).

## 56. Case-pattern slot continuations (B7b-2 RC6)

**Established:** 2026-10-20, B7b-2 spec 1.1 and section 9. A group continuing a case pattern itself
(`case i of 1 #if X + 1 #endif : ...`) reads `+1` as a second, comma-less pattern of a
`preproc_conditional_case_patterns` arm: about 2,230 cells (2,124 GAP, 106 SILENT), 958 of them in B7b-2's families
(`excluded`, owner `B7b-1h`, in `tools/b7_audit/b7b2-manifest.tsv`; the rest are the `case-patterns` family's own
cells). The case hosts reached through shared rules (spec 6.5) are in scope and fixed; only the pattern slot is not.

**Prerequisite:** separator tracking for case-pattern groups (the comma-less arm reading must lose or go), and C1
lowering of the split case hosts.

**Owner:** B7b-1h, then a B7b-2 follow-up.

## 57. The three crossing forms of B7b-2 spec 3.4 still ERROR

**Established:** 2026-10-20, B7b-2 spec 3.4; witnesses written in Task 10. A group that crosses a boundary of the
transparent-region contract cannot be represented by it, so the grammar refuses it:
- **receiver crossing**: `#if X a + b #else c #endif .Trim()` (X: `a + b.Trim()`), alc
  `tools/alc_probe/cases/b7b-2/crossing/receiver.al`;
- **ternary crossing**: a `?`/`:` inside a tail, prefix or operand-group arm, alc `ternary-leading.al`,
  `ternary-operand.al`, `ternary-tail.al`;
- **list spanning**: one group that continues an expression and supplies further items, `Foo(1 #if X + 2, 3 #endif)`,
  alc `list-spanning-call.al`, `list-spanning-literal.al`. In an argument list it is NOT an ERROR: the existing
  argument group reads it as a comma-less `+2` argument, a pre-existing wrong tree that the oracle refuses
  (list-separator) and the fixture pins as KNOWN WRONG.

alc accepts every configuration of each. Witnesses: `test/corpus/b7b2_crossing_gap_test.txt` (5 `:error` cases plus
the pinned wrong argument-list tree; a deliberate negative), three `route:b7b2-crossing-*` rows `excluded`, owner
`B7b-2-followup`, in `tools/b7_audit/b7b2-manifest.tsv`. Production sites: 0.

**Update 2026-10-21 (B7b-2 final review, Minor 4):** two more members, both alc-accepted in every configuration.
- **List spanning across an `#else`**: `Foo(1 #if X + 2 #else , 3 #endif)` (X=1 `Foo(1 + 2)`, X=0 `Foo(1, 3)`) parses
  CLEAN and WRONG: `(preproc_conditional_arguments (preproc_if ...) (unary_expression operand: (integer))
  (preproc_else) (integer) (preproc_endif ...))`, a comma-less `+2` argument. Pre-existing, identical on main. The
  oracle reports X=1 as a discrepancy, so it cannot be a corpus case; it is pinned as a SILENT input
  (`SILENT_INPUTS` in `tools/b7_audit/tests/test_silent.py`, `oracle:X=1:discrepancy`). alc:
  `tools/alc_probe/cases/b7b-2/crossing/list-spanning-else-call.al`.
- **A tail before a postfix** (a receiver crossing): `T2 := T1 #if X + T2 #endif .ToUpper();` (X=1
  `T1 + T2.ToUpper()`) ERRORs at the `.`. Witness: the `:error` case "receiver crossing, a tail before a postfix" of
  `b7b2_crossing_gap_test.txt`. alc: `tools/alc_probe/cases/b7b-2/crossing/tail-then-postfix.al`.

**Next step:** a representation that can say "a group crosses this boundary" (spec 9); the contract of
`docs/expression-regions.md` cannot.

**Update 2026-11-15 (issue #44 F1):** a call whose `)` and `;` sit in every arm is now represented as a list group,
`preproc_split_paren_close`; the forms of that family that cross further (two `)` in an arm, more of the expression
or statement after the `)`, an operator tail before it) are item 110.

**Owner:** a B7b-2 follow-up.

## 58. `in`'s right accepts an operand group with a non-list arm (over-acceptance, B7b-2)

**Established:** 2026-10-21, B7b-2 Task 10 (user decision on cost) and Task 13 (alc). `is`/`as` take a typed right
(`_type_right`: the group's arms are `type_specification`), but `in_expression.right` is
`choice(list_literal, preproc_conditional_operand)`, the GENERAL operand group, because the aliased list-literal group
measured 28,951 STATE against the 28,770 ceiling. So `b := i in #if X [1, 2] #else 3 #endif;` parses clean with
`operand: (integer)` in the else arm; alc rejects X=0 (AL0104) and accepts X=1
(`tools/alc_probe/cases/b7b-2/typed_rights/in-non-list-arm.al`, `--check` 0 mismatch). Valid input has list arms only,
so no valid tree is wrong. Pinned (final review fix round) by the field-labelled corpus case "OVERACCEPT in's right
takes a non-list arm (item 58)" in `test/corpus/b7b2_operand_group_test.txt`, tree from the CLI, its X=0
configuration classified `invalid-config` in `tools/config_oracle/fixture-classes.tsv` with the probe as evidence.
The fix makes that case ERROR.

**Next step:** the aliased typed variant (`_in_right` with `list_literal` arms, like `_type_right`) once a state
reduction (item 54) leaves room for it (Task 10 measured that variant at 28,951 STATE; the branch is at 28,742).

**Room after D1:** 28,770 − 26,968 = 1,802 STATE / 10,723 − 9,389 = 1,334 LARGE under the ceilings. Measure this
item's real cost against `437215c` (D1 spec §10). Task 10 measured the variant at +209 STATE on the pre-D1 grammar.
Correctness wins over the ceilings (USER DECISION 2026-10-22).

**Owner:** a B7b-2 follow-up. D1 has made the room.

## 59. The traversal helper does not expose expression regions

**Established:** 2026-10-20, B7b-2 spec 3.3 and section 9. `docs/traversal.md`'s helper walks the CST; a consumer
that wants an expression's meaning per configuration must apply the region contract of `docs/expression-regions.md`
itself (find the region, splice the active arm, regroup by the ladder). The oracle's region assembler
(`tools/config_oracle/lowering/regions.py`) is the reference implementation, not a public API.

**Next step:** a region API (region root, its atoms and operators, the arm per configuration) in the traversal helper.

**Owner:** roadmap F (traversal).

## 60. 231 property-value cells parse since B7b-2 but sit in no manifest; 177 have no tree assertion (B12) — audit debt, tracked with item 42

**Established:** 2026-10-21, B7b-2 Task 12 (and its review, minor 1). Phase C's operand groups and leading prefixes
also reach the property route, so 231 B7a cells of B12's families went from ERROR to clean: `property-value` 216,
`column-header` 9, `field-header` 3, `layout-header` 3. Their families are outside all three manifest scopes
(`b7b1-`, `b7b2-`, `b7b3-manifest.tsv`), so no manifest row freezes their verdict or oracle outcome. 54 of them are
covered by the widened `continuation/property-value/first/*` assertion rows (they were SILENT on the old pattern,
CONSISTENT on the widened one); the other 177 are UNCHECKED in the matrix (B12 has no assertion rows).

**How to give them frozen expectations** (follow-up for the B12 owner):
1. a scoped manifest `tools/b7_audit/b12-manifest.tsv` with a `# families: property-value,column-header,field-header,layout-header`
   header, one row per cell at its current verdict and oracle outcome (`deferred`, owner `B12`), recorded with
   `python -m tools.b7_audit manifest --rerecord --manifest tools/b7_audit/b12-manifest.tsv --cells ...` and checked
   with `--check` (add it to validate Step 5g beside the other three);
2. assertion rows for the 177: class rows (`continuation/<family>/<placement>`) or cell rows in
   `tools/b7_audit/assertions.tsv`, written from the contract (the group or prefix beside the property value it
   continues), proven to fail on main's tree by pattern, then `assert --refresh` (0 flips) and a matrix `report`.

**Owner:** B12 (item 36).

## 61. A group whose arm is only a unary operator ERRORs; alc accepts it (pre-existing, B7b-2 scope) — RESOLVED 2026-10-25

**Resolved 2026-10-25 (fix/small-correctness-61-62, Task 2).** A `preproc_operand_prefix` arm is now `_prefix_arm`:
a `_dangling_operand`, or `field('operator', '+' | '-' | not)` alone. Spliced and regrouped by the ladder
(`docs/expression-regions.md`), it is a unary over the operand after `#endif`. The grammar has one conflicts entry
`[option_member, _prefix_arm]`, because in a property value `#if X not • #endif` could also start an option member
named `not`. The change costs STATE +6 and LARGE +5.

`node-types.json`:
- `preproc_operand_prefix.operator` gains `not`.
- `preproc_operand_prefix.operand` is no longer required, because a unary-only arm has none.
- `tools/check-field-types.py` pins both.

A fourth input changed with the fix: `Visible = #if X not #endif Ok;`. It used to parse CLEAN as a comma-less option
list of `not` and `Ok`, which was a wrong tree. It is now the prefix over `Ok`. alc accepts both configurations.

Pinned by:
- `test/corpus/b7b2_unary_op_only_test.txt` (4 cases, field-labelled);
- `test_unary_only_prefix_arm` in `tools/config_oracle/tests/test_regions.py`;
- the probe, which now has an action `Visible` as symbol `W` (16 assignments, `--check` 0 mismatch).

The production delta is 0 on all four corpora.

**Still open:** the B7a placement `unary-op-only` (the next step below), so that the matrix covers the shape. Related,
not fixed: item 65 (a comma-less option-list over-acceptance). The text below is the original record.

**Why the placement was not added with the fix (2026-10-25, Task 4).** It is not "a placement plus a manifest
re-record". The placement would be two `CONT_SHAPES` rows in `tools/b7_audit/placements.py` (`E op #if X - #endif F`
for the arithmetic families, `... not ...` for the Boolean ones). Its siblings `unary-minus` and `unary-not` have
334 and 273 cells, so it adds about 600 new cells. That means about 1,200 new alc compiles, about 600 new rows to
classify in `tools/b7_audit/b7b2-manifest.tsv` (frozen in its Phase 0, and every cell of its families needs a row),
assertion rows for the cells the oracle cannot judge, and new matrix rows. The close-out's gate is "no verdict
moves except the fixed cells", and it would have to be measured against a matrix that also gained 600 cells. The
fix itself is pinned by the fixture, the oracle test and the probe above. **Next step:** add the placement in its own
change. Run its alc pass and manifest classification there, and expect the new cells to be CONSISTENT.

**Established:** 2026-10-21, B7b-2 final whole-branch review (Important 1). An `#if` group whose only arm content is
a unary operator, applied to the operand after `#endif`, ERRORs on main and on the branch:
- `I := #if X - #endif 1;` (a leading group; X=1 `I := -1;`): the group reads as an operand group whose arm is a
  `unary_expression` with an ERROR where its operand should be;
- `B := Ok and #if X not #endif Ok;` (after a binary operator): the same shape at the `right`;
- `if #if X not #endif Ok then;` (a statement's condition): the `if` and the group become an ERROR.

alc accepts all four configurations of the first two and both of the third
(`tools/alc_probe/cases/b7b-2/prefixes/unary-operator-only.al`, `--check` 0 mismatch, 8 assignments). Loud (ERROR),
0 production sites.

**Mechanism.** Neither an operand prefix nor an operand group can hold it: a prefix arm is `operand operator`
(`_dangling_operand` requires a `field('operand', ...)` before its operator), and an operand group's arm is a whole
operand, so a unary arm needs its operand inside the arm. A unary-only arm is a third arm shape, "an operator that
binds to the operand after `#endif`". And the audit never generates it: the B7a placement generator's
unary placements (`unary-paren`, `unary-minus`, `unary-not` in `CONT_SHAPES`, `tools/b7_audit/placements.py:177-179`)
all put the operand inside the arm, and none is unary-operator-only, so no matrix
cell, manifest row or SILENT/GAP witness covered the shape, and "every in-scope cell parses" was silent about it.

**Witnesses:** the three `:error` cases of `test/corpus/b7b2_unary_op_only_gap_test.txt` (a deliberate negative,
`tools/deliberate-negatives.txt`; classified `debt(B7b-2)` in `tools/config_oracle/fixture-classes.tsv`).

**Next step:** a unary-operator-only arm in the prefix (`_dangling_operand` with an operator and no operand, its
operator a unary), measured against the state ceiling; then a B7a placement `unary-op-only` so the matrix covers the
shape, with manifest rows and assertions.

**Room after D1:** 28,770 − 26,968 = 1,802 STATE / 10,723 − 9,389 = 1,334 LARGE under the ceilings. Measure this
item's real cost against `437215c` (D1 spec §10). Correctness wins over the ceilings (USER DECISION 2026-10-22).

**Owner:** B7b-2-followup.

## 62. A property value with a leading prefix and a tail ERRORs; alc accepts it (B7b-2 Phase C, B12 route) — RESOLVED 2026-10-25

**Resolved 2026-10-25 (fix/small-correctness-61-62, Task 3).** `property_expression`'s leading-prefix arm is
`leadingPrefixed($, r => r)`, the region roots' arm, so it takes the optional tail. The prefix, the operand and the
tail are unfielded children of the one `property_expression` under `value` (`property.value` stays single). No
conflicts entry; STATE +5, LARGE +1; `node-types.json` unchanged (`property_expression` already held a tail through
`_property_value_with_split`). Four-corpus `perf delta`: 0 changed files. The witness moved to a positive case:
`test/corpus/b7b2_property_prefix_tail_test.txt` (the gap file renamed; three cases: an action's `Visible`, a page
field's `Editable`, a tail with an `#else` arm); oracle `test_property_prefix_then_tail` pins the ladder grouping
per configuration. Hosts, by alc (`property-prefix-then-tail.al`, `--check` 0 mismatch): an action's
`Visible`/`Enabled` and a page field's `Editable`/`Visible`/`Enabled` over a Boolean variable accept every
configuration. The text below said a page field's `Editable` rejects a binary value; over a Boolean variable it
does not. A table field's `Editable`/`Enabled`/`MinValue` rejects a binary value in every configuration with the
prefix or the tail live (AL0104, AL0124/AL0198), as it does flat; the parser reads those clean too, the same
semantic over-acceptance as a flat `Editable = true and false;` (parse structure, don't validate).

**Established:** 2026-10-22, B7b-2 final scoped re-review. In an action,
`Visible = #if X Ok and #endif Ok #if Y or Ok #endif;` (each directive on its own line) parses with an ERROR over
the tail. The prefix alone (`Visible = #if X Ok and #endif Ok;`) and the tail alone (`Visible = Ok #if Y or Ok
#endif;`) both parse. alc accepts all four configurations, split and flat
(`tools/alc_probe/cases/b7b-2/prefixes/property-prefix-then-tail.al`, `--check` 0 mismatch; use an action's
`Visible`, since a page field's `Editable` rejects a binary value outright). Loud (ERROR), 0 production sites.

**Cause.** `property_expression`'s leading-prefix arm (`grammar.js`, the last alternative of `property_expression`)
is `seq(repeat1($.preproc_operand_prefix), $._continuation_operand)` with no `optional($.preproc_conditional_expression_tail)`,
unlike `leadingPrefixed` at the region roots. A value that starts with a prefix therefore has no tail slot, and the
B11 value-run route that takes a plain value's tail does not start after a prefixed one.

**Witness:** the `:error` case "B7b-2 property-value gap: a leading prefix and a tail in one property value" of
`test/corpus/b7b2_unary_op_only_gap_test.txt` (a deliberate negative), classified `debt(B12)` in
`tools/config_oracle/fixture-classes.tsv`.

**Likely fix:** `optional($.preproc_conditional_expression_tail)` on that arm, as in `leadingPrefixed`; measure the
state cost and the B11 precedence audit (`docs/b11-precedence-audit.md`), then flip the witness to a positive case.

**Room after D1:** 28,770 − 26,968 = 1,802 STATE / 10,723 − 9,389 = 1,334 LARGE under the ceilings. Measure this
item's real cost against `437215c` (D1 spec §10). Correctness wins over the ceilings (USER DECISION 2026-10-22).

**Owner:** B12.

## 63. Incremental reparse differs from a fresh parse on two VALID inputs (pre-existing, found by D1) — editor track (D2): al-sem parses fresh and is unaffected

**Established:** 2026-10-22, D1 Task 3 (`mutate_parity` class `incremental`), reproduced in Task 7 with
`.cache/d1/tools/mutate_parity.reparse` under py-tree-sitter 0.25. The cause is one edit, called delete-6: delete
line 6 of the case input (the whole line and its `\n`), call `tree.edit(start_byte=a, old_end_byte=b, new_end_byte=a)`,
then `parser.parse(new, old_tree)`. Compare the result with `parser.parse(new)`:

| corpus case | line 6 deleted | fresh parse | incremental parse |
|---|---|---|---|
| `test/corpus/preproc_split_block_over_endif_test.txt` "A bare begin alone in one #if, its end alone in a later #if" | `        if X then` (bytes 48-66) | clean | `has_error`, ERROR at 6:8-10:24, 7:0-7:1, 7:8-7:15, 9:0-9:4 |
| `test/corpus/preproc_split_brace_and_case_test.txt` "A block's end buried among statements in a later branch, with an #else" | `        if No < 1 then` (bytes 48-71) | clean | `has_error`, ERROR at 6:8-11:34, 7:0-7:1, 7:8-7:15, 9:0-9:4 |

The original input is clean in both cases. The result is identical at `960ed31` and on every D1 library (c1, c2,
c3), so it is a pre-existing defect and not a D1 regression. `python -m tools.perf incremental` found no mismatch
on the four production corpora (about 4,000 edits each). Its edits do not include this one.

**Why it matters.** It is a correctness defect for incremental consumers such as editors: after one valid edit, the
tree shows an ERROR that a fresh parse does not. al-sem is unaffected if it parses fresh, and its public ABI
`bindings/c/al_shim.c` does: `al_shim_parse_utf8` calls `ts_parser_parse_string(parser, NULL, ...)` and exports no
tree edit. Whether al-sem has another path that parses incrementally is unknown from this repo.

**Likely area (not established):** the deleted `if ... then` leaves `else` + `#if ... begin #endif`. That is the
split opener whose `begin` is lexed as `PREPROC_SPLIT_BEGIN` (depth > 0, before `#endif`). Reused subtrees or
tokens lexed in the old parse state may not match the new one. Start with
`tree-sitter parse --edit` (or the reparse above) and `-d` on both inputs.

**Next step:** a reproduction test (an incremental-equals-fresh pytest over these two edits), then the root cause in
the scanner or the split rules. After that, add delete/re-insert-each-line edits over the split fixtures to
`tools.perf incremental` or to D2's fuzzing.

**An upstream limit found on the way (2026-11-11, state review C3).** tree-sitter's keyword-to-identifier fallback
(a keyword lexed where only the `word` token fits is re-read as an identifier) does not apply to a REUSED
named-keyword node: the runtime decides it on a leaf's `is_keyword` flag, which only single tokens carry, and a
named keyword rule (`alias(kw('until'), 'until')`, a node with one child) is not one. So wherever a keyword is NOT
reserved at a position where it could also be read as a name, an incremental parse can keep the old keyword node
where a fresh parse lexes the word, reduces, and switches it to an identifier, and the two trees differ. Found by
`python -m tools.perf incremental` on BC28.1 after C3 merged the states after a statement in a `repeat` body and in a
`begin .. end` body: inserting `begin ` at byte 10102 of `BaseApp/.../AsmCreateInvtPickMovement.Codeunit.al` reused
an old `until_keyword` where the fresh parse read `until` as a parenless call. **Fixed for `until`** by `3591fb69`:
`until` joins the reserved set `statement_names` (alc rejects `until` as a statement name, AL0104/AL0111/AL0224,
`tools/alc_probe/cases/state-c3/`), so neither parse switches; incremental = fresh on all four corpora afterwards,
every fresh tree byte-identical. The limit itself stays: any other keyword that is not reserved where a name can
stand is exposed the same way. Evidence (scratch, the investigation's): `c3inc/repro.py` (the reproduction),
`c3inc/min.al`, `c3inc/{c3,c1}.{fresh,inc,old}.log` (parse logs), `c3inc/incr-*.log` (the four corpora after the
fix).

## 64. Split-if-begin GAP cells where C2's recovery loses the `procedure` node (D1, recorded)

**Established:** 2026-10-22, D1 Task 3 review (spec execution amendment 4). The B7a family `split-if-begin` is GAP in
582 cells (matrix 'Ranked fix list', owner B7b+). No item tracked it until now. These inputs are alc-accepted, but the
parser ERRORs on them at `960ed31` and still ERRORs after D1. C2 (`_split_stmts_end`, `a4cf0f2`) changed the
recovery tree of 153 of them. In 3 cells the recovery got much worse: the whole codeunit `declaration_body` becomes
one ERROR (+441 / +479 / +603 bytes), and the `procedure` node is lost. At `960ed31` and C1, the same inputs had 3-12
local ERRORs inside a `procedure` node:
- `occ:preproc_split_if_then_begin:0.5.0.0@preproc_conditional_statement#nested+not`
- `occ:preproc_split_if_then_begin:0.5.0.0@preproc_split_block_end_in_else#empty+not`
- `occ:preproc_split_if_then_begin:0.5.0.0@preproc_split_if_else_statement#empty+not`

All 3 are alc ACCEPT and GAP before and after, so no verdict moved.

**USER DECISION 2026-10-22 (C2):** "Keep C2, record the 3".

**Next step:** fix the gap itself. A split-if-begin opener in these hosts must parse to the correct tree. That
replaces the recovery tree in all 582 cells, these 3 included.

**Owner:** B7b+ (the matrix route owner of `split-if-begin`).

## 65. A comma-less group-then-member property value parses clean as an option list; alc rejects it (over-acceptance) — kept open: the measured fix ERRORs a configuration alc accepts (batch 1)

**Established:** 2026-10-25, while fixing item 61. In an action:

```al
Visible =
#if X
    Foo
#endif
    Ok;
```

The value parses CLEAN as `option_member_list` of `preproc_conditional_option_members` (holding `Foo`) and a
member `Ok`, with no comma between them. The same happens with an operator word in the arm (`and`), and on main as
well as before the fix.

alc's verdict (split and flat agree):
- X=0 (`Visible = Ok;`): accepts.
- X=1 with `Foo`: rejects with AL0104 and AL0124.
- X=1 with `and`: rejects with AL0224.

Probes: `tools/alc_probe/cases/b7b-2/prefixes/commaless-option-run-name.al` and `commaless-option-run-operator-word.al`,
both `--check` with 0 drift.

**Silent but harmless for valid code.** Every input that reads this way is rejected by alc in some configuration
("parse structure, don't validate"). Only the tree's claim is wrong: it says the value is an option list. The one
alc-accepted shape that used to read this way (`#if X not #endif Ok`) is item 61's fixed input. 0 production sites:
the four-corpus delta at item 61's fix is 0.

**Next step:** if the over-acceptance is worth closing, require a `,` after the members of a list-opening
conditional (B11's `_option_members_open_conditional`; the comment there already states that rule for the
witnessed form). Measure it against `docs/b11-precedence-audit.md`.

**Tried and reverted 2026-11-08 (branch batch1/item37), measured.** Keying `OptionMembers` (item 37) does not touch
this item: `Visible` is a generic property. The suggested fix was built: the opener's arms became a branch that ends
in `,` (`_option_members_branch_ce`, right-recursive), with four conflicts entries renamed and two added; STATE_COUNT
+12 over the keyed grammar. Both probes then ERROR (the X=1 arm `Foo` / `and` is no longer an option member). It was
**reverted** because it trades a tree that is right for every configuration alc accepts for an ERROR on input alc
accepts: at X=0 (`Visible = Ok;`, the configuration that compiles) the old tree lowers to `Ok` through the oracle's
`option-member-list-unwrap`, and the new one is an ERROR there. Correctness ranks a silent claim on a rejected
configuration below a loud ERROR on an accepted one. The keyed `OptionMembers` list makes the same choice: a group
between two members (`A #if X B #endif C`) parses, as in every strict list, and adjacency is the oracle's per
configuration. Left open as recorded; 0 production sites.

**Unchanged by B7b-1e (2026-11-09, branch `batch5/item46e`).** The `Option` type's conversion gave `option_type` its
own list and left `option_member_list` at the generic property value as it was; `Visible = #if X Foo #endif Ok;` still
parses clean as before (byte-identical tree), and both probes above stay `--check` clean.

**Owner:** B13 (comma-free value runs), suggested.

## 66. A prefix whose `#else` is empty ERRORs; alc accepts both configurations (pre-existing, found by the small-correctness final review) — RESOLVED 2026-10-25, except two or more leading empty arms

**Resolved 2026-10-25 (fix/item-66-prefix-empty-else).** `preproc_operand_prefix` now takes an empty `#elif` or
`#else` arm, and an empty `#if` arm when the next arm (an `#elif` arm or the closing `#else`) holds a member. An
empty arm is its bare directive; `node-types.json` is unchanged. A group with no member in any arm is still never a
prefix (fixture "a group with every arm empty before a case branch is not a prefix", tree identical to main).
Cost: STATE 27,211 -> 27,270 (+59), LARGE +21, parser.c +0.27%, two conflicts entries for the `#else` arm at a
property value (`[_dangling_operand, _expression, _ternary_condition]`,
`[property_expression, _dangling_operand, _ternary_condition]`). Four-corpus `perf delta`: 0 files changed.

**A clean wrong tree became correct.** An action's `Visible = #if X #else not #endif Ok;` (and `#if X not #else
#endif Ok`) parsed clean on main as a comma-less option list of two members `not` and `Ok`; alc accepts both
configurations (X=0 `Visible = not Ok;`; page 50102 of the probe). It is now the prefix over `Ok`.

**Not fixed, measured: two or more leading empty arms** (`I := #if X #elif Y #else a - #endif b;`, alc accepts
every configuration, same probe). `_tail_group`'s form (leading empty arms as bare `preproc_elif`s, here
right-recursive because `repeat(preproc_elif)` merges with `_option_members_empty_conditional`'s repeat and
conflicts at every property value) cost +49 states and six conflicts entries, and it changed a valid tree: an
all-empty group of three or more arms before a case branch (`case I of #if X #elif Y #else #endif 1: ...`, and
`#if X #elif Y #elif Z #endif`) is an ambiguity between `preproc_split_case_branch` and an empty
`preproc_conditional_case` that GLR version order decides, and the prefix's extra shift on `#else`/`#elif` reordered
the versions, flipping the tree to the second reading (6 of the 28,866 stress inputs, none in the four corpora or
the fixtures). A `prec.dynamic(1)` on `preproc_split_case_branch` restored it but changed the B7b-3 fixture "group of
complete branches with a nested empty group". The residual is the `:error` witness "B7b-2 gap: a prefix with two
leading empty arms" of `test/corpus/b7b2_scope_gap_test.txt`; the next attempt needs that case ambiguity resolved
in the case rules first.

**Not covered (alc accepts each, the parser ERRORs; `:error` witnesses in `test/corpus/b7b2_scope_gap_test.txt`):**

- **An all-empty group at an assignment right**, `I := #if X #else #endif b;`. alc accepts X=0 and X=1, split and
  flat (`empty-else-prefix.al`). It ERRORs on main too, so it predates the fix. The cause: a group with no member in
  any arm is not a prefix (by design, see above), and at an expression position it is not a statement either, so
  no rule there takes a directive-only group.
- **Typed prefixes with an empty `#else`.** The typed prefixes before an `in`/`is`/`as` right
  (`_in_operand_prefix`, `_type_operand_prefix`) still need every arm non-empty. alc verdicts, split = flat, both
  configurations:
  - `in`, `B := Ok in #if X [true] in #else #endif [false];`: ACCEPT (`keyword_ops/in-prefix-empty-else.al`).
  - `is`, `V := F as #if X IBar is #else #endif IFoo;`: ACCEPT (`keyword_ops/is-prefix-empty-else.al`). The
    `F is #if X IBar is ...` form is REJECT(AL0851) at X=1, which is a type error, not syntax.
  - `as`, `V := F as #if X IBar as #else #endif IFoo;`: ACCEPT (`keyword_ops/as-prefix-empty-else.al`).

**Speed (perf ab, base main ac8a866 vs the fix). Every run was under heavy outside load (load averages from 5 to
224 within single runs):**

- dc: both 24-round pairs passed `ab_accept` (1.028/0.999 and 1.005/0.999).
- bc-history: the first pair had one run at 0.965, below the 0.97 gate (its other run was 0.985). The second pair
  gave 1.000 and 0.992. The reviewer's 8-round screen gave 0.996, CI 0.74-1.10.
- A quiet-host ab is part of the release step.

**Fixtures:** `test/corpus/b7b2_prefix_empty_arm_test.txt` (9 cases). **Oracle:**
`test_empty_prefix_arm_contributes_nothing` in `tools/config_oracle/tests/test_regions.py`.

**Established:** 2026-10-25, final whole-branch review of fix/small-correctness-61-62 (finding I1). With each
directive on its own line:

```al
I :=
#if X
    a +
#else
#endif
    b;
```

parses with an ERROR. alc accepts both configurations (X=1 `a + b`, X=0 `b`), split and flat. Pre-existing on main;
the batch is closed, so it is recorded, not fixed.

**Cause.** The prefix's arm list requires the `#if` arm to be non-empty, as `_tail_group` did before this batch's fix
(commit f2f73a4e, "a tail's #if arm may be empty when a later arm is not"); an empty `#else` arm leaves the prefix
with no arm that can carry the operator.

**Likely fix:** "some arm non-empty" on the prefix's arm list, the same pattern as `_tail_group`. Measure STATE cost
and run the B7a census and the B11 precedence audit.

**Witness (until the fix):** the `:error` case "B7b-2 gap: a prefix whose #else is empty" of
`test/corpus/b7b2_scope_gap_test.txt`, now the first case of `b7b2_prefix_empty_arm_test.txt`.
**Probe:** `tools/alc_probe/cases/b7b-2/prefixes/empty-else-prefix.al`, extended by the fix with the `#elif`,
empty-`#if`-first, unary, binary-right and page shapes (`--check`: 4 assignments, split=flat=ACCEPT, 0 drift).

**Owner:** B7b-2 follow-up.

## 67. An empty `#if` right after `then`, `else` or `do` becomes the body; the real statement a sibling (silent) — RESOLVED 2026-11-08

**Resolution.** Directive-only groups before any statement body now decorate it: a third alternative in
`fieldedStatement` (`repeat1(stmtEmptyGroup) field(name, _statement_inner)`, `prec.dynamic(1)`) and the same in
`if_statement`'s then-branch, with the declared conflict `[_stmt_empty_group, preproc_conditional_statement]`.
alc accepts every probed shape in both configurations (`tools/alc_probe/cases/item67/`: then, else, while, case
branch); the config oracle passes all 12 configurations of `test/corpus/item_67_empty_group_before_body_test.txt`,
including two guards (a group with content is still the body; an empty group followed by `;` still is too). The
oracle and traversal policy give every body host's `<children>` slot the `decoration` policy. No production site
(four corpora unchanged). It also closed 6 B7a GAP cells of `case-branch / empty` (the family's former
representative). Cost: STATE_COUNT +471 (+1.7%), `parser.c` +3.1%; a shared `_body_decorations` rule instead of
the inline repeat raised a new conflict in case branches and was dropped.

**Correction (2026-11-15, issue #44 re-review).** The then-branch alternative's `prec.dynamic(1)` sat inside
`if_statement`'s `prec.dynamic(20)`, and a production takes its largest nested dynamic precedence, so it gained
nothing: when both readings completed (the `if` last in its block, no `;`: `if C then #if D #endif Bar()` before
`end`) the tie went to the empty group as `then_branch` with `Bar()` a sibling, clean and wrong, on main too
(item 106, now resolved). It is `prec.dynamic(21)` now. `asserterror` got the same decoration (it took only
`_statement_inner`, so `asserterror #if D #endif Foo;` had the empty group as its body, also on main). Fixture
cases in `test/corpus/item_67_empty_group_before_body_test.txt`.

**Established:** 2026-11-08, while fixing issue #39 (tools/snip.py on 4.5.0 and on the fix branch, same trees).
`if R then #if F #endif A() else B();`: `then_branch` is the empty `preproc_conditional_statement`, `A()` a sibling
statement and `else` a `call_statement`. `if R then A() else #if F #endif B();`: `else_branch` is the empty group
and `B()` a sibling. `while R do #if F #endif A();`: `body` is the empty group. No ERROR in any of them, so only
a tree check sees it. alc acceptance is not probed yet (the directives vanish under the preprocessor, so all three
are expected to compile).

**Not the #39 fix.** #39 is a group BETWEEN a branch and `else`; these are groups before a branch. A group that
leads a body slot would be a decoration before the body (the same shape as #39's: `_preproc_open_before_else`
decided by what follows `#endif`), or a body slot that skips leading directive-only groups. No production site was
searched for.

**Next step:** `tools/alc_probe` on the three shapes, a corpus count, then a spec.

**Owner:** unassigned.

## 68. A split `end;` after statements in the FIRST arm ERRORs (the #42 shape, mirrored) — RESOLVED 2026-11-10

**alc verdict (2026-11-10, alc 18.0.41):** accepted in every configuration, split and flat, for the shape and four
variants: `first_arm_proc.al` (the shape), `both_arms_proc.al`, `first_arm_elif_proc.al` (`#if`/`#elif`/`#else`),
`first_arm_block.al` (an `if R then begin` block), `first_arm_block_bare.al` (bare `end`s, the `;` after `#endif`),
under `tools/alc_probe/cases/item68/` (12 assignment-runtime pairs, 24 compiles). Corpus sites: 0 (all four corpora
parsed byte-identically before and after).

**Resolution.** The first arm of `preproc_split_code_block_end` is `_preproc_end_branch_later`, like the later
arms: statements, then `end_keyword` or a nested group of ends, then an optional `;`. The fork the item expected was
already there: `_preproc_end_branch`'s `stmts end else begin` arm reads statements in the first arm and sat in the
conflict sets with `_split_stmts_end` and the open branches. `_preproc_end_branch_later` replaces it in the two
sets that name it (the old sets became unnecessary), and one pair is new, `[_split_stmts_end,
_preproc_end_branch_later]`: after `#if stmts end ;` the next token decides (a branch directive for this rule, `end`
or `else` for `preproc_split_else_begin_over_endif`), so the extra version lives one token. STATE_COUNT −14. No
scanner change: PREPROC_SPLIT_END stays valid only at the start of an arm; after statements the `end` is an
END_KEYWORD. Production trees byte-identical on all four corpora (70,354 files); `node-types.json` unchanged.
Fixture `test/corpus/item_68_first_arm_split_end_test.txt` (5 cases). The `#endif;` negative in
`directive_line_rejected_negative_test.txt` recovers inside the trigger now (ERROR kept, a MISSING `#endif`).

**Established:** 2026-11-08, while fixing issue #42 (CLI parse, on 4.5.0 and on the fix). `B(); #if A X(); end;
#else end; #endif procedure Q() ...` gives an ERROR from `procedure` on; alc acceptance is expected (the
directives vanish and both configurations are a plain block) but not probed. #42's fix lets only a LATER arm
(`_preproc_end_branch_later`) hold statements before its `end_keyword`.

**What was tried.** The same statements in the first arm (`seq(repeat($._statement), $.preproc_split_end, ...)` in
`_preproc_end_branch`) conflicts with `_split_stmts_end`, `preproc_split_block_close_after_endif` and the open
branches of `preproc_split_open_statement`: after `#if stmt`, every one of them is still possible, so it needs a
declared conflict and a GLR fork at every `#if` followed by a statement in a block, the version-count class of
#40. For the LATER arm that #42 did add, closing it with `preproc_split_end` measured +919 states (a new lookahead
after branch statements splits their states) and with `end_keyword` +1, which shipped.

**Next step:** probe with alc, count corpus sites, then decide whether a scanner signal (an `end` at depth > 0
followed by `;` and `#else`/`#elif`, after statements) is worth a design.

**Owner:** unassigned.

## 69. A bare `end` without `;` in both arms of a split block ERRORs (12 B7a cells, unmasked by #41) — RESOLVED 2026-11-09

**Resolution.** Two parts.

1. *Scanner.* PREPROC_SPLIT_END's lookahead takes the `;` as optional: `end` at depth > 0 followed by `[;]` then
   `#elif`/`#else`/`#endif`. `_preproc_end_branch` already read `seq(preproc_split_end, optional(';'))`, so the flat
   group `begin A(); #if X end #else end #endif ; ...` now parses, decided inside the one identifier scan (no fork).
   ts_external_scanner_states rows 9 and 11 offer PREPROC_SPLIT_END together with END_KEYWORD; there an `end` right
   before a branch directive is now the split token, the decision `end ;` already got. This alone closed 24 B7a
   cells (the `end` of a procedure/trigger body and split preambles), none of them the 12.
2. *Grammar.* The 12 cells #41 broke are a NESTED group: the `end` slot of an enclosing split construct is itself
   `#if X end #else end #endif ;`. `preproc_split_code_block_end` may now stand where that `end` stood: as an arm
   of `_preproc_end_branch` / `_preproc_end_branch_later`, and as the closing `end` of `_split_stmts_end`,
   `_else_begin_block` and `preproc_split_procedure_body`. The tree is the same node nested (a group of ends inside
   the arm or slot it closes); the remaining `end`-slot rules (`code_block`, `preproc_split_block_close_after_endif`,
   ...) were not widened because no B7a cell needs them. No conflict; STATE_COUNT +117 (+0.40%).

B7a after a full run: 189 cells ERROR -> clean (the 12, the 24, and 153 more `first-replace` cells of the same
templates in other hosts), 0 the other way; GAP 7,500 -> 7,311, CONSISTENT +189; groups split-code-block /
first-replace and procedure-tail / first-replace closed (their `:error` witnesses removed); 186 cell rows added to
`tools/b7_audit/assertions.tsv`. alc accepts every configuration of every probed shape
(`tools/alc_probe/cases/item69/`, 6 cases); `bare-end-mixed.al` records that `#if X end #else end; #endif B();` is
rejected with X (AL0111) and accepted without; the parser parses it clean, which is right: the file is valid in the
configuration without X, and a multi-configuration tree must hold it (item 44 is about forms invalid in EVERY
configuration, which this is not). Fixture
`test/corpus/item_69_bare_split_end_test.txt` (6 cases). Production trees byte-identical in all four corpora
(0 sites).

**Established:** 2026-11-08, B7a re-run of split-code-block / split-if-begin / procedure-tail after the #41 scanner
check (commit 971f6a2). The terminator placement `first-replace` (`#if X end #else end #endif ;`, the `;` after
`#endif`) in the split-code-block family: alc accepts every configuration. Before #41 these 12 cells parsed clean
only because the parser read each bare `end` as `call_statement(identifier "end")` (a silent wrong tree, one-reading
for the oracle); #41 kills that reading, so they now ERROR (GAP). The grammar has no split-end form for an `end`
with no `;` before a directive: PREPROC_SPLIT_END requires `end ;` then `#elif`/`#else`/`#endif`.

**Next step:** decide whether PREPROC_SPLIT_END (or a sibling token) may take `end` directly before a directive,
with the `;` after `#endif` as the host's terminator; measure against the version-count class of #40.

**Owner:** unassigned.

## 70. `profileextension ... extends Namespace."Name"` ERRORs; alc accepts it — RESOLVED 2026-11-08

**Established:** 2026-11-08, issue #36. The probe `profile "BASE PROF" { RoleCenter = "My RC"; }` plus
`profileextension ... extends "BASE PROF"` is rejected with AL0341 even by a plain name (control), so the probe
project itself is wrong and says nothing about the name. `profileextension`'s `base_object` therefore stayed
name-only when #36 widened the other extension kinds to `qualified_name` (and #34 to `integer`). Grammar comment at
`_extension_without_id`.

**alc verdict (2026-11-08, alc 18.0.41, branch `batch1/probes`): qualified `extends` is ACCEPTED.**
AL0341 is "'Caption' property is missing": a `profile` requires `Caption`. With `Caption = 'Base';` added (and a
`PageType = RoleCenter` page for `RoleCenter`), the plain-name control compiles, and so does
`profileextension "EXT PROF" extends Contoso.Sales."BASE PROF"` inside `namespace Contoso.Sales;`. A wrong qualifier
(`Contoso.Purchasing."BASE PROF"`) is rejected with AL0791 "The namespace 'Purchasing' is unknown", so alc resolves
the qualifier rather than ignoring it. Probes: `tools/alc_probe/cases/item70-profileextension/` (`plain_name.al`,
`qualified_name.al`, `wrong_namespace.al`). Before the fix the parser ERRORed on the qualified form (`ERROR` over
`Contoso.Sales.`, `base_object` only the quoted name).

**Resolved (2026-11-08, batch 2, branch `batch2/item70`):** `_extension_without_id` takes `_object_name_ref`, as #36
did for the other extension kinds: a dotted base is one `qualified_name` node, a single name stays a plain
`identifier` / `quoted_identifier`. node-types: `profileextension_declaration.base_object +qualified_name`, pinned by a
`tools/check-field-types.py` row; fixture "Item 70" in `test/corpus/issue_32_35_36_headers_test.txt` (both forms).
STATE_COUNT +4. Trees byte-identical on all four corpora (0 qualified sites). The B7a qualifier row
`occ:_dotted_object_name:1.0.0` gained the host `profileextension_declaration`.

## 71. tree-sitter CLI versions disagree: package.json ^0.26.7, local and CI v0.27.0, upstream v0.27.2

**Established:** 2026-11-08. `package.json` devDependency `tree-sitter-cli` is `^0.26.7` (the traversal CI job
downloads 0.26.7 from it), while `src/parser.c` is generated by v0.27.0 and CI pins v0.27.0 (`ci.yml`,
`build-wasm.yml`, commit 5f3613c) because v0.27.2 (2026-11-07) generates a different `parser.c` and failed the
regenerate-and-diff check on every push of the day.

**Next step:** move the generator deliberately: regenerate with v0.27.2, measure STATE_COUNT / parser.c / trees
(tree harness on the four corpora) / speed, then update the pin and `package.json` together in one change.

**Owner:** unassigned.

## 72. `src/parser.c` is 63.6 MiB; GitHub rejects files over 100 MB

**Established:** 2026-11-08 at the v4.6.0 release (66,723,996 bytes; 59.5 MiB at 4.5.0, so +6.9% in one minor).
GitHub warns above 50 MB and refuses a push of a file above 100 MB. At this release's growth rate the limit is a few
releases away; every `#if` shape added grows it (item 67 alone +3.1%).

**Next step:** a decision, not a fix: keep shipping `parser.c` and budget it (state reduction, docs/state-reduction-method.md),
or stop tracking it (generate in CI and in the package build). Each registry's build (npm, PyPI, crates.io) depends on it.

**Update 2026-11-11 (state review C2 + item 102 + C1 + C3):** `parser.c` is 34,672,672 B (33.1 MiB), −50.7% against
main's 70,306,929 B; STATE_COUNT 31,618 → 16,768 (`docs/state-reduction-method.md`). The 100 MB limit is no longer
near, and GitHub's 50 MB warning is cleared. The decision "ship or generate" stays open.

**Owner:** unassigned.

## 73. `integer-list / sep-after`: the B7a matrix's top SILENT family has no item of its own

**Established:** 2026-11-08, by the backlog ranking ([`backlog-ranking.md`](backlog-ranking.md)). The B7a matrix
(`docs/b7-separator-continuation-matrix.md`, family row `integer-list | SILENT | 9`) ranks it first in its fix
list: 9 SILENT cells, representative `occ:signed_integer_list:0.0.1.0.0@declaration_body#sep-after`, hosts
`declaration_body`, `preproc_conditional`, `property`. The oracle pins the discrepancy at `TPL=1,X=1`
(`tools/b7_audit/tests/test_silent.py`). The matrix's weight 6 is the number of production sites of the same shape
CLASS (`preproc_conditional_option_members/sep-after`), not 6 confirmed wrong trees in production.

**Triage (2026-11-08, batch 1, with item 37).** The representative is `OptionOrdinalValues` (a generic property, so
the item 37 keying of `OptionMembers` does not reach it): `-1, #if X 0, #endif 1` inside an arm reads as an
`option_member_list` where the flat parses give `signed_integer_list`. All 6 "same-class" production sites are
`IncludedPermissionSets ..., #if not CLEAN28 "Satisfaction Survey - ...", #endif ...` in the SystemApplicationRead /
View and SystemTablesBasic permission sets (BC28.1, BCApps-29.0); their trees are correct, so **0 production sites
hold the defective integer-list sequence**. A fix would key `OptionOrdinalValues` (alc value kind
`CommaSeparatedIdentifierOrLiteral`, shared with `ValuesAllowed`) or give `signed_integer_list` element groups; not
attempted.

**Next step:** decide whether keying `OptionOrdinalValues` is worth it for 0 production sites.

**Owner:** unassigned.

## 74. An `else` after a `;` that only one `#if` arm supplies ERRORs; alc accepts the configuration without the `;`

**Established:** 2026-11-08, split out of item 43. `if C then Bar #if X ; #endif else Baz;` (and its assignment twin):
alc accepts X undefined (`if C then Bar else Baz;`) and rejects X defined (AL0110, orphaned else). Before item 43 the
parser read `else` as a call statement, a silent wrong tree; item 43 reserved `else` in `code_names`, so it is now a
visible ERROR at `else`. 0 production sites. Pinned by the `:error` witness
`test/corpus/item_74_split_else_gap_test.txt` and the has_error pytest
`test_else_after_a_semicolon_group_is_not_a_clean_tree` (tools/config_oracle/tests/test_lowering_select.py); both
must flip when it parses.

**Next step:** the `else` belongs to the if in the configuration whose arm has no `;`, so no single tree holds both
readings: this is the configuration-dependent class of B12 (item 36). Decide the representation there first.

**Owner:** unassigned (B12).

## 75. A conditional `TableRelation` head of if-relations, then a shared `where` and a shared `else`, ERRORs — RESOLVED 2026-11-09

**Resolved on branch `batch4/item75`.** `_table_relation_rooted`'s conditional-head arm takes `where_clause
optional(else_table_relation_fragment)` as its shared tail, so the value is the conditional, the `where_clause` and
the fragment as siblings (fixture `test/corpus/table_relation_item29_test.txt`, "Item 75"). No oracle change was
needed: `engine._join_relation_where` runs before `_consume`, so the where joins each arm's `then_relation` target
first and the fragment's `RelationContinuation` then joins the open `if_table_relation`
(`tools/config_oracle/tests/test_table_relation.py::test_item75_*`, with a monkeypatch test that the where join is
load-bearing). STATE_COUNT +0, no new conflicts, all four corpora byte-identical. The same tail after a conditional
head of plain targets (`#if X A #else B #endif where(..) else C`) is also accepted; alc rejects it in both
configurations, split and flat (AL0149, an `else` without an `if`; probe `s6-conditional-target-head-shared-where-else.al`),
so it is an over-acceptance of a form invalid in every configuration (item 44). It ERRORed before. The record below is kept as written.

**Established:** 2026-11-09, item 29's review (batch 3). `TableRelation = #if X if (A = const(1)) Item #else
if (A = const(2)) Resource #endif where(A = const(1)) else Customer;` gives an ERROR over `else Customer`; alc accepts
both configurations (`tools/alc_probe/cases/item29-relation-chain/s5-conditional-if-head-shared-where-else.al`). Item
29 added a shared `where` after a conditional head, but not a further shared `else` after it (that grammar
alternative was dropped because nothing probed it then). 0 production sites.

**Next step:** add the shared else after the shared where in `_table_relation_rooted`, a fixture from the probe, and
the oracle's relation joins for it (`engine._join_relation_where` then a `RelationContinuation`).

**Owner:** unassigned.

## 76. An attribute whose target is a variable in one configuration and a procedure in another ERRORs

**Established:** 2026-11-09, item 45 (branch `batch4/item45`). alc 18.0.41 accepts every configuration, split and
flat, of three shapes after a global var section (`tools/alc_probe/cases/item45/mixed_*.al`, `--check` 0 drift):
`[NonDebuggable] #if X B: Integer; #else procedure Q() ... #endif`, the same with no `#else` and the procedure after
`#endif`, and a nested group without `#else` inside the first arm. Each ERRORs on main and after item 45, with the same
tree. `var_name_list_follows` declines them on purpose (some path reaches a procedure), so the `[` is a procedure
`attribute_item` and the var-section tail group after it has no arm shape that takes it. Pinned only as the
recognizer's contract (no `var_attribute_open`): `DECLINED`/`ACCEPTED` in
`tools/config_oracle/tests/test_var_attribute_scanner.py`. Production sites not counted (the four corpora were
byte-identical under item 45's change, so whatever sites exist parse as before).

**Next step:** a design decision first, B12-style: the attribute node is `var_attribute_item` (inside `var_body`) in
one configuration and `attribute_item` (object body) in the other, and one tree must hold both. Options: (a) accept
these as variable attributes and give `preproc_split_var_section_tail` a mixed-arm form (one arm declarations only,
another body elements only), so the attribute ends the `var_body` in every configuration; (b) keep declining and let
the tail rule take a leading procedure `attribute_item` before the group. Either needs alc-backed fixtures for each
arm order and the oracle's view of the tail; ask al-sem which attribute owner it expects.

**Owner:** unassigned.

## 77. A nested `#if` choosing a procedure header ERRORs — RESOLVED 2026-11-09

**Resolved on branch `batch5/item77`.** Production sites: 0 in the four corpora (a scan for a procedure header whose
two preceding significant lines are `#if`/`#elif`/`#else` directives, attributes and comments skipped: every hit was an
`#endif` then a fresh `#if`, none nested). An arm of `preproc_split_procedure` is now `_procedure_header` or a named
`preproc_conditional_procedure_header` (`#if` arms of the same choice, `#elif`, `#else`, recursively); the arm choice
`_procedure_header_arm` is inlined, since a reduction of its own conflicted with `_procedure_preamble` at `#elif`.
STATE_COUNT +219, no new conflicts, all four corpora byte-identical. Fixture
`test/corpus/preproc_split_procedure_nested_header_test.txt` (four cases: `pa__nested.al`, no attribute, `#elif` in
both groups, the group in the `#else` arm); probes `tools/alc_probe/cases/item77/` (`--check` 0 drift). The oracle's
`split_procedure` replaces a chosen arm that is one nested group by that group's chosen arm
(`tools/config_oracle/tests/test_split_procedure_matrix.py::test_nested_header_group`, every configuration passes,
and fails without the lowering). The recognizer (`var_name_list_follows`) is unchanged. Two neighbouring shapes still
ERROR: items 82 and 83. The record below is kept as written.

**Established:** 2026-11-09, item 45 (branch `batch4/item45`). `#if X #if Y procedure Q() #else procedure Q(I: Integer)
#endif #else procedure Q(J: Code[10]) #endif begin end;` ERRORs, with or without an attribute before it; alc accepts all
four configurations (`tools/alc_probe/cases/b7b1/pa__nested.al`, recorded by B7b-1 Task 2 and listed under item 45 as
the procedure counterpart; the recognizer declines there correctly). `preproc_split_procedure` takes one level of
header arms only. 0 production sites known (not counted).

**Next step:** count production sites (`tools/corpus-grep.sh`), then decide whether `preproc_split_procedure`'s arms
may hold a nested header group; fixture from the probe.

**Owner:** unassigned.

## 78. A conditional `TableRelation` head, a shared `where`, then a conditional `else` group ERRORs — RESOLVED 2026-11-09

**Resolved on branch `batch5/item78`.** alc 18.0.41 accepts all four configurations, split and flat, of the shape
with the `;` inside the else arms (s7) or after `#endif` (s7b), and of the neighbour without the shared `where`
(s8, s8b); a plain if-head with its where then an else group (s9, s9b) already parsed and is accepted too (all under
`tools/alc_probe/cases/item29-relation-chain/`). `_table_relation_rooted` takes, after a conditional head and an
optional `where_clause`, either a plain `else_table_relation_fragment` or a group of else arms
(`_table_relation_else_group`, aliased to `preproc_conditional_table_relation`; at least one arm present, every
present arm an else fragment, `;` optional); `_table_relation_keyed_split` takes the same group with the `;` inside
the arms. An arm may itself be a nested group of else arms (probe `s11-*`, accepted in all eight configurations).
Fixtures `test/corpus/table_relation_item78_test.txt` (the four shapes, the nested arm, plus an empty group after
the shared where staying a decoration: an early draft turned that valid tree into an ERROR). The oracle: the arm's
else fragment emits the `RelationContinuation` the item-29 joins consume; `table_relation_select` lowers a nested
group arm recursively and the contract registers the `preproc_conditional_table_relation:<children>` host
(`tools/config_oracle/tests/test_table_relation.py::test_item78_*`, with a test that the where join is
load-bearing). The B7a cells of the new arm (`occ:_table_relation_else_arm:1.0`) GAP at the placements that put a
second group or an empty group around the arm's `;`, as the family's other hosts do: item 81. STATE_COUNT +152, two declared GLR conflicts (at a `#if` after the shared where the else group and a
value ending at the where both stay alive until the arm content), all four corpora byte-identical; `node-types.json`
gains `preproc_conditional_table_relation` as a child of itself (the nested arm, additive). The same else group after a conditional head of plain targets is now accepted; alc rejects
it in every configuration (AL0149, probe `s10-*`), item 44's over-acceptance, as item 75's s6. The record below is
kept as written.

**Established:** 2026-11-09, item 75's review (batch 4). `TableRelation = #if X if (..) Item #else if (..) Resource
#endif where(..) #if Y else Customer; #else else Vendor; #endif` ERRORs on main and after item 75; alc accepts all four
configurations (`tools/alc_probe/cases/item29-relation-chain/s7-conditional-head-shared-where-conditional-else.al`).
It is the cousin of probe s2b (a where arm inside an if chain with a shared else): item 75 added a shared `where` then a
plain `else` after a conditional head, not a conditional `else` group after it. 0 production sites.

**Next step:** allow a `preproc_conditional_table_relation` of `else` fragments after the shared `where` in
`_table_relation_rooted`, a fixture from the probe, and the oracle join for it.

**Owner:** unassigned.

## 79. A bare `Option` type directly followed by a group its host owns ERRORs

**Established:** 2026-11-09, B7b-1e (branch `batch5/item46e`). `procedure F(Q: Option #if X ; R: Integer #endif)`
and `procedure G(): Option #if X var I: Integer; #endif begin end;` ERROR on main and after B7b-1e; alc accepts both
configurations (`tools/alc_probe/cases/b7b1e/bare_option_then_host_group.al`, `--check` clean). `option_type` is
`prec.right(1)`: after a bare `option_keyword` the `#if` is shifted into the type's member list statically, so the
host's group reading is never explored (with members, the `#if` after the last member is a GLR fork,
`[_option_type_members]`, and the host keeps its group). An empty group there (`Q: Option #if X #endif)`) ERRORs too.
0 production sites (no `: Option` type line is followed by a `#if` line in any of the four corpora, measured by a
regex scan of every `*.al` file).

**Next step:** a GLR fork at `Option • #if` (a conflict on `option_type` without its static right-associativity
for the list arm only), measured for forks on every flat `Option A` in production.

**Owner:** unassigned.

## 80. A trailing all-empty group in a variable's `Option` type ERRORs

**Established:** 2026-11-09, B7b-1e (branch `batch5/item46e`). `V: Option A, B #if X #endif;` and
`W: Option #if X #endif;` ERROR on main and after B7b-1e; alc accepts both configurations
(`tools/alc_probe/cases/b7b1e/option_type_trailing_empty_group.al`, `--check` clean). B7b-1e's option-type list
takes an all-empty group only when more of the list follows it, so that an empty group after a parameter's,
a return type's or an interface procedure's option type stays the host's (`preproc_conditional_parameters`,
`preproc_pragma_only`, an interface `preproc_conditional`) without a GLR tie (spec
`docs/superpowers/specs/2026-11-09-b7b-1e-option-members-design.md` section 3). Allowing it last in the list was
measured: it changed those three trees (the parameter group and the interface sibling moved into the type's list;
the pragma-only group after `procedure G(): Option A, B` became an empty `preproc_conditional_var_block`, a tie
main decides by GLR version order). A variable declaration has no other owner for the group. 0 production sites.

**Next step:** a decoration slot for directive-only groups between a variable's type and its `;`
(`variable_declaration`), or a trailing empty list group allowed only where the type ends at `;`.

**Owner:** unassigned.

## 81. An `#if` group around the `;` of an `else`-group arm (item 78) ERRORs — RESOLVED 2026-11-10

**Resolved on branch `batch6/item81`, together with item 84 and the table-relation family's B7b+ `;` placements,
for COMPLETE groups only (second review round, below).** alc 18.0.41 accepts every configuration
(`tools/alc_probe/cases/item81/`, `--check` clean; s12, s13). A new rule `_table_relation_semi_group` (aliased to
`preproc_conditional_table_relation`) is a group in which every arm is present and is the relation's `;` or a nested
such group, with `#else` required. `_table_relation_terminator` (empty groups then `;`, or empty groups then such a
group) ends a relation in a new `_table_relation_branch_slot` (a relation arm; empty groups alone leave the arm open,
as a bare relation does) and in an else arm of `_table_relation_else_t_group`; at the value
`_table_relation_semi_split` is `T` then one such group, reachable from `_table_relation_keyed_split` and through
`valueRunRules`' `terminatedValue` from `_table_relation_arm_t`; after a conditional head and a shared `where`,
`_table_relation_keyed_split` also takes one such group or one `_table_relation_else_t_group`. That last rule is item
84's group: complete, every arm supplying the `;` (`else C;`, `else C` then a terminator, `;`, or a nested such
group), at least one arm an else fragment and at least one arm that item 78's group cannot take, so the two never
read the same text; its right-recursive helpers track which of the two is still owed. Item 78's
`_table_relation_else_group` is main's again (the first round's `relationArmGroupRules` generator and its `;`
filler are gone). Measured against main (final grammar, `./tools/metrics.sh --vs main`): STATE_COUNT +260 (+0.89%),
LARGE_STATE_COUNT +18, SYMBOL_COUNT +16, `parser.c` +0.42%, all four corpora byte-identical
(`tools/tree-harness.sh verify` against pre-change snapshots), no new node type (`node-types.json`:
`preproc_conditional_table_relation` gains `preproc_conditional_property_value`, the decoration, as a child). One
declared GLR conflict (`[_table_relation_else_arm, _table_relation_else_t_else]`: after a where, `#if Y else C;` opens
item 78's group or item 84's until a later arm shows which); the first round's four are gone. Speed not measured
(`perf ab` not run, by the owner's decision for this batch). Fixtures `test/corpus/table_relation_item81_test.txt`
(25 cases).

**Why only complete groups (second review, 2026-11-10).** The first round took any group whose present arms are `;`
(one arm, an empty arm), several in a row, and a `;` after them, and item 84's `;` arm in item 78's group wherever that
group stood. A group that supplies the `;` in some configurations only is a terminator in those and not in the others,
so whatever follows it (a `;`, a second group) is the property's `;` in one configuration and the body's in another:
no one tree is right. The review measured it: `T #if Q ; #endif ;`, `T #if Q ; #else #endif ;`, two `;` groups,
item 84's group plus a `;`, and item 84's group after a head whose arms end in `;` parsed clean on the branch,
ERRORed on main, and the oracle reported `discrepancy` (or a Terminator-not-last-child `cannot-validate` on a
configuration alc accepts). With complete groups the value ends inside the group in every configuration, so what
follows is the body's in every configuration (an `empty_statement`, the body's `preproc_conditional`), which is the
tree the oracle passes. The partial groups ERROR again, as on main: item 99. Acceptance measurement, with the
reviewer's instruments (a generator of 18 heads x 2 middles x 429 followers x 5 wraps x 2 hosts = 99,792 shapes,
main-built against branch-built library, then `witness.verdicts` over the newly clean field-host shapes): first round
13,222 main-clean, 0 changed, 0 newly ERROR, 5,328 newly clean, of the 3,140 field-host ones 736 with a
`discrepancy` and 740 with the Terminator-not-last-child `cannot-validate`; after this round 0 main-clean changed, 0
newly ERROR, 992 newly clean, of the 536 field-host ones 464 pass in every configuration and 72 pass in some and are
`cannot-validate: reference-error` in the others, 0 `discrepancy`, 0 Terminator-not-last-child. The 72 are item 84's
group after `#if T Item #else Resource #endif where(..)`: the configurations with the `else` arm active put an `else`
after a plain target, which alc rejects (AL0149, `o-plainhead-item84.al`), an over-acceptance (item 44). Fixtures
"(second review)" pin the body's `;` and group after a complete group and after item 84's group. The oracle: an arm's
trailing decorations and `;` group are lowered by `table_relation_select` and a `table_relation_value` hoists a `;`
group's Terminator from a whole-value arm (`whole_value_select`); the first round's `engine._lower_ordinary` rule for
adjacent `;` groups is removed (no tree has them now). `tools/config_oracle/tests/test_table_relation.py::test_item81_*`
(every configuration passes; the Terminator is load-bearing) and `test_item99_*` (the partial forms ERROR). The
relation-arm branch inside an else chain stays `unsupported-type` (debt(C1), classified). B7a (`run --only
table-relation` and `--only property-terminator`, then `report`): table-relation GAP 208 on main, 1 after the first
round, 79 now (`adjacent-compl` 39 and `trail` 39 are GAP again, plus the seed `neg_two_tables_after_else`; sep-only,
elif, nested and empty stay fixed); the first round's OVERACCEPT rows (table-relation `trail` 39, property-terminator
`trail` 6) are gone, property-terminator GAP 861 after the first round, 873 now; matrix totals GAP 6,993 on main,
6,801 after the first round, 6,846 now, CONSISTENT 11,894 / 12,086 / 12,041. Main's `adjacent-compl` and `trail` GAP
witnesses (`b7_gap_table_relation_test.txt`, `tools/alc_probe/cases/b7-audit/table-relation__{adjacent-compl,trail}__gap.al`,
their `fixture-classes.tsv` rows) are restored, three `trail` rows re-recorded from `multi-config-parse:missing` to
`multi-config-parse:error` (the same configurations ERROR, the recovery differs from main's), and the two
`*__trail__overaccept.al` probes removed. Neighbouring
shapes still ERROR: items 98 and 99. The record below is kept as written.

**Established:** 2026-11-10, item 78's B7a cells (branch `batch5/item78`). Inside item 78's group of else arms, an
empty group between the arm's relation and its `;` (`#if Y else Customer #if Z #endif ; #else else Vendor; #endif`)
ERRORs; alc accepts all eight configurations
(`tools/alc_probe/cases/item29-relation-chain/s12-else-group-arm-empty-group-before-semicolon.al`). The B7a matrix
measures the same for every placement that puts a group at the arm's `;` (`occ:_table_relation_else_arm:1.0`:
adjacent-compl, elif, empty, nested, sep-only, trail: the matrix's table-relation GAP family grows from 154 to 208
cells, 9 per placement over three measured hosts and their two variants; first-replace is CONSISTENT), the same verdicts
the table-relation family's existing `_table_relation_arm_t` cells have (B7b+). The arm is
`else_table_relation_fragment [;]` with no slot for a group before the `;`. 0 production sites (the item-78 shape
itself has none).

**Next step:** decide with the table-relation family's B7b+ GAPs (the same `;` placements after a relation in
`_table_relation_arm_t`), not alone; fixture from the probe.

**Owner:** unassigned.

## 82. An attribute inside a split-header arm before a nested header group ERRORs — RESOLVED 2026-11-10

**Resolved on branch `batch6/item82`.** The header's attribute run is one hidden rule, `_attribute_run` (`seq` form: a
bare `repeat1` is treated as a repeat of its callers and left the conflict in per-caller form); a split arm may be
`[attributes] #if group` in both `preproc_split_procedure` and `preproc_split_procedure_preamble`
(`attr-inside-arm-before-nested.al`, `attr-before-nested-preamble.al`). The two `conflicts` entries on `_procedure_header`
for this fork became `[_body_element, _attribute_run]` and `[_body_element, _action_element, _attribute_run]`, the fork
itself unchanged; `preproc_conditional_procedure_header` takes `prec(25)` like its host (a preamble arm's reduction
would otherwise tie with the nested header group at `#else`, the same choice the flat form makes, item 95). STATE_COUNT
+629, trees of the four corpora byte-identical. Fixture `test/corpus/preproc_split_attribute_before_nested_group_test.txt`.
The oracle lifts the attributes before descending (`test_split_procedure_matrix.py::test_attribute_before_nested_group`,
every configuration passes). The record below is kept as written.

**Established:** 2026-11-09, item 77 (branch `batch5/item77`). `#if X [NonDebuggable] #if Y procedure Q() #else
procedure Q(I: Integer) #endif #else procedure Q(J: Code[10]) #endif begin end;` ERRORs; alc accepts all four
configurations (`tools/alc_probe/cases/item77/attr-inside-arm-before-nested.al`). Item 77's arm is `_procedure_header`
or a `preproc_conditional_procedure_header`, and only the former takes leading attributes. Tried: an arm
`seq(repeat(attribute_item), preproc_conditional_procedure_header)` gives an unresolved conflict at `#if
attribute_item • [` between `_body_element` and the new repeat (generate suggests a conflict
`[_body_element, preproc_split_procedure, _procedure_header]`, not tried: a GLR conflict needs a perf `ab`). 0
production sites (item 77's scan skips attribute lines, so it covers this shape).

**Next step:** share one attribute repeat between the header and the group (factor `_procedure_header`'s
`repeat(attribute_item)` out into the arm), or try the conflict with an `ab`; the oracle's `split_procedure` then
lifts the arm's attributes before descending into the group.

**Owner:** unassigned.

## 83. A nested `#if` choosing a procedure header and its `var` section ERRORs — RESOLVED 2026-11-10

**Resolved on branch `batch6/item82`.** An arm of `preproc_split_procedure_preamble` is now `_procedure_preamble`
or a named `preproc_conditional_procedure_preamble` (item 77's arm choice, inlined), at any arm and nesting. STATE_COUNT
+241, no new conflicts, all four corpora byte-identical. Fixture `test/corpus/preproc_split_procedure_nested_preamble_test.txt`
(the probe, an `#elif` arm), probes `tools/alc_probe/cases/item77/nested-preamble*.al`. The oracle lowers the nested
form with `split_procedure` (every configuration passes,
`tools/config_oracle/tests/test_split_procedure_matrix.py::test_nested_preamble_group`); the flat form stays
unsupported (item 94). The record below is kept as written.

**Established:** 2026-11-09, item 77 (branch `batch5/item77`). `#if X #if Y procedure Q() var A: Integer; #else
procedure Q(I: Integer) var A: Integer; #endif #else procedure Q(J: Code[10]) var A: Integer; #endif begin A := 1;
end;` ERRORs; alc accepts all four configurations (`tools/alc_probe/cases/item77/nested-preamble.al`). It is item 77's
shape in `preproc_split_procedure_preamble`, whose arms are `_procedure_preamble` (header + var region) one level deep.
0 production sites (item 77's scan).

**Next step:** the same arm choice for `preproc_split_procedure_preamble` (a nested group of preambles), a fixture
from the probe, and the oracle's selection for it.

**Owner:** unassigned.

## 84. An `else` group whose other arm is only the property's `;` ERRORs (item 78's neighbour) — RESOLVED 2026-11-10

**Resolved with item 81** (branch `batch6/item81`), after a shared `where` only: `_table_relation_else_t_group`, a
complete group in which every arm supplies the property's `;` and some arm is only that `;` (fixtures "Item 84" in
`test/corpus/table_relation_item81_test.txt`, oracle `test_item81_*`). The same group with no `where` before it, or
with an else arm that has no `;`, still ERRORs (item 99): without a where the head's arms may already end in `;`,
and an open arm makes what follows the group config-dependent. The record below is kept as written.

**Established:** 2026-11-10, item 78's review (batch 5). `TableRelation = #if X if (..) Item #else if (..) Resource
#endif where(A = const(1)) #if Y else Customer; #else ; #endif` ERRORs on main and after item 78; alc accepts all four
configurations, split and flat
(`tools/alc_probe/cases/item29-relation-chain/s13-else-group-with-semicolon-only-arm.al`). Item 78's else group takes
arms that are each an `else_table_relation_fragment`; an arm holding only the property's `;` has no slot. It is not
item 81's shape (an empty group around an arm's `;`), and the B7a `sep-only` placement does not generate it.
0 production sites.

**Next step:** decide with item 81 and the table-relation family's `;` placements (B7b+); fixture from the probe.

**Owner:** unassigned.

## 85. A nested `#if` choosing a trigger header ERRORs (item 77's neighbour) — RESOLVED 2026-11-10

**Resolved on branch `batch6/item82`.** An arm of `preproc_split_trigger_preamble` is now `_trigger_preamble` or a named
`preproc_conditional_trigger_preamble` (item 77's arm choice, inlined), at any arm and nesting, with or without a `var`
section. No new conflicts, all four corpora byte-identical. Fixture
`test/corpus/preproc_split_trigger_nested_preamble_test.txt`, probes `tools/alc_probe/cases/item77/nested-trigger-*.al`.
The oracle lowers the nested form with `split_procedure`, building a `trigger_declaration`
(`test_split_procedure_matrix.py::test_nested_trigger_preamble_group`, every configuration passes); the flat form stays
unsupported (item 94). An attribute inside a trigger arm is not valid (AL0187 when the arm is active), so there is
no trigger counterpart of item 82. The record below is kept as written.

**Established:** 2026-11-10, item 77's review (batch 5). `#if X #if Y trigger OnRun() #else trigger OnRun() #endif
#else trigger OnRun() #endif begin end;` ERRORs on main and after item 77; alc accepts all four configurations, split
and flat (`tools/alc_probe/cases/item77/nested-trigger-header.al`). The single-level form parses as
`preproc_split_trigger_preamble`; item 77 gave `preproc_split_procedure` nested header arms, not the trigger rule.
0 production sites known (not counted).

**Next step:** the trigger counterpart of item 77 (a nested header group in the split trigger rule), a fixture from
the probe and the oracle's selection.

**Owner:** unassigned.

## 86. A caption whose first thing is a group holding only a `,` ERRORs (B7b-1d holes-lead, caption)

**Established:** 2026-11-10, B7b-1d (item 46). `Caption = #if X , #endif 'a', Locked = true;` is a B7a `caption-subfields
/ holes-lead` MIXED cell (72 cells): X=0 alc accepts, X=1 rejects (`tools/alc_probe/cases/b7-audit/caption-subfields__holes-lead__gap.al`).
A group before the text inside `caption_value` opens at a value slot shared with the whole-value groups
(`preproc_conditional_property_value`); labels got it (`labelText`), caption did not, because the value slot's empty-prefix
and whole-value readings must not change and the input is valid only with the group inactive. 0 production sites.

**Next step:** a witnessed leading group in `caption_value` (never empty, so the whole-value prefix keeps its readings), if a real shape ever needs it.

**Owner:** unassigned.

## 87. A `;` inside an arm of a caption's sub-field group ERRORs

**Established:** 2026-11-10, B7b-1d (item 46). `Caption = 'a' #if X , Locked = true; #else ; #endif` (the terminator in
the arms): alc accepts both configurations, split and flat (`tools/alc_probe/cases/b7b1d/caption_semi_in_tail_arm.al`);
the parser ERRORs, as on main. The group is a sub-field group whose arms end the property: the keyed families'
terminator debt (item 46's `_option_values_arm_t` cells, link family), not a separator placement. The report-label
and label-variable counterparts are the existing `label-declaration` / `var-declaration` GAP families.
0 production sites known (not counted). Witness: `test/corpus/b7_gap_caption_subfields_test.txt` (`Item 87: ...`, `:error`).

**Next step:** one design across the `;`-in-tail families.

**Owner:** unassigned.

## 88. A text-bearing `#if` group after a variable type that is not `Label` parses (B7b-1d over-acceptance)

**Established:** 2026-11-10, B7b-1d review. The value-slot group of a label (`labelText`) is offered on any `basic_type`,
so `A: Integer #if X 'a', Locked = true #endif ;` (and `Text[30]`, `Code[10]`, the other arm forms: any arm of the group
holding a text) goes from ERROR on main to a clean `variable_declaration` with a `preproc_conditional_label_attributes`
child and a bare `type: (basic_type)`. alc: X=0 accepts (flat `A: Integer;`), X=1 rejects (AL0104, AL0107;
`tools/alc_probe/cases/b7b1d/int_var_text_group.al`). At X=0 the oracle reports a `discrepancy`: flat has
`type_specification`, the split tree does not. The text-less form was excluded on purpose (spec 2); this one was not.
Pinned by `tools/config_oracle/tests/test_b7b1d_label_tails.py::test_int_var_text_group_over_accepted_item_88`
(a corpus case cannot carry a discrepancy). 0 production sites (not counted beyond the review's differential).

**Next step:** restrict the group to a `Label` type (needs the type-before-group fork, `A: Label` vs `A: Integer`, resolved;
not attempted).

**Owner:** unassigned.

## 90. A `;` group after a keyed pair-list value ERRORs (B7b-1c terminator cells)

**Established:** 2026-11-10, B7b-1c. `CaptionML = ENU = 'a' #if X ; #else ; #endif` (a value whose `;` stands in a group) and the same inside a
whole-value arm (`#if T ENU = 'a' #if X ; #else ; #endif #else ENU = 'b'; #endif`) ERROR; alc accepts both, split and flat
(`tools/alc_probe/cases/b7b1c/terminator_group_after_value.al`). The B7a witnesses are the five kept placements
(`adjacent-compl`, `elif`, `nested`, `sep-only`, `trail`) in `test/corpus/b7_gap_ml_pairs_test.txt` and
`b7_gap_namespace_pairs_test.txt`, 360 + 135 cells under `occ:_ml_arm_t:*`, `occ:_namespaces_arm_t:*` (role
`terminator`, 0 production sites). The same debt as the keyed families' other `_arm_t` terminator cells (B7b-1e spec section 2;
`_table_relation_arm_t`, item 84's neighbours).

The same debt at a `TextConst` host, not a B7a matrix cell: `T: TextConst #if X ENU='a'; #else DAN='b'; #endif` (the
`;` stands in every arm) ERRORs on this branch and on main; alc accepts every configuration, split and flat
(`tools/alc_probe/cases/b7b1c/textconst_semicolon_in_arm.al`). Pinned by the `:error` case "TextConst, `;` in every arm"
in `test/corpus/b7_gap_ml_pairs_test.txt`.

**Next step:** one design across the keyed `;`-after families (an arm or a value that ends in a group of `;`), not per family.

**Owner:** unassigned.

## 91. Nine or more empty groups after a keyed value: the first groups become list groups (B7b-1c, tree-shape change)

**Established:** 2026-11-10, B7b-1c review; re-measured with the CLI on branch `batch6/item46c`. `CaptionML = ENU='a'`
followed by n times `#if Y #endif` and then `;` parses with every group a sibling `preproc_conditional_property_value`
up to n=8. From n=9 the first n-8 groups are `preproc_conditional_ml_pairs` inside `ml_value_list` and the last 8 stay
siblings (0 list groups at n=1 and 8, 1 at 9, 2 at 10, 4 at 12). Measured the same at n=1, 8, 9, 10 for `Namespaces`
(`preproc_conditional_namespace_pairs`), a multi-pair value and `#if/#else/#endif` empty groups. A whole-value `#if`
before the run goes the same way: at n=9 the whole-value group and the first empty group are list groups, 8 siblings;
at n=8 none. Empty groups before the value (n=1, 8, 9, 10) are unaffected. Inside a whole-value arm: not measured. At a
`TextConst` every group after the value is a list group at any n (there is no sibling reading there).

On main (18c988e8) the input parses clean with every group a sibling, so this is a **tree-shape change on valid input**:
breaking under the rule in `CHANGELOG.md`'s header. alc accepts it, split and flat
(`tools/alc_probe/cases/b7b1c/many_empty_groups_after_value.al`). No ERROR; 0 production sites (the four corpora's
trees are byte-identical).

**Mechanism (debug log, `tree-sitter parse -d`):** at the reduce of `property` exactly 8 alternatives meet (7
`select_higher_precedence` lines) at n=8 and at n=9. At n=8 their dynamic precedences run 0 to -7 and the 0 (no list
group) wins; at n=9 they run -1 to -8 and the 0 alternative is not there, so -1 (one list group) wins. `version_count`
peaks at 4, so no parse version was dropped; the loss is at a merged stack node, consistent with the runtime's link cap
(`MAX_LINK_COUNT`; the runtime source is not in this container, so the constant was not read here).

**Pinned:** `test/corpus/strict_conditional_pair_lists_test.txt`, the six "item 91 threshold" cases (ML, Namespaces and
whole-value, n=8 and n=9). Owner ruling 2026-11-10: no grammar machinery for it.

**Owner:** unassigned.

## 92. Superlinear parse time on long `#if` runs at a keyed value (B7b-1c)

**Established:** 2026-11-10, measured by the B7b-1c review (in-process parse, not `perf ab`, host load 15-30; not
re-measured in the fix round, host load 165). A `;`-after run of whole-value groups at n=512: 2.1 ms on main, 23.4 ms on
the branch. Empty decorations before and after the value at n=128: 3.4 ms on main, 22.8 ms on the branch. Each doubling
of n costs about 3x on the branch, about 2x on main. Not reachable in production (the four corpora have no such run).
Cause not investigated.

`python -m tools.perf ab` was **not run** for this branch (12 new conflict entries, 2 `prec.dynamic(-1)` groups): the
owner skipped it for this batch, the host was overloaded. The review's rough single-thread CPU ABBA on DC was
inconclusive (median 1.05, min-ratio 0.88).

**Owner:** unassigned.

## 94. The oracle does not lower a flat split preamble (`preproc_split_procedure_preamble`, `preproc_split_trigger_preamble`)

**Established:** 2026-11-10, item 83 (branch `batch6/item82`). `split_preamble` lowers a preamble only when it holds a
nested group (items 83, 85); a flat preamble stays `lowering:unsupported-type`. Lowering it was measured: the flat
preamble's own fixtures passed, but the `end #if X ; #endif` over-acceptance witness
(`b7_gap_procedure_header_test.txt`, `procedure-header / trail`, configurations with X=1) then has a real discrepancy
(split: the procedure, then a sibling `preproc_conditional` holding an `empty_statement`; flat: the `;` is the
procedure's) and a corpus case cannot carry a discrepancy. Normalising that `;` into the procedure also flips five
SILENT witnesses of `tools/b7_audit/tests/test_silent.py` (`occ:_routine_regular_body:0.2.0@preproc_split_procedure#*`),
which record the same tree defect, so it is not done without deciding that family: a `#if ; #endif` right after a
routine's `end`.

**Next step:** decide the routine-`;` family with B7b+ (the `procedure-tail` SILENT witnesses); then drop `split_preamble`'s
guard, register the flat form and remove its `fixture-classes.tsv` rows.

**Owner:** unassigned.

## 95. A split preamble whose first arm has no `var` section and a later arm has one ERRORs

**Established:** 2026-11-10, item 83 (branch `batch6/item82`). `#if X procedure Q() #else procedure Q(I: Integer) var A:
Integer; #endif begin end;` ERRORs: alc accepts both configurations (`tools/alc_probe/cases/item77/first-arm-no-var.al`).
At `#else` the first arm's plain header is taken for `preproc_split_procedure`'s (prec 25 on the shift over the
`_procedure_preamble` reduction, resolved statically since item 77 and the same in a nested group), and the later arm's
`var` has no slot. The first arm WITH a var section parses (`preproc_split_procedure_preamble`), and a trigger's is fine
(`trigger` has no split-header rule, so its arms are preambles from the start). 0 production sites known (not counted).
The same cause covers the nested and empty-group form (item 102's second re-review, 2026-11-11): an outer split whose
first arm is a bare header and whose `#else` arm is a nested preamble group holding an empty group, a var group or a
var section ERRORs on every build, `dcec0b4f` included.

**Next step:** a GLR conflict at `header • #else` (both readings live until the arm's `var`, or reject), measured for
forks over production's split procedures; a counted site scan first.

**Owner:** unassigned.

## 96. A split preamble followed by a split body ERRORs (item 82's review)

**Established:** 2026-11-10, item 82's review (batch 6). `#if X procedure Q() var A: Integer; #else procedure
Q(I: Integer) var A: Integer; #endif #if Z begin A := 1; #else begin A := 2; #endif end;` ERRORs on main and after
batch 6, in the flat and the nested form; alc accepts every configuration, split and flat
(`tools/alc_probe/cases/item77/split-preamble-then-split-body.al`). `preproc_split_procedure_preamble` takes only
`field('body', $.code_block)` after its arms, while `preproc_split_procedure` shares `_procedure_tail`, which also
takes a split body. 0 production sites known (not counted).

**Next step:** give `preproc_split_procedure_preamble` the same `_procedure_tail` as `preproc_split_procedure`; a
fixture from the probe (flat and nested) and the oracle's selection.

**Owner:** unassigned.

## 98. Four `;`-group neighbours of item 81 ERROR

**Established:** 2026-11-10, item 81 (branch `batch6/item81`). alc 18.0.41 accepts every configuration of each
(`tools/alc_probe/cases/item81/`, `--check` clean, each probe naming this item). 0 production sites: over the 70,355 `*.al`
files of the four corpora there are 1,204 lines holding only `;` (`tools/corpus-grep.sh -P -c`) and none of them directly
follows a `#if`, `#elif`, `#else` or `#endif` line (blank and comment lines skipped; a scratch script over the same
roots), which every one of these shapes needs. Item 81's `;` groups cover the B7a placements only:

| shape | probe | tree today |
|---|---|---|
| a `;` group next to an else arm after a plain if head: `if (..) A #if X ; #else else B; #endif` | `g-mirror-plain.al` | ERROR (item 84's arm form, at a plain head) |
| an empty group before a `;` group after a plain relation: `T #if Z #endif #if X ; #else ; #endif` | `h-deco-then-semi.al` | ERROR (the empty group is the relation's own continuation, `_table_relation_semi_split` starts at the head) |
| an empty group inside an arm of a `;` group: `T #if X #if Z #endif ; #else ; #endif` | `h2-deco-in-semi-arm.al` | ERROR |
| a group of `;` arms after a conditional head with no `;` in its arms and no `where`: `#if X Item #else Resource #endif #if Y ; #else ; #endif` | `h3-nosemi-head-semi-group.al` | ERROR (the rule that would take it cannot see whether the head's arms hold `;`; offering it pulled in the body's own conditional, item 81; the B7a property-terminator cells `occ:property:9.0.4` / `8.5` at elif, nested, sep-only and trail, 24 GAP, are this shape) |

Option for the first: a mixed `;`/else arm is a `preproc_conditional_table_relation` with bare `;` arms, which forks
against `_table_relation_keyed_split`'s `head pctr`; that was not tried beyond noting the conflict shape. The fourth
needs a head rule whose arms cannot hold `;`; not tried.

**Next step:** decide with the family: `_table_relation_semi_split` taking a `_value_decoration` run, `_table_relation_semi_arm`
taking `deco ;`, and a measured conflict for the mixed arm. The probes exist.

**Owner:** unassigned.

## 99. A `TableRelation` `;` group that supplies the `;` in some configurations only ERRORs

**Established:** 2026-11-10, items 81/84 second review (branch `batch6/item81`). Item 81 takes a `;` group only when
it is complete (every arm present, `#else` required, every arm the `;`), and item 84's group only after a shared
`where` and only when every arm supplies the `;` (item 81, "Why only complete groups"). Everything else ERRORs, as on
main. Each shape below is accepted by alc 18.0.41 in every configuration (`tools/alc_probe/cases/item81/`, `--check`
clean) and pinned as a GAP witness in `test/corpus/table_relation_item99_gap_test.txt` (`:error`, listed in
`tools/deliberate-negatives.txt`; `fixture-classes.tsv` rows `debt(B7)`):

| shape | probe |
|---|---|
| two complementary groups after a plain relation: `T #if X ; #endif #if not X ; #endif` | `b-adjacent.al` |
| the same in a whole-value arm | `c-arm-adj.al` |
| the same at the `;` of an else-group arm: `... #if Y else C #if Z ; #endif #if not Z ; #endif #else else D; #endif` | `a81-adjacent.al` |
| a one-arm group then the property `;`: `T #if X ; #endif ;` | `w-onearm-then-semi.al` |
| a group with an empty `#else` then the property `;`: `T #if X ; #else #endif ;` | `w-emptyelse-then-semi.al` |
| item 84's group after a conditional if-head with no `where`: `#if T if (..) A #else if (..) B #endif #if X ; #else else C; #endif` | `w-item84-nowhere.al` |
| item 84's group with an else arm that has no `;`, then the property `;`: `... where(..) #if X ; #else else C #endif ;` | `w-item84-openarm-then-semi.al` |

The file also holds four forms alc rejects in one configuration (no `;` there, AL0104), clean on the first round and
ERROR again, so not over-accepted: `T #if X ; #endif`, `T #if X #else ; #endif`, `T #if X #elif Y ; #else ; #endif`
(probes `b-trail.al`, `b-leadempty.al`, `b-leadelif.al`) and the one-arm group at an else arm (`a81-trail.al`).
0 production sites, by item 98's measurement: every shape needs a line holding only `;` right after a directive line,
and the four corpora have none.

Why no tree: the group is the property's `;` in the configurations where an arm supplies it and nothing in the
others, so what follows it (the `;`, the second group) is the property's `;` in some configurations and the body's
in others. For the complementary pair the grammar cannot see that `X` and `not X` exclude each other (with two
independent symbols the same text puts two `;` in one configuration). Without a `where`, the head's arms may already
end in `;` (`#if T Item; #else Resource; #endif #if X ; #else else C; #endif`: X defined makes the group's `;` the
body's, which the first round got wrong). Tried and measured in the first round: taking the partial groups gives
`discrepancy` (or Terminator-not-last-child `cannot-validate`) on configurations alc accepts (item 81).

**Next step:** a tree that is right needs a configuration-aware reading of the `;`s after the value, which the
grammar cannot express; the oracle would have to accept a value whose Terminator comes from a later sibling in some
configurations. The item-84-without-where shape needs a head rule whose arms cannot hold `;` (as item 98's fourth
row). Not tried.

**Owner:** unassigned.

## 100. An empty `#if` group alone in a relation arm reads as a relation (silent wrong tree, pre-existing)

**Established:** 2026-11-10, batch 6's round-2 review of item 81. `TableRelation = Item #if Q #if R #endif ; #else
else Customer #if R ; #else ; #endif #endif`: alc accepts Q=1 (both R) and rejects Q=0 (AL0149), split and flat
(`tools/alc_probe/cases/item81/empty-group-alone-in-relation-arm.al`). The parser reads the empty `#if R #endif`
in the Q arm as a `table_relation_expression`, a relation that is not in the source, and the oracle reports
`unsupported-type` there, so it cannot catch it. Main already parses the `else Customer;` form of the second arm
clean with the same wrong tree; item 81 makes it reachable when the other arm ends in a `;` group (96 shapes in the
review's extended space). 0 production sites known (not counted).

**Next step:** an empty group alone in a relation arm must be a decoration of the arm, not a relation; decide with
item 98's `h2-deco-in-semi-arm` row, fixture from the probe, and the oracle's lowering for it.

**Owner:** unassigned.

## 101. `is` / `as` still take a `Record`, `Codeunit` or `Interface` type, not just a name (AL0111)

**Established:** 2026-11-11, state review C2 (alc 18.0.41, `tools/alc_probe/cases/is-as-type/`). After `is`/`as` alc
takes a bare name; `I is Record P`, `I is Codeunit P`, `I is Interface IFoo` are AL0111. C2 narrowed the right from
`type_specification` to `_dangling_type`, which removed the option, array, List and Dictionary forms (AL0104) but
still accepts the object-reference forms. `_dangling_type` itself cannot simply be narrowed: the typed `#if` arms
and prefixes use it too, and their trees would change; a separate name-only rule for the `is`/`as` right would not
touch them (no production file uses these forms after `is`/`as`).

**Also not accepted (an under-acceptance, review of C2):** a namespace-qualified name, `I is My.NS.IFoo`, which alc
accepts (`tools/alc_probe/cases/is-as-type/is-namespace-qualified-name-accepted.al`); main and C2 both ERROR.

**Next step:** a name-only type rule for the `is`/`as` right that takes a bare or quoted name AND a
namespace-qualified name (`My.NS.IFoo`), and drops the object-reference forms; measure its state cost.

**Owner:** unassigned.

## 102. A var-less `preproc_conditional_var_block` in a clean tree — RESOLVED 2026-11-11

**Established:** 2026-11-11, during state review C1. Every arm of `preproc_conditional_var_block` was optional, so a
group with no `var` anywhere was a var block. Between a routine header and its `begin`, an empty `#if X` / `#elif Y` /
`#else` / `#endif` group and a nested empty group (`#if X #if Y #endif #endif`) parsed clean as var-less var blocks,
and a nested empty group before `var` ERRORed; alc 18.0.41 accepts all three in every configuration
(`tools/alc_probe/cases/item102/`, `--check` clean). Over a 297-input probe grid (11 headers: procedure, return types,
`Option` returns, attribute, `local`, `;`, trigger, two split headers; 9 group shapes; 3 positions) 22 clean trees held
a var-less block, identically on main `abc77b25`, C2 `dcec0b4f` and C1; 0 of the clean fixture inputs and 0 of 70,352
clean production files did. The config oracle's `var-block-without-var` contract names the shape; C1's recovery
surfaced it on three B7a gap fixtures.

**Resolved** (built on C2 `dcec0b4f`): a var block needs a var region in at least one arm, and a `preproc_pragma_only`
arm may hold nested pragma-only groups and nothing else. The oracle's `pragma-only-with-structure` contract exempts
exactly a nested `preproc_pragma_only` (`tools/config_oracle/tests/test_representation_pragma_nesting.py`, which fails
if the exemption is widened to other `preproc_*` kinds), and the lowering registry (`contracts.py`) lists
`preproc_pragma_only:<children>` as a `splice-repeat` host (the fixture's 132 configurations validate). Measured against `dcec0b4f`: STATE_COUNT +76 (+0.26%), LARGE
+11, SYMBOL +1, `parser.c` +88,234 B; declared conflicts unchanged; `node-types.json`: `preproc_pragma_only` gains the
child `preproc_pragma_only`; fixture complete trees: 0 clean inputs changed (315 erroring inputs recover
differently, none pinned); four corpora byte-identical; probe grid: 24 wrong clean trees corrected, 9 erroring valid
inputs clean, 0 var-less blocks left. Fixture `test/corpus/item102_var_block_pragma_only_test.txt`
(33 cases). The alternative that only required `var` (no pragma-only nesting) measured +23 states on C1 but left the
nested empty group before `begin` without an owner: 9 valid inputs ERRORed.

**Correction (review of `6bf7ba5d`):** the "0 clean inputs broken" above was false. The grid had no var group next
to an empty group, and with a var block required to hold `var`, an empty group could no longer sit in a var-block run
or in a var-block arm beside a region. Six shapes alc accepts in every configuration, clean on `dcec0b4f`, ERRORed
from `6bf7ba5d` to `3591fb69` in a procedure, a procedure with a return type and a trigger: a var group then an empty
group (`#if A var V #endif #if B #endif begin`), a var group, an empty group, a var group; an if arm holding only a
nested empty group with a var `#else` or `#elif` arm; a var if arm with an `#else` holding only a nested empty group;
an arm holding a nested empty group then a var group (`tools/alc_probe/cases/item102/`, six new cases, `--check`
clean; the second var group of the three-group case is `#if not A`, since two `var` sections are AL0104). **Fixed**
on top of `3591fb69`: a var-block run starts with a var block and may then hold pragma-only groups, and every arm of a
var block may hold pragma-only groups before its region or alone; a leading pragma-only group stays the host's
(`_procedure_tail`). The declared conflict `[preproc_pragma_only, preproc_conditional_var_block]` became unnecessary
(generator warning) and was removed (parser.c byte-identical with or without it). The lowering registry lists
`preproc_pragma_only` under every routine-tail host (`contracts.py`, `traversal/policy.json`). Extended grid (25
group shapes x procedure, trigger, return type, field, file top = 125 inputs, against `dcec0b4f` and `3591fb69`): 30
erroring valid inputs clean, 0 clean inputs broken, 0 clean trees changed against `3591fb69`, 0 var-less blocks;
the 30 differ from `dcec0b4f` only where `dcec0b4f` held a var-less block. Fixture complete trees (3,861 inputs):
0 clean trees changed, 0 `has_error` flips. New fixture `test/corpus/item102_var_block_pragma_neighbours_test.txt`
(18 cases). That "0 clean inputs broken" covered only the plain routine hosts of that 125-input grid (procedure,
trigger, return type; field and file top as controls); it did not measure the split and nested preamble hosts.

**Second correction (re-review of `75ac1db3`):** in those preamble hosts an empty or pragma-only group as the first
thing after the header inside an arm (`#if A procedure P() #if B #endif #else procedure P(I: Integer) #endif begin
end;`, the trigger form, and the group followed by a var group) parsed clean on `dcec0b4f` (as a var-less block) and
ERRORed from `6bf7ba5d` on: `_procedure_preamble` and `_trigger_preamble` were `header, optional(region)`, with no
`_procedure_tail` to own a leading group (552 failing inputs in the reviewer's grid). alc accepts every configuration
(`tools/alc_probe/cases/item102/review2_pre_*.al`, `review2_nested_preamble_empty_in_arm.al`). **Fixed:** both
preambles are `header, repeat(preproc_pragma_only), optional(region)`; the same change makes the group-then-var-section
form (`... #if B #endif var V: Integer; #else ...`) parse, which ERRORed on every build. STATE_COUNT +0, parser.c
+1,365 B, no new conflict; fixture `test/corpus/item102_split_preamble_pragma_only_test.txt` (7 cases; the five flat
ones are classified `debt(C1)` in `fixture-classes.tsv` because the oracle does not lower a flat split preamble, item
94; the two nested ones validate, 16 configurations pass).

**Final grid (the re-review's generators, rerun over the parser after the second fix; A = `dcec0b4f`, B =
`3591fb69`):** 23 group shapes in 11 routine hosts (procedure, `local`, `internal`, return type, named return,
trigger, table trigger, field trigger, event subscriber, interface implementation, attributes), up to three groups
with or without a plain var section, 206,540 inputs; a random 3-4-group sample of 20,000 (seed 1); and 6,624 inputs
in 12 other templates (split procedure, split and one-armed split preamble, trigger preamble, action and request-page
triggers, event, object var, between procedures, interface, field, file top; the "event" template measured nothing:
its procedure was named `OnX`, so the groups landed in the name and every grouped input ERRORed on all builds; the
reviewer's rerun with it renamed, and with six more preamble templates, 9,936 inputs, seed 7 for the random sample,
gave the same zeros; attributed and event-subscriber procedures are covered by the first grid's hosts). In all
three: 0 inputs clean on A and
ERROR now, 0 clean on B and ERROR now, 0 clean trees changed against B, 0 var-less var blocks; the trees that differ
from A (32,741, 9,515 and, in the 6,624, 0 outside var-less blocks) are each one where A held a var-less block.
Newly clean against B: 34,141, 10,483 and 2,472.

## 103. A follow-set gate for external tokens (state review C1 spec section 7, decided after C3: deferred)

**Established:** 2026-11-11, state review C1/C3. Rule (`.claude/rules/scanner.md`, "External tokens must not follow a
construct"): an external token may open a construct or sit inside one, not FOLLOW one unless it follows it in every
host. **Gate (not built):** `tree-sitter generate --log` prints `split states A B - external token NAME` for every
refused merge whose first reason is an external token; collect the NAMEs and fail on one outside a committed
allow-list. Allow-list measured on the C1 + C3 prototype tip (146,463 split events): `continue_as_identifier`
36,330, `property_name` 16,566, `preproc_open` 8,233, `begin_keyword` 7,739, `_negative_integer` 609,
`var_attribute_open` 260, `_preproc_open_before_else` 177, `calc_formula_property_name` 57, `_directive_eol` 5,
`preproc_split_begin` 5. `preproc_close`, `_endif_mark` and `end_keyword` must not appear (`end_keyword` is not an
external since C3). Softer check: the total of external-rooted split events must not grow beyond a stated margin.
Limits: the log names only the FIRST reason per pair, so an absent name proves nothing about a token that sorts
later; the allow-listed tokens were measured as not worth internalising (`begin` −81, `#if` −264, `continue` +165,
`property_name` +290 states), not as harmless in general.

**Why deferred:** one more `generate --log` per validate run (585,088 split lines on main, streamed), plus a
self-test that needs a scratch grammar with an external follower; not small enough to add inside C3. A sketch of the
bucketing (about 30 lines) is the state review's `splitlog.py`.

**Next step:** build it as one `validate-grammar.sh` step with a committed allow-list file and the self-test.

**Owner:** unassigned.

## 104. `end` as a declared name is accepted in several positions alc rejects (pre-existing, shared with main)

**Established:** 2026-11-11, state review C3's name-position matrix
(`tools/config_oracle/tests/test_end_name_positions.py`, which pins main's `has_error` per position). Clean on main
and on C3, and alc 18.0.41 rejects each one probed (`tools.alc_probe run`, AL0104 with AL0105/AL0107/AL0114/AL0198):
a parameter named `End` (`procedure P(End: Integer)`, also in an event subscriber or publisher), a name in a variable
list (`var A, End: Integer;`), a global or `protected var` named `End`, `procedure End()`, a field `End`, an enum
value `End`, `codeunit 50100 End`. The other clean rows of the matrix (keys, fieldgroups, other object kinds, page,
report, query and xmlport names) are the same mechanism, not probed one by one. alc's lexer reserves `end` everywhere; the
grammar rejects it only where a statement starts (`statement_names`) and where the scanner's `end` clause fires (a var
section's next local declaration, a return-value name). Quoted `"End"` is a valid name everywhere.

**Next step:** decide whether this matters to a consumer; a fix reserves `end` on the declaration-name rules (each must
name `$.identifier` directly) and measures the state cost. 0 production sites known (not counted).

**Owner:** unassigned.

## 105. An `is` test as a case branch label ERRORs; alc accepts it (pre-existing, shared with main)

**Established:** 2026-11-11, review of state review C2. `case true of I is IFoo: ; end;` and
`case true of I is IFoo, B: ; end;` compile with alc 18.0.41
(`tools/alc_probe/cases/is-as-type/is-in-case-branch-label-accepted.al`, `--check` clean) and ERROR on main
`abc77b25`, C2 `dcec0b4f` and `3591fb69` alike, so C2 neither caused nor fixed it. Other expression labels parse
(`A = 1:`, `A in [1]:`, and the parenthesised `(I is IFoo):`), so the gap is the bare `is` (and presumably `as`)
expression in the case-pattern position. 0 production sites known (not counted).

**Next step:** find which case-pattern rule leaves `is_expression` out (or what in `_type_right` reads the `:`),
add it, fixture both labels with fields, measure the state cost.

**Owner:** unassigned.

## 106. An empty group after `then` before a last statement without `;` is still the then-branch at depth 0 (silent, pre-existing) — RESOLVED 2026-11-15

**Resolution (issue #44 re-review).** The measured candidate below is applied: the decoration arm is
`prec.dynamic(21)`. STATE_COUNT unchanged; the four production corpora byte-identical; over the re-review's
generator (`rv44b/gen3.py`, 111,111 inputs) every clean tree that changed against main (763) had an empty group in a
body / then / else field on main and has none now, and no clean tree on main lost its cleanness. The other slots were
checked: `else` and the `fieldedStatement` bodies already chose the decoration (their `prec.dynamic(1)` is on the
hidden branch rule's own node, which is summed, not swallowed). Fixtures: two cases in
`test/corpus/item_67_empty_group_before_body_test.txt`; probes `tools/alc_probe/cases/item67/then-last-statement-depth0.al`,
`asserterror.al`.

**Established:** 2026-11-11, review of state review C3 (finding F1). `A := 1; if C then #if Y #endif begin A := 2;
end end;` (the then-branch block is the body's last statement, no `;`): main, C1, C3 and the tip all give
`then_branch` = the empty `preproc_conditional_statement` and the block as a sibling statement, clean, so only a
tree check sees it. alc accepts both configurations (`tools/alc_probe/cases/item67/then-last-statement-depth0.al`).
The same shape inside an `#if` arm flipped to the right tree with C3 (CHANGELOG, `test/corpus/
item_67_then_decoration_in_arm_test.txt`).

**Cause:** both readings are complete with the same dynamic precedence. Item 67's decoration arm carries
`prec.dynamic(1)`, but it sits inside `if_statement`'s `prec.dynamic(20)` and the generator keeps the larger
absolute value, so both productions are 20 and GLR breaks the tie arbitrarily (with a `;` after `end` every build
already lands on the decoration reading). Parse logs (py-tree-sitter logger, scratch evidence of the review): on the
tip, at depth 0, the two versions shift into one state with equivalent `statement_block` subtrees over the same
predecessor and condense, and the runtime keeps the first version's link, the wrong reading; inside an arm C3 merges
them earlier and the later pop picks by `ts_subtree_compare` (symbol order, logged `select_earlier`), while main
kept the first link there too.

**Measured candidate fix (not applied, outside this review's work list):** the decoration arm at
`prec.dynamic(21)`. STATE_COUNT, LARGE, SYMBOL and `parser.c` size unchanged; the depth-0 shape gives `then_branch:
(code_block)`; fixture complete trees 0 clean changes and 0 `has_error` flips over 3,886 inputs; BC.History, DC,
BC28.1, BCApps-29.0 byte-identical. Not run: the oracle, B7a, the same check for `else` and the `fieldedStatement`
bodies (`while`, `for`, case branch), whose `prec.dynamic(1)` has no enclosing dynamic precedence.

**Next step:** apply it with a fixture per body slot (then, else, do, case branch) at depth 0, the full gates.

**Owner:** unassigned.

## 107. A stray `#endif` at the start of a body parses clean (over-acceptance, pre-existing)

**Established:** 2026-11-11, review of state review C3. `procedure P() var A: Integer; begin #endif A := 1; end;`
(an `#endif` with no open `#if`, depth 0, first thing in the body) parses clean on main `abc77b25`, C1, C3 and
`3591fb69`: the `#endif` is the close of a `preproc_split_block_close_after_endif`, which holds the rest of the
body. alc 18.0.41 rejects it with AL0624, and accepts the same text without the `#endif` (compiled with
`tools.alc_probe.core.compile_project`; `tools.alc_probe run` refuses the case, its resolver reports
`unbalanced-endif`, so it is not a committed case). Only input alc rejects is affected. 0 production sites known
(not counted).

**Next step:** decide whether the split close may open a body at depth 0 at all (the scanner knows the depth; the
grammar does not); a fix must keep every issue #40/#41 chain and the B7a split-block cells clean.

**Owner:** unassigned.

## 108. A split block opened by an `#elif` group, or by a bare `begin` in one arm, ERRORs; alc accepts it (pre-existing)

**Established:** 2026-11-11, review of state review C3 (its chain generator's `elifA` family, which ERRORs even with
one block). One shared `end;` after a group whose every arm opens a block: `#if not C if A then begin #elif D if G
then begin #else begin #endif Q(); end;` ERRORs on main, C1, C3 and `3591fb69`; so do the same group with an
`if .. then begin` in every arm (`#elif` is enough) and `#if not C if A then begin #else begin #endif` (a bare
`begin` in one arm). The `#if`/`#else` form with an `if .. then begin` in both arms parses (issue #40/#41's shape).
alc 18.0.41 accepts every configuration of all three (`tools/alc_probe/cases/issue40-42/split-begin-elif-else-
bare-begin.al`, `split-begin-elif-all-if.al`, `split-begin-else-bare-begin.al`, `--check` clean). 0 production
sites known (not counted).

**Next step:** find which split-begin rule (`preproc_split_if_then_begin` and its neighbours) takes only `#if`/
`#else` and only `if .. then begin` arms; widen it to `#elif` arms and a bare `begin` arm, with the oracle's
lowering for it, and measure the state cost.

**Owner:** unassigned.

## 109. An empty group after a plain var section and after a var group get two different shapes (pre-existing)

**Established:** 2026-11-11, re-review of item 102 (`75ac1db3`). The same kind of group, an empty `#if B #endif`
between a routine's var region and `begin`, has two shapes: after a plain `var V: Integer;` it is absorbed into the
`var_body` as an empty `preproc_conditional_var`; after a var group (`#if A var V: Integer; #endif`) it is a
`preproc_pragma_only` sibling of the var block. Both clean on `dcec0b4f` (where the second was a var-less var block)
and on the tip; alc accepts every configuration (`tools/alc_probe/cases/item102/empty_group_after_var_section_two_shapes.al`,
`--check` clean). A consumer that looks for directive-only groups must handle both. 0 production sites counted.

**Next step:** decide which owner is right (the var_body's empty conditional, or a pragma-only group after the
section), then make the other route produce it and measure the state cost; the oracle's lowering treats both today.

**Owner:** unassigned.

## 114. A case branch whose leading patterns are chosen by `#if` has two shapes, by its body

**Established:** 2026-11-15, issue #44 re-review (finding 3). `case X of #if Y 1, #endif 2: V(1); 3: …` with a plain
body is a `preproc_split_case_branch` (the group, then `2`, `:`, the body, the `;`). The same branch whose body is an
every-arm-`;` call (`2: V(1, #if A 1.0); #else 2.0); #endif`) cannot use that rule (its body is `_case_body_branch`
and it owns the `;`), so it parses as a plain `case_branch` whose `_case_pattern` opens with a
`preproc_conditional_case_patterns` group, clean. That tree is right in every configuration (the group's arm holds
`1` and its `,`; spliced, the patterns are `1, 2` or `2`, as in each configuration's own parse); alc accepts all
four configurations (`tools/alc_probe/cases/issue44/f1/semi_body_split_case_patterns.al`). Two shapes for one
construct, and the config oracle validates neither: `preproc_split_case_branch` is unsupported, and a pattern group
at `case_branch:<children>` is `lowering:unsupported-type`. The `preproc_split_case_extended` form with such a body
ERRORs (item 110.6).

**Next step:** one shape. Either `preproc_split_case_branch` takes the `_semi_statement` body too (a third body arm,
like `case_branch`'s), or the plain-body form becomes a `case_branch` with a leading pattern group, which changes
production trees and needs the oracle to lower a pattern group in `case_branch`. An owner decision; not measured.

**Owner:** unassigned.

## 113. Five shapes of an `#if` group around a procedure's access modifier are not covered (issue #44 F4)

**Established:** 2026-11-15, alc 18.0.41 accepts all four, split and flat, every symbol assignment
(`tools/alc_probe/cases/issue44/f4/gap_*.al`, `--check` clean); each parser ERRORs (`test/corpus/issue44_f4_gap_test.txt`,
`:error`, listed in `tools/deliberate-negatives.txt`, classified `debt(B7)` cannot-validate in
`tools/config_oracle/fixture-classes.tsv`). The covered shape is `#if A internal #endif procedure P()`
(`preproc_conditional_modifier`, +73 states, `test/corpus/issue44_f4_procedure_modifier_test.txt`).

1. **An attribute inside the arm** (`#if A [Obsolete('x')] internal #endif procedure`). Prototyped as
   `seq(repeat($.attribute_item), modifier)` in the arm: +27 states, parses clean, but the oracle reports a
   discrepancy in the configurations that take the arm: the attribute is a child of the group inside `procedure`,
   while each configuration's own parse has it as a sibling before the procedure. A correct shape needs the
   attribute outside the procedure node; not designed.
2. **The group before a split header** (`#if B internal #endif #if A procedure P() #else procedure P(I: Integer) #endif`).
   `optional($.preproc_conditional_modifier)` in front of `preproc_split_procedure` alone measured +163 states
   (the preamble and trigger variants would add more). Not in the issue; not built.
3. **An empty `#if` arm** (`#if A #else internal #endif procedure`). The generator reports an unresolved conflict
   with `preproc_conditional` at `preproc_if preproc_elif •` (the same text is an empty body-level group). It needs a
   declared conflict `[preproc_conditional_modifier, preproc_conditional]`; not measured. The author can write
   `#if not A internal #endif`.
4. **A var section's `protected`** (`#if A protected #endif var`). `var_section` holds its keyword directly,
   `procedure` holds a `procedure_modifier`; one group for both needs a shared arm rule; not prototyped.
5. **A modifier group inside an arm of a split header** (`#if A #if B local #endif procedure P() #else procedure P(I:
   Integer) #endif begin end;`; found by the F4 review, 2026-11-15). alc accepts all four configurations
   (`tools/alc_probe/cases/issue44/f4/gap_modifier_group_in_split_header_arm.al`, `--check` clean); the parser ERRORs:
   an arm of `preproc_split_procedure` holds a procedure head with an optional plain modifier, not a group. The fix
   is `preproc_conditional_modifier` as an alternative in that arm; not measured. No `:error` fixture yet (the probe is
   the witness).

**Owner:** unassigned.

## 111. A header split with a shared body exists for some members only

**Established:** 2026-11-15, issue #44 family F2 (`alc` 18.0.41; probes `tools/alc_probe/cases/issue44/f2/`, `--check`
green). `#if kind(A; X) #else kind(A; Y) #endif { body }` has a dedicated rule for the page field
(`preproc_split_field`), table field, key, `modify`, report dataitem, procedure, trigger and, since F2, the four
part-like controls (`preproc_split_part`: `part`, `systempart`, `chartpart`, `usercontrol`). It has none for `area`,
`group`, `repeater`, `cuegroup`, `fixed`, `grid`, `label` (`gap_layout_control_kinds.al`), action, action `group`, enum
`value`, report and query `column`, xmlport elements (`gap_other_member_kinds.al`). `alc` accepts every one in every
configuration because its preprocessor is lexical; the parser ERRORs, pinned by one `:error` case per kind in
`test/corpus/issue44_f2_gap_test.txt` (listed in `tools/deliberate-negatives.txt`). **Measured:** +53 states for the
five layout containers in one rule (generate only, not tested). None is in issue #44.

Two more shapes of the covered part-like controls ERROR, alc accepting every configuration (found by the F2 review,
2026-11-15; probes `--check` clean, no `:error` fixture yet, the probes are the witnesses):
- **A nested `#if` choosing the header inside an arm** (`#if A #if B part(P; SubA) #else part(P; SubB) #endif #else
  part(P; SubC) #endif { }`; `gap_nested_if_in_header_arms.al`, all four configurations): an arm of
  `preproc_split_part` holds one `_part_header`, not a group of them. The F3 precedent is an arm that may be a nested
  group (`preproc_conditional_table_field_open`); not measured here.
- **Arms of different families** (`#if A field(P; Rec.K) #else part(P; SubB) #endif { }`;
  `gap_field_and_part_arms.al`, both configurations): `preproc_split_part` takes part-like headers only and
  `preproc_split_field` page-field headers only. One rule over both header kinds; not designed.

The `chartpart` arm of `preproc_split_part` has its own probe (`chartpart_header.al`, both configurations accepted).

**Next step:** one rule of the same form as `preproc_split_part` when a report asks for a kind; each new host needs its
B7a registry row, its `traversal/policy.json` entry and a `contracts.py` registration.

**Owner:** unassigned.

## 112. A header-and-`{` split with the body after `#endif` exists for table fields only

**Established:** 2026-11-15, issue #44 family F3 (spec `2026-11-15-issue44-f3-field-open-arms.md`; prototypes on
branch `issue44/prototypes`). `preproc_split_table_field_open` takes `#elif` / `#else` arms that each open the field
(`field(...) {` in every arm, the shared body after `#endif`; +22 states, LARGE +0, no declared conflict). The same
shape for any other construct still ERRORs, and alc 18.0.41 accepts every configuration of each
(`tools/alc_probe/cases/issue44/f3/gap_other_kinds_brace_in_arm.al` and `page_field_brace_in_arm.al`, `--check`
clean): a page field, a group, a usercontrol, an action, a key, an enum value. One `:error` witness per kind:
`test/corpus/issue44_f3_gap_test.txt` (in `tools/deliberate-negatives.txt`). 0 production sites known (not counted).

**Part B, the page field (measured on the prototype, commit `1c47dfa4`, not landed):** `preproc_split_field_open`
with `page_field` taking the shared `_field_header` costs **+45 states** (LARGE +18, SYMBOL +3, `parser.c`
+113,096 B) and **removes** the declared conflict `[page_field, _field_header]` (the generator reports it
unnecessary). Why `page_field` must take `_field_header`: with the header inline, `field(A; B) • {` is a shift (the
page field's body) against a reduce (`_field_header` for the open arm), and the declared conflict would turn it into
a GLR fork over the body of the first field of every `#if` arm in every layout (reasoned from the generator's
rules, the inline variant was not built). Moving the header out of `page_field` **retires eleven B7a keys**
(`occ:page_field:3`, and `bnd:page_field:source:start` / `:end` for five host groups each). Their live keys
(`occ:_field_header:3`, `bnd:_field_header:source:*`) already carry the host `preproc_split_field`, which the retired
keys never covered, and `_alias_problem` in `tools/b7_audit/registry.py` refuses an alias whose live key covers such
a host. So part B needs **the alias rule in `tools/b7_audit/registry.py` extended** (a host that existed under the
live key before the alias is not a new claim), or the eleven rows re-keyed with fresh evidence from a B7a `run`.
That changes the audit's invariants: **an owner decision**, not made here. Registration on the prototype: policy
`assembler` plus a `witnesses.tsv` row, `register("preproc_split_field_open", "unsupported")`, and
`"preproc_split_field_open:source"` beside `"preproc_split_field:source"` in the hosts of
`preproc_conditional_operand`; `page_field` trees were byte-identical on the four corpora.

**Group, usercontrol, action, key, enum value:** not designed. Item 10 measured the layout containers whose body is a
layout body at +835 to +2,270 states (2026-09, before state review C1; not re-measured), because there the arm shares
its whole prefix with a complete `add*` modification; a table field's arm did not (the one-arm rule had already paid
for it). Expect each kind to need its own measurement.

**Next step:** the owner decides the B7a alias rule; then land part B from the prototype and re-run the gates of the
F3 spec section 12. For the other kinds, measure each before deciding.

**Owner:** unassigned (part B waits on the owner's decision about `_alias_problem`).

## 110. A call closed inside `#if` arms: only `[arguments] ) [;]` is represented

**Established:** 2026-11-15, issue #44 family F1 (spec `2026-11-15-issue44-f1-call-close.md`, prototype branch
`issue44/prototypes`). `preproc_split_paren_close` covers one argument list closed in every arm, each arm
`[arguments] ) [;]`, the `;` in every arm or in none (fixture `test/corpus/issue44_f1_paren_close_test.txt`, 20
cases, every configuration `pass` in
the oracle). alc 18.0.41 accepts every configuration of each shape below
(`tools/alc_probe/cases/issue44/f1/gap_call_close_crossing.al`, `--check` clean); each ERRORs visibly, pinned as
`:error` witnesses in `test/corpus/issue44_f1_gap_test.txt` (a deliberate negative):
1. **Two or more `)` in an arm** (`exit(F1( #if A 1)); #else 2)); #endif`, P2; `V(1, F1( #if A 1)); #else 2));
   #endif`, P4): the outer list loses its `)` to the inner list's group. A context-free rule needs one set of call /
   argument-list productions per depth and per host (`exit(`, a nested call, a subscript). Not prototyped; expect a
   cost of the order of this family's +307 states per depth.
2. **More of the statement inside the arm**: `) > 1 then` (P3), `) + 1;` (P5), a second statement after the `;` (P6).
   The arm crosses the expression or the statement, item 57's class.
3. **An operator tail before the `)`** (`V(1, 2 #if A + 1); #else ); #endif`, P8): list spanning plus closing, item
   57's "list spanning" neighbour. This ERROR is also the witness that the two arm shapes are in place: one
   permissive arm shape (+276 states instead of +307) read `+ 1` as a comma-less unary argument, silently.
4. **No `#else`** (`tools/alc_probe/cases/issue44/f1/gap_call_close_no_else.al`): the configuration that takes no arm
   has no `)`, and alc rejects it (AL0104, AL0301). Not a gap.
5. **Only some arms carry the statement's `;`, then a `;` after `#endif`** (`Foo(1, #if A 3) #else 4); #endif ;`,
   and the assignment form; `tools/alc_probe/cases/issue44/f1/gap_mixed_arm_semi.al`, two `:error` cases of the gap
   fixture). The `;` after `#endif` is the call's terminator in one configuration and an empty statement in the
   other, so no one tree is right in both: the item 99 situation for statements. The first F1 design took the arm
   `;` as optional and read the shared `;` as the terminator, a wrong clean tree where the active arm has a `;` (the
   review's differential: 1,468 `discrepancy` shapes; 844 with a `;` in every arm, now covered, 624 mixed). Since the
   review the `;` is in every arm or in none: every arm makes the call a whole statement (or an assignment's whole
   right, through `semi_call_expression`; no subscript callee `X[1](..)`, which ERRORs), and the `;` after `#endif`
   is an `empty_statement` (fixtures "every arm carries the semicolon ..." in `issue44_f1_paren_close_test.txt`);
   mixed arms ERROR, as on main.
6. **Bodies (fixed in the issue #44 fix pass, 2026-11-15).** The every-arm-`;` call was reachable only through
   `_statement`, so as the body of `if … then`, `else`, `while`/`for`/`foreach`/`with … do` or a `case` branch it
   ERRORed although alc accepts every configuration (review probe, now
   `tools/alc_probe/cases/issue44/f1/semi_arms_in_bodies.al`). Now `_semi_statement` (grammar.js) is the call, its
   assignment, and hidden `_semi_*` variants of those statements whose body is a `_semi_statement` (aliased to the
   plain names), reached through `_statement`'s semicolon-free route and as a `case_branch` body with no `;` of its
   own, so a `;` after `#endif` stays an `empty_statement` at every depth; item 67's directive-only decoration before
   such a body is included (without it `while C do #if X #endif V(…);…` read the empty group as the body and the
   call as a sibling, clean and wrong, on the integration branch). An every-arm-`;` then-branch followed by `else`
   ERRORs: alc rejects the `;` before `else` (AL0110, `negative_semi_then_before_else.al`, a deliberate negative in
   `issue44_f1_gap_test.txt`); a second `;` after such a case branch ERRORs too (AL0104,
   `negative_case_branch_second_semi.al`). The review's differential (`rv44f1/tools/gen.py`, `gen2.py`, against main
   `f8c6d8b6`): 0 trees clean on main changed or ERROR; newly clean 93,264 → 103,716 shapes, oracle 0 `discrepancy`.
   Cost +230 states over the integration commit.
   **Corrected by the re-review (2026-11-15).** The statement above that an `asserterror` body still ERRORed was
   wrong: `asserterror` took `_statement_inner`, so the call alone ERRORed, but over a compound body
   (`asserterror while C do #if D #endif V(…);… Bar();`) the plain `while` read the empty group as its body and the
   call as a separator-less sibling, clean and wrong (78a59e78 and bc862313; main ERRORs). The re-review's generator
   (`rv44b/gen3.py`, 111,111 inputs) found 1,028 such asserterror shapes. Now `_semi_asserterror_statement` (aliased
   to `asserterror_statement`, its body a decorated `_semi_statement`) is in `_semi_statement`, and the plain
   `asserterror` takes item 67's decoration; probes `tools/alc_probe/cases/issue44/f1/asserterror_semi_bodies.al`,
   `tools/alc_probe/cases/item67/asserterror.al`. Over gen3 against main the tip has 0 clean trees with a
   directive-only group in a `body` / `then_branch` / `else_branch` field (main: 763, all changed to the right
   reading), 0 clean trees on main lost, 0 other clean trees changed. +9 states.
   **The `#if`-split case branch:** `preproc_split_case_extended` with such a body ERRORs (alc accepts). The
   `preproc_split_case_branch` shape (a pattern group before the branch's pattern) parses clean, as a plain
   `case_branch` whose `_case_pattern` starts with a `preproc_conditional_case_patterns`: right in every configuration,
   but a second shape for the construct, item 114.
7. **A `#if` group around or at an arm's own `;`** (B7a, the `terminator` cells of `occ:_paren_close_cont_semi_arm:2`
   and `occ:_paren_close_lead_semi_arm:2` at `semi_argument_list`; full run 2026-11-15). Every placement is GAP: alc
   accepts every configuration and the parser ERRORs. Two kinds: (a) every configuration still has the arm's `;`
   (`Foo(1, 2 #if TPL ) #if X ; #else ; #endif #else ); #endif`: sep-only, elif, nested, adjacent-compl, the `)` too
   in first-replace; an empty group before the `;`, empty) — representable only by a `;`-group alternative at the end
   of both semi arm shapes, which the oracle, the B7a census and the traversal policy would each need registered;
   not built, no use known; (b) some configuration loses it (trail: `) #if X ; #endif`), which is shape 5 (mixed
   arms): no tree is right in every configuration. Witnesses: `tools/alc_probe/cases/b7-audit/arguments__{adjacent-compl,elif,first-replace}__gap.al`
   and five `:error` cases "… an every-arm-`;` arm's terminator …" in `test/corpus/b7_gap_arguments_test.txt`
   (classified `debt(B7)`). The matrix's nested and trail rows cite `arguments__{nested,trail}__gap.al`, whose slug
   is taken by the older B7b-2 witnesses of the same family and placement (`report.witness` derives the file from
   family, placement and kind); the corpus cases above are this group's witnesses. The empty and sep-only groups
   gained these cells with their old representative.

Two over-acceptances of the covered shape are recorded in item 44 (a trailing `,` before an arm's `)`; an empty arm
after a `,`).

**Next step:** what would fix 1 to 3 in general is a configuration-aware parse (parse each configuration, merge the
trees), the answer already recorded in items 10 and 57. The issue's reporter has 592 failing files and five example
shapes; before building any of these, ask for the count per shape once a build with F1 to F4 exists.

**Owner:** unassigned.

## 115. A split interface header with `extends` ERRORs; alc accepts it (pre-existing, found in issue #43's review) — RESOLVED 2026-12-25

**Resolved** (issue #46; probes `tools/alc_probe/cases/issue46/`, fixture `test/corpus/issue_46_split_interface_extends_test.txt`).
`_interface_header`, `extends` list included, is one rule shared by `interface_declaration` and the split header. A second defect
sat behind it: a split interface's body was a `declaration_body`, which has no bodiless procedure, so `procedure S(): Integer;`
ERRORed with or without `extends`. A header group of interfaces only now has an `interface_body`; a group that mixes kinds (alc
accepts `#if X codeunit 50100 A #else interface B #endif { }`) keeps `declaration_body`. The original finding follows.

**Established:** 2026-11-18 (alc 18.0.41, probe `tools/alc_probe/cases/issues43/i43_split_header_extends.al`, `--check`
clean: accepts both configurations, split and flat; `tree-sitter parse` gives 3 ERROR/MISSING nodes, identical on main).
`#if X interface IBar extends IFoo, IBaz #else interface IBar extends IFoo #endif { ... }`: the interface arm of
`_object_header` has no `extends` clause, so a header torn across `#if` arms cannot carry the parent list. Issue #43
fixed the list inside one header (qualified names, commas, `#if` groups between parents), not this split.
**Fix shape:** give the interface arm of `_object_header` the same `extends` list (`strictListBody` is inlined per host;
a second host means a second B7a key set and an oracle `FAMILIES` host). **Owner:** unassigned.

## 116. An attribute cut by `#if` through its brackets: shapes and sites `preproc_split_attribute` does not cover (issue #52)

**Established:** 2026-12-13 (alc 18.0.41, probes in `tools/alc_probe/cases/issue52/`, `--check` clean).
Issue #52 added `preproc_split_attribute` at object-body level (the `_body_element` choice, before procedures and
triggers) in two forms: the *tail* form (`[Name`, optionally `(` and `arg ,` shared; every arm completes the attribute)
and the *head* form (every arm opens it, stopping after the name, after `(` or after `arg ,`, all arms at the same
kind of point; a shared tail closes it). `#else` is required, as for `preproc_split_paren_close` (item 110 point 4).
Not covered, each ERRORs (witnesses in `test/corpus/issue52_split_attribute_gap_test.txt`, listed in
`tools/deliberate-negatives.txt`):

1. **Other sites.** Fields, keys, parameters, enum values, report dataitems and var sections still take only a whole
   `attribute_item`. A variable attribute `[NonDebuggable #if X ] #else ] #endif Secret: Text;` is accepted by alc in
   every configuration (`deferred-var-attribute.al`) and ERRORs; it is behind `VAR_ATTRIBUTE_OPEN`, whose lookahead
   (`var_name_list_follows`) would have to read past the group as well.
2. **Arms that stop at a different point**: a cut after an argument, the arms starting with `,` or `)`
   (`[IntegrationEvent(false #if X , false)] #else , true)] #endif`, `gap-arm-after-argument.al`, accepted), or arms
   of one group stopping at different kinds of point. The tail form would need `preproc_split_paren_close`'s second
   arm shape (`_paren_close_cont_arm`).
3. **A group nested in an arm** of a split attribute (`gap-nested-group.al`, accepted).
4. **Shared text on both sides other than the two forms** (a head-form arm followed by a further cut).
5. **No `#else`** (`no-else.al`): the configuration that takes no arm leaves the attribute open; alc rejects it
   (AL0104), so the ERROR is correct; the configuration with the arm alone is valid.

The oracle does not lower the node (`register("preproc_split_attribute", "unsupported")`, milestone 3).
**Fix shape:** 1 is a second host per site (the arms as in `preproc_split_attribute`, plus the scanner lookahead for
var sections); 2 and 3 are further arm shapes, each measured for states (the fix cost +291). No production file in
BC.History has any of these shapes. **Owner:** unassigned.

## 117. Namespace-qualified object names: what issues #47-#51 left (sites, a single Implementation pair, X:: without parentheses)

**Established:** 2026-12-13 (alc 18.0.41, probes in `tools/alc_probe/cases/issue47-51/`, `--check` clean, 20 cases).
Issues #47-#51 made a dotted object name one `qualified_name` after `X::` (`database_reference.table_name`), as a part
or usercontrol `source`, and in a multi-pair `Implementation` / `DefaultImplementation` list; a part source may also be
a page number. What is left:

1. **RESOLVED 2026-12-13 (IMPL-01, `c0b033d3`; probes `18a3f47c`, `tools/alc_probe/cases/impl-01/`).** The three
   names are keyed (`IMPLEMENTATION_PROPERTY_NAME`), their value is `implementation_value_list` only, and the list
   left the generic `_property_value`: the pair is an `implementation_value` with `qualified_name` fields, and
   `Visible = A = B;` is a comparison again. Both `prec.dynamic`s are gone. Production delta: exactly the two
   `FeatureToUpdateBaseApp.EnumExt.al` sites (BC28.1, BCApps 29.0), wrong before; BC.History and DC byte-identical.
   Fixtures `test/corpus/impl01_keyed_implementation_test.txt` and its negative twin. The original record:
   **A single qualified Implementation pair is a comparison.** `Implementation = KA."I" = "Impl";` parses as
   `property_expression` (a comparison of member accesses), not `implementation_value`. Only the property name tells
   it from `StyleExpr = Rec."Related Table ID" = SourceTableId;` (18 production lines of that shape in the four
   corpora), so the dotted name carries `prec.dynamic(-2)` and the comparison wins a one-entry value. Pinned in
   `test/corpus/issue47_qualified_implementation_test.txt`. No production file has a qualified Implementation pair.
   **Fix shape:** key `Implementation`, `DefaultImplementation`, `UnknownValueImplementation` as a scanner property
   family (the compiler's names, as `TableRelation`), which also ends the bare `Visible = A = B;` mapping reading.
2. **A qualified Implementation name rooted at a keyword word** (`System.Foo."I" = System.Impl, ...`) ERRORs: the
   first segment is a value-start head (`_implementation_head`), and adding `keyword_as_identifier` there (+25 states)
   did not reach `System`, which lexes as `system_keyword` at a value start. Not probed with alc (the namespace would
   need the System app's symbols).
3. **`X::Name.Member` without parentheses.** alc accepts `Database::T.ToText` and `Database::KA.T.ToText`
   (`xref-member-noparens.al`, Integer's `ToText`); the grammar reads the last segment as part of the name (a call
   with parentheses is read right: the name fork dies at `(`). Only symbol lookup can tell. Pinned in
   `test/corpus/issue48_50_qualified_object_reference_test.txt`; no production file has a member after `X::Name`.
4. **Over-acceptance in a split part header.** `_part_header` (`preproc_split_part`, issue #44 F2) takes the union of
   the four kinds' sources, so a chartpart or systempart arm accepts a qualified or numeric source, which alc rejects
   (AL0104, `chartpart-qualified.al`, `chartpart-number.al`, `systempart-number.al`). The plain sections are exact.
5. **Other sites that take an object name** (parsed on the branch, accepted by alc in `other-sites-qualified.al`):
   - `SourceTable = KA.T;`, `TableNo = KA.T;`: a generic property, the value is a `member_expression`, not a
     `qualified_name`.
   - `RunObject = page KA.P;`: `object_reference_value` holds the segments as two bare unfielded identifiers.
   - `Record KA.T`, `Codeunit KA.X`, `Enum KA.E`, `Interface KA.I` types: one `reference:` field per segment
     (`record_type`'s form, issue #36's note), no `qualified_name` node.
   - `I is KA.I` / `I as KA.I`: ERROR (item 101, `is-namespace-qualified-name-accepted.al`).
   - `TableRelation = KA.T`, `implements KA.I`, `extends KA.T`: correct (`qualified_name`).

**Owner:** unassigned.

## 118. Report dataitem braces split by `#if`: three neighbours of alsem's two shapes still ERROR

**Established:** 2026-12-27 (alc 18.0.41 accepts each in every configuration, `--check` clean; `tree-sitter parse` gives
ERROR/MISSING), probes in `tools/alc_probe/cases/split-dataitems-limits/`. The two shapes alsem reported, and a closing brace
in both arms of one `#if`/`#else`, parse (`tools/alc_probe/cases/split-dataitems/`, `test/corpus/split_dataitem_braces_test.txt`).

1. **The two shapes on one dataitem** (`open_then_close.al`): every arm opens it
   (`preproc_split_report_dataitem_open_over_endif`), which then takes only a plain `}`, not a run of closing groups.
2. **The same after a split header** (`header_then_close.al`, `preproc_split_report_dataitem_header`).
3. **A closing group with `#elif`** (`close_elif.al`): `preproc_split_report_brace_close` has `#if` and `#else` only.

**Fix shape:** the `choice('}', repeat1($.preproc_split_report_brace_close))` of `report_dataitem` on the two split forms,
and an `#elif` arm in the closing group; the oracle's `report_brace_owner` and `report_group_close` need the same. Not tried,
so the state cost is unknown. **Owner:** unassigned.

## 119. Object headers split by `#if`: the neighbours of alsem's spellings that still ERROR

**Established:** 2026-12-27 (alc 18.0.41 accepts each in every configuration, `--check` clean; `tree-sitter parse` gives
ERROR/MISSING), probes in `tools/alc_probe/cases/split-extension-header-limits/` and `split-header-parts-limits/`. The
reported spellings parse (`split-extension-header/`, `split-header-parts/`, `test/corpus/split_extension_header_test.txt`,
`split_header_parts_test.txt`): whole headers, with or without the `{`; the name; number and name; `extends` and the base;
the base alone.

1. **Several groups in a row for one part** (`base_groups.al`, `name_twice.al`, `open_twice.al`): each part slot takes one
   group. Only whole headers without the `{` may repeat.
2. **The opening brace in the arms of an interface header** (`open_interface.al`): `_object_header_open` has the headers
   with a `declaration_body` only; an interface's body is another rule.
3. **Other cuts of the header** (`id_only.al`: only the number; `name_extends.al`: name, `extends` and base): no rule.

**Fix shape:** a run of groups per slot, an interface twin of the open form, one more group rule per cut. Not tried, so the
state cost is unknown. No production site is known for any of them. **Owner:** unassigned.

## Longer-lived proposals, tracked separately

- [`python-bindings-modernization.md`](python-bindings-modernization.md) — the
  Python bindings still return a raw pointer via `PyLong_FromVoidPtr`; modern
  `tree-sitter` (0.24+) expects a `PyCapsule`. Written against `tree-sitter==0.25.2`
  as used by `code-graph-rag`.
- [`improvements-for-owned-ir-consumer.md`](improvements-for-owned-ir-consumer.md) —
  proposals from a downstream consumer that lowers the CST into an owned IR, made against
  v3.0.1 (`eeb2839`). **Closed 2026-10-01:** all four issues are fixed; the
  header gives the commits and the evidence. Item 22 is the one consistency follow-up.
- [`history-scanner-token-drop-v3.3.0.md`](history-scanner-token-drop-v3.3.0.md) —
  **historical.** The byte-gap measurement taken against the released v3.3.0 tag
  that started the losslessness work. Kept because the *method* is reusable, not
  because the numbers are current; 4.0.0 fixed the classes it describes.
