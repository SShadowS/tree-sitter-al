# Changelog

All notable changes to `tree-sitter-al` are documented here.
Format loosely follows [Keep a Changelog](https://keepachangelog.com/); the project
uses [Semantic Versioning](https://semver.org/) where the parse-tree shape is the
public API — a change to node structure or field names is a **major** bump.

## [Unreleased]

- **`#if` around parts of an object header; readers of `object_id` / `object_name` must act.** Four legal shapes
  gave an ERROR and now parse (`tools/alc_probe/cases/split-header-parts/`). **`object_id` and `object_name` can now
  be missing as direct children of an object declaration**: a reader that looks only there gets no name, where it
  used to get one arm's name and an ERROR node. Read an object's name in this order:
  1. The declaration's `object_name`. If it is a `preproc_conditional_object_name`, the names are the `object_name`
     fields of that node, one per arm; `object_id` is where it always was.
  2. No `object_name` field: look for a `preproc_conditional_object_id_name` child. It holds one `object_id` and one
     `object_name` per arm, in source order, each after its arm's `preproc_if`, `preproc_elif` or `preproc_else`.
  3. A `preproc_split_declaration` holds whole headers, as before; now also when each arm has its own `{`.

  An extension's base: `base_object` on the declaration as before (a name, a number or a
  `preproc_conditional_base_object`), otherwise a `preproc_conditional_base_clause` child with one `extends_keyword`
  and one `base_object` per arm. A reader that wants one name can take the first arm's.

## [5.4.0] — 2026-11-18

Fixes GitHub issues #43 and #45.

- **A lone CR ends a line (issue #45).** alc 18.0.41 ends a line at `\n`, `\r\n` or a lone `\r`; the scanner ended a
  directive line only at `\n`, so in a CR-only file an `#if` never ended and the file was one ERROR, and the `//`
  comment token ran to the end of the file, so a CR-only header comment swallowed the whole file with no error at
  all. Every scanner line-end test now goes through one helper (`at_line_end`: `\n`, `\r\n` as one, or a lone `\r`):
  `_directive_eol` (empty, just past a lone `\r`; a CRLF still gives the old `\n` token), the `#` gatekeeper's line
  checks (a malformed directive on a CR-only line is still `_malformed_directive`, covering the same bytes as on its
  LF twin, so the recovery is the LF twin's), the issue #39 empty-group-before-`else` lookahead,
  `var_name_list_follows` and the other lookaheads. The helper only peeks: a first version consumed a lone `\r`, and
  the `#if` checks then read the next line as the rest of the `#if` line (an empty `#if` group before `else` lost its
  `else`, a malformed line's error ran over the next statement); a generated differential of 956 directive-heavy
  snippets now gives the LF twin's tree for every CR variant. `comment` is `//[^\r\n]*\r?`, so a CRLF comment keeps its range, `\r` included; a text literal or
  quoted identifier no longer spans a lone `\r` (alc AL0360/AL0361). alc compiles the repros (the `#if` file with the
  symbol defined and undefined, the header comment, a comment in a body, and every positive case of
  `test/corpus/cr_line_ends_test.txt`) by direct compiles of the CR-only bytes: `tools/alc_probe` reads cases with
  universal newlines and cannot carry a lone CR. Every tree of an LF or CRLF file is byte-identical (tree-harness on
  BC.History, DC, BC28.1 and BCApps-29.0; every fixture), and every CR-only fixture parses to the same tree as its LF
  twin. A trailing `//` comment on an `#if`/`#elif` line takes its lone `\r`, so the scanner emits that one comment
  itself as the line's terminator (new hidden external `_directive_cr_comment`, aliased to `comment`, so the tree is
  the LF twin's). `node-types.json`: `preproc_if` and `preproc_elif` list `comment` as a child (`preproc_if`'s
  children become `multiple`); an LF or CRLF tree is unchanged, where the same comment is an extra in the same place.
  The config oracle's resolver ends a line at a lone CR too. Line/column points in a CR-only file stay on row 0:
  tree-sitter counts rows at `\n` only.

- **A qualified name, or a comma list of parents, after an interface's `extends` (issue #43).**
  `interface IBar extends My.Ns.IFoo` left an ERROR, and so did `interface IBar extends IFoo, IBaz`; alc
  18.0.41 accepts both on runtimes 15 and 18 (`tools/alc_probe/cases/issues43/`). `extends` now takes a comma list of
  parents, each a plain name or one `qualified_name` node (the `_object_name_ref` shape of #36). A single plain
  parent keeps its tree byte-identical. `node-types.json`: `interface_declaration.extends_interface` becomes a
  **multiple** field and gains `qualified_name` (it was already optional on the host). An empty
  `interface I extends { }`, which alc accepts, now parses with no `extends_interface`. The list is a B7b-1
  strict conditional list, as `implements` is: `#if`/`#elif`/`#else` groups are accepted at any separator and as
  the first parent (alc accepts all of them, split and flat). A group is a new `preproc_conditional_extends`
  node whose parents carry `extends_interface`; it is a new node type in `node-types.json`, and the config
  oracle validates every configuration (family `extends`). No existing tree changes (four corpora).

## [5.3.0] — 2026-11-16

Fixes GitHub issue #44 (five shapes where `#if` splits a call, a part/usercontrol header, a field's opening brace or
a procedure modifier). Released as a minor version by the owner's decision: the consumer-visible node-type changes are
new node types, `id`/`name`/`type` on `preproc_split_table_field_open` becoming multiple and optional, and
`asserterror_statement` taking a `preproc_conditional_statement` child. Tree changes on valid input are corrections of
wrong trees on main, at 0 production sites.

### Added

- **`preproc_conditional_modifier`: an `#if` group around a procedure's access modifier (issue #44, repro 5).**
  `#if V16 internal #endif procedure A()` ERRORed; alc 18.0.41 accepts every configuration
  (`tools/alc_probe/cases/issue44/f4/`). The group is an **unfielded** first child of `procedure`, like
  `preproc_conditional_return` in the return slot; each arm's modifier is `modifier:` on the group (multiple, an
  `#elif`/`#else` arm may be empty); a nested group is a `preproc_conditional_modifier` child. An attribute before the
  group stays a sibling `attribute_item`. **Consumer note:** when a group stands in the slot, `procedure.modifier` is
  absent, so a consumer that reads only `procedure.modifier` sees a public procedure in every configuration; splice
  the active arm into the procedure's children to get exactly the flat tree. 0 production sites changed (all four
  corpora byte-identical); +73 states (+0.43%). Not covered, recorded as deferred item 113: an attribute inside the
  arm, the group before a split header or inside one of its arms, an empty `#if` arm, and a var section's `protected`.
- **`preproc_split_part`: an `#if` group choosing a `part`, `systempart`, `chartpart` or `usercontrol` header, the body
  after `#endif` (issue #44, repro 3).** `#if V24 usercontrol(Logo; A) #else usercontrol(Logo; B) #endif { }` ERRORed;
  alc accepts every configuration (`tools/alc_probe/cases/issue44/f2/`). The new node holds each arm's header pieces as
  direct children (`name:`, `source:`, one per arm, like `preproc_split_field`) and the shared body as `body:`; an arm's
  kind is its keyword child (`part_keyword`, `systempart_keyword`, `chartpart_keyword`, `usercontrol_keyword`), read per
  arm because arms may differ in kind. The `chartpart` arm has its own probe (`chartpart_header.al`). 0 production
  sites changed (the four corpora are byte-identical). +85 states.
  Header splits for `area`, `group`, `label`, `grid`, `fixed`, `cuegroup`, `repeater`, action, enum value, report and
  query `column` and xmlport elements are still not covered: deferred item 111, pinned by `test/corpus/issue44_f2_gap_test.txt`.
  Nor are a nested `#if` choosing the header inside an arm, or arms mixing a page `field(...)` and a `part(...)`
  header (item 111, alc probes).
- **A table field whose header and `{` are chosen by `#if` / `#elif` / `#else` parses (issue #44, repro 4).**
  `preproc_split_table_field_open` takes `#elif` and `#else` arms that each open the field, and an arm may be a nested
  `#if` group (new node `preproc_conditional_table_field_open`). Each arm's own `body` (the properties inside its `{`)
  and the shared body after `#endif` are all `body:` children of the node (a nested group's arms keep theirs on the
  nested node); **the shared body is the `body` that starts
  after `preproc_endif`**, so compare positions: when nothing is shared (`#if A field(..) { #else field(..) {
  InitValue = 1; #endif }`) the last `body` is the `#else` arm's own, and there is no shared one.
  alc accepts every configuration (`tools/alc_probe/cases/issue44/f3/`). Before, the `#else` form ERRORed. The
  one-arm form (Microsoft's removed-field blocks) gives the same tree as before; no production tree changed (all four
  corpora byte-identical). +22 states. The same shape for a page field, group, usercontrol, action, key and enum
  value still ERRORs: deferred item 112 (the page field needs an owner decision on the B7a alias rule).

- **A call whose closing `)` (and the statement's `;`) sits in every `#if` arm parses: `preproc_split_paren_close`
  (issue #44, repros 1 and 2).** Both ERRORed; alc 18.0.41 accepts every configuration
  (`tools/alc_probe/cases/issue44/f1/`). Each arm holds the list's last arguments, the `)` and, when the call ends a
  statement, that statement's `;`:

  ```
  Rec.Validate("Quantity per",            (call_expression function: (member_expression ...)
  #if V19                                    arguments: (argument_list (quoted_identifier)
    Rec.CalcBOMQuantity(1));                   (preproc_split_paren_close (preproc_if ...)
  #else                                          (call_expression ...) (preproc_else)
    Rec.CalcQuantityFromBOM(1));                 (call_expression ...) (preproc_endif ...))))
  #endif

  Foo(1, 2                                (call_expression function: (identifier)
  #if V21                                    arguments: (argument_list (integer) (integer)
    , true);                                   (preproc_split_paren_close (preproc_if ...)
  #else                                          (boolean) (preproc_else) (preproc_endif ...))))
    );
  #endif
  ```

  Consumer contract, per configuration: the argument list is its own items followed by the active arm's items; the
  arm's `)` closes it; the arm's `;`, if any, terminates the innermost enclosing statement (the config oracle's
  `list-run` policy with its terminator hoist, which validates every configuration; the traversal helper reports a
  `branch-container` with host policy `list-run`). **An `argument_list` whose last child is this node has no `)` of
  its own, and a `;` may be a child of the group** (a deliberate nesting lie, as the `}` inside
  `preproc_split_brace_close`; `docs/expression-regions.md`). `#else` is required. The `;` is in every arm or in
  none, and only where the call ends its statement: a whole statement, an assignment's whole right, or the last
  thing of the body of `if … then` (with no `else` after it), `else`, `while`/`for`/`foreach`/`with … do`,
  `asserterror` or a `case` branch, nested to any depth. Then the whole statement ends inside the arms, and a `;` after `#endif` is an
  `empty_statement` (`Foo(1, #if A 3); #else 4); #endif ;` is `Foo(1, 3);;` in both configurations; `while C do
  Foo(…);` followed by `;` gives the `while_statement`, then an `empty_statement`, never a second terminator). An
  every-arm-`;` then-branch followed by `else` ERRORs (alc rejects a `;` before `else`, AL0110), and so does a second
  `;` after a case branch (AL0104). `node-types.json`: `+ type preproc_split_paren_close`, `argument_list.(children)
  +preproc_split_paren_close`. Production trees in the four corpora are byte-identical. Not covered, each an ERROR
  alc accepts (deferred item 110): two `)` in an arm, more of the expression or statement after the `)`, an operator
  tail before it, arms of which only some carry the `;` (the `;` after `#endif` is a terminator in one
  configuration and an empty statement in another), an every-arm-`;` call as the body of a
  `preproc_split_case_extended` branch, and a `#if` group around or at an arm's own `;` (the B7a `arguments` cells of
  the arm's terminator). As the body of a branch whose leading patterns are a `#if` group the call parses as a
  `case_branch` with a leading `preproc_conditional_case_patterns` (right in every configuration), while the plain
  body gives a `preproc_split_case_branch`: two shapes, deferred item 114. Two over-acceptances are recorded in
  deferred item 44 (a trailing `,` before an arm's `)`; an empty arm after a `,`). +613 states (+3.6%), one declared
  conflict added (`[if_statement, _then_branch, _semi_if_statement]`, the existing then-branch decision with the
  `_semi_` if in it) and one retargeted (`[_preproc_if_header, if_statement, _semi_if_statement]`).

### Changed (tree shape)

Corrections of wrong trees on main (deferred items 67 and 106), each clean before and after, 0 production sites (the
four corpora byte-identical):

- **An empty `#if` group after `then`, the then-branch the last statement of its block with no `;`, now decorates the
  then-branch.** `if C then #if D #endif Bar()` before `end` had the empty group as `then_branch` and `Bar()` as a
  sibling statement; now `then_branch` is `Bar()` and the group an unfielded child of the `if_statement`, as everywhere
  else (item 67's decoration arm is `prec.dynamic(21)`; its `1` was swallowed by the `if`'s `20`). STATE_COUNT
  unchanged.
- **An empty `#if` group after `asserterror` decorates its body.** `asserterror #if D #endif Foo();` had the group as
  `body` and `Foo()` as a sibling; now `body` is `Foo()`.

Over the issue #44 re-review's generator (111,111 inputs) these and the `asserterror` fix above change 763 clean trees
against main, each from an empty group in a `body` / `then_branch` / `else_branch` field to none; no other clean tree
on main changed and none lost its cleanness.

### Changed (node types)

- **`preproc_split_table_field_open`: the fields `id`, `name` and `type` become multiple and optional**
  (`multiple: true, required: false` in `node-types.json`; they were single and required). There is one of each per
  arm, and an arm that is a nested `preproc_conditional_table_field_open` group holds its own; `body` was already
  multiple. Code that reads `child_by_field_name("id")` on this node gets the first arm's only, and a typed binding
  generated from `node-types.json` changes type (a single required node becomes a list). Shipped in a minor version by
  the owner's decision. The node's children also gain `preproc_elif`, `preproc_else` and
  `preproc_conditional_table_field_open`. No parse tree on existing input changed.
- `asserterror_statement.(children)` gains `preproc_conditional_statement` (the item 67 decoration before its body)
  and becomes `multiple: true`.

## [5.2.0] — 2026-11-11

Released as a minor version by the owner's decision: the state review cuts parser states by 46.8% and `parser.c` by
50.6% (31,618 to 16,833 states, 70.3 to 34.7 MB), with every production tree in the four corpora unchanged apart from
one file that errors before and after. The tree changes on valid input below are corrections (wrong trees on main), at
0 production sites. `node-types.json` gains child types (`preproc_pragma_only` in var regions and preambles).

### Changed (tree shape)

- **An empty `#if` group between a routine header and its body or var section is `preproc_pragma_only`, never a
  var block with no `var` (deferred item 102).** A tree-shape change on valid AL, so a major bump under this file's
  header; 0 production sites (no clean file of BC.History, DC, BC28.1 or BCApps-29.0 held such a block; all four
  corpora byte-identical). Every arm of `preproc_conditional_var_block` was optional, so `#if X` / `#elif Y` / `#else`
  / `#endif` and a nested empty group (`#if X #if Y #endif #endif`) before `begin` parsed clean as a var block holding
  no `var` (22 such trees over a 297-input probe grid, identical on 5.1.0), and a nested empty group before `var`
  ERRORed. Now a var block needs a var region in at least one arm, and a `preproc_pragma_only` arm may hold nested
  pragma-only groups (and nothing else). alc accepts all three shapes in every configuration
  (`tools/alc_probe/cases/item102/`). Probe grid against the previous parser: 24 wrong clean trees corrected, 9
  ERRORing valid inputs now clean. The first version of this change broke six shapes 5.1.0 parsed clean, a var group
  next to an empty group (`#if A var V #endif #if B #endif begin`, an `#else` or `#elif` arm holding only a nested
  empty group beside a var arm, an arm holding a nested empty group then a var group); fixed in the same release: a
  var-block run may hold pragma-only groups after its first var block, and every var-block arm may hold them before
  its region or alone. It also broke an empty group right after the header inside a split or nested preamble arm
  (`#if A procedure P() #if B #endif #else procedure P(I: Integer) #endif begin end;`, the trigger form, and the
  same group followed by a var group); fixed too: a procedure or trigger preamble takes pragma-only groups after its
  header, which also makes `... #if B #endif var V: Integer; #else ...` parse (it ERRORed on every build). Fixture
  `item102_split_preamble_pragma_only_test.txt` (7 cases). One new acceptance came with the var-block fix: an arm
  holding a nested empty or pragma group then a plain var section (`#if A #if B #endif var V: Integer; #endif begin`,
  also in an `#else` arm) ERRORed on 5.1.0 and parses now; alc accepts every configuration
  (`tools/alc_probe/cases/item102/review2_nv_*.al`; fixture `item102_var_block_nested_empty_then_var_test.txt`,
  3 cases). Extended grid (125 inputs): 0 clean inputs broken against 5.1.0, 0 var-less blocks; fixture
  `item102_var_block_pragma_neighbours_test.txt` (18 cases), six more alc probes. **`node-types.json`:
  `preproc_pragma_only` gains the child type `preproc_pragma_only`, and so do `preproc_conditional_var_block`,
  `preproc_split_procedure_preamble`, `preproc_conditional_procedure_preamble`, `preproc_split_trigger_preamble` and
  `preproc_conditional_trigger_preamble` (a var region there may end in a pragma-only group).** The config oracle's `pragma-only-with-structure` contract exempts exactly a nested
  pragma-only group (`tools/config_oracle/tests/test_representation_pragma_nesting.py`), and its lowering registry
  lists `preproc_pragma_only:<children>` as a `splice-repeat` host, so the new fixture's 132 configurations are
  validated (all pass). Cost, measured per commit (the state review's C1 and C3 cuts sit between them):
  STATE_COUNT +76 on C2 (the first version), then +65 and +0 for the two fixes, LARGE_STATE_COUNT +11, −9, +0;
  `parser.c` +88,234 B, +47,930 B, +1,365 B; declared conflicts −1 (`[preproc_pragma_only,
  preproc_conditional_var_block]` became unnecessary and was removed). Grids over the final parser (206,540 +
  20,000 + 6,624 generated inputs, every routine host including split and nested preambles): 0 inputs clean on C2
  and ERROR now, 0 clean trees changed against the C3 tip, 0 var-less blocks. New fixture
  `item102_var_block_pragma_only_test.txt` (33 cases).

- **Inside an `#if` arm, an empty group after `then` decorates a then-branch that is the arm's last statement
  without `;` (a side effect of state review C3, a correction).** `#if X A := 1; if C then #if Y #endif begin ...
  end #endif`: 5.1.0 gave `then_branch` = the empty group and the block as a sibling statement; now `then_branch:
  (code_block)` with the group as an unlabelled child of the `if_statement`, as 5.1.0 already did when the `end`
  has a `;` (deferred item 67's tree; alc accepts every configuration,
  `tools/alc_probe/cases/item67/then-in-arm-last-statement.al`). The state review's variant space had 75 such
  inputs of 4,320; 0 production sites (four corpora byte-identical). Cause: both readings are complete parses with
  the same dynamic precedence (item 67's `prec.dynamic(1)` on the decoration arm sits inside `if_statement`'s
  `prec.dynamic(20)`, and the generator keeps the larger absolute value), so GLR breaks the tie by stack-version
  order or by `ts_subtree_compare`'s symbol order, and C3's token change moved both. The same shape at depth 0
  keeps the wrong tree on 5.1.0 and here (deferred item 106). Pinned by
  `test/corpus/item_67_then_decoration_in_arm_test.txt` (2 cases).

### Fixed

- **The right of `is` / `as` is a name-like type, not any `type_specification` (state review C2).** alc 18.0.41 reads
  a name there. These eight inputs were parsed clean and now ERROR: `is` and `as` followed by `array[2] of Integer`,
  `Option A,B` (both AL0104, AL0111), `List of [Integer]` (AL0104, AL0107) and `Dictionary of [Integer, Text]`
  (AL0104, AL0105, AL0107, AL0301); probes in `tools/alc_probe/cases/is-as-type/`. The accepted language narrows,
  and it also widens, a correction on valid input: with the type keywords gone from the right, `I is List`,
  `I is Dictionary`, `I is Array` (and `as`) name an interface declared `interface "List"` etc., which alc accepts
  and 5.1.0 ERRORed on; `I is Option` was a clean but wrong tree on 5.1.0 (an option type, so `F(1, I is Option, 2)`
  lost its last two arguments to option members) and is now `right: (type_specification (identifier))`. New fixture
  `is_as_type_right_name_test.txt` (5 cases), probes `is-*-interface-name-accepted.al`,
  `is-option-name-in-argument-accepted.al`. `node-types.json` is unchanged; trees byte-identical over the four
  corpora (no production file uses these names).
  `is Record P`, `Codeunit P`, `Interface IFoo` stay over-accepted (AL0111, deferred item 101). Measured: STATE
  31,618 -> 29,774 (-1,844), LARGE 10,133 -> 9,114, `parser.c` 70,306,929 -> 64,793,755 B. The fixture "TableRelation
  keying negative: integer target with where (AL0107)" (input alc rejects) is now `:error`: with this change its
  last ERROR node gains a `(filter_operator)` child (recovery only). New fixture
  `is_as_type_right_negative_test.txt`.

### Changed (internal, no tree change)

- **`#endif` is a grammar regex; its depth decrement moved to a zero-width mark (state review C1).** The generator
  never merges two parse states that differ by an external lookahead token, and the external `PREPROC_CLOSE` was in
  the follow set of everything that can end a `#if` arm, so every construct existed once per arm context.
  `preproc_close` is now `(?i)#[ \t]*endif`, gated by the scanner like `#elif`/`#else`, and the hidden zero-width
  external `_endif_mark`, valid only right after it, carries `depth--`. Measured on top of C2: STATE 29,774 -> 18,898
  (-10,876, -36.5%), LARGE 9,114 -> 5,741, SYMBOL +1, `parser.c` 64,793,755 -> 41,341,306 B (-36.2%). As committed,
  on top of item 102: STATE 29,850 -> 18,946 (-10,904, -36.5%), LARGE 9,125 -> 5,750, `parser.c` 64,881,989 ->
  41,408,238 B (-36.2%); against 5.1.0 31,618 -> 18,946 (-40.1%), 70,306,929 -> 41,408,238 B (-41.1%).
  `node-types.json` byte-identical, declared
  conflicts unchanged; trees byte-identical over BC.History, DC and BC28.1 (`tools.perf delta`, anonymous tokens
  included). BCApps-29.0: one file changes, `EDocumentServiceDE.PageExt.al`, which ERRORs before and after (deferred
  item 10): recovery only, row in `tools/perf/delta-reviewed.tsv`.
- Behaviour on invalid input only: during error recovery `#endif` is now a token the lexer can produce, so recovery
  resynchronises on it (a stray `#endif` shows as `(preproc_close)` inside the ERROR where it was
  `(UNEXPECTED 'i')`); and a `#endif` with trailing text where no `#endif` is valid is now a `MALFORMED_DIRECTIVE`
  line (an ERROR on that line) instead of an unlexable `#`. Both ERROR before and after.
- 21 fixtures that pinned a recovery tree of an input that ERRORs either way changed. 20 are now `:error` (the
  ERROR is the assertion): NEGATIVE `#elsex`, `#elsewhere`, `#elifx A`, `#else B`, `#else /* c */`, `#else;`,
  `#elif A /* c */`, `#elif A #region R` (the group's later `#endif` is lexed during recovery); NEGATIVE `#endif;`,
  `#endif X`, `#endif /* c */` (the line is a `MALFORMED_DIRECTIVE` in more states; the stronger "ERROR on that line,
  no `preproc_close` over the word" check is a gate outside the corpus); B7 gap "assignment continued with the
  semicolon inside every arm"; B4 negative "a keyed whole-value #if arm holding a comparison"; B11 negative
  "TableRelation all-empty value is an ERROR"; six B13 gaps (RunObject `Page`/`CustList`, `Format`/`(1)`, decimal
  range `0 :`/`5`, `sorting()`/`where()`, Caption `'a',`/`Locked = true`, generic two groups) - all recovery. One
  keeps a pinned tree because its header asserts a node must NOT be there: NEGATIVE "`#` then a bare LF then `if`"
  (still no `preproc_if`; the stray `#endif` is now `(ERROR (preproc_close))`). New `has_error` test
  `tools/config_oracle/tests/test_endif_mark.py` (a MISSING hidden `_endif_mark` is invisible to `tree-sitter parse`).
- Recovery-only bookkeeping, every row checked by script to ERROR under both the previous and this parser: 17 B7a
  structural assertion rows re-recorded (`tools/b7_audit/assertions.tsv`, reason note appended); 54
  `tools/config_oracle/fixture-classes.tsv` entries (113 configurations of B7a/B7b gap fixtures) change their prefix
  between `multi-config-parse:missing` and `multi-config-parse:error` (51 one way, 3 the other).
- **`end` is a grammar token, reserved at statement starts (state review C3).** The external `END_KEYWORD` was in the
  follow set of a statement inside `begin..end` and of none in `repeat..until` or a bare then-branch, so statement
  and expression states were copied per context. `end_keyword` is now the named rule `kw('end')`: a visible named
  childless leaf, the same node as before (the only `kw('end')` in `grammar.js`; `begin_keyword` stays external).
  The scanner still gives `PREPROC_SPLIT_END` first refusal (it is asked before the lexer) and no longer returns an
  `end` token; the external enum is renumbered (20 externals, `PREPROC_SPLIT_BEGIN = 5` … `OPTION_MEMBERS_PROPERTY_NAME
  = 19`). The issue #40/#41 guard moved: at a statement start the new reserved set `statement_names` (`code_names`
  plus `end`, on `_expression_statement` and `_assign_target`) kills the version that reads `end;` as a call; the
  scanner keeps the declaration positions reserved words do not reach (a var section's next declaration, a
  return-value name: `end` where `BEGIN_KEYWORD` is valid and `CONTINUE_AS_IDENTIFIER` and `PREPROC_SPLIT_END` are
  not). Measured on top of C1: STATE 18,946 -> 16,768 (-2,178, -11.5%), LARGE 5,750 -> 4,618, SYMBOL +-0,
  `parser.c` 41,408,238 -> 34,672,672 B (-16.3%); against 5.1.0 31,618 -> 16,768 (-47.0%), 70,306,929 -> 34,672,672 B
  (-50.7%). `node-types.json` byte-identical, declared conflicts unchanged; trees byte-identical over BC.History, DC
  and BC28.1 (`tools.perf delta`, anonymous tokens included); `begin_keyword` / `end_keyword` counts equal 5.1.0's
  (BC.History 277,141 / 283,703; DC 22,076 / 23,271). BCApps-29.0: only `EDocumentServiceDE.PageExt.al` (deferred
  item 10) changes again, recovery only (one `end` inside the ERROR region is an `end_keyword`). Issue #40/#41 chains
  (both shapes, N = 3 to 64 blocks) parse clean with trees identical to 5.1.0.
- Behaviour on invalid input only: during error recovery the word `end` is an `(end_keyword)` where it was an
  `(identifier)` or a call named `end`. Six fixtures that pinned such a recovery tree changed: NEGATIVE `#endifx`,
  `#regionX` inside a member expression, `#iendif`, `#ifendif`, CONTROL `#xendif` are now `:error` (the "no
  `preproc_close` over the malformed word, ERROR on its row" assertion for the four `endif` words is now in
  `tools/config_oracle/tests/test_endif_mark.py`); "A BOM glued to the END of a keyword" keeps its pinned tree (its
  header asserts `begin<U+FEFF>` is an identifier), whose last node is now `(end_keyword)`. Recovery-only
  bookkeeping, checked by script to error under both the C1 and this parser: the `fixture-classes.tsv` entry of B7a
  witness "statement-terminator / trail" at `X=0` changes `reference-error:error` to `reference-error:missing` (its
  flat text `case I of 1: end;` now recovers with a MISSING); two B7a class assertion rows
  (`terminator/split-if-begin/empty` and `empty+comments`) re-recorded `mixed:32/59` -> `mixed:33/59`, each from one
  cell (`occ:preproc_split_if_then_begin:0.5.0.0@preproc_split_block_end_in_else`) that ERRORs under both.
- **`until` is reserved at a statement start (incremental = fresh).** C3 merged the parse states after a statement in
  a `repeat` body and in a `begin .. end` body, and an incremental parse could then reuse an old `until_keyword`
  node where a fresh parse reads `until` as a parenless call (`tools.perf incremental`, BC28.1
  `AsmCreateInvtPickMovement.Codeunit.al`, `begin ` inserted at byte 10102): tree-sitter's keyword-to-identifier
  switch tests only a leaf's `is_keyword` flag, never a reused named-keyword node (deferred item 63). `until` joins
  `statement_names`; alc rejects `until` as a statement name (AL0104, AL0111, AL0224;
  `tools/alc_probe/cases/state-c3/`). STATE_COUNT +0; every fresh tree byte-identical over the four corpora;
  incremental = fresh on all four. Invalid input only: a stray `until X;` statement now ERRORs (deliberate negative
  `until_statement_name_negative_test.txt`).
- New gate `tools/config_oracle/tests/test_end_name_positions.py`: `end` / `End` / `END` / `"End"` in 77 name
  positions (302 inputs), each asserted to have 5.1.0's `has_error`, plus a check read from `src/parser.c` that
  `end_keyword` is valid in no state where the scanner's `end` clause fires. Several clean positions are
  over-acceptances 5.1.0 shares (a parameter or a field named `End`, AL0104; deferred item 104). One row differs
  from 5.1.0 on purpose: `End;` as a statement inside a preproc guard arm (`#if X F(); End; if C then #endif
  A := 1;`) was a clean call named `End` on 5.1.0 and is an ERROR now; alc rejects X=1 (AL0104, AL0198) and
  accepts X=0 (`tools/alc_probe/cases/issue40-42/end-statement-in-guard-arm.al`), so the ERROR is right. The follow-set gate
  for external tokens is recorded as deferred item 103.

## [5.1.0] — 2026-11-10

Released as a minor version by the owner's decision, an exception to the rule in this file's header: the tree-shape
changes on valid input below (a caption's trailing `,` before a `#if` group, B7b-1d; nine or more empty groups after
an ML or `Namespaces` value, B7b-1c, deferred item 91) occur in no file of the four production corpora, and 5.0.0 was
out for one day. `node-types.json` gains node types (new group nodes, `preproc_conditional_procedure_header`).

### Changed (tree shape)

- **A caption-shaped property value with a trailing comma and a `#if` group is now always a `caption_value` (B7b-1d,
  deferred item 46).** Input alc accepts that parsed before gets a different tree. Family, measured main (18c988e8) vs
  branch over a generated grid (311k caption inputs, every changed form then repeated on 11 hosts and six generic property
  names, 0 regressions); the four production corpora hold no such shape (byte-identical):
  - **`P = 'a', G ;`**, a plain `string_literal` then one `,` then ONE group `G` whose arms are all empty or
    comments/`#region`/`#pragma` lines (`#if`, `#if`/`#else`, `#if`/`#elif`[/`#else`], not nested), terminated by `;`:
    main gave `value: (option_member_list (option_member (string_literal)) (preproc_conditional_option_members ...))` when
    another member of the body FOLLOWED the property (a property, a section, or the `#endif` of an enclosing group),
    and `value: (caption_value (string_literal))` plus the sibling `preproc_conditional_property_value` when it was the last
    member before the `}`. Now always the latter. alc accepts every configuration
    (`tools/alc_probe/cases/b7b1d/caption_trailing_comma_empty_group.al`). The oracle reports a discrepancy on main (followed)
    and passes on the new tree.
  - **`P = 'a', G1 [E ...] ;`**, a plain string, one `,`, a first group `G1` whose arms are empty or a lone `,`
    (comments aside; at least one `,`; same arm forms), then zero or more all-empty groups `E` (measured up to two): main gave `value: (option_member_list (option_member
    (string_literal)) (preproc_conditional_option_members ...))` for the first group, in every host; now
    `value: (caption_value (string_literal) (preproc_conditional_caption_subfields ...))`, each `E` remaining a sibling
    `preproc_conditional_property_value` (on main too). alc: the inactive configuration accepts, the `,`-active one rejects
    (AL0107, a doubled comma; `caption_trailing_comma_lone_comma_group.al`). The oracle passes the valid configuration on
    the new tree (a discrepancy on main) and reports a discrepancy on the rejected one (flat `'a',,;` is an
    `option_member_list`; pinned in `tools/config_oracle/tests/test_b7b1d_label_tails.py`). With a `,;` terminator instead
    (no `E`), alc rejects every configuration and the shape changes the same way.
  - Both hold inside a `#if` around the whole property and inside a whole-value arm, at every non-keyed property name
    tried. Not changed: a verbatim text, two or more all-empty groups, arms with any other content, the keyed names
    (`CaptionML`, `OptionMembers`, `TableRelation`, `CalcFormula`, `SubPageLink`). Pinned: the `... tree change: ...`
    cases of `test/corpus/strict_conditional_label_caption_tails_test.txt` (all-empty form) and
    `test_b7b1d_label_tails.py` (lone-`,` form: a corpus case cannot carry a discrepancy).
  - `node-types.json`: `label_declaration.value` is no longer required (the text can sit in a group). A consumer that
    treats the field as always present on a clean tree must handle it being absent there.

### Fixed

- **`#if` groups in the attribute tail of a report label, a `Label` variable and a caption parse (deferred item 46,
  row B7b-1d).** `L = 'a' #if X , Locked = true #endif ;`, `L: Label 'a', #if X Comment = 'c', #endif Locked = true;`,
  `Caption = 'a' #if X , Locked = true #endif ;` (at the direct property and in a whole-value arm), a group holding only
  a `,`, nesting, `#elif`, adjacent groups, an empty group after the text of a label; and a label whose text sits inside a
  group (`L = #if X 'a', Locked = true #else 'a' #endif ;`) ERRORed. New node types
  `preproc_conditional_report_label_attributes`, `preproc_conditional_label_attributes`,
  `preproc_conditional_caption_subfields`; the hosts' child lists gain the groups. Apart from the shape family listed
  under **Changed** above, no tree on input that parsed before changes (four corpora byte-identical, those trees pinned in
  `test/corpus/strict_conditional_label_caption_tails_test.txt`). A report
  label also takes the label variable's trailing comma (`L = 'a',;`, alc accepts; ERRORed before; `'a', Locked = true,;`
  stays an ERROR, AL0301). STATE_COUNT +814, parser.c +1.17%.
- **`#if` groups at a separator of an ML or `Namespaces` pair list parse (deferred item 46, row B7b-1c).** `CaptionML =
  ENU = 'a' #if X , DAN = 'b' #endif ;`, a group that replaces a pair, holds a pair or only a `,`, nests, or sits next
  to another group, at the 13 keyed ML names, `Namespaces` and a `TextConst` variable, ERRORed; alc accepts every
  configuration (B7a witnesses; `tools/alc_probe/cases/b7b1c/textconst_group.al`). New node types
  `preproc_conditional_ml_pairs` and `preproc_conditional_namespace_pairs` (children of `ml_value_list` /
  `namespace_value_list`: the arm's pairs). The two B13 shapes "pairs joined by `,` across groups" (item 37) are resolved.
  - **Tree shape:** flat values and the keyed whole-value `#if` (`#if X ENU='a' #else ENU='b' #endif ;`, a run of
    groups, up to 8 empty groups after the value, empty groups before it) keep their trees: the four corpora's trees
    are byte-identical, and `test/corpus/strict_conditional_pair_lists_test.txt` pins the whole-value and decoration
    shapes (the new list group carries `prec.dynamic(-1)`, so it loses where the parser still holds both readings).
  - **Tree-shape change on valid input (breaking under this file's rule, deferred item 91):** with 9 or more
    consecutive empty groups after a keyed value (`CaptionML = ENU='a'` then 9x `#if Y #endif`, then `;`; also
    `Namespaces`, a multi-pair value and `#if/#else/#endif` empty groups), which alc accepts and which parsed clean
    before, the first n-8 groups change from sibling `preproc_conditional_property_value` nodes to
    `preproc_conditional_ml_pairs` / `preproc_conditional_namespace_pairs` inside the list. A whole-value `#if` before
    such a run also becomes a list group. No ERROR; 0 production sites (four corpora byte-identical). The n=8 and n=9
    sides are pinned by fixtures.
  - **`node-types.json`:** the two list nodes gain `preproc_conditional_*_pairs` as children; two new node types.
  - **Item 44's limit:** a configuration with a doubled, leading or trailing comma (`ENU='a', #if X , #endif DAN='b'`,
    `X` defined) parses; the oracle's per-configuration flat parse reports it. New deferred item 90 records the
    `;`-group terminator cells and the `TextConst` with a `;` in every arm, which still ERROR.

- **A nested `#if` choosing a procedure header and its `var` section parses (deferred item 83).** An arm of
  `preproc_split_procedure_preamble` may now be a nested group of preambles, the new named node
  `preproc_conditional_procedure_preamble` (`#if`, `#elif`, `#else`, nesting again), in any arm; it ERRORed before. alc
  accepts every configuration (`tools/alc_probe/cases/item77/nested-preamble*.al`).
  - **Tree shape:** no change on input that parsed before: the four corpora's trees are byte-identical.
  - **`node-types.json`:** new named type `preproc_conditional_procedure_preamble`; `preproc_split_procedure_preamble`
    may hold it and its `name` field is no longer required (additive for existing trees).
  - **Config oracle:** the nested form is lowered like `preproc_split_procedure` (`split_preamble`, every configuration
    passes); the flat form stays unsupported (item 94).
  - **Size:** STATE_COUNT +241, parser.c +0.3 MB; no new conflicts.
- **An attribute inside a split-header arm before a nested header group parses (deferred item 82).** `#if X [A] #if Y
  procedure Q() #else ... #endif #else ... #endif begin end;`, and the same before a nested preamble group, ERRORed; alc
  accepts every configuration (`tools/alc_probe/cases/item77/attr-*.al`). The attribute is a direct child of the split
  node, before the group, as for a flat arm; `split_procedure` lifts it out (config oracle: every configuration passes).
  - **Tree shape:** no change on input that parsed before: the four corpora's trees are byte-identical.
    `node-types.json` unchanged.
  - **Conflicts:** `_procedure_header`'s two conflict entries for the `#if [A] •` fork are replaced by entries on the new
    hidden `_attribute_run` (same fork); `preproc_conditional_procedure_header` gains `prec(25)` (its arms mirror
    `preproc_split_procedure`'s); production trees are byte-identical.
  - **Size:** STATE_COUNT +629, parser.c +0.8 MB.
- **A nested `#if` choosing a trigger header (with or without a `var` section) parses (deferred item 85).** An arm of
  `preproc_split_trigger_preamble` may now be a nested group, the new named node `preproc_conditional_trigger_preamble`;
  it ERRORed before. alc accepts every configuration (`tools/alc_probe/cases/item77/nested-trigger-*.al`).
  - **Tree shape:** no change on input that parsed before: the four corpora's trees are byte-identical.
  - **`node-types.json`:** new named type `preproc_conditional_trigger_preamble`; `preproc_split_trigger_preamble` may hold
    it and its `name` field is no longer required (additive for existing trees).
  - **Config oracle:** the nested form lowers to one `trigger_declaration`, every configuration passes; flat form
    stays unsupported (item 94).
  - **Size:** STATE_COUNT +240, parser.c +0.3 MB; no new conflicts.

- **Complete `#if` groups that supply a `TableRelation`'s `;` parse (deferred items 81 and 84, the table-relation
  B7a GAP terminator placements).** `TableRelation = T #if X ; #else ; #endif`, with `#elif` or nested, at the
  property site, in a whole-value arm and in a relation arm, the same groups or an empty group then `;` at the `;`
  of an else-group arm, and, after a shared `where`, an else group with an arm that is only the property's `;`
  (`... where(..) #if Y else C; #else ; #endif`), ERRORed; alc accepts every configuration (probes
  `tools/alc_probe/cases/item81/`, `item29-relation-chain/s12-*`, `s13-*`). Such a group is a
  `preproc_conditional_table_relation`, a sibling after the relation in `table_relation_value`; its `;` is the
  configured property's own. Only a COMPLETE group is taken (every arm present, `#else` required, every arm
  supplies the `;`), so the value ends inside it in every configuration and what follows is the body's: a `;` after
  it is an `empty_statement`, a second `;` group the body's `preproc_conditional`, as alc reads them. A group that
  supplies the `;` in some configurations only (one arm, an empty arm, `#if X ; #endif #if not X ; #endif`, item
  84's group with an else arm that has no `;`, or item 84's group with no `where` before it) still ERRORs, as on
  main: with anything after it no one tree is right in every configuration (deferred item 99, witnesses
  `test/corpus/table_relation_item99_gap_test.txt`).
  - **Tree shape:** no change on input that parsed before; the four corpora's trees are byte-identical.
    `node-types.json`: `preproc_conditional_table_relation` gains `preproc_conditional_property_value`
    (a decoration before the arm's `;`) as a child, additive.
  - **Over-accepted (item 44):** item 84's group after a conditional head of plain targets and a shared `where`,
    `#if T Item #else Resource #endif where(..) #if X ; #else else Customer; #endif`, parses clean; alc rejects the
    configurations whose `else` arm is active (AL0149, probe `item81/o-plainhead-item84.al`). Main already accepts an
    all-`else` group there.
  - Neighbouring shapes still ERROR: deferred items 98 and 99.

- **`#if` groups in the member list of an `Option` type parse (deferred item 46, row B7b-1e).** `X: Option A
  #if X , B #endif;`, a group that replaces the first member, holds only a `,`, holds blank slots, nests, or sits next
  to another group, in a variable, a parameter, a return type or an interface procedure's return type, ERRORed;
  alc accepts every configuration (the B7a witnesses' probes, `tools/alc_probe/cases/b7b1e/`). `option_type` now
  has its own member list (still `option_member_list`; groups are `preproc_conditional_option_members`, whose arms
  hold members, blank slots and nested groups, as the keyed `OptionMembers` list since item 37). The item-46 shape
  `X: Option #if X not #endif ,B;` parses too (at the `OptionMembers` property it parses since item 37).
  - **Tree shape:** no change on input that parsed before: the four corpora's trees are byte-identical, and an
    empty group after a parameter's, a return type's or an interface procedure's option type stays the host's
    (`preproc_conditional_parameters`, `preproc_pragma_only`, an interface `preproc_conditional`). `node-types.json`
    unchanged. The generic property value's `option_member_list` (item 65) is untouched.
  - **Still ERRORs (as before):** a trailing all-empty group in a variable's option type (`V: Option A #if X
    #endif;`, item 80) and a bare `Option` directly followed by a group its host owns (item 79).
  - **Config oracle:** an option type's member list emptied by its groups (`V: Option #if X A, B #endif;` with X
    undefined) is removed (`list-value-empty`), as flat `Option` has no list.
  - **Size:** STATE_COUNT −561 (the option type no longer shares `option_member_list`'s property-value states),
    LARGE_STATE_COUNT −722, SYMBOL_COUNT +2, parser.c −2.95 MB (−4.2%); three `conflicts` entries added and one
    removed, one `prec.dynamic(-1)`.
  - **B7a:** `option-members` GAP 436 → 136 (the 300 option-type cells; what is left is the 135 `;`-group
    terminator cells inside a whole-value `OptionMembers` arm and item 37's bare-`;` seed). The option-type cells
    are now UNCHECKED ("no structural assertion") like their property-host siblings, except the `one-elem` ones,
    which got cell assertions; 27 option-members class assertions re-recorded (the failing option-type cell is gone).
  - **Recovery tree only:** the deliberate-negative `b7b2_crossing_gap_test.txt` list-literal witness recovers
    differently (an `ERROR` inside the tail instead of a `MISSING` `#endif`); its oracle class follows.
- **A conditional `TableRelation` head followed by a conditional group of `else` arms parses (deferred item 78).**
  `TableRelation = #if X if (..) Item #else if (..) Resource #endif where(..) #if Y else Customer; #else else Vendor;
  #endif` ERRORed; alc accepts all four configurations, with or without the shared `where` and with the `;` inside
  the arms or after `#endif` (`tools/alc_probe/cases/item29-relation-chain/s7*`, `s8*`). The `table_relation_value`
  now holds the head's `preproc_conditional_table_relation`, the optional `where_clause` and a second
  `preproc_conditional_table_relation` whose arms are `else_table_relation_fragment`s, as siblings: the forms items
  29 and 75 use. The config oracle validates every configuration with its existing joins; it now also lowers a nested
  group of else arms (`table_relation_select`, one more registered host). No
  tree changes on any input that parsed before: the four corpora are byte-identical, and an all-empty group after the
  shared `where` stays a property decoration (`preproc_conditional_property_value`, pinned). An arm of the else group
  may itself be a nested group of else arms (probe `s11-*`, alc accepts all eight configurations), so
  `node-types.json` gains one child type: `preproc_conditional_table_relation` may now contain a
  `preproc_conditional_table_relation` (additive; no existing tree changes). The same else group after a conditional head of plain targets (`#if X Item #else Resource #endif where(..)
  #if Y else C; #else else D; #endif`, AL0149 in every configuration, probe `s10-*`) now parses instead of
  ERRORing: over-acceptance, item 44. So does a one-arm else group after a conditional if-head (`… where(..)
  #if Y else Customer; #endif`, AL0104 without Y), as main already did after a plain if-head. Size: STATE_COUNT +152, parser.c +183 KB (+0.26%); two new GLR conflicts
  (`[_table_relation_rooted]`, `[_table_relation_rooted, _table_relation_keyed_split]`), reached only after a
  conditional `TableRelation` head's `where`. Still an ERROR: an `#if` group at an else arm's `;` (`else Customer
  #if Z #endif ;`, alc accepts, probe `s12-*`), deferred item 81.
- **A nested `#if` choosing a procedure header parses (deferred item 77).** `#if X #if Y procedure Q() #else
  procedure Q(I: Integer) #endif #else procedure Q(J: Code[10]) #endif begin end;` ERRORed, with or without an
  attribute before it; alc accepts every configuration, split and flat (`tools/alc_probe/cases/b7b1/pa__nested.al`,
  `tools/alc_probe/cases/item77/`). An arm of `preproc_split_procedure` may now be a nested group of headers, a new
  node `preproc_conditional_procedure_header` (`#if` header arms, `#elif`, `#else`, nesting again), in any arm.
  Fixture `test/corpus/preproc_split_procedure_nested_header_test.txt`; the config oracle selects the nested arm
  (contract split-procedure) and validates every configuration.
  - **Tree shape:** only input that ERRORed before changes; no valid tree changes (all four corpora byte-identical,
    0 production sites). Not a breaking change.
  - **`node-types.json`:** new named type `preproc_conditional_procedure_header`; `preproc_split_procedure` may
    contain it.
  - **Size:** STATE_COUNT +219, SYMBOL_COUNT +1, parser.c +0.48%, no new conflicts.
  - **B7a (51 new cells):** the new node is a host of the parameter-list separator (every alc-accepted cell
    passes; the 6 cells alc rejects in one configuration join the existing OVERACCEPT row, item 44's limit) and of
    the procedure-header terminator, where it joins the existing GAP of `preproc_split_procedure` and
    `preproc_split_procedure_preamble` (a `;` after a header inside an arm still ERRORs; GAP 7,227 -> 7,248; 12
    class assertions `terminator/procedure-header/*` re-recorded `mixed:3/5` -> `mixed:3/6`).
  - Still ERRORs (deferred items 82, 83): an attribute inside an outer arm before the nested group, and a nested
    group of header + `var` section (`preproc_split_procedure_preamble`'s arms).
- **`end;` after statements in the FIRST arm of a split block end (deferred item 68, the issue #42 shape
  mirrored).** `B(); #if A C(); end; #else end; #endif` ERRORed from the `#if` to the end of the object; alc
  accepts every configuration of it and of four variants (statements in both arms, an `#elif` arm, a nested
  `if … then begin` block, a bare `end` with the `;` after `#endif`: `tools/alc_probe/cases/item68/`). The first
  arm of `preproc_split_code_block_end` now takes what #42 gave the later arms: statements, then `end_keyword`
  (or a nested group of ends), then an optional `;`. The statements are direct children of
  `preproc_split_code_block_end`, as in a later arm. Input that ERRORed before is the only input whose tree
  changes: all 70,354 production trees of the four corpora are byte-identical, `node-types.json` is unchanged,
  so this is not a tree-shape change on valid input. Two declared conflicts widen and one is added
  (`[_split_stmts_end, _preproc_end_branch_later]`, `#if stmts end ;`, decided by the token after the `;`);
  STATE_COUNT −14. One deliberate negative (`#endif;`, AL0631) recovers differently: the trigger now survives
  with the ERROR inside its split block end and a MISSING `#endif`. Fixture
  `test/corpus/item_68_first_arm_split_end_test.txt` (5 cases). Over-acceptance widened (item 44's class): the
  one-arm form after statements, `B(); #if A C(); end; #endif` (no `#else`, so with A undefined the block has no
  `end`, which alc rejects), now parses clean, as the same form without statements (`B(); #if A end; #endif`)
  already did on main.

## [5.0.0] — 2026-11-09

### Changed (breaking: tree shape)

- **A `case` statement's `else` is the last member of `case_body` (deferred item 22).** `case_else_branch` was a
  child of `case_statement`, a sibling after `body: (case_body)`, while an `else` inside `#if` was already inside
  `case_body` (in its `preproc_conditional_case`), so a consumer had to look in two places. Now every `else` is
  in `case_body`, after the branches, matching the Business Central docs (the else is the last, default
  alternative of the value-set list) and C, C#, Ruby and Pascal grammars (the default branch shares the branches'
  container). `case X of else Y; end;` gets a `body: (case_body (case_else_branch ...))`. The node and its
  contents are unchanged; only its parent moves. A comment or `#pragma` line between the last branch and the
  `else` moves with it into `case_body`: tree-sitter attaches an extra to the node that encloses it.
  - **Migration:** read the `else` as the last child of `case_statement.body`, not as a child of `case_statement`.
  - **Production:** 10,443 `else` nodes in 4,085 files across the four corpora (1,468 in 826 BC.History files)
    change parent, carrying 66 comments and 2 `#pragma` lines. Every changed tree equals main's tree with exactly
    this move applied.
  - **Config oracle:** a conditional `else` now validates (spliced into `case_body`, where the flat parse puts
    it) instead of being cannot-validate.
  - **Size:** `node-types.json`: `case_statement` loses `case_else_branch`, `case_body` gains it. STATE_COUNT −31.

### Fixed

- **A conditional `TableRelation` head, then a shared `where` and a shared `else`, parses (deferred item 75).**
  `TableRelation = #if X if (..) Item #else if (..) Resource #endif where(..) else Customer;` ERRORed over
  `else Customer`; alc accepts both configurations
  (`tools/alc_probe/cases/item29-relation-chain/s5-conditional-if-head-shared-where-else.al`). The
  `table_relation_value` now holds the `preproc_conditional_table_relation`, the `where_clause` and an
  `else_table_relation_fragment` as siblings, the forms item 29 already uses; the config oracle joins them with its
  existing relation joins. The same tail after plain targets (`#if X A #else B #endif where(..) else C`, AL0149 in
every configuration) now parses too instead of ERRORing, as does a head whose arms are already complete `if … else`
  relations (an `else` without an `if` in every configuration): over-acceptance, item 44. Forms valid in only some
  configurations went from ERROR to clean, and the oracle passes their valid configuration: an `#if` head with no
  `#else`, a mixed head (`if (..) Item` / plain `Resource`), and an arm with its own `where`. No tree-shape change on
  valid input that parsed before, `node-types.json` unchanged, STATE_COUNT +0; production trees identical in all four
  corpora.
- **Variable attributes next to `#if` groups parse (deferred item 45).** Four shapes alc accepts in every
  configuration ERRORed: whole declarations in the arms of a group after `[NonDebuggable]`, a second attribute inside a
  group, an attribute alone in a group with the name after `#endif`, and an attribute after an empty group followed by
  another attribute (`tools/alc_probe/cases/b7b1/`, `tools/alc_probe/cases/item45/`). Scanner only: the
  `var_attribute_open` lookahead (`var_name_list_follows`) now requires every path the attribute can precede to reach a
  variable's `:`, so a procedure attribute before a conditional header stays an `attribute_item`. **Tree-shape change**
  (0 production sites, clean before and after): an attribute before a var-section tail group whose every arm starts
  with a declaration (`[A] #if X B: Integer; procedure P() ... #else C: Integer; procedure P() ... #endif`) was a
  procedure `attribute_item` sibling of `var_section` and is now a `var_attribute_item` at the end of its `var_body`.
  `node-types.json` and STATE_COUNT unchanged; production trees identical in all four corpora. Still ERROR: an
  attribute whose target is a variable in one configuration and a procedure in another (item 76).
- **A typed `in`/`is`/`as` operand prefix arm with a continuation before its keyword parses (deferred item 51
  shape 3).** `B := Ok in #if X [true] and Ok in #endif [false];` and `B := F is #if X IBar and G is #endif IFoo;`
  ERRORed; alc accepts every configuration (`tools/alc_probe/cases/b7b-2/keyword_ops/in-prefix-with-continuation*.al`,
  `is-prefix-with-continuation.al`). The arm's continuations are items of the `preproc_operand_prefix`, laid out as
  in the generic prefix (`operand: (list_literal) operator: "and" operand: (identifier) operator: (in_keyword)`).
  `node-types.json` unchanged; no conflict; STATE_COUNT −2. Production trees identical in all four corpora.
- **Four `TableRelation` shapes with `#if` inside the chain parse (deferred item 29).** A shared
  `else_table_relation_fragment` after a conditional tail, a `where_clause` alone in an arm, a shared `where_clause`
  after a conditional head, and a `preproc_conditional_table_relation` as the `then_relation` of an
  `if_table_relation`; alc accepts all four (`tools/alc_probe/cases/item29-relation-chain/`). `node-types.json`:
  `if_table_relation.then_relation` gains `preproc_conditional_table_relation`, and `where_clause` becomes a child of
  `preproc_conditional_table_relation`. STATE_COUNT +4; production trees unchanged.
- **A `Permissions` list whose `;` is in the arms, followed by a split procedure, parses (deferred item 23).** A
  following split procedure, `#if` procedure, `#if var`, `#if` trigger or property ERRORed; alc accepts them
  (`tools/alc_probe/cases/item23/`). **Tree-shape change** (0 production sites): `Permissions = #if X #endif #if A
  tabledata T2 = i #else tabledata T3 = m #endif ;` (an empty decoration, then one group with no `;` in its arms) is
  now one `tabledata_permission_list` holding the group, as the same input without the decoration already was; it
  was a whole-value conditional. STATE_COUNT +21.
- **A bare `end` in every arm of a split block, the `;` after `#endif`, parses (deferred item 69).**
  `#if X end #else end #endif ;` ERRORed since #41 (before it, each `end` was silently a call named `end`): the
  scanner's PREPROC_SPLIT_END wanted `end ;` before the directive. The `;` is now optional in that lookahead, so each
  `end` is a `preproc_split_end` and the `;` after `#endif` is the host's separator. The same group nested where an
  enclosing split construct has its `end` (an arm of a split block end, the closing region of a block opened in an
  earlier region, the `else begin` block of a split end, a split procedure body) is a `preproc_split_code_block_end`
  in that slot. alc accepts every configuration (`tools/alc_probe/cases/item69/`). `node-types.json`: the
  children of `preproc_split_code_block_end`, `preproc_fragmented_else_tail`, `preproc_split_code_block_over_endif`,
  `preproc_split_else_begin_over_endif`, `preproc_split_if_begin_else`, `preproc_split_if_then_begin`,
  `preproc_split_if_then_begin_else_shared`, `preproc_split_open_statement` and `preproc_split_procedure_body` gain
  `preproc_split_code_block_end`. No conflict; STATE_COUNT +117. Production trees identical in all four corpora.
- **A `#if` group beside a split case's final branch parses (deferred item 50).** In a `case` whose final branch,
  `end;` and following statements are split across `#if`/`#else` (`preproc_split_case_statement_end`), a group after
  that branch and before the case's `end` (a `;` in some arms, further branches, or nothing) was an ERROR; alc accepts
  these (`tools/alc_probe/cases/item50/`). It is now an unfielded `preproc_conditional_case` child of
  `preproc_split_case_end_branch`, the same sibling group a `case_body` has. No production tree changes.
- **All six item-47 `case` shapes alc accepts parse (deferred item 47).** Shapes 1, 2, 4, 5: a `;` directly after a
  `#if` group in a `case_body` (`1: Bar #if X ; 2: Baz #endif ;`, `1: Bar #if X ; #endif ; 2: Baz;`) was an ERROR; it
  is now a sibling `empty_statement` after the group (owner ruling; B7b-3 spec 4.2.3 amended), whose owner differs
  per configuration, so the tree names none; the config oracle gives it to the branch the selected configuration ends
  with. `node-types.json`: `case_body` gains `empty_statement`. Forms this admits that are invalid in every
  configuration (`#if X #endif ; 1: Bar;`, `1: Bar; #if X #endif ;`) are classified over-acceptances (deferred item
  44's decided limit); a decoration `1: Bar #if X #endif ;` keeps its tree. Shapes 3 and 6, an empty group before a
  pattern-starting token: `1: A #if X #endif #if Y ; #endif 2: B;`, an empty group before any other group (`1: A; #if X #endif #if Y 3: C;
  #endif 2: B;`), and an empty group or a pattern group before a `preproc_split_case_extended` header
  (`#if X 1: A; #if Y #endif 2: #else 2: #endif B;`) were ERRORs; alc accepts them
  (`tools/alc_probe/cases/item47/`, `tools/alc_probe/cases/b7b3/case/`). `preproc_split_case_branch`'s `prec(25)` no
  longer covers the boundary after its `#endif`, so the empty group is a sibling `preproc_conditional_case` when no
  `:` and body follow (shape 6). Where more than one reading completes, dynamic precedence decides on purpose
  (`preproc_conditional_case` -2, `preproc_conditional_case_patterns` -1): an empty group directly before patterns is
  their pattern group, the owner's ruling and the rule the B7b-3 fixture already pinned for one group before a
  branch. **Tree-shape change** (0 production sites; every changed input is alc-valid, `tools/alc_probe/cases/item47/`):
  (1) an empty group with `#elif` or `#elif` + `#else` directly before a `preproc_split_case_extended` header, in
  either arm, with or without a branch before it in the arm (`#if X 1: A; #if Y #elif Z #endif 2: #else 2: #endif
  B;`), was a sibling `preproc_conditional_case` inside the header's arm and is now the header's
  `preproc_conditional_case_patterns` (the plain `#if Y #endif` form ERRORed and gets the same tree); (2) three or more
  empty groups before a branch, the first with `#elif` or `#else` (`#if Y #elif Z #endif #if W #endif #if X #endif 6:
  F;`), had the first as a sibling group and the rest inside a `preproc_split_case_branch`; all are now that split
  branch's groups. Measured by a variant sweep (main vs this build, 54,266 case bodies): every changed clean tree
  is one of these two and has fewer sibling groups; no other clean tree changed. One declared conflict and two
  `prec.dynamic` weights for the whole item; STATE_COUNT +2, parser.c +0.08%. Production trees identical in all four
  corpora.
- **`Visible = Where;` parses (deferred item 28).** `Where` at the start of a generic property value is an
  `identifier` when it is not a `where(...)` clause (alc resolves it as a name; `tools/alc_probe/cases/item28-visible-where/`),
  so `Visible = Where;` and expressions such as `Enabled = Where = false;` no longer ERROR. `SourceTableView = where(...)`
  and every other keyword `where` are unchanged (production trees identical in all four corpora). `Visible = Where();`
  stays an ERROR, as alc rejects it (AL0322). STATE_COUNT +59.
- **`profileextension ... extends Contoso.Sales."BASE PROF"` parses (deferred item 70).** A dotted base is one
  `qualified_name` node in `base_object`, as issue #36 did for the other extension kinds; a single name is unchanged.
  It was an ERROR over the qualifier; alc accepts it (`tools/alc_probe/cases/item70-profileextension/`).
  `node-types.json`: `profileextension_declaration.base_object` gains `qualified_name`.
- **A `TableData` option member is a leaf `identifier` (deferred item 27).** `OptionMembers = TableData,...`,
  `Option TableData,...` and `Description = TableData;` gave an `identifier` with an anonymous `"tabledata"` child,
  the one `identifier` that was not a leaf (6 production sites, DC and BCApps). Named trees are unchanged in all four
  corpora; the shape census now flags 0 types. Visible to consumers that walk anonymous children (py-tree-sitter,
  `grammar_name`): at those 6 sites the child is gone and the identifier's grammar name is no longer
  `tabledata_keyword`. STATE_COUNT -5.
- **`#if` groups anywhere in procedure parameter lists (deferred item 46, row B7b-1b).** A group may stand before or
  after a `;`, hold only a `;`, hold whole parameters (with `var`), replace the first parameter, nest, or be the whole
  list, in procedures, split procedure headers, events, interface procedures and triggers; alc accepts these and the
  parser ERRORed. New node `preproc_conditional_parameters` (unfielded, inside `parameter_list`, like
  `preproc_conditional_attribute_args`); `parameter_list` and its parameters stay unfielded, and a list that is one
  group is still one `parameter_list`. Production trees are unchanged in all four corpora (70,354 files). B7a:
  family parameter-list GAP 90 -> 0 (54 cells CONSISTENT, 18 OVERACCEPT: a doubled or leading `;` that alc rejects in
  one configuration, item 44's decided limit; 18 stay MIXED). An attribute alone in a group before a parameter still
  ERRORs (alc rejects every parameter attribute as syntax, AL0104, so only the configuration without it is valid).
  STATE_COUNT +89 (+0.31%), no conflict added, `parser.c` +0.22%. Like every strict list it over-accepts forms invalid
  in every configuration, e.g. an empty group between two parameters with no `;` (item 44's decided limit).
- **`OptionMembers` is keyed by name (deferred items 37, 38; roadmap B13). Tree-shape change for conditional
  values only.** The scanner emits a keyed token for `OptionMembers` (the compiler's one `OptionValues` property,
  on table fields and report columns), and its value is an option list that takes `#if` groups at any separator:
  holding members, blank slots and nested groups, or replacing a member. Valid shapes that ERRORed now parse:
  comma-free alternatives (`#if X A #endif #if not X B #endif ;`), a member group then `, B`, `A #if X , B #endif ;`,
  nested groups. `C D` (two members with no separator) is an ERROR again (it parsed clean). An all-`,` run is an
  `option_member_list`, no longer a `tabledata_permission_list` (item 38). A directive-only group next to the list is
  now the list's own `preproc_conditional_option_members` (as in the link family), not a decoration.
  `preproc_conditional_option_members` may now hold itself (`node-types.json`). Valid flat values keep their shapes,
  and production trees are unchanged in all four corpora (70,354 files). Flat values alc REJECTS move: integer lists
  (`OptionMembers = 1,2,3;`, `-1, 0;`) and `- 1` are now an `option_member_list` (alc AL0107), and `A + B` and
  `Foo::Bar` are now ERRORs (alc AL0104). STATE_COUNT +756 (+2.66%), `parser.c` +2.59%.
- **An orphan `else` is an ERROR (deferred item 43).** `else` is reserved where a statement name is read
  (`code_names`), so `A; else B;` and `Bar #if X ; #endif else Baz` no longer parse clean with `else` as a call
  statement. **Tree-shape change:** the valid split form (alc accepts it with `X` undefined) was a silent wrong tree
  and is now a visible ERROR at `else`; parsing it is still open (deferred item 74). `OptionMembers = else,B;`
  (alc AL0105) is now an ERROR as well. No production tree changes.
- **Traversal helper: a trailing comment on an `#endif` line is no longer listed in a split
  node's `SplitInfo.shared`** (deferred item 24). The same comment on an `#if`, `#elif` or
  `#else` line was already excluded; all four directive lines are now treated alike, in
  Python, JavaScript and Rust. No parse tree changes. Fixture: `tests/traversal/fixtures/cross_node.al`.

### Corrections to earlier entries

- **4.5.0 over-claimed the npm `exports` map.** It said the map "keeps every existing deep
  path open" and called the package change "additive". It is not: under an `exports` map
  Node does no extension or directory lookup, so a deep import must name the file,
  extension included (`@sshadows/tree-sitter-al/grammar.js` resolves, `.../grammar` and
  `.../traversal/index` do not). The exceptions are the
  mapped entries `@sshadows/tree-sitter-al/bindings/node` and `@sshadows/tree-sitter-al/traversal`.
  This was a breaking change for deep imports that relied on the lookup, shipped in 4.5.0.

## [4.6.0] — 2026-11-08

**Eleven issues (#30–#36, #39–#42) and deferred item 67 are fixed: `#if` shapes that alc compiles and the parser
rejected or read wrong.** A minor release, as 4.5.0 was, but several entries move the tree for consumers: read the
ones marked **Tree-shape change**. Production trees are unchanged in all four corpora (70,354 files) except
BCApps 29 IT `DetailedCalculation.Report.al`, now right (#41). Validated over **15,358 production AL files**
(BC.History), **0 errors**; 3,625 tests pass. STATE_COUNT +1,128 (+4.1%) and `parser.c` +6.9% against 4.5.0.

- **CI pins the tree-sitter CLI to v0.27.0** (`ci.yml`, `build-wasm.yml`): `setup-action/cli` installed
  `latest`, and v0.27.2 generates a different `src/parser.c`, which failed the regenerate-and-diff check. Moving
  to a newer generator is a separate, measured change.
- **An empty `#if` before a statement body no longer becomes the body (deferred item 67). Tree-shape change.**
  `while R do #if F #endif A();` made the empty group the `body` and `A()` a sibling statement, and before a
  then-branch the `else` became a call named `else`, all with no ERROR. Directive-only groups before any body
  (then, else, loop, `with`, case branch) are now unfielded `preproc_conditional_statement` children of the host,
  before the fielded body; `node-types.json` adds that child to the hosts. A group with content is still the body.
  Also closes 6 B7a GAP cells (`case-branch / empty`). STATE_COUNT +471 (+1.7%), `parser.c` +3.1%.

- **`#if` regions in routine headers and var sections (issues #30, #31, #32, #35).** Each shape below was ERROR
  nodes on input alc accepts in every configuration (probes in `tools/alc_probe/cases/issues30-36/`):
  - #30: `preproc_conditional_var` nests (an arm may hold another), as the other conditional kinds do.
  - #31: a routine's var region before `begin` is a `var_section` or a run of `preproc_conditional_var_block`s,
    and each arm of a block is a region again, so blocks follow each other and nest (also inside one arm of a
    split preamble).
  - #32: **new node** `preproc_split_trigger_preamble`, the trigger sibling of
    `preproc_split_procedure_preamble`: trigger header and var region per arm, shared `body` after `#endif`.
  - #35: **new nodes** `preproc_conditional_return` (each arm a whole return clause, `return_value` /
    `return_type` inside the arm) and `preproc_conditional_return_type` (`Result:` then one `return_type` per
    arm).
  Tree note: an empty `#if` group inside a `preproc_conditional_var` arm, directly before a declaration, is now a
  nested `preproc_conditional_var` (the choice already made at `var_body` top level) rather than the
  declaration's name group; two `strict_conditional_var_names` fixtures record it. Inside the ERROR of the
  `directive_line_rejected` negatives a trigger's name now carries its `name` label.
- **A namespace-qualified name after `extends` or `implements` (issue #36).** `extends Contoso.Sales.Customer`
  kept one segment and made the rest an ERROR. A dotted name is now one `qualified_name` node under `base_object`
  / `interface` (one node per `implements` entry); a single name keeps its plain `identifier`. alc accepts it for
  table, page, enum and permissionset extensions and `implements`; profile extensions are unchanged (unprobed).
  `node-types.json`: `qualified_name` added to those fields.
- Size for the five: STATE_COUNT +199 (+0.72%), `parser.c` +0.6%. No production tree changes (four corpora).

- **An extension may name its base object by number (issue #34).** `tableextension 50102 "X" extends 50101` made the
  whole object a root ERROR. `base_object` now takes an `integer` for the table, page, report and enum extensions
  (and the split-declaration header), which alc 18.0.41 accepts; it stays name-only for a permissionset extension,
  which alc rejects (AL0653), and for a profile extension. `node-types.json`: `integer` added to those
  `base_object` fields. STATE_COUNT +4.
- **`preproc_split_procedure_preamble` exposes its shared `code_block` as `body` (issue #33)**, as
  `preproc_split_procedure` does. **Tree-shape change** (a field label only): consumers reading the block as an
  unlabelled child should read `body`.

- **Chains of split blocks no longer hit tree-sitter's parse-version limit (issues #40, #41).** An if / else-if
  chain whose blocks each hold a block opened inside `#if` and closed after `#endif` (three blocks or more), or a
  whole `if … else begin … end;` inside `#if` (eight blocks or more), ERRORed over the whole procedure: one GLR
  version per block read `end;` as a call of a name `end` and stayed alive until `MAX_VERSION_COUNT` /
  `MAX_LINK_COUNT` dropped the right one. The scanner now kills that version at once: `end` where a statement can
  start (BEGIN_KEYWORD valid, END_KEYWORD and PREPROC_SPLIT_END not) is `_malformed_directive`. This is the check
  proposed in #41. alc reserves `end` there (AL0519); `End` as a value (`OptionMembers`, `InitValue`,
  `ValuesAllowed`, `const(End)`, `filter(End)`, page links, table views) parses as before, pinned by
  `test/corpus/end_as_value_test.txt`. **Tree-shape change** at one production site, an improvement: BCApps 29 IT
  `DetailedCalculation.Report.al:192-194`, where `end;` inside a later `#if` read as `call_statement(identifier)`
  and is now the `end_keyword` closing the `begin` opened by the earlier `#if`. The six `directive_word_boundary`
  negatives (input alc rejects) recover more narrowly: `end`/`else` stay keywords, no MISSING `end`.
- **`end;` in both arms of `#if/#else`, the later arm closing after statements of its own (issue #42).**
  `B(); #if A end; #else C(); end; #endif` gave P's `code_block` a MISSING `end_keyword` and ran on over the next
  procedure. A later `#elif`/`#else` arm of `preproc_split_code_block_end` may now hold statements before its
  `end_keyword`. STATE_COUNT +1. The same shape with statements in the FIRST arm is still open
  (`docs/deferred-work.md` item 68).

- **An empty `#if` between a then-branch and `else` no longer ends the `if` (issue #39). Tree-shape change.**
  `if C then A() #if X #endif else B();` used to end the `if_statement` at `A()`, with the group a sibling
  statement and `else` a `call_statement` named `else`, and no ERROR. Directive-only groups (nested groups,
  `#elif`/`#else`, comments and pragma lines only) before an `else` are now children of the `if_statement`,
  between `then_branch` and `else_keyword`, each a `preproc_conditional_statement`; `node-types.json` adds that
  child type to `if_statement`. The traversal policy gives the slot `if_statement:<children>` the policy
  `decoration`, like the case-branch decorations. A new hidden external token, `_preproc_open_before_else`
  (aliased to `preproc_open`), carries the decision: the scanner looks past the group's `#endif` for `else`. No
  production file has the shape: all 70,354 trees of the four corpora are byte-identical to 4.5.0.
  STATE_COUNT +453 (+1.7%), `parser.c` +3.1%; speed unchanged within an 8-round `ab` screen (DC 1.004, BC.History
  0.979, both below its ~5% resolution).

## [4.5.0] — 2026-10-25

**`#if` groups are now structural in expressions, statement terminators, strict lists and property values.**
A minor release, as the earlier tree-shape phases were, but several entries below move the tree for consumers:
read the ones marked **Tree-shape change** or **Breaking**, the **Migration** notes in the B7b-3 and `TableRelation`
entries, [`docs/expression-regions.md`](docs/expression-regions.md) and [`docs/traversal.md`](docs/traversal.md)
before upgrading. Validated over **15,358 production AL files** (BC.History), **0 errors**; 3,599 tests pass.

- **`#if` inside expressions (B7b-2).** A group may stand anywhere in an expression: tails at every expression slot,
  operand prefixes, and the new `preproc_conditional_operand` in place of a whole operand. Inside a region that
  holds a group the binary/unary nesting is not a grouping claim; the consumer rule is the transparent-region
  contract in `docs/expression-regions.md`. This resolves most of the 4.0.0 known limitation (an expression
  continued across a `#if` boundary). What remains is recorded in `docs/deferred-work.md` items 51 (shape 3),
  56 and 57 (still ERROR), 58 and 65 (over-acceptance), 52 and 53 (quadratic parse time on long runs of groups).
- **Statement terminators (B7b-3).** Terminators, case-branch separators and the move header accept `#if` groups;
  `call_statement` no longer contains its `;`, and a bare name in statement position is a `call_statement`.
- **Strict delimited lists (B7b-1).** A `#if` group may stand anywhere in eight strict lists.
- **Property values (B11, B4, B5, B5b, B8).** A value may be a run of `#if` groups; the ML, `Namespaces`,
  `TableRelation` and link-family properties are keyed by name; `CalcFormula` takes a whole-value `#if`.
- **Parser tables reduced (D1)**, no tree change: STATE_COUNT −6.2%, `parser.c` −10%.
- **Small fixes:** empty tail arms (issue #38), a unary-only prefix arm (item 61), a prefixed property value with a
  tail (item 62), an empty prefix arm (item 66), malformed and incomplete directive lines are an ERROR (B2, B3),
  statements must be invocations (B6), and the entries under Fixed.
- **Tools:** the B7a separator and continuation audit, and the F0 traversal helper in every binding.

**Speed against 4.4.1 was not measured.** `python -m tools.perf ab --lib-a <v4.4.1> --lib-b <4.5.0> --rounds 8`
(2026-10-25) refuses to time libraries that build different trees, and these do: 568 of 1,352 DC files (1-minute
load 5.07 at start) and 3,016 of 15,358 BC.History files (load 3.79 at start, outside CPU above `ab`'s threshold
during the tree check). The same-tree measurements per phase are in the entries below: D1 against `960ed31` about
1.00 on both corpora; B7b-2 about 4% slower on DC and within noise on BC.History (deferred-work item 54).

### Added

- **A separator and continuation audit tool and its matrix (roadmap B7a, no grammar change).**
  `python -m tools.b7_audit` (`census`, `run`, `report`) enumerates every separator, terminator and expression-continuation
  site of `grammar.js`, generates `#if` placements for each, judges 24,355 cells against `alc` and the config oracle, and
  writes `docs/b7-separator-continuation-matrix.md` with a ranked fix list for B7b+. Canonical evidence is
  `tools/b7_audit/evidence.jsonl.gz`; every defect group has a pinned witness (an alc probe under
  `tools/alc_probe/cases/b7-audit/` and a `test/corpus/b7_gap_*_test.txt` case, or a SILENT test; GAP witnesses use `:error`, over-accepts witnesses are pinned as trees). `census --check` is gated by
  validate-grammar.sh Step 5g and CI; `run --check` (slow) stays manual.

- **A classified traversal helper for `#if` code, in every binding (roadmap F0).**
  The tree parses every `#if` branch, so it holds conditional containers, constructs
  assembled from pieces in different branches, their fragments and the directive
  lines. `traversal/policy.json` classifies every such node type into seven classes
  (never by its name), ships in the npm, PyPI and crates.io packages, and is gated
  against `src/node-types.json` and the oracle registry by
  `tools/traversal_census.py` (validate-grammar.sh Step 5f). `walk` reports each node
  with its class, field, UTF-8 byte span and the `#if` arms around it; split
  constructs carry a `SplitInfo` listing every arm's pieces and the shared parts.
  `arm_pieces` / `armPieces` (all three runtimes) returns an arm's pieces with
  fragments expanded recursively, since a fragment wholly inside one arm has no
  `SplitInfo` of its own; it does not expand shared parts.
  Python `tree_sitter_al.traversal`; JavaScript `@sshadows/tree-sitter-al/traversal`
  (from `require()` and from ES modules: `package.json` gains an `exports` map that
  keeps every existing deep path open), one implementation for the native binding and web-tree-sitter that never loads the
  addon; Rust `tree_sitter_al::traversal` behind the new `traversal` feature (off by
  default; adds `tree-sitter >=0.25, <0.27` and `serde_json`). All three give the same
  visits on the same fixtures. `npm test` now runs the traversal JS tests. Three new CI
  jobs: `traversal`, `traversal-node` (Node 18 and 24) and `traversal-packages`. Additive: no parse tree changes. See `docs/traversal.md`, which also shows
  how to migrate the walk patterns that lose `#if` content today. Recursion alone
  does not fix node-kind recognition: use `SplitInfo`.

### Changed

- **Parser tables reduced (roadmap D1), no tree change.** Spec
  `docs/superpowers/specs/2026-10-22-d1-state-reduction-design.md` (execution amendments 1-5); method record
  `docs/state-reduction-method.md` pass 5. Three tree-preserving factorings of the split-if family share a complete
  unit as a hidden rule:
  - C1 `_split_if_begin_else_head` (`af0931f`);
  - C2 `_split_stmts_end` (`a4cf0f2`);
  - C3 `_endif_stmts_end_guard` (`437215c`).

  **Metrics, re-measured at `437215c`** (`./tools/metrics.sh --vs 960ed31`, `jq '.conflicts|length' src/grammar.json`,
  `./tools/ts-lock.sh tree-sitter test`):

  | metric | before (`960ed31`) | after |
  |---|---|---|
  | STATE_COUNT | 28,742 | 26,968 (−1,774, −6.17%) |
  | LARGE_STATE_COUNT | 10,562 | 9,389 (−1,173) |
  | SYMBOL_COUNT | 1,325 | 1,328 |
  | declared conflicts | 272 | 273 |
  | `parser.c` | 68,647,284 B (65.5 MiB) | 61,703,620 B (58.8 MiB, −10.11%) |
  | `tree-sitter-al.wasm` | 30,103,180 B | 26,977,685 B |
  | `grammar.js` lines | 8,185 | 8,188 |
  | `tree-sitter test` | 3,571 | 3,571, all pass |

  That leaves 1,802 STATE and 1,334 LARGE under the ceilings (28,770 / 10,723), which is room for deferred items 61,
  62, 51 shape 3 and 58. Where a correctness fix needs more, correctness wins over the ceilings.

  **No valid tree changed.**
  - `src/node-types.json` is byte-identical.
  - `python -m tools.perf delta` against `960ed31` changed 0 files in BC.History (15,358), DC (1,352), BC28.1
    (16,928) and BCApps-29.0 (36,716).
  - The `has_error` sweeps and the full config-oracle tier (`findings.jsonl` byte-identical, 14,662 configurations,
    0 discrepancies) are the same as at `960ed31`.
  - `tools.perf incremental` found 0 mismatches on the four corpora.
  - All 24,355 B7a verdicts are unchanged.

  **Speed.** `tools.perf ab`, 24 rounds, time `960ed31` / time D1, with identical trees: DC 1.012 and 1.003,
  BC.History 1.003 and 0.997 (`ab_accept` exit 0). Incremental DC: 0.229 ms per edit, between the two base runs of
  0.251 and 0.215.

  **Recovery trees only.** Recovery may change on input that already ERRORs (USER DECISION 2026-10-22).
  - The one corpus fixture affected is the deliberate negative `b7_gap_split_if_begin_test.txt`, "B7a GAP:
    split-if-begin / first-replace" (C2). It is still an `:error` case.
  - B7a evidence changes in 231 alc-accepted GAP cells, and only in the `oracle` and `error_in_hole` fields.
    - C1 changed 94 cells and C2 changed 153. The two sets overlap in 8 cells, so their union is 239.
    - The 231 are that union minus 8 cells that C2 returned to base's observation, all
      `occ:preproc_split_if_then_begin:0.5.0.0@preproc_split_if_then_begin_else_shared#{elif, elif+comments,
      elif+not, nested, nested+comments, sep-only, sep-only+comments, sep-only+not}`.
  - In 3 of C2's cells, the whole codeunit body becomes one ERROR (deferred-work item 64).

  **B7a census.** `registry._alias_problem` now accepts a live host that is the rule a slot was factored out of
  (amendment 1). `key-aliases.tsv` gains 8 rows, and the matrix gains 8 `no-evidence | equiv row` lines.

- **An `#if` group may stand anywhere inside an expression (roadmap B7b-2, spec
  `docs/superpowers/specs/2026-10-20-b7b-2-expression-continuations-design.md` rev 3 with execution amendments).
  New node type `preproc_conditional_operand`; widened fields; production trees unchanged.** Before, an expression
  could carry one `#if` tail at nine slots and one operand prefix inside four binary rules; 6,667 of the B7a matrix's
  7,894 continuation cells were GAP (ERROR) or SILENT (clean, wrong tree). Now:
  - *Continuations at every expression slot.* Every region root (assignment right, `if`/`while`/`until` conditions,
    `case` expression, `for` start and end, `exit` value, call arguments, subscript indices, list elements, ternary
    condition / then / else, parenthesized inner, range ends, `with` record, `foreach` iterable, split-if heads,
    split-call arguments) takes a `preproc_conditional_expression_tail`.
  - *Nested and consecutive groups.* A tail arm may hold a nested tail; after `#endif` a root tail takes more
    continuations and a consecutive tail (its last child); inside an arm consecutive groups are siblings.
  - *`in`, `is`, `as` continue an expression*, with their typed right (a list, a type) as the operand:
    `operator: (in_keyword | is_keyword | as_keyword)` in tails and prefixes.
  - *Operand groups.* `preproc_conditional_operand` stands in place of a whole operand (binary left and right, unary
    operand, region-root start, the typed right of `is`/`as` with `type_specification` arms, the right of `in`); in a
    receiver position (member and subscript object, call function, assignment target) its arms are postfix-safe atoms.
  - *Leading and consecutive prefixes.* `#if X a + #endif b` at a region's start, and several prefixes in a row
    between a binary's operator and right.

  ```
  x := 2 * #if X 3 + 4 #else 5 #endif;      (schematic: each directive on its own line)
    before: ERROR
    now:    right: (multiplicative_expression left: (integer)
              right: (preproc_conditional_operand (preproc_if ...) operand: (additive_expression ...)
                       (preproc_else) operand: (integer) (preproc_endif ...)))

  i2 := i #if X as IFoo #endif;             (deferred-work item 41, now closed)
    before: right: (identifier), then a sibling
            (preproc_conditional_statement (call_statement function: (identifier)) (call_statement function: (identifier)))
    now:    right: (identifier)
            (preproc_conditional_expression_tail (preproc_if ...) operator: (as_keyword)
              operand: (type_specification (identifier)) (preproc_endif ...))

  repeat Foo(); until C #if X and (C) #endif;   (deferred-work item 39 shape 1, now closed)
    before: ERROR
    now:    (repeat_statement ... condition: (identifier) (preproc_conditional_expression_tail ...))
  ```

  **The transparent-region contract.** Inside an expression region that contains a tail, prefix or operand group,
  the nesting of the binary and unary nodes is **not** a grouping claim: a consumer splices the active arm, flattens
  and regroups by the operator ladder (examples in this entry are written on one line for brevity; in real code each
  directive stands on its own line). `x := 2 * #if X 3 + 4 #else 5 #endif;` is `(2 * 3) + 4` at X although the tree
  holds `3 + 4` under the group. Regions without a group keep their trees and claims. Rule, ladder and worked trees:
  `docs/expression-regions.md` (linked from `docs/traversal.md`). The operand group is an ordinary operand under the
  binaries' static precedence (no positional dynamic bonus: `2 + g + 1` is `(2 + g) + 1`); a comma-less signed
  reading (`Foo(#if X 1 #else 2 #endif + 3)` as an argument group and an argument `+3`) loses through a global
  `prec.dynamic(-2)` on `unary_expression` and on both signed `option_member` alternatives. Any GLR fork whose two
  readings differ only by a sign now picks the reading without it.

  **Widened and narrowed fields** (`python tools/nodetypes.py diff main`; `tools/check-field-types.py` pins each).
  Gain `preproc_conditional_operand`: `left`/`right` of the four binary rules, `left`/`right` of `in`/`is`/`as`,
  `unary_expression.operand`, `assignment_statement.right`, `call_expression.function`, `member_expression.object`,
  `subscript_expression.object` and `index`, `range_expression.left`/`right`, the ternary parts, and every region
  root's field (`condition`, `expression`, `start`, `end`, `iterable`, `record`, `return_value`, `source`, the split
  hosts' `condition`). Gain `preproc_conditional_expression_tail` / `preproc_operand_prefix` children: the region roots'
  hosts and the argument, list-element and case-pattern groups, `case_branch` and the split case hosts (a leading
  prefix before a case pattern), and `property_expression` (a prefix or tail beside a property value). New unfielded
  children (`+ field X.(children)`): `in_expression`, `is_expression` and `as_expression` take
  `preproc_operand_prefix` (the typed prefix before the right), `unary_expression` takes `preproc_operand_prefix`
  (between its operator and operand), `range_expression` and `ternary_expression` take
  `preproc_conditional_expression_tail` and `preproc_operand_prefix` (beside each end or part, which are region
  roots); the four binaries, `assignment_statement` and `parenthesized_expression` go from one to `multiple` unfielded
  children. `preproc_conditional_operand` is also a new unfielded child of `argument_list`, `list_literal`,
  `parenthesized_expression`, `subscript_expression`, `preproc_conditional_arguments`,
  `preproc_conditional_list_elements`, `preproc_split_call_statement` and `property_expression`, and appears in the
  `operand` field of the tail and of the prefix. `preproc_conditional_expression_tail.operand` and `.operator`, and
  `preproc_operand_prefix.operand` and `.operator`, take `type_specification` and the three keyword operators; the
  tail's two fields become `required: false`. A prefix arm may also be a unary operator alone (`+`, `-` or `not`,
  in `operator` with no `operand` before it; it is a unary over the operand after `#endif`), so
  `preproc_operand_prefix.operator` also takes `not` and `preproc_operand_prefix.operand` is `required: false`
  (the item-61 fix under Fixed). Consumers regroup a region from `docs/expression-regions.md`, which says which region each
  prefix and tail belongs to. Narrowed: `assignment_statement.left`, `member_expression.object` and
  `subscript_expression.object` no longer list binaries, unaries, literals, list literals or ternaries;
  `ternary_expression` and `assignment_expression` are gone from the binary and `in`/`is`/`as` operands,
  `unary_expression.operand`, `ternary_expression.condition`, and the `operand` of a tail and of a prefix. No valid
  AL changes its tree; invalid input that main parsed clean now has an error: a list-literal object
  (`x := [1, 2].Count();`, `x := [1][1];`) and a literal assignment target (`1 := 2;`, `'a' := 2;`; `[1] := 2;`
  recovers as a subscript with a MISSING name), all of which alc rejects with AL0104.

  **Still ERROR, each a deferred-work item.** The three crossing forms of spec 3.4 (a group before a postfix whose arm
  is not a postfix-safe atom, a `?`/`:` inside an arm, one group continuing an expression and supplying list items;
  item 57; a tail before a postfix, `T1 #if X + T2 #endif .ToUpper()`, is one of them), case-pattern slot
  continuations (item 56), item 51 shape 3, `;` inside continuation arms (item 39 shape 2). (A group whose arm is
  only a unary operator, item 61, and a prefixed property value with a tail, item 62, are fixed: see Fixed.) Clean but wrong, as on main: list spanning
  across an `#else`, `Foo(1 #if X + 2 #else , 3 #endif)`, reads `+2` as a second argument (item 57, a SILENT witness).
  Over-acceptances, classified: `op-only` (157 cells) and an operand group with no `#else` arm in a required operand
  position (36 cells), item 44; `in`'s right takes a non-list arm, item 58. Known limits: N consecutive groups at a
  root parse in quadratic time (item 52, longest real run 3), a tail on a nested ternary's condition likewise (item
  53).

  **Production trees unchanged.** `python -m tools.perf delta` against main: BC.History, DC and BC28.1 0 files
  changed; BCApps-29.0 1, `ERMPurchaseReportsIII.Codeunit.al`, which already ERRORs and only recovers differently
  (`tools/perf/delta-reviewed.tsv`). The 3 production operand prefixes and the 1 `preproc_conditional_arguments`
  site are unchanged.

  **Config oracle.** One region assembler (`tools/config_oracle/lowering/regions.py`) replaces the tail and prefix
  assemblers: one invocation per region at its root, splice, flatten, compose by the ladder (unary at 7 added to
  `lowering/expression.py`), validate after composition; a non-alternating argument list whose flat text is one item
  is a discrepancy, and a non-operator token is never a region atom. It does not check nesting inside a region, by
  the contract (item 55). Full tier over the four corpora: 14,662 configurations, 0 discrepancies; 7,662 B7a cell
  configurations moved from cannot-validate to pass.

  **Gates.** B7a matrix: GAP 13,081 -> 8,166, SILENT 396 -> 325, CONSISTENT 6,627 -> 11,357, MIXED 3,981 -> 4,021,
  UNCHECKED 123 -> 339 (out-of-scope B12 cells that now parse, item 60). `tools/b7_audit/b7b2-manifest.tsv`: 8,310
  cells, 6,024 admitted, `--final B7b-2/ --require-oracle` 0 problems; b7b1 and b7b3 manifests 0. Ladder fixtures
  `test/corpus/b7b2_ladder_matrix_test.txt` (21 cases) and `b7b2_ladder_positions_test.txt` (10 cases) pin the
  grouping with generator-composed trees. Scaling series added for tails, operand groups, nested groups and mixed
  prefixes.

  **Cost.** STATE_COUNT 23,737 -> 28,742 (+21.1%), LARGE_STATE_COUNT 7,482 -> 10,562, SYMBOL_COUNT 1,279 -> 1,325,
  declared conflicts 230 -> 272, parser.c 53,974,023 -> 68,647,284 bytes (51.5 -> 65.5 MiB), grammar.js 7,614 -> 8,184
  lines, `tree-sitter test` 3,429 -> 3,565, `tree-sitter-al.wasm` 21,073,645 -> 30,103,180 bytes (all within the
  user's raised ceilings: STATE 28,770, LARGE 10,723, parser.c 80 MiB). `tools.perf ab` (24 rounds, ABBA, pinned),
  time main / time branch: BC.History 0.997 and 0.981 (accepted by `ab_accept.py`); DC 0.964, 0.957 and 0.963, about
  4% slower, accepted by the user as report-only and recorded in `docs/performance-baselines.md`; speed pass item 54.

- **Statement terminators, case-branch separators and the move header accept `#if` groups; a parenless call has one
  shape (roadmap B7b-3, spec `docs/superpowers/specs/2026-10-08-b7b-3-statement-terminators-design.md` rev 3 with
  execution amendments). Breaking for tree consumers: `call_statement` no longer contains its `;`, and bare names in
  statement position become `call_statement`.** Production delta against main (`python -m tools.perf delta`, every
  node, field and span compared, each change explained by a named edit class): BC.History 0 files changed, BC28.1 0;
  DC 384 files (2,951 calls lose their `;`, 29 bare names become calls); BCApps-29.0 20 files (360 calls lose their
  `;`), plus one file that already ERRORed and only recovers differently (`ERMPurchaseReportsIII.Codeunit.al`,
  listed in `tools/perf/delta-reviewed.tsv`).

  **Migration.**
  - *A call's `;` belongs to the enclosing statement route.* Before, `Bar;` was
    `(call_statement function: (identifier) ";")`; now the `call_statement` ends at the name and the `;` is the next
    child of its host (`statement_block`, `case_branch`, ...), as for every other statement:
    ```
    Bar;   before: (statement_block (call_statement function: (identifier) ";"))     the call's last child
           now:    (statement_block (call_statement function: (identifier)) ";")     the host's next child
    ```
    A query or walker that took a call's end byte as the end of the statement must use the host's `;`.
  - *Every bare name in statement position is a `call_statement`.* Before, only `Name;` was; `Bar` before
    `end` / `else` / `until`, `Order;` and `Table;` were a bare `(identifier)` (deferred item 40, now closed):
    ```
    if Ok then Baz end   before: then_branch: (identifier)
                         now:    then_branch: (call_statement function: (identifier))
    Order;               before: (identifier)    now: (call_statement function: (identifier))
    ```
    `identifier` and `quoted_identifier` are gone from every statement slot in `node-types.json`
    (`statement_block` children, `then_branch`, `else_branch`, loop and case `body`, the split-construct hosts);
    `asserterror_statement.body` and `preproc_guarded_statement` gain `call_statement`.
  - *Error trees.* In a file that already has an ERROR, a name the parser recovers in statement position may now be a
    `call_statement` where it was an `identifier`, and `highlights.scm` captures it as `@function.call`. A misplaced
    `else` after a terminated statement (`if C then Bar; else Baz;`, which alc rejects with AL0110) still parses
    clean, and the `else` is now `(call_statement function: (identifier))` (deferred item 43, pinned in
    `test/corpus/b7b3_orphan_else_overaccept_test.txt`). The same `else`-as-call shape also occurs, with no ERROR, on
    VALID split input: `if C then Bar #if X ; #endif else Baz;` (each directive on its own line) is accepted by alc at
    X=0, where the `else` belongs to the if; the oracle reports the discrepancy (item 43).
  - *`preproc_split_call_statement` ends at its `)`*; its `;` is the host's, like a call's.
  - *Case branches.* A `preproc_conditional_case` arm may hold `empty_statement` (a lone `;`, the separator of the branch
    before it in that configuration) and nested `preproc_conditional_case`, beside `case_branch`:
    `1: I := 2 #if X ; #endif 2: Bar;` was an ERROR and is now `case_branch`, `preproc_conditional_case(preproc_if,
    empty_statement, preproc_endif)`, `case_branch`. A directive-only group between a branch body and the branch's own
    `;` is a child of the branch, unfielded, before the `;`: `1: Foo() #if X #endif ;` gives
    `(case_branch pattern: ... body: (call_expression ...) (preproc_conditional_case ...) ";")`. This holds in
    `case_branch`, `preproc_split_case_branch`, `preproc_split_case_extended` and `preproc_split_case_end_branch`
    (each gains a `preproc_conditional_case` child type). Exception: in `1: asserterror #if X #endif ;` the empty group
    is the `asserterror_statement`'s `body` (a `preproc_conditional_statement`). `preproc_split_case_extended` arms take the same items as a case group's
    arms (`empty_statement`, nested groups).
  - *Move header.* `moveafter` / `movebefore` / `movefirst` / `movelast` take a group where the target or the fixed `;`
    stands. Three routes: route 1 (`T; A, B` with groups among the elements) is B7b-1's, unchanged; route 2 (`T` then a
    group) and route 3 (a group first) use the new node `preproc_conditional_move_args`, with `;` or `,` anywhere in its
    arms. Roles are fielded only where they are structurally known: route 2's first name is `target`; every other name
    on routes 2-3, inside or outside a group, is unfielded, because whether it is the target or an element can depend
    on the configuration (spec 5.3). `target` is therefore `required: false` on all four nodes.
    ```
    moveafter(T #if X ; A #endif , B)   before: ERROR   (schematic: each directive on its own line)
    now: (moveafter_modification target: (identifier)
           (preproc_conditional_move_args (preproc_if ...) ";" (identifier) (preproc_endif ...)) "," (identifier))
    ```
    Flat `moveafter(T;)`, `(T, B)`, `(T; B; C)`, `(T)` and `()` still ERROR.

  **Queries.** `highlights.scm` captures `(call_statement function: (identifier))` and the quoted form as
  `@function.call`; `tags.scm` emits `@reference.call` for both. Parenless calls were captured by neither.

  **Over-acceptances and debt.** The parser does not track separators per arm, so some case and move forms invalid in
  every configuration parse clean; each is pinned and classified (deferred-work item 44). Deferred: items 47 (six case
  shapes alc accepts that still ERROR), 48 (a `;` next to an empty statement group whose split tree is wrong in every
  configuration; 18 manifest cells), 49 (manifest cells deferred because the oracle cannot lower their host, C1/B12), 50
  (a `;` group beside a split case's end branch has no slot, 18 cells).

  **Config oracle.** Case runs: every `empty_statement` directly in a case group arm is marked; after selection a marked
  `;` is appended to the immediately preceding unterminated branch, outside `body` (rewrite `case-terminator-attach`),
  or into a preceding body that owns an optional `;` it lacks; decorations are validated as directive-only in every arm,
  then deleted. `1: if C then Foo #if X ; #endif else Bar;` reads the `else` as the case's or the if's depending on X;
  the configuration the tree does not show is refused as `lowering:one-reading` (debt B12). Statement runs: rewrites
  `empty-body-terminator` (a body that selection removed takes the next `;` as `body: empty_statement`, as flat
  `if C then ;` reads), `filled-terminator` and `orphan-terminator`. Move: one adapter (`lowering/move_args.py`) validates
  routes 1-3 for every move modification, flattens both group types and requires `name ; name (, name)*` per
  configuration before it assigns `target` / `element`. Full tier over the four corpora: 0 discrepancies.

  **Gates and tools.** `python -m tools.perf delta` (structural production delta with edit classes E1 call-terminator-out,
  E2 split-call-terminator-out, E3 bare-name-wrap; exit 1 on any unexplained change); `tools/perf/ab_accept.py` (both
  `ab` runs' median >= 0.97, same libraries, >= 24 rounds); manifests declare their family universe in a `# families:`
  header and are checked with `python -m tools.b7_audit manifest --check --manifest PATH`
  (`tools/b7_audit/b7b3-manifest.tsv`: families `statement-terminator`, `move-modification`, `case-branch`, `split-call`;
  2,699 cells, 1,251 admitted, 0 problems; the B7b-1 manifest stays at 0 with its 72
  move cells transferred); `tools/b7_audit/key-aliases.tsv` maps a census key whose rule path moved to its live key, so
  frozen cell ids stay valid; `tools/perf/strict_lists_scaling.py` gains case and move series, each input run in a
  killable worker with a 10 s ceiling. B7a matrix: GAP 13,807 -> 13,081, SILENT 468 -> 396, CONSISTENT 5,829 -> 6,627,
  UNCHECKED 123 -> 123. The 495 repaired cells that had no structural assertion (399
  `preproc_split_call_statement` cells, which now parse but which the oracle does not lower, spec 3.3, C1; 96 case-branch
  cells, 54 of them in split-case wrappers the oracle does not lower either) are gated by assertion rows that fail on main
  and hold on the branch. Family `statement-terminator`: GAP 84 -> 18, SILENT 213 -> 30; `move-modification` GAP 72 -> 0.

  **Cost.** STATE_COUNT 23,579 -> 23,737 (+0.67%), SYMBOL_COUNT 1,268 -> 1,279, GLR conflicts 224 -> 230 (case
  decorations), parser.c 53,778,268 -> 53,974,023 bytes, `tree-sitter-al.wasm` 20,986,384 -> 21,073,645 bytes.
  `tools.perf ab` over BC.History (trees identical), 24 rounds, two runs, time main / time branch: 0.996 (CI 0.995-1.000) and 0.996 (CI 0.991-0.999), on a busy machine (outside CPU
  mean 6.1 cores); accepted by `ab_accept.py` (threshold 0.97).

- **An `#if` group may stand anywhere in eight strict delimited lists (seven host conversions; roadmap B7b-1, spec
  `docs/superpowers/specs/2026-10-07-b7b-1-strict-conditional-lists-design.md`). Breaking for node-API consumers
  only through the field changes below; every production tree is byte-identical in all four corpora (full cursor-tree
  parity, `python -m tools.perf parity`: BC.History 15,358 files, DC 1,352, BC28.1 16,928, BCApps-29.0 36,717).**
  alc accepts a group before or after a separator, holding only a separator or both, replacing the first item, nested
  and adjacent, e.g. `key(PK; A #if X , B #endif , C)`; the parser ERRORed. The lists: `implements`, key / fieldgroup /
  `addlast` field lists, the `sorting( )` inner list, the `ascending( )` / `descending( )` inner list of an `OrderBy`
  item, the move element list after the fixed `;`, array dimensions, attribute arguments and variable names (also after
  a variable attribute). The outer `OrderBy` list, the move target and fixed `;`, type arguments and `addfirst` in
  fieldgroups stay outside (B12, B7b-3, B7b-1g; alc rejects `addfirst` there).
  - New node types, one per list, each holding its arm's items with the host's item field (`multiple`, not
    `required`): `preproc_conditional_implements` (`interface`), `preproc_conditional_field_list_items`,
    `preproc_conditional_sorting_fields`, `preproc_conditional_order_by_fields`, `preproc_conditional_move_elements`
    (`element`), `preproc_conditional_array_dimensions` (`sizes`), `preproc_conditional_attribute_args`,
    `preproc_conditional_var_names` (`name`). Unfielded lists stay unfielded.
  - **Fields now optional** (`required: false`), because every item may sit in a group: `implements_clause.interface`,
    `addlast_fieldgroup_modification.fields`, `element` on the four `move*_modification` nodes, `array_type.sizes`,
    `variable_declaration.name`. A query on the host field does not see an item inside a group: field labels are
    parent-child.
  - `node-types.json` now reports the children of `field_list` and `attribute_argument_list` as `required: false`. That
    is a generator artifact of the shared seam helpers; neither list can be empty.
  - The grammar now accepts empty `sorting()`, `ascending()` / `descending()` and `addlast(X; )`, which alc accepts.
  - Scanner: the `var_attribute_open` lookahead steps over a conditional name stream (`[NonDebuggable] A #if X , B
    #endif : Integer;`) and reads an escaped `""` inside a quoted name.
  - Grammar: `strictConditionalList` / `strictListBody` generate each list; the var-names group carries
    `prec.dynamic(-1)` and 10 GLR conflicts (an empty group before a declaration may be a sibling conditional).
    STATE_COUNT 23,213 -> 23,579 (+1.6%), SYMBOL_COUNT 1,217 -> 1,268, parser.c +1.6%; `tools.perf ab` over DC within
    noise (0.988 / 1.003 / 1.014); a candidate-only scaling benchmark (`python -m tools.perf.strict_lists_scaling`)
    shows linear growth in list length and nesting depth.
  - Config oracle: a family-schema registry for these lists (`tools/config_oracle/lowering/conditional_lists.py`):
    each group is validated on the split tree (parent, slot, region, arm containment, order) and each configuration's
    reconstructed list must read `item (sep item)*`; an emptied list lowers by the flat grammar
    (`optional-list-removed:<kind>`). Full tier over four corpora: 0 discrepancies. Groups under `preproc_split_key`
    headers or in a `preproc_split_declaration` are cannot-validate in the oracle (`lowering:unsupported-type`,
    classified `debt(C1)`), so the 0-discrepancy claim does not cover those routes.
  - B7a audit: a frozen route manifest (`tools/b7_audit/b7b1-manifest.tsv`, `python -m tools.b7_audit manifest
    --check`) gates the change: all 1,404 admitted cells reach their frozen verdict (GAP 14,692 -> 13,807, CONSISTENT
    4,944 -> 5,829). A registry reason starting `ALC-MEASURED:` disables class sampling for that row (`evidence.py`).
    `tools/b7_audit/strict_list_assertions.py` regenerates the assertion rows for those cells.
  - Over-acceptances: some conditional forms invalid in every configuration now parse clean (deferred-work item 44).

- **Config oracle: a lone `;` in an `#if` arm right after a statement is lowered as that statement's separator
  (roadmap B7b-0, no tree change).** By user ruling (Option A), `I := 1` / `#if X` / `;` / `#endif` keeps its tree: the
  `;` is its own `empty_statement` inside the conditional. A configuration that selects the arm reads `I := 1 ;`, so the
  oracle now lowers that `;` as the preceding statement's terminator (named normalisation `arm-terminator`, noted
  `normalised:arm-terminator@<offset>`) in every statement run: a `statement_block` at any depth, a conditional
  statement's arm, a split if's completed block and else block. With no statement right before it (start of the run,
  after a `;` or an `empty_statement`) it stays an `empty_statement`. Before, every such configuration was an oracle
  discrepancy. The B7a matrix is regenerated; its production-weighting column now classifies each defective cell's own
  split tree with the production walk's classifier (`report.cell_shape`) instead of a placement table, and lists the
  cells that yield no class (18,157, of which 17,758 have an error-recovered split tree, which is never matched).

- **A property value may be a run of `#if` groups (roadmap B11, deferred-work items 33 and 35).
  Breaking for tree consumers only at the shapes listed below; every previously correct
  production tree is byte-identical in all four corpora (BC.History 15,358 files, DC 1,352,
  BC28.1 16,928, BCApps-29.0).** Several consecutive `#if ... #endif` groups at one value site,
  which alc accepts, were a silent wrong tree or an ERROR. They now parse in every family
  (generic, `CaptionML` and the other ML names, `Namespaces`, `TableRelation`, `CalcFormula`,
  the link family, `Implementation`, `OptionMembers`).
  - New node `preproc_conditional_property_value_sequence`, with field `value` (multiple, types
    `{preproc_conditional_property_value}`). Directive-only empty groups around a value are
    unfielded decorations, never wrapped. `property.value` stays single. Spec:
    `docs/superpowers/specs/2026-10-05-property-value-runs-design.md`, with the execution
    amendments and ruling record.
  - Intended corrections to clean trees (spec 3.4), each pinned by a fixture, 0 sites in the
    four corpora: the generic empty prefix (`Caption = #if X #endif 'a';`) is a value plus an
    unfielded prefix, not an `option_member_list`; the Permissions empty prefix and an empty-value
    arm at a permissionset; the ML, Namespaces and Implementation empty-prefix splits (two
    properties, now one); the ML, Namespaces and three-group link `;`-inside splits (now one
    property with a sequence), and likewise the generic (`Visible = #if X A = B; #endif #if not
    X C = D; #endif`), Implementation and Permissions `;`-inside runs (the Permissions base tree
    was a list of element conditionals, at a codeunit and a permissionset); the item 35 unquoted run (one property with a sequence); a suffix
    decoration plus `;` is owned by the property (base left it unterminated); directive-only empty
    groups lose `value:` where no core remains; G11 now applies to ML, Namespaces, TableRelation
    and CalcFormula, so an arm lacking its own `;` with no `;` after the run is an ERROR where
    the base gave a clean tree that was wrong in the configuration where that arm is active.
  - A sequence is a one-reading construct: it assumes at most one group supplies the value in a
    configuration. Configuration-dependent property boundaries are refused by the oracle as
    `lowering:one-reading` and classified debt (roadmap B12, deferred-work item 36).
  - Intended, with a known wrong tree: **continuation absorption** (spec 3.4 amendment 7). A
    non-terminated `;`-inside group followed by a conditional block whose arms also parse as
    properties is read as a continuation of the value: `Caption = #if X 'a'; #endif #if Y
    Editable = false; #endif` is one property with a sequence, where the base gave `Caption`
    and a conditional `Editable` property. The tree is wrong in the configurations where the
    earlier group already ended the property (X=1,Y=1: two properties). It is a one-reading
    guess, chosen because without condition evaluation it cannot be told from the ML and link
    continuations this change fixes (`ENU='b';` parses as a property too); the oracle refuses
    those configurations as `lowering:one-reading`, debt(B12). 0 sites in the four corpora.
  - Not supported, still ERRORs, owned by roadmap B13 (deferred-work item 37): runs whose groups
    are fragments of one value (generic `;`-after runs, `Page` + `"P"`, `F` + `(1)`, ML pairs
    joined by `,` across groups, comma-free `OptionMembers` alternatives, and the others in
    `test/corpus/property_value_run_b13_gap_test.txt`, each with its alc probe).
  - Cost, accepted at the spec 7 gate on 2026-10-05: STATE_COUNT 17,918 -> 23,149 (+29.2%),
    parser.c 43,042,406 -> 52,813,474 bytes (+22.7%), `tree-sitter-al.wasm` 14,709,663 ->
    19,741,295 bytes (+34.2%). `tools.perf ab` over DC, 24 rounds, all 1,352 files (trees
    identical), on a busy machine (outside CPU mean 12.4 cores): 0.989 (CI 0.978-1.015), no
    slowdown. State reduction is left to roadmap D1. Empty-only link slots fork under GLR (a
    `prec.dynamic` decoration-versus-list second derivation).
  - Queries: `folds.scm` and `indents.scm` capture the sequence beside the group.

- **The link family is keyed by NAME, and generic property values lose link syntax (roadmap
  B5b). Breaking for tree consumers only where a generic property held link syntax; every
  production tree is unchanged.** The scanner emits `LINK_PROPERTY_NAME` for exactly the
  compiler's six link names (`SubPageLink`, `RunPageLink`, `LinkFields`, `DataItemTableFilter`,
  `ColumnFilter`, `DataItemLink`), the way it does for `TableRelation`; `FooLink` stays
  generic.
  - Link syntax appears only under those six properties. `Visible = Flag = Rec.OtherFlag;`
    and `Enabled = Status = const(Open);` are a `property_expression` (alc rejects the second
    only semantically, AL0118), and a dotted or `field(...)` comparison under any other
    property is an expression, no longer a `link_value_list`.
  - `const` arguments in a link may be signed, decimal or biginteger (`-1`, `1.5`, `-1.5`,
    `1L`), which alc accepts; before, `RunPageLink = Amount = const(1.5);` fell back to a
    `property_expression`. The signed form is a named `_const_negative` rule aliased to
    `unary_expression`. Unary plus and a negative date now ERROR, as alc rejects them (AL0104); before, a one-entry value silently fell back to a `property_expression`.
  - The keyed value is optional: alc rejects an empty `DataItemLink` value only
    semantically (AL0171), and `RunPageLink = ;` is accepted as structural over-acceptance.
    The three value grammars behind the six names (TableFilter, ReportDataItemLink,
    QueryDataItemLink) share one union grammar, which deliberately over-accepts.
  - Production trees are byte-identical in all four corpora (BC.History, DC, BC28.1,
    BCApps-29.0).
  - Cost: STATE_COUNT 17,223 -> 17,525 (+1.75%), parser.c +0.97%; `tools.perf ab` over DC,
    24 rounds, all 1,352 files (trees identical): 0.998 (CI 0.973-1.035), no slowdown.

- **`TableRelation` is keyed by NAME, a relation has one `target`, and other properties'
  dotted values are expressions (roadmap B5, G10, deferred-work items 13 and 15). Breaking
  for tree consumers.** The scanner emits `TABLE_RELATION_PROPERTY_NAME` for the one word
  `TableRelation`, the way it does for `CalcFormula`, the 13 ML names and `Namespaces`;
  `ValidateTableRelation` and `TestTableRelation` stay generic. The compiler reaches its
  relation grammar through that name and nothing else.
  - D1, 36,118 values (four-corpus totals: BC.History, DC, BC28.1, BCApps-29.0): a bare
    `TableRelation = Customer;` is relation-shaped, no longer a generic leaf.
  - D2, 14,011 values: a dotted value of any OTHER property (`AutoFormatExpression =
    Rec."Currency Code";`, `Visible = Rec.A;`) is an expression, no longer a
    `table_relation_value` with `Rec` fielded `table:`.
  - D3, 25,714 values: on values that were already relations, a `TableRelation` target is
    `simple_table_relation target: (qualified_name ...)`, not `table:` on every segment
    (the field segment was fielded `table` too).
  - G10: `Visible = Rec.A #if X and B #endif ;` parses as an expression continued across the
    `#if`, not a relation with an ERROR arm.
  - Cost: STATE_COUNT 16,893 -> 17,223 (+1.95%), parser.c +0.53%; `tools.perf ab` over DC,
    24 rounds, the 1,199 of 1,352 files whose trees are identical in both libraries (the
    other 153 change by design): ratio 1.012 (CI 1.007-1.027), no slowdown.
  - Migration:
    1. A relation's target is `simple_table_relation target: (qualified_name ...)`. Read its
       text whole; which segment is the table needs symbol resolution.
    2. Every `TableRelation` value is relation-shaped, bare names included: match the
       property named `TableRelation`, or `simple_table_relation`.
    3. A dotted value of any other property is an expression.
    4. `TableRelation = ;` and integer targets are ERRORs (alc AL0107).
    5. A generic property can still take link syntax (`Visible = Flag = Rec.OtherFlag;` is a
       clean `link_value_list`); that is roadmap B5b, not fixed here.
- **The 13 ML properties and `Namespaces` are keyed by NAME (roadmap B4, G9,
  deferred-work item 11). Breaking for tree consumers.** The scanner emits a keyed
  property-name token for exactly the compiler's 13 ML names (`CaptionML`, `ToolTipML`,
  `OptionCaptionML`, ...) and `Namespaces`, the way it already did for `CalcFormula`;
  `FooML`, `CaptionMLX` and every other name stay generic.
  - `Namespaces` values parse as `namespace_value_list` / `namespace_pair` with fields
    `prefix:` and `uri:`, not `ml_value_list` / `language:`. 6 BC.History files change
    (the PEPPOL XmlPorts), nothing else.
  - One-pair values of the 13 ML properties (`CaptionML = ENU='x';`) parse as
    `ml_value_list`, not `comparison_expression`. That holds inside a whole-value `#if`
    as well, with the `;` after `#endif` or inside every arm.
  - `, Locked = <boolean>` inside an ML list or a TextConst is now an ERROR, as alc
    reports AL0104/AL0219.
  - Cost: STATE_COUNT 15,973 -> 16,893 (+5.8%), parser.c +3.1%, `tools.perf ab` over DC
    0.983 (CI 0.963-0.999, busy machine). Almost all of it is the whole-value `#if` with
    the `;` inside the arms, which no corpus uses but alc accepts.
- **`&&` and `||` are no longer `#if`/`#elif` condition operators (roadmap B2,
  deferred-work item 9).** alc rejects both (AL0631); only `and`, `or`, `not` and
  parentheses combine symbols. `#if A && B` now has an ERROR in the condition instead of
  a clean `preproc_and_expression`. The anonymous `"&&"`/`"||"` node types are gone from
  `node-types.json`, and `queries/highlights.scm` no longer captures them. 0 production
  sites in BC.History, DC, BC 28.1 and BCApps 29.0.
- **A malformed directive line is now an ERROR, matching alc (roadmap B2,
  deferred-work item 20).** Directive words are matched whole: `#elsewhere`, `#elsex`,
  `#elifx A`, `#ifx`, `#endifx`, `#regionx`, `#endregionx`, `#pragmax`, `#definex`,
  `#undefx` (AL0621). After `#endif` and `#else` only a `//` comment may follow
  (`#endif;`, `#endif X`, `#else B`, `#endif /* c */` are AL0631), and a block comment
  or a second directive on an `#if`/`#elif` line (`#if A /* c */`, `#if A #region R`)
  is AL0631. Those are the forms B2 covers. Not covered: a directive after code on the
  same line (`Message('t'); #if A`, AL0620) still parses clean, tracked as
  deferred-work item 26 (0 production sites). Until now most of these parsed with zero ERROR
  nodes: `#elsewhere` as `#else` plus an identifier, `#endif;` as `#endif` plus an empty
  statement or a property terminator. The scanner's `#` dispatch reads the directive
  word once and claims a malformed line as a new hidden external token,
  `_malformed_directive`, that no rule takes, so the ERROR sits on that line. A
  second hidden external, `_scanner_hook`, sits in `extras` and is never emitted: it
  makes every parse state call the scanner, so the covered forms are an ERROR in every
  parse state (before it, 3,937 of 15,870 states never called the scanner, and
  `#else /* c */` there still parsed clean).
  `#endregion;` (valid, 2 production sites) and every well-formed spelling (`#ELSE`,
  `# else`, `#Else`, a trailing `//` comment) parse as before. 0 production sites;
  all 15,358 BC.History trees byte-identical (tree-harness). STATE_COUNT unchanged;
  parser.c +1.9%. **Cost: fresh parses about 0-4% slower, incremental parses about 5%
  slower.** `tools.perf ab` over DC, 24 rounds, three runs on a busy machine (time
  before / time after): 0.978 (CI 0.964-0.985), 0.998 (CI 0.991-1.007), 0.960
  (CI 0.931-1.009). Incremental, DC: 0.1092 -> 0.1147 ms per edit. The incremental cost
  is mechanical: tree-sitter reuses a token across differing parse states only when the
  state calls no scanner, and now every state does. Revisit with roadmap D1/D2 (state
  reduction, performance) and deferred-work item 21 (the compiler).
  Pinned by `test/corpus/directive_line_rejected_negative_test.txt` (27 negatives)
  and `test/corpus/directive_line_accepted_test.txt`; verdicts in
  `tools/config_oracle/probe_alc.py`. `#elseX continues a split end` in
  `scanner_single_read_dispatch_test.txt` asserted the opposite and moved to
  `directive_word_boundary_test.txt` as a negative.

- **An `#if`/`#elif` condition left incomplete at the end of its line is now an ERROR
  (roadmap B3, deferred-work item 3).** `#if FOO and` with `BAR` on the next line parsed
  clean as `FOO and BAR`: the condition continued across the newline. alc rejects it in
  every configuration (AL0629). The scanner's `#if`/`#elif` line check
  (`opener_line_is_malformed`) now also refuses a line whose last condition word before
  any `//` is `and`, `or` or `not`, whose parentheses do not balance (a stray `)` is
  AL0631), or that has no condition word at all (`#if` or `#elif` alone, or before a
  `//` comment, with the operand on the next line: AL0629), so the line becomes `_malformed_directive`, an ERROR. 0 production sites in
  the four corpora; all 15,358 BC.History trees byte-identical. The tripwire fixture
  that pinned the wrong tree is now `preproc_dangling_operator_negative_test.txt`
  (11 deliberate negatives); verdicts in `tools/config_oracle/probe_alc.py`
  (`dangling_*`, `unbalanced_*_paren_rejected`, `empty_*_next_line_rejected`, three
  accepted controls).

### Fixed

- **A tail may have an empty arm (issue #38).** A `preproc_conditional_expression_tail` needed every arm to hold a
  continuation, so `x := a #if X + b #else #endif;` (an empty `#else`, the issue's input), an empty `#elif`, and an
  empty `#if` arm before a non-empty later arm (`x := a #if X #else + b #endif;`) ERRORed. alc accepts every
  configuration of each (`tools/alc_probe/cases/b7b-2/tails/empty-else-tail.al`). `_tail_group` now needs some arm
  to hold a member; an empty arm is its bare directive. A group with no member in any arm is still not a tail (it
  stays a `preproc_conditional_statement`, as before). `node-types.json` is unchanged. Schematic, each directive on
  its own line:

  ```
  x := a #if X + b #else #endif ;
    before: (assignment_statement ... right: (identifier)) (ERROR ...)
    now:    (assignment_statement left: (identifier) operator: (assignment_operator) right: (identifier)
              (preproc_conditional_expression_tail (preproc_if ...) operator: "+" operand: (identifier)
                (preproc_else) (preproc_endif ...)))

  x := a #if X #else + b #endif ;
    before: ERROR
    now:    ... right: (identifier)
              (preproc_conditional_expression_tail (preproc_if ...) (preproc_else) operator: "+" operand: (identifier)
                (preproc_endif ...))
  ```

  **A clean wrong tree became correct.** `Foo(A #if X + B #else #endif , B)` parsed clean on main as a
  `preproc_conditional_arguments` group whose arm is a comma-less `unary_expression` `+B`, which is a wrong reading:
  X=1 is `Foo(A + B, B)`. It is now the tail on the first argument:

  ```
    before: arguments: (argument_list (identifier)
              (preproc_conditional_arguments (preproc_if ...) (unary_expression operand: (identifier)) (preproc_else) (preproc_endif ...))
              (identifier))
    now:    arguments: (argument_list (identifier)
              (preproc_conditional_expression_tail (preproc_if ...) operator: "+" operand: (identifier) (preproc_else) (preproc_endif ...))
              (identifier))
  ```

  The same holds for a list element (`[A #if X + B #else #endif , B]`). Fixtures:
  `test/corpus/b7b2_tail_empty_else_test.txt` (11 cases). STATE +232, LARGE +70.

- **An operand prefix may be a unary operator alone (deferred-work item 61).** `I := #if X - #endif 1;`,
  `B := Ok and #if X not #endif Ok;` and `if #if X not #endif Ok then;` ERRORed; alc accepts every configuration
  (`tools/alc_probe/cases/b7b-2/prefixes/unary-operator-only.al`). A `preproc_operand_prefix` arm may now be `+`, `-`
  or `not` alone, in `operator` with no `operand`; spliced, it is a unary over the operand after `#endif` (ladder level
  7, `docs/expression-regions.md`). `node-types.json`: `preproc_operand_prefix.operator` gains `not`, and
  `preproc_operand_prefix.operand` is no longer required.

  ```
  I := #if X - #endif 1;
    before: right: (preproc_conditional_operand (preproc_if ...) operand: (unary_expression (ERROR) operand: (integer))
              (preproc_endif (MISSING ...)))
    now:    (assignment_statement left: (identifier) operator: (assignment_operator)
              (preproc_operand_prefix (preproc_if ...) operator: "-" (preproc_endif ...)) right: (integer))
  ```

  **A clean wrong tree became correct.** An action's `Visible = #if X not #endif Ok;` parsed clean on main as a
  comma-less option list of two members, `not` and `Ok`. X=1 is `Visible = not Ok;`, which alc accepts. It is now the
  prefix over `Ok`:

  ```
    before: value: (option_member_list
              (preproc_conditional_option_members (preproc_if ...) (option_member (identifier)) (preproc_endif ...))
              (option_member (identifier)))
    now:    value: (property_expression (preproc_operand_prefix (preproc_if ...) operator: "not" (preproc_endif ...))
              (identifier))
  ```

  Fixtures: `test/corpus/b7b2_unary_op_only_test.txt` (4 cases). STATE +6, LARGE +5. The comma-less
  `Visible = #if X Foo #endif Ok;` still reads as an option list; alc rejects X=1, so it is an over-acceptance
  (item 65).

- **A prefixed property value may take a tail (deferred-work item 62).** An action's
  `Visible = #if X Ok and #endif Ok #if Y or Ok #endif;` ERRORed over the tail; alc accepts every configuration
  (`tools/alc_probe/cases/b7b-2/prefixes/property-prefix-then-tail.al`, also an action's `Enabled` and a page field's
  `Editable`/`Visible`/`Enabled`). `property_expression`'s leading-prefix arm now takes the optional tail, as the
  region roots do. `property.value` stays single; `node-types.json` is unchanged.

  ```
    before: value: (property_expression (preproc_operand_prefix ...) (identifier)) (ERROR ...)
    now:    value: (property_expression (preproc_operand_prefix (preproc_if ...) operand: (identifier) operator: "and" (preproc_endif ...))
              (identifier)
              (preproc_conditional_expression_tail (preproc_if ...) operator: "or" operand: (identifier) (preproc_endif ...)))
  ```

  Fixtures: `test/corpus/b7b2_property_prefix_tail_test.txt` (3 cases). STATE +5, LARGE +1.

  All three fixes: no production tree changes (`python -m tools.perf delta` against main, 0 files changed over
  BC.History, DC, BC28.1 and BCApps-29.0). No B7a matrix verdict moves, because the audit's generator emits none of
  the three fixed shapes (`docs/b7-separator-continuation-matrix.md`; 143 cells (131 GAP, 12 MIXED), which still ERROR, changed only
  their error-recovery observations). Together, against main: STATE 26,968 -> 27,211, LARGE 9,389 -> 9,465,
  parser.c +0.87%.

- **An operand prefix may have an empty arm (deferred-work item 66).** `I := #if X a + #else #endif b;` (an empty
  `#else`), an empty `#elif`, and an empty `#if` arm before a non-empty `#elif` or `#else` (`I := #if X #else a +
  #endif b;`) ERRORed; alc accepts every configuration of each
  (`tools/alc_probe/cases/b7b-2/prefixes/empty-else-prefix.al`). An empty arm is its bare directive and contributes
  nothing; `node-types.json` is unchanged. A group with no member in any arm is still not a prefix. Two or more
  leading empty arms (`#if X #elif Y #else a - #endif`) still ERROR: allowing them changed the tree of an all-empty
  group before a case branch (item 66 has the measurement). Schematic, each directive on its own line:

  ```
  I := #if X a + #else #endif b;
    before: (codeunit_declaration ... (ERROR (procedure_keyword) ... (preproc_else) (ERROR ...) (identifier)))
    now:    (assignment_statement left: (identifier) operator: (assignment_operator)
              (preproc_operand_prefix (preproc_if ...) operand: (identifier) operator: "+" (preproc_else) (preproc_endif ...))
              right: (identifier))
  ```

  **A clean wrong tree became correct.** An action's `Visible = #if X #else not #endif Ok;` parsed clean on main as
  a comma-less option list of two members, `not` and `Ok`. X=0 is `Visible = not Ok;`, which alc accepts. It is
  now the prefix over `Ok`:

  ```
    before: value: (option_member_list
              (preproc_conditional_option_members (preproc_if ...) (preproc_else) (option_member (identifier)) (preproc_endif ...))
              (option_member (identifier)))
    now:    value: (property_expression (preproc_operand_prefix (preproc_if ...) (preproc_else) operator: "not" (preproc_endif ...))
              (identifier))
  ```

  Fixtures: `test/corpus/b7b2_prefix_empty_arm_test.txt` (9 cases). No production tree changes (`perf delta`, 0
  files changed over BC.History, DC, BC28.1 and BCApps-29.0). STATE 27,211 -> 27,270, LARGE 9,465 -> 9,486,
  parser.c +0.27%. Still ERROR, alc accepts each (item 66): an all-empty group at an assignment right
  (`I := #if X #else #endif b;`, on main too), and the typed `in`/`is`/`as` prefixes with an empty `#else`.

  Speed (`tools.perf ab`, main vs this fix), every run under heavy outside load: dc, both 24-round pairs passed;
  bc-history, the first pair had a run at 0.965, below the 0.97 gate, and the second pair gave 1.000 and 0.992; the
  reviewer's 8-round screen gave 0.996 (CI 0.74-1.10). A quiet-host ab is part of the release step.

- **A statement must be an invocation, and the operator words are not names in code (roadmap B6,
  deferred-work item 4).** `_expression_statement` was any expression, so `1;`, `'abc';`,
  `1 + 2;`, `-Foo();`, `(Foo());`, `Rec.Get() = true;` and `Arr[1];` parsed clean, and so did
  the fragments of a torn `#if` continuation (`Foo()` / `#if A` / `+ 2` / `#endif` / `;`), which
  reparsed as loose statements beside a truncated host. alc rejects all of them (AL0104 for a
  literal, unary or operator-led statement, AL0117 for a comparison, parenthesised or subscript
  one; `tools/alc_probe/cases/expression-statement`). The rule is now a call, a member, a bare or
  quoted name, or `Order`/`Table` (a parenless call to a procedure of that name), and it is no
  longer inlined, which is what sank the two earlier attempts. `X;` and `Rec.Name;` stay accepted:
  alc rejects them only when the name is a variable or a field (AL0117), which needs symbols. A parenless keyword-identifier statement (`Session;`, `Codeunit;`, a
  `keyword_identifier` statement before) now ERRORs too, and alc rejects it (AL0117,
  `reject-bare-keyword-identifier.al`).
  A new contextual reserved set `code_names` makes `and`, `or`, `xor`, `div`, `mod`, `in` and
  `not` keywords in code: `and(C);` (AL0104) and `C := and;` (AL0224) now ERROR, and a torn
  keyword-operator continuation no longer reads as a call to a function named `and`. `is` and
  `as` are not in the set; declaring the words (`procedure and()`, `value(0; and)`, a field
  `div`, an option member) still parses. STATE_COUNT 23,186 -> 23,213. `tools.perf ab` over DC,
  24 rounds, three runs on a busy machine, time old/new: 1.017, 1.019, 1.014 (new 1.4-1.9%
  faster; timed with the masking wrapper in `docs/b6-audit.md`, see below). Valid trees are
  byte-identical in BC.History, DC and BC28.1; in BCApps-29.0 two files that already hold an
  ERROR change their recovery (`docs/b6-audit.md`). The `prec(-1)` on the rule is load-bearing:
  without it `X[1] := 2;` splits into `X` and a list-literal statement.
  Metadata change: the anonymous `in` child of `in_keyword` now reports `grammar_name`
  `identifier` (one token serves both `in_keyword` and `option_member`'s alias); its `type`,
  text and query matching are unchanged, but `tools.perf ab`'s tree check refuses to compare
  across this boundary. Two valid shapes are a loud ERROR until roadmap B7 (deferred-work item
  39): a repeat-until condition continued by a keyword-operator `#if` arm, and an assignment
  continued with `;` inside every arm (`test/corpus/expression_statement_b7_gap_test.txt`).
  Before B6 both parsed clean and wrong.

- **Three valid link/where/layout forms that ERRORed now parse (deferred-work items 31, 32
  and 34).** All three are accepted by alc 18.0.41, split and flat
  (`tools/alc_probe/cases/deferred-31-32-34`, 41 probes); none occurs in the four
  production corpora, whose trees are byte-identical (BC.History, DC, BC28.1, BCApps-29.0).
  - `where(B = const(-1))`: `where_condition`'s `const` value takes `_const_numeric`, as a
    link's `const` does since B5b, so `const(-1)`, `const(1.5)` and `const(1000L)` parse;
    a signed number is one `unary_expression` value (item 34).
  - `filter((1|2)&3)`: new `filter_group` node, `(` `filter_value` `)`, recursive, valid in
    link and `where` filters alike; unbalanced parentheses stay an ERROR (item 31).
  - `chartpart(C; "Sales Chart") { }`: new `chartpart_section` (fields `name`, `source`)
    and `chartpart_keyword` in page layouts, beside `part`/`systempart` (item 32). Like
    `part`, the parser does not enforce alc's repeater host rule (AL0376). Highlights,
    folds and indents capture it.
  New node types: `filter_group`, `chartpart_section`, `chartpart_keyword` (154 named
  keywords: 152 rules + 2 external). STATE_COUNT 23,149 -> 23,186.

- **A whole-value `#if` around a `CalcFormula` value parses (roadmap B8, deferred-work item
  16).** `CalcFormula = #if X sum(S.A) #else max(S.A) #endif;` was an ERROR with the `;` after
  `#endif`, in the arms, or mixed; alc accepts every shape (`#elif`, nested, `where()` arms, a
  `- sum(...)` arm; `tools/alc_probe/cases/calcformula-conditional`). The value is a
  `preproc_conditional_property_value` whose arms stay formula-shaped (`value:`
  `aggregate_formula` / `lookup_formula`), never `_property_value`, where a no-`where`
  aggregate is a call (issue #21). An all-empty `#if` before the formula
  (`CalcFormula = #if X #endif sum(S.A);`) stays inside the one property as an unfielded
  `preproc_conditional_property_value`. One declared conflict, scoped to the CalcFormula
  `#if`. STATE_COUNT 17,525 -> 17,918 (+2.2%). Additive: no production tree changes
  (BC.History byte-identical).

- **An operator alone in a `#if` arm, with the operand after `#endif`, parses (roadmap
  B3).** `i := 1 #if X + #endif 2;` is valid AL with X defined (alc accepts it, split and
  flat) and was an ERROR in every configuration. `preproc_conditional_expression_tail`
  gains a second form whose arms each hold one operator (`operator` field), followed by
  `#endif` and the `operand`, in the same hosts as the first form. No new node type or
  field; `node-types.json` is unchanged. STATE_COUNT 15,870 -> 15,973 (+0.65%), no new
  conflict, `tools.perf ab` over DC at 24 rounds 1.006 (CI 0.992-1.019). The former
  negative fixture is now `test/corpus/preproc_split_operator_test.txt` (4 positive
  cases). An arm mixing an operator-only arm with an `operator operand` arm still ERRORs.
- **A keyword operator alone in a `#if` arm no longer parses as a statement (roadmap B3).**
  `i := 7 #if X mod #endif 2;` and `b := b #if X xor #endif true;` parsed clean and wrong:
  `mod`/`xor` became an identifier statement inside a statement-level conditional, and the
  operand a loose statement after `#endif`. Both now take the tail's operator-only form
  above (alc accepts them with X defined; probe_alc `split_keyword_operator_*`). Pinned by
  case 5 of `test/corpus/preproc_split_operator_test.txt`.

- **`not` now binds tighter than `and`/`or` in `#if`/`#elif` conditions (roadmap B1).**
  `#if not A and B` parsed as `not (A and B)`; alc reads `(not A) and B`
  (`docs/preproc-directive-semantics.md`). This is a tree change for `not X and/or Y`,
  with 0 production sites in the four corpora (tree-harness: all 15,358 BC.History trees
  byte-identical). Pinned by `test/corpus/preproc_condition_precedence_test.txt`. The
  config oracle gains a condition-structure stage: each `#if`/`#elif` condition, as the
  tree groups it, must equal the resolver's `parse_condition` AST (parentheses dropped)
  and must evaluate like it in every configuration. A difference is an unclassifiable
  `condition-structure` discrepancy (replays 7 and 8 catch the pre-fix parser, 8 under an
  in-file `#define` that a truth table alone cannot see through).

- **The Python sdist can be built.** It shipped neither `src/*.h` nor
  `src/tree_sitter/*.h`, so `pip install` from it stopped at
  `fatal error: tree_sitter/parser.h: No such file or directory`, and it carried no
  `queries/*.scm`. Wheels were unaffected. The sdist now includes them, and the
  traversal policy.
- **The Python `core` extra now requires a runtime that can load the grammar.**
  `pyproject.toml` declared `core = ["tree-sitter~=0.24"]`, which admits
  py-tree-sitter 0.24.0, and 0.24.0 loads ABI 13..14 while `src/parser.c` is
  ABI 15. `pip install tree-sitter-al[core]` could resolve to it, and the first
  `Parser(Language(tree_sitter_al.language()))` then failed with
  `ValueError: Incompatible Language version 15. Must be between 13 and 14`.
  It is now `tree-sitter~=0.25` (>=0.25, <1.0); 0.25.0 is the first release that
  loads ABI 15. The other declared ranges are corrected the same way: the npm
  peer dependency was `"latest"` (a dist-tag, not a range) and is `^0.25.0`; the
  Go module required go-tree-sitter v0.23.1 (ABI 13..14) and requires v0.25.0,
  and the Go binding test moved from `smacker/go-tree-sitter` (no release loads
  ABI 15) to the official module and now calls `SetLanguage`, which is where an
  ABI mismatch is reported. **Go import path change:** the nested
  `bindings/go/go.mod` (module `github.com/tree-sitter/tree-sitter-al`, left over
  from an old grammar template) is removed, so the binding is now package
  `github.com/sshadows/tree-sitter-al/bindings/go` in the root module, as the
  current template lays it out. Import that path; the old module path never
  resolved to this repository; the Swift test target's SwiftTreeSitter floor
  `0.8.0` is `0.10.0`, the first release on tree-sitter 0.25. New
  `tools/check-runtime-ranges.py` (validate-grammar.sh Step 11, and CI) fails
  when any declared range admits a runtime that cannot load the ABI, including
  the `web-tree-sitter` devDependency (WASM runtime; 0.25.0 is its first release
  that loads ABI 15).
- **A property whose `;` sits inside the `#if` arms now parses directly in an
  action area and in a .NET assembly** (G11, deferred-work item 17).
  `ToolTip = #if X 'a'; #else 'b'; #endif` on `area(Embedding)`, and an
  assembly `Version =` split the same way, ERRORed; alc accepts both in all
  four configurations. That variant was reachable only through
  `_body_element`, and these are the only other two hosts that list
  `property` directly. Both now take the whole-value form; the relation form
  is left out, because no relation property is valid there (alc AL0124, as for
  `Permissions`) and it would cost +128 more states. The node is the same
  `property(value: preproc_conditional_property_value)` as everywhere else. 0
  production sites (tree-harness byte-identical on BC.History and BC 28.5).
  Parser states 15,781 -> 15,870 (+89), one conflict added.
- **Tree-shape change: a relation continued into a `#if` keeps the `;` that
  follows `#endif`** (G11, deferred-work item 19). In `TableRelation = if
  (...) Item #if X else Resource #else else Customer #endif ;` the `;` was an
  `empty_statement` sibling of the `property`, with no ERROR, because the only
  rule holding `expression conditional` was the variant whose `;` sits inside
  the arms. `table_relation_value` now also holds `table_relation_expression
  preproc_conditional_table_relation`, so the property ends at the `;`, as a
  flat parse of either configuration does; the value is the same
  `table_relation_value` the `;`-inside form gives (G1). alc accepts it in
  every configuration. 0 production sites (tree-harness byte-identical on
  BC.History and BC 28.5). Parser states 15,750 -> 15,781 (+31), one conflict
  added.
- **A `#if` that opens an option-member list continued after `#endif` now
  parses** (G11, deferred-work item 18). `OptionMembers = #if X A, #endif B,
  C;` ERRORed, and always had: `option_member_list` admitted a conditional only
  after a comma. alc accepts it in every configuration. It now has the shape a
  mid-list `#if` already had:

  ```
  (property
    name: (property_name)
    value: (option_member_list
      (preproc_conditional_option_members (preproc_if ...) (option_member ...) (preproc_endif ...))
      (option_member ...)
      (option_member ...)))
  ```

  A member must follow the `#endif`; with only the `;` after it the `#if` is a
  whole value, as before. An opening `#if` whose arms lack the trailing comma
  (`#if X A #else B #endif C;`, invalid AL) is now also accepted as a list:
  the parser records structure and does not validate. 0 production sites (tree-harness byte-identical on
  BC.History and BC 28.5). Parser states 15,682 -> 15,750 (+68), eight
  conflicts added. The configuration oracle gains the named rewrite
  option-member-list-unwrap: a configuration left with one member parses flat
  as a bare leaf, not a list.
- **Tree-shape change: a `#if` that opens a link list continued after
  `#endif` is list-internal again** (grammar finding G11, a G8 regression).
  `SubPageLink = #if X A = field(B), #endif B = field(A);` gave two
  properties with no ERROR: a terminator-less `SubPageLink` whose value was a
  `preproc_conditional_property_value`, then a second property named `B` with
  a `call_expression` value. The quoted form (`"A" = field(B), ... "C" =
  field(D);`) ERRORed. `RunPageLink` in an `action` did the same. All are now
  one property, as before G8 and as alc reads them in every configuration:

  ```
  (property
    name: (property_name)
    value: (link_value_list
      (preproc_conditional_link_values (preproc_if ...) (link_value ...) (preproc_endif ...))
      (link_value ...)))
  ```

  Two causes. `link_value_list`'s `prec.left(6)` beat `_link_value_branch`
  (prec 0) in a reduce/reduce that tree-sitter settles by precedence before it
  consults `conflicts`, so the list-internal reading was never tried; the arm
  now carries prec 6 and a declared conflict. And a whole value whose `;` sits
  inside the arms accepted an arm with no `;`, which ended the property with
  no terminator; each nonempty arm of that form now requires its `;` (or is a
  nested conditional of the same form). So `Caption = #if X 'a' #else 'b'
  #endif` followed by another property, which alc rejects (AL0104) in each
  configuration without the `;`, now ERRORs instead of parsing. Whole-value
  forms with the `;` inside every arm or after `#endif` are unchanged. 0
  production sites (tree-harness byte-identical on BC.History and BC 28.5).
  Parser states 15,645 -> 15,682 (+37, all from the required `;`; the prec
  change costs 0); five conflicts added and one removed.
- **Tree-shape change: a property whose whole value is a `#if` is now
  `preproc_conditional_property_value`, with each arm's value in a `value`
  field** (grammar finding G6). `Caption = #if X 'a'; #else 'b'; #endif`, and
  every other whole-value `#if` (G2, G3, G4, G8 below), used to be a
  `preproc_conditional_table_relation`, although most of its arms are not table
  relations. It is now:

  ```
  (property
    name: (property_name)
    value: (preproc_conditional_property_value
      (preproc_if ...)
      value: (string_literal)
      (preproc_else)
      value: (string_literal)
      (preproc_endif ...)))
  ```

  The `value` field holds one node per nonempty arm (`multiple: true`,
  `required: false`); an arm's `;` stays outside it, and the field does not
  say which condition an arm belongs to (directive order still does). A
  whole-value `#if` nested in an arm is that arm's `value`. The arms keep the
  flat shape, so a whole-value `TableRelation` arm is still `identifier`,
  `quoted_identifier` or `table_relation_value`. 0 production sites
  (tree-harness byte-identical on BC.History and BC 28.5). Parser states
  15,587 -> 15,645 (+58, of which the field is +54).

  **Migrating.** `preproc_conditional_table_relation` still exists, so a query
  naming it still compiles, but it **silently stops matching whole-value
  conditionals**. The old type now means only a relation continuation: a `#if`
  that extends the table relation before it (`TableRelation = if (...) A else
  #if X if (...) B; #else C; #endif`), whose arms are `table_relation_expression`
  or `else_table_relation_fragment`. Do not rename the type blindly in your
  queries. A query that wants "this property's whole value is chosen by a
  `#if`" should match `(property value: (preproc_conditional_property_value))`;
  a query that follows relation `else` chains keeps
  `preproc_conditional_table_relation`; a query that wants both must list both.
  `queries/folds.scm` and `queries/indents.scm` now fold and indent both types.
- **Tree-shape change: a `TableRelation` value whose `;` sits inside a `#if`
  arm now has the flat shape** (grammar finding G1 of the
  configuration-consistency oracle). The else-continuation form used to give
  `property` two `value` fields (`table_relation_expression`,
  `preproc_conditional_table_relation`). It now gives one
  `value: table_relation_value` holding both. The open-if-chain form
  (`… else` then `#if`) used to give `value: if_table_relation`. It now gives
  `value: table_relation_value(table_relation_expression(if_table_relation))`.
  Both are what a flat parse of any one configuration gives. BC.History,
  BC 28.5, BCApps 29.0 and DC have no such site (0 nodes, tree-harness
  byte-identical), so only fixtures changed. A query that matched
  `(property value: (if_table_relation))` or a second `value` field must now
  descend through `table_relation_value`.
- **Tree-shape change: when a whole `TableRelation` value is a `#if`, each arm
  of its conditional holds the flat value shape**
  (grammar finding G2). Arms used to be `table_relation_expression`, which no
  flat parse gives. A bare name is now `identifier` and a quoted name
  `quoted_identifier`, the same as flat `TableRelation = Item;`. Anything longer
  is `table_relation_value`. This holds whether the `;` sits inside the arms or
  after `#endif`. In the second placement the conditional is now the property's
  `value` directly and no longer sits inside `table_relation_value`. There are
  0 production sites, as for G1. A query that expected
  `(preproc_conditional_table_relation (table_relation_expression))` for a
  whole-value `#if` must accept these arm kinds instead. Arms of a conditional
  nested inside an `else` chain are unchanged. The whole-value conditional is
  `preproc_conditional_property_value` since G6 (above); it was
  `preproc_conditional_table_relation` when this entry was written.
- **Tree-shape change: a property value continued across a `#if`
  (`MinValue = 1 #if X + 2 #endif ;`) is now one `value: property_expression`**
  holding the expression and its `preproc_conditional_expression_tail`
  (grammar finding G5). It used to give `property` two `value` fields, the
  bare expression and the tail. Flat `MinValue = 1 * 3 + 2;` wraps a binary
  value in `property_expression`, and with a binary value before the `#if` the
  old tree matched no configuration's flat parse. 0 production sites
  (BC.History and BC 28.5 tree-harness byte-identical), so only fixtures
  changed. A query that matched the tail as a `value` of `property` must
  descend through `property_expression`.
- **Tree-shape change: a whole property value that is a `#if` may have literal
  arms** (grammar finding G4). `Caption = #if X 'a'; #else 'b'; #endif` and the
  boolean form used to ERROR, although alc accepts both with `X` defined and
  undefined. Each arm is now the leaf a flat parse of that arm gives:
  `string_literal`, `verbatim_string`, `boolean`, `integer` or `decimal` (a
  negative one included), or a date/time literal. Integer arms used to be
  `table_relation_value(table_relation_expression(simple_table_relation table:
  (integer)))`; they are now `integer`. The conditional kept its node type,
  then `preproc_conditional_table_relation`; since G6 (above) it is
  `preproc_conditional_property_value`. 0 production sites (tree-harness
  byte-identical). The arm kinds listed here are superseded by G8 below: an arm
  may now be any property value.
- **Tree-shape change: a `#if` nested inside a whole-value `#if` arm has flat
  arms** (grammar finding G3). The inner conditional used to sit in a
  `table_relation_value` with `table_relation_expression(simple_table_relation)`
  arms; it is now a whole-value conditional directly in the outer arm
  (`preproc_conditional_property_value` since G6, above), and its arms are
  `identifier`, `quoted_identifier`, a literal or `table_relation_value`, as
  flat `TableRelation = Item;` gives. alc accepts the form in all four
  configurations. 0 production sites (tree-harness byte-identical).
- **Tree-shape change: an `#if`/`#elif` line ends at its first newline**
  (config-oracle production finding P1). The directive's terminator was a
  lexical `/\r?\n/`, which is also a whitespace separator, so longest match
  skipped a run of blank lines and took the LAST newline: `preproc_if` and
  `preproc_elif` ran on over every blank line after the directive. A new hidden
  external token, `_directive_eol`, takes exactly one newline after skipping
  other whitespace and declines anything else. This is a **range change** to
  `preproc_if`/`preproc_elif` in 34 production files (BC.History 21, BCApps 29.0
  10, BC 28.1 3; tree-harness showed 21 BC.History and 4 BC 28.5 files changed,
  every hunk a `preproc_if` end moving back to the line after the directive).
  No node type, field or child changes.
- **A signed literal before an operator no longer ERRORs** (grammar finding
  G7). `Visible = -1 < X;` and `MinValue = -1 + 2;` ERRORed because the signed
  literal token won by longest match. It is now an external token, emitted only
  before `;`, `,`, `#` or end of input, so elsewhere `-` is unary minus. The
  split form `MinValue = -1 #if X + 2 #endif ;` parses too, as a
  `property_expression` holding the signed literal and its
  `preproc_conditional_expression_tail`. Existing signed literals are unchanged
  (tree-harness byte-identical on BC.History and BC 28.5). 0 production sites.
- **Tree-shape change: a whole-value `#if` arm may hold any property value**
  (grammar finding G8). `OptionMembers = #if X A,B; #else C; #endif`, a Caption
  arm with `, Locked = true`, ML lists, object references, expressions,
  where/sorting views, links, `OrderBy`, `Implementation` and decimal ranges
  all ERRORed, because the arm kinds were listed by hand. An arm is now
  `_property_value` itself, so each arm has the flat shape in the cases
  measured -- not in every lookahead context: a single-pair ML arm before a
  directive is `ml_value_list` where flat gives a comparison (G9, open,
  `docs/deferred-work.md` item 11).
  This supersedes the arm-kind list in the G4 entry above, and covers G3: the
  arms of a `#if` nested inside a whole-value arm have the same flat shape.
  `node-types.json`: the whole-value conditional's children widen to every
  property-value kind: `caption_value`, `ml_value_list`, `option_member_list`,
  `signed_integer_list`, `property_expression`, `where_clause`, `sorting_value`
  and the rest. At G8 that conditional was `preproc_conditional_table_relation`;
  since G6 (above) these kinds are the `value` field of
  `preproc_conditional_property_value`, and `preproc_conditional_table_relation`
  holds relation arms only. `property_expression` may also hold a bare leaf
  plus a tail (the G7 split form). 0 production sites
  (tree-harness byte-identical on BC.History, BC 28.5, BCApps 29.0 and DC).

- **BC 29 (microsoft/BCApps `releases/29.0`, 36,716 files) now parses with 2
  error files, down from 33.** One of the two is invalid source. None of the 33
  was new BC 29 syntax: all were `#if` shapes the grammar had no host for. Each
  fix was verified by `alc` in every configuration, and none changes a
  BC.History or BC 28.5 tree (tree-harness byte-identical). The analysis is in
  `docs/bc29-parse-gaps.md`.
  - `move*` takes a list of controls and is legal in `actions`.
  - An `#if` may nest directly among table fields and keys.
  - A trigger takes the same tail as a procedure: split body, pragma-only
    `#if` before `begin`. A split body's `#else` branch may hold statements.
  - An `#if` may sit at an argument separator, on either side of the comma
    (new `preproc_conditional_arguments`; deferred-work item 1). A
    `Permissions =` head may repeat per branch
    (`preproc_split_permissions_property`).
  - New split-header rules with a shared body: `preproc_split_key` and
    `preproc_split_modify`.
  - A table field body may open inside `#if` and close after `#endif`
    (`preproc_split_table_field_open`). Only the `#if` reading compiles.
  - One general rule for branches that end in an open statement prefix:
    `if … then`, `if … else`, `else`, `else begin`
    (`preproc_split_open_statement`, field `continuation`).
  - Crossings: a layout container closed and a sibling opened
    (`preproc_split_container_reopen`); several blocks closed and an
    `if … then begin` chain reopened
    (`preproc_split_else_begin_over_endif`, widened); a procedure boundary
    inside `#else` (`preproc_split_block_end_in_else`,
    `preproc_split_block_close_after_endif`).

  Unresolved: `EDocumentServiceDE.PageExt.al`. The fix is deferred because of
  its measured state cost; see `docs/deferred-work.md` item 10.

  `node-types.json` gains the new node types listed above. No existing node
  loses a child type or a field.

- **A `#if` after a global `var` section no longer lands inside it.** `var_body`
  admitted `preproc_split_procedure`, and `preproc_conditional_var` admitted any
  body element, so a conditional procedure right after a global var section was
  parsed as part of that section: 459 procedures in 84 files across BC.History,
  BC 28.1 and DC. Every configuration's own parse has them as siblings of the
  var section. Found by the configuration-consistency oracle. The procedures now
  parse at body level; a branch that continues the var section AND then starts
  procedures gets the new sibling node `preproc_split_var_section_tail` (field
  `variables`). 59 BC.History trees change; no ERROR nodes anywhere.

  **Tree-shape change:** `var_body` and `preproc_conditional_var` no longer
  contain procedures, triggers, attributes or nested var sections; queries that
  relied on finding such procedures under `var_section` must look at the
  object body instead. `node-types.json` changes accordingly.

- **A split procedure signature accepts every body form an ordinary signature
  does.** `preproc_split_procedure` (the signature differs across `#if`/`#else`)
  took only `[;] [var] begin … end` after its `#endif`. Followed by a split body
  (`preproc_split_procedure_body` or `preproc_split_complete_body`) it produced
  ERROR nodes; followed by a pragma-only `#if`, it parsed that block as an
  empty `preproc_conditional_var_block` with no error. It now shares
  `procedure`'s tail, so both accept the same text. `alc` accepts all three
  shapes in all four configurations (flat and split, symbol defined and
  undefined). No BC.History tree changes.

  `node-types.json`: `preproc_split_procedure.body` is now `required: false`,
  matching `procedure` and `trigger_declaration`, and the node may contain
  `preproc_pragma_only`, `preproc_split_procedure_body` and
  `preproc_split_complete_body`. Consumers that assumed `body` is always
  present on this node must handle its absence, as they already must for
  `procedure`.

### Performance

- STATE_COUNT 15,321 → 14,661 (−4.3%), `parser.c` 36.45 → 35.10 MB, by
  factoring shared units out of the preprocessor split rules. Tree-identical
  over all 15,358 BC.History files. The BC 29 fixes above then raised
  STATE_COUNT to 15,358. The largest costs are the procedure boundary (+412),
  the reopen chain (+316) and `preproc_split_open_statement` (+350). Each is
  recorded with its measurement in the commit that added it.

## [4.4.1] — 2026-09-27

These notes were written at the 4.5.0 release from the tagged commits; 4.4.1 shipped without a CHANGELOG entry.

### Fixed

- **`asserterror` takes a statement, not an expression (issues #28, #26).** `asserterror X := 1;` and
  `asserterror if ...`/`exit` now put the statement in `asserterror_statement.body` instead of leaving it a sibling,
  and `asserterror Buckets[1].Delete(true)` no longer ends at `Buckets` (`209d038`).
- **Contextual keywords lex as names at the start of a property value (issue #27).** `Visible = Type = Type::Alpha;`
  no longer ERRORs (`551829e`).

### Performance

- STATE_COUNT 16,096 → 15,364 (−4.5%), `parser.c` 38.6 → 37.0 MB, tree-identical over BC.History, by factoring
  brace-delimited body blocks and the `( name )` header (`42d0848`, `0c4b5c4`). `procedure A(): Integer;;`, which
  alc rejects (AL0519), is no longer accepted.

## [4.4.0] — 2026-09-13

These notes were written at the 4.5.0 release from the tagged commits; 4.4.0 shipped without a CHANGELOG entry.

### Fixed

- **A binary operator may dangle before `#if` (issue #24).** `A or` at the end of a line, then `#if`, no longer
  ERRORs; the new `preproc_operand_prefix` sits between a binary's `operator` and `right` (`0791253`).
- **A `#if` branch whose first operator is not `+ - * /` continues the expression (issue #24 follow-up).**
  `B := (1 = 1) #if X or (2 = 2) #endif or (3 = 3);` parsed clean but read `or` as a function name (`e0ab7a4`).
- **Preprocessor branches may open a block and add statements to it, and may cross brace and case boundaries
  (issue #25).** All 8,073 files of BC 28.1 Base Application parse with no ERROR or MISSING node (`bc72141`,
  `028cbdd`).

## [4.3.0] — 2026-09-09

One parser defect, the third from the compiler cross-check that produced #20
and #21/#22 (issue #23, reported against the published 4.2.0 wasm). Validated
over **15,358 production AL files** (BC.History), **0 errors**. 1,624 tests
pass.

### Fixed

- **A negative literal in a property is one signed literal, not a
  `unary_expression`** (issue #23). `MinValue = -1500;` reached
  `property_expression` → `unary_expression` → `operand: (integer)`; the AL
  compiler models that slot as `Int32SignedLiteralValue` and uses a unary node
  only in executable code. Two tokens, `-` followed by digits and `-` followed
  by a decimal, are now accepted at property-value start and inside
  `signed_integer_list` / `option_member`, aliased to `integer` / `decimal` so
  the value is a plain leaf whose text carries the sign. They are valid nowhere
  an expression is, so `X := 5 -3` in code still lexes `-` as the binary
  operator; where both the literal and unary `-` are valid, longest match picks
  the literal. `- 1` with whitespace keeps its old shape.

  Beyond the issue's 57 `MinValue` sites: `OptionOrdinalValues = -1;` (7 sites)
  had the same shape, because `signed_integer_list` needs two members and the
  single one fell through to the expression — the #20 single-entry mechanism.
  The list form `-1, 0, 1` and `ValuesAllowed = -1, 0, 1, "X"` used to carry the
  sign as a loose anonymous `-` beside an `integer` reading `1`; the `integer`
  now reads `-1`. tree-harness against a baseline taken immediately before the
  change: 62 BC.History files, 64 property values move to `value: (integer)`,
  144 list members widen by their sign, nothing else. One shipped fixture
  (`values_allowed_with_integers.txt`) briefly lost its list when the new token
  was not yet accepted by `option_member`, which is why it is; a new fixture
  pins the property, list and option-member forms plus the executable-code
  guards.

## [4.2.0] — 2026-09-09

Two parser defects from the same compiler cross-check that produced #20 —
issues #21 and #22, both reported against the published 4.1.0 wasm — and the
first green run of the "Gate self-test" CI job since it was added. Validated
over **15,358 production AL files** (BC.History), **0 errors**. 1,623 tests
pass; the gate self-test runs 24 cases, 23 pass and 1 skips where no C
toolchain is present.

### Fixed

- **The "Gate self-test" CI job passes for the first time since it was added.**
  It had failed on every run since 2026-08-11, always the same five cases, and
  the 4.0.1 release shipped over it. All five had one cause: four files were
  committed as mode 100644 — `parse-al-parallel.sh`, `tools/ts-lock.sh`,
  `tools/gate-fixtures/ts-lock-release-guard.sh` and
  `tools/gate-fixtures/json-offsetting-loss/tree-sitter`. On Linux a 100644
  script that another script execs directly fails with "Permission denied"
  (exit 126), and a 100644 shim on PATH is not found at all, so the real
  `tree-sitter` ran and the fixture injected nothing. `validate-grammar.sh`
  Step 6 execs `./parse-al-parallel.sh` (both `step6-*` cases, and the
  `step6-zero-file-corpus` case passed only because "AL parse run" also
  appears in the wrong message); the ts-lock guard execs `../ts-lock.sh` (both
  `tslock-*` cases, "holder A never acquired the lock"); PATH lookup skips the
  shim (`pap-offsetting-loss`, exit 0 with 100%).

  None of it reproduced on the machine the code is written on: this repository
  is developed on Windows with `core.fileMode=false`, so index modes are
  invisible in the working tree and to `git status`. `tools/check-wasm-fresh.sh`
  had hit the same wall alone (bed960a, "failed at exit 126, having never run")
  and was fixed alone. Reproduced in a fresh Linux clone, which honours index
  modes, before and after the fix.

  Every tracked `*.sh` and every gate-fixture shim is now 100755 in the index
  (`git update-index --chmod=+x`; 14 files plus the new checker). New `tools/check-exec-bits.sh`
  reads the index, so it answers identically on every platform; it runs as
  `validate-grammar.sh` Step 10 and as its own CI step, and is invoked through
  `bash` so the checker cannot hide its own missing bit.

  With the exec bits fixed, the control case `step6-clean-corpus-passes` still
  could not exit 0, for a second reason hidden behind the first: Step 9 (WASM
  freshness, added in 4.0.1 after the self-test was written) failed in the
  scratch copy with `check-wasm-fresh: missing tree-sitter-al.wasm`, because
  the scratch tree never carried the wasm or its stamp. Both are copied now,
  and a new case `step9-wasm-stale` edits `src/scanner.c` without a rebuild and
  requires Step 9 to say so — the gate that let the 4.0.0 wasm ship stale is now
  mutation-tested like the others. 24 cases; 23 pass and 1 skips where no C
  toolchain is present, on Linux in a fresh clone.

- **`CalcFormula = sum(...)` / `count` / `exist` / `min` / `max` / `average`
  without a `where()` now parse as `aggregate_formula`, and
  `SourceTableView = order(descending)` as `sorting_value`, instead of
  `property_expression` → `call_expression`** (issue #21). The tie is the #20
  mechanism again: `sum("T".N)` is also a complete call, static prec is void in
  a GLR ambiguity, and the tiebreak chose the call. The fix could not be
  another `prec.dynamic`, because value shape does not decide this one:
  `DataCaptionExpression = Caption(Rec);` and `CaptionClass = Format(Rec."No.")`
  are real calls with exactly a formula's shape (20 BC.History sites), and
  `Method = Sum;` is a bare identifier that any `sum` keyword token would have
  stolen (139 sites). The property NAME is the only discriminator, so the
  scanner now emits `CALC_FORMULA_PROPERTY_NAME` for that one word and
  `property` has a second arm whose value is the formula grammar alone —
  which is what the AL compiler does. `order(...)` gained an arm in
  `sorting_value` with no `sorting()` part; `Image = Order;` and
  `OptionMembers = Order, Invoice` keep their identifiers via
  `keyword_as_identifier`.

  **The measured defect is smaller than reported.** A `where()` is not a call
  argument, so every aggregate WITH one was never ambiguous and already reached
  `aggregate_formula` — verified on the pre-change parser. tree-harness against
  a baseline taken immediately before the change: 16 files moved in BC.History,
  22 no-`where` aggregate sites in 12 files, 3 `order(descending)` views, and
  nothing else. Two shipped fixture files (6 cases) had pinned the call shape
  and are rewritten; each hunk is the same move. `_calc_formula_expression`
  leaves the generic `_property_value`, which also retires a declared
  `[calc_field_reference, _expression]` conflict that `generate` reported as
  unnecessary the moment it went.

- **`Continue(X);` is a call to a procedure named `Continue`, not a
  `continue_statement` followed by a stranded `parenthesized_expression`**
  (issue #22). `continue` IS live AL — BC.History has 7 bare `continue;`
  statements in Microsoft's shipping code — so the rule stays; the scanner's
  `CONTINUE_AS_IDENTIFIER` lookahead, which only tested `:=`, now also accepts
  `(` `.` `[` `::` and `+=` `-=` `*=` `/=`, none of which can follow a
  continue statement. `call_expression` and `qualified_enum_value` take the
  resulting name. `Continue.Field := 1;` was an outright ERROR before and is
  an assignment now. One BC.History site moves
  (`WorkflowWebhookManagement.Codeunit.al`), the 7 statements do not.

  A side effect worth recording: that one misparsed site was the only
  `continue_statement` in the query-coverage manifest, so fixing it made the
  node type "never observed" there. The manifest was re-derived by set-cover
  (`qc select`, 59 → 67 files) and now covers `continue_statement` through a
  real `continue;`; the never-observed list shrank from 44 to 40 types. The
  grammar-health baseline was refreshed for the new external token and its
  regex detector taught to skip the `reserved:` block, the same false positive
  `tools/find_unused_definitions.py` had.

## [4.1.0] — 2026-09-09

One defect, reported against the published wasm by a consumer diffing this
parser's tree against the AL compiler's on the same corpus (issue #20).
Validated over **15,358 production AL files** (BC.History), **0 errors**.
1,619 tests pass.

### Fixed

- **A single-entry `Implementation` / `DefaultImplementation` /
  `UnknownValueImplementation` now parses as `implementation_value_list` →
  `implementation_value`, the same as a comma-separated one. Until now it did
  not reach `implementation_value` at all** (issue #20). This is the defect
  4.0.0 fixed for the link properties, one rule over: one entry is still a
  complete `A = B` expression, so `property_expression` →
  `comparison_expression` parsed it too, the tie survived to a GLR ambiguity
  where static precedence does not apply, and the arbitrary tiebreak handed
  every single-entry site to `property_expression`. The comma-separated form
  was never ambiguous, so `implementation_value` only ever modelled the
  minority shape: **421 of 442 mapping sites in BC.History, in 98 files, were
  the single-entry form** and came back as a comparison. The AL compiler's own
  tree has no comparison there (`IdentifierEqualsIdentifier`), and a consumer
  that enumerates expression nodes — a mutation tester negating comparisons, a
  linter — saw one inside a declarative property.

  Before, for `Implementation = "Probe IFace" = "Probe Impl";`:
  ```
  value: (property_expression
    (comparison_expression
      left: (quoted_identifier)
      operator: (comparison_operator)
      right: (quoted_identifier)))
  ```
  After — identical to what two entries have always produced:
  ```
  value: (implementation_value_list
    (implementation_value
      interface: (quoted_identifier)
      implementation: (quoted_identifier)))
  ```

  Settled with `prec.dynamic(1)` on `implementation_value`, exactly as
  `link_value` was. **That alone over-claimed, and the reason is worth
  recording.** Lexing is per GLR fork, and in the mapping fork `boolean` is not
  a valid token, so `false` in `Visible = HideActions = false;` lexed as an
  `identifier` there and the mapping reading won — 4 real BC.History sites
  would have become interface mappings. Fixed with the first use of
  tree-sitter's reserved-word sets in this grammar: `true`/`false` are reserved
  inside the mapping's two names, so that fork rejects the identifier and dies,
  and the comparison is the only reading left. Two facts about `reserved` that
  the documentation does not state, both measured here: an entry must be a rule
  *symbol* (a fresh `kw()` in the set fails generate with "must be a token"),
  and a parse state takes the largest set among items whose *next step is
  `identifier` itself* — wrapping a reference to the hidden `_identifier_or_quoted`
  marks a non-terminal step and reserves nothing. Hence `_implementation_name`,
  a reserved-context twin of `_identifier_or_quoted`, and `_true_token` /
  `_false_token` as named hidden tokens behind `boolean` (whose shape is
  unchanged: hidden terminals do not appear in the tree).

  Verified over BC.History with `tools/tree-harness.sh` against a baseline
  taken immediately before the change: 98 files moved, and every one of the
  421 moved hunks is `property_expression` → `implementation_value_list` with
  the same two names; no other node kind changed anywhere in 15,358 files.
  `Visible = HideActions = false;` and `Editable = X = false;` are pinned as
  comparisons by fixture. 15 shipped fixture cases in 7 files had asserted the
  comparison as correct and were rewritten — each hunk is the same shape move.
  `tools/check-field-types.py` gains rows pinning both `implementation_value`
  fields to `{identifier, quoted_identifier}`, and `queries/highlights.scm` /
  `queries/tags.scm` now capture the interface and implementing codeunit at
  every mapping site (`@type`; `@reference.implementation` /
  `@reference.class`), where before only the comma-separated form was reachable.

  This changes the tree shape for every single-entry mapping. It ships as a
  **minor** release rather than the major the shape rule would suggest:
  `node-types.json` declares no new node kind and no new field, and both
  alternatives were already members of `property.value`'s declared type set —
  what moves is which one a single-entry mapping reaches. A consumer that
  handled the comma-separated form already handles this one.

## [4.0.1] — 2026-08-12

Three defects, all found the same way: **by someone outside this repository using
the published artifacts.** Each lived in a configuration the project never
exercises itself — a C compiler invoked with default flags, a keyword used as a
variable name, a wasm loaded instead of the native library — so every gate here
stayed green over all three. The release therefore ships a gate per defect, not
just the fixes.

Validated over **36,852 production AL files** across two independent codebases
(15,358 + 21,494), **0 errors**. 1,617 tests pass.

### Fixed

- **`src/scanner.c` did not compile under MSVC's default flags.** The
  `_Static_assert` that pins `ScannerDepth` to an unsigned 32-bit type was guarded
  by `(defined(_MSC_VER) && _MSC_VER >= 1928) || (__STDC_VERSION__ >= 201112L)`.
  The first arm is wrong: MSVC's C compiler rejects `_Static_assert` at *every*
  version unless `/std:c11` or `/std:c17` is passed, and those are exactly the
  modes in which it defines `__STDC_VERSION__`. So the `_MSC_VER` arm enabled the
  assert precisely where it does not compile, and any consumer building the file
  with default flags got `C2143: syntax error: missing ')' before '('`. Measured
  on 19.44.35228. The guard is now `__STDC_VERSION__` alone; default-flags MSVC
  takes the negative-array fallback, which compiles and still fails the build if
  the counter is narrowed.

  Every first-party build passes c11 already — `Makefile` (`-std=c11`),
  `binding.gyp` (`/std:c11`), `setup.py` (both spellings),
  `bindings/rust/build.rs` (`cc.std("c11")`), `bindings/go/binding.go` (cgo
  `CFLAGS`) — which is why the whole CI matrix stayed green over a file that did
  not build. New CI job `scanner-default-flags` compiles `src/scanner.c` on
  `windows-latest` with no `/std` flag. It also narrows `ScannerDepth` to
  `uint8_t` and requires the build to **fail** both ways, because "it compiles
  clean" passes just as well with the guard deleted.

- **14 section keywords are legal AL variable names and would not parse.**
  `Filter: Codeunit "Some Thing";` failed, while `Filters`, `MyFilter`, `Assert`
  and `Count` were fine. Sweeping all 151 named keyword rules as variable names
  found 23 failures; alc 18.0.37.11445 accepts 14 of them, now added to
  `keyword_as_identifier`: `filter`, `column`, `dataitem`, `elements`, `fields`,
  `keys`, `labels`, `layout`, `modify`, `rendering`, `requestpage`, `schema`,
  `views`, `analysisviews`. The other nine are rejected by alc too and stay
  rejected here. Present in 2.5.1, so it predates 4.0.0.

- **The shipped `tree-sitter-al.wasm` was a release behind.** It was last built
  for v4.0.0; the keyword fix above landed after it. `build-wasm.yml`'s release
  job does not build the wasm — it runs `cp tree-sitter-al.wasm artifacts/` — so
  the file in git *is* the artifact, and npm ships it too (`files` includes
  `*.wasm`). Verified by loading both in web-tree-sitter 0.26.12 rather than
  inferred from dates: on `codeunit 80228 "T" { var Filter: Codeunit "Some
  Thing"; }` the 4.0.0 wasm reports one ERROR and the rebuilt one is clean. So
  the fix that 4.0.1 ships for that consumer would not have reached them in the
  one runtime they use.

  Nothing in the test suite, `validate-grammar.sh` or CI loads the wasm — it was
  the only shipped artifact with no check at all. `tools/check-wasm-fresh.sh`
  stamps `src/parser.c` + `src/scanner.c` and now runs as CI job `wasm-freshness`
  and as Step 9 of `validate-grammar.sh`. PyPI and crates.io carry no wasm; both
  build natively.

### Changed

- `docs/deferred-work.md` records the open items carried past 4.0.0, each tagged
  with **how it was established**, so a measurement is never mistaken for a
  recollection. Three notes that had existed on one disk only are now tracked
  alongside it, two of them with explicit stale-baseline banners.

## [4.0.0] — 2026-08-11

**This is a breaking release.** The parse tree is this project's public API, and this
release moves it.

Most of what follows is one story told twenty-odd times. A token was lexed and then thrown
away, or a field was declared over something that could not hold it — and every gate
this project had said the parser was fine. `tree-sitter parse` prints named nodes only,
so a hidden token that disappears changes no tree hash. A wrong tree with no `ERROR`
node is invisible to an error count. A corpus fixture regenerated with `tree-sitter
test -u` pins whatever the parser currently does, defect included; five shipped
fixtures were found asserting a defect as the expected answer. So this release also
ships the gates that can see those, and fixes the one that could not count.

### Landed after these notes were first drafted

The sections below this one describe the first tranche. A second followed, and it
is larger. Every item here also parsed with **zero `ERROR` nodes** beforehand.

**Operator precedence was wrong in three places.** AL is Pascal-derived: `and`,
`or` and `xor` bind *tighter* than comparison, the inverse of what the grammar
declared. `b := 1 = 1 and 2 = 2` was grouped `(1=1) and (2=2)`; alc rejects the
statement with `AL0175: Operator 'and' cannot be applied to operands of type
'Integer' and 'Integer'`, a message only `1 and 2` can produce. Unary bound too
tightly — `-a * b` parsed as `-(a * b)`, wrong at **629 sites in 193 files**. And
`..` was an expression operator, which it is not; removing it from `_expression`
deleted a declared GLR conflict, because a pattern list with optional commas could
no longer be confused with a single expression. The three fixes moved **48 edge
kinds** while leaving total edges, total kinds and every node-type count
unchanged — invisible to a node census by construction. Measured against alc
18.0.37.11445; the full ladder and its 196 probe cases are in
`docs/al-operator-precedence.md` and `tools/precedence/`.

**Preprocessor conditions were not line-scoped.** `#if FOO` followed by a line
beginning ` and b` produced `condition: (preproc_and_expression FOO b)`. The
source condition is `FOO` alone, so every consumer evaluating that directive
computed the **wrong value**. Directives now terminate at end of line. This is
corruption of meaning rather than of attachment, and it outranks every other item
in this release.

**Expressions continued across a `#if` boundary** now stay attached to their host
in nine positions — assignment right-hand side, `exit()` value, call argument, if
condition, property value, `for` end bound, subscript index, `while` condition and
list elements — each pinned by a fixture carrying its alc verdict. One shape alc
*rejects* (`1 #if X + #endif 2`, the operator alone inside the branch) is pinned as
a deliberate negative so nobody "fixes" it.

**Two node types shipped two shapes each.** `object_type_keyword` was childless for
`DATABASE::` (22,988 nodes) and had a child for its five siblings;
`keyword_identifier` likewise for seven bare `kw()` words. And `identifier` had
**four** shapes: 2,151 of 4,524 `table_keyword` nodes — 47.5% — were not the
keyword at all, which meant a variable named `Table` was captured as both
`@variable.parameter` and `@keyword.type` in every editor shipping these queries.

**An omitted list separator was absorbed as an extra element.**
`where(A = const(1) B = const(2))` parsed cleanly as two conditions; alc says
`AL0104: ')' expected`. Fifteen sites. Fixing it deleted three declared GLR
conflicts, including one that existed only because a pattern list with optional
commas could not be told from a single expression mid-parse.

**`interface_declaration.access_value` was dead.** alc rejects both spellings and
BC.History has 0 occurrences. Two shipped fixtures asserted the rejected form as
correct, and one already carried a note recording that alc rejects it — kept
anyway "for consistency". Removing it surfaced that `Access = Public;` degraded to
a bare `identifier` while `Access = Internal;` produced
`(option_member (internal_keyword))`, in the same fixture, side by side. 857 files
changed by that one substitution.

**The Swift and Go bindings never linked the external scanner.** Both carried the
tree-sitter template's unedited placeholder comment, so they could not resolve the
five `tree_sitter_al_external_scanner_*` symbols. `go build` on a library package
compiles without linking, which is why the obvious check passed. Separately, CMake
pinned `--abi=14` and regenerated `src/parser.c` **into the source tree**, silently
downgrading a committed ABI-15 parser on every build.

**Two corpus files had never run.** One was gitignored; the other,
`built_in_functions_al.txt`, has a well-formed header, 110 lines of AL and no `---`
divider, so tree-sitter discarded it without a word from the day it was added.
That is a second silent-drop mechanism, distinct from the blank-line-in-header trap.

**`validate-grammar.sh` Step 3 missed real ERROR nodes.** Its line-start anchor
meant `(source (statement) (ERROR) (MISSING ";"))` was invisible while
`release.md` caught it — the two gates disagreed on what counts as a hit.

### What breaks

Ordered by how much of the corpus moves. Counts are node-instance set differences
(node type + exact byte range) over all 15,358 BC.History files. The release was
later validated against a second, independent 20,643-file estate — 36,001 files
total, 0 errors, 100% byte coverage in both.

| Change | Blast radius |
|---|---|
| **The statement terminator left `code_block` and the branch rules.** A `begin … end;` now ends at its `end`, and the `;` re-parents to whatever encloses the construct. | Re-spans **402,192** nodes whose end shrinks by exactly one byte — 270,148 `code_block`, 126,120 `if_statement`, 4,149 `for_statement` and the rest — plus 33 distinct `;` re-parentings with identical spans. No node type, field or count changes: `if_statement` stays 129,950, `code_block` 277,131, `case_branch` 22,047, and `src/node-types.json` is byte-identical. |
| **A dangling `else` in a case branch now binds to the inner `if`**, not to the `case`. | 133 files. The only change in this release that alters what a program *means*. |
| **A single-entry `DataItemLink` / `RunPageLink` / `SubPageLink` / `ColumnFilter` now parses as `link_value`**, not as a `property_expression`. | 880 files, 1,677 property sites. |
| **`case … else` bodies are one `statement_block`** instead of a flat, individually-fielded run of statements. | 757 files, +1,316 `statement_block`. |
| **`begin` and `end` inside a `#if` block are now nodes.** They were in no node at all. | 742 files, +6,239 `begin_keyword`, +6,476 `end_keyword`; nothing removed. |
| **Eleven keyword nodes added for fields and markers that were silently empty** — six dropped fields, the four `where()` markers, and the assignment operator. | +29,770 across 5,212 files, +29,017 across 2,651, +243,044 across 8,559. Nothing removed in any of the three. |
| **Every keyword node now has exactly one anonymous child, typed as the canonical lowercase spelling.** | Named trees byte-identical. `node-types.json` gains 50 anonymous types and loses 57. |
| **40 more keywords and the filter operators became nodes**, closing the last byte gaps. 39 new keyword rules, `_tabledata_keyword` promoted from hidden to visible, one new `filter_operator`. | The largest change in the release: **+1,261,432** node instances, 520 → 593 types. **0 types lost instances and 0 disappeared** — measured as a node-instance census over all 15,358 files, before and after. `record_keyword` alone is +309,988. |
| **48 anonymous node types removed** by making the Tier-1 keywords and word operators genuinely case-insensitive. Every lowercase name is kept. | Named trees byte-identical. **A query naming `"IF"`, `"Then"`, `"AND"` or any other non-lowercase spelling now fails to compile** with `Invalid node type` and must drop it. |
| **Fourteen body/branch fields hold one node instead of a statement plus its `;`**, and seven dotted-reference fields no longer hand you the `.` separators. | Field labels only; no tree moves. |
| **`exit (x + y) * 2;` now produces an `ERROR`** where it previously produced a silent wrong tree. | Matches `alc`, which rejects the form. |

Each of these has a full entry below with its mechanism and its measurement.

### The CST is lossless

**Every byte of an AL file is now covered by some node.** Over the full 15,358-file
corpus the harness reports **0 byte-gap findings in 0 clusters**, from **574,694 in 164**
where this release started. A byte gap is source text the lexer consumes and then drops
into no node at all, so it can be neither read from the tree nor matched by any query.

The mechanism was one thing throughout: tree-sitter renders an anonymous *pattern* token
as a hidden `aux_sym_*` symbol, unlike an anonymous *string* token such as `";"`. A bare
inline `kw('word')` is a `token(PATTERN)`, so its bytes were lexed and thrown away. The
fix is the same `alias(kw('word'), 'word')` shape used by the keyword rules that predate
this release, applied at every remaining site.

Two populations, closed in that order. First, the keywords sitting inside a `field()`,
where the dropped token also took a declared field down with it — a silent break for any
consumer reading the schema. Then the bare inline ones that no `field()` wrapped, which
is where the volume was: `record` alone was 305,922 occurrences, `field` 83,885, `code`
78,575, `tabledata` 23,481, with about thirty other keywords and the filter operators
behind them.

`basic_type` and its ~50 bare `kw()`s were audited and deliberately left alone. They are
already lossless: a named rule whose body is a `choice()` of hidden tokens has no visible
child, so the `basic_type` node is itself the leaf carrying the text. `boolean`,
`keyword_identifier` and `keyword_as_identifier` hold by the same argument. The seven
type rules that *did* gain keyword rules could not use it — each has real children, so
the enclosing node is not a leaf and the keyword's bytes fall between leaves.

*A note on which number you will see.* `tools/query_coverage/baseline.json` runs the
**59-file manifest** scope that the regression gate uses, not the corpus, and before this
work it recorded 3,895 findings in 112 clusters against the corpus's 574,694 in 164. That
was never a different measurement of the same thing: the manifest is chosen by set-cover
to hit every node type at least once, so it is far denser in constructs per file than
real code and its absolute counts do not scale. Both now read zero, but the distinction
still applies to every other detector — quote the corpus figure when describing the
parser and the manifest figure when describing the gate.

### Why it was worth it

**Nine defects in the first tranche, eight of them found by a gate built during this
release — and roughly twice as many again in the second, listed at the top of these
notes.** None was visible to anything the project had before: the files parsed with
zero `ERROR` nodes, the tree hashes were stable, and the corpus tests passed.
`docs/query-coverage-findings.md` is the triage list the new harness produced; all
eight are fixed here, plus a ninth (the directive word boundaries) found by review.
Two of them — the dangling `else` and the `where()` markers — were semantic misreads,
not cosmetic omissions: the tree said the program did something it did not do.

**And the count that made every other count suspect.** `parse-al-parallel.sh` derived
"Parsed OK" as the total minus the files that *reported* an error, so a file that was
never opened was indistinguishable from a file that parsed cleanly. Demonstrated by
breaking `cygpath` — the exact failure the script's own header had warned about for
years, which makes `tree-sitter` abort a chunk at the first unreadable path — where it
reported `Parsed OK: 36, Errors: 4, Success rate: 90.0%` with **zero of 40 files
opened**. Every "15,358/15,358, 0 errors" claim this project has ever made rested on
that subtraction until this release. Counts now come from
`tree-sitter parse -q --json-summary`, one record per file actually parsed, reconciled
per chunk, then globally, then against `parsed.txt`.

### Added

- **`tools/query_coverage/` — the query-coverage harness.** *Measures* whether the CST
  is lossless over the source and whether values stay reachable through queries, which
  is the class of defect the three pre-existing gates were structurally unable to see.
  It found the CST was **not** lossless — 574,694 dropped bytes across the corpus — and
  the release then closed every one of them; see "The CST is lossless" above. Seven
  detectors:
  byte gaps (source bytes covered by no leaf), an ERROR/MISSING census, declared fields
  absent from their own node type (static) plus required fields returning `None` on a
  real instance (dynamic), hard-reserved words appearing as plain identifiers, lexical
  anchor counts against node counts via an independent mini-lexer, an audit of the
  shipped `.scm` queries (informational, excluded from the exit code), and named node
  types that stop being produced anywhere in scope. Findings are clustered and
  fingerprinted, the baseline **ratchets downward** on every run so a cluster fixed to
  zero cannot silently regress to below its accepted count, and `accept` is the only way
  to raise a count or admit a new cluster. Wired into `validate-grammar.sh` as Step 5d
  against a committed 59-file manifest chosen by greedy set-cover over node-type
  vocabulary (357 of the grammar's 391 named types; the other 34 appear in no corpus
  file and are listed in `reports/never-observed.json`). Design:
  `docs/superpowers/specs/2026-08-09-query-coverage-harness-design.md`; usage:
  `tools/query_coverage/README.md`.
  - **The gating run is the 59-file manifest one.** `run --full-corpus` sets an empty
    diff by construction and `--all` forces exit 0, so both are reporting passes, not
    gates. Commit trailers in this release that cite `qc: full-corpus exit 0` are
    reporting that the sweep completed, not that a gate passed.
  - **Runtime: ~31 minutes → 407s (6.8 min)** for a full-corpus sweep of all 15,358
    files, 4.6x, with findings byte-identical (4,152 lines, same sha256 at manifest
    scope, `summary.md` identical). Parsing was never the cost — it is 26s of the
    original 31 minutes. The cost was compiling `highlights.scm` once per file
    (32.9 ms × 15,358 = ~8.4 min), rebuilding an operator-token set once per *anonymous
    node* (~6 min), lexing and walking five times per file instead of once (~3.1 min),
    and holding all 15,358 `(tree, source)` pairs resident at once (~2.8 GB). Threads
    measured at 0.89x — slower than serial — so no concurrency was added.

- **`tools/gate_selftest.py` — mutation testing for the validation gates.** 23 cases
  plus 2 controls that must pass: each copies the repo to scratch, injects a defect,
  runs the real gate end to end, and requires it to exit non-zero **and** to name the
  thing that was injected, so a gate that fails for the wrong reason does not pass. It
  is itself a gate, so it aborts rather than reporting when it cannot find a gate, when
  a mutation matches nothing, or when it would run zero cases; `--prove-guards` trips
  each of those on purpose and fails if the harness stays quiet. `--sweep` requires
  every construct in the three gate scripts that lets a gate decline to fail — a
  `|| true`, a discarded stderr, a warning where an error belongs — to be listed with a
  reason in `tools/gate-guards.tsv` (20 today), so the inventory cannot rot into a
  rubber stamp. It caught three faults in its own author's work before it caught
  anything else.

- **`tools/ts-lock.sh` — a build lock for the shared compiled parser.** `tree-sitter`
  caches the compiled library by grammar *name*, not by path, so every checkout,
  worktree and scratch copy of this repo shares one `al.dll`. Two agents running
  `tree-sitter test` in different worktrees silently overwrite each other's parser
  mid-run; neither errors, and both print plausible numbers. In one day that produced a
  phantom test failure in a clean tree, a corrupted headline count in a review, and a
  stale build that made a PASS look real. Wrap anything whose numbers you intend to
  quote. Also added: `tools/session-cleanup.sh` and `tools/tree_blob.py`.

### Changed

- **The statement terminator now lives outside `code_block`, `if_statement` and the
  branch rules.** `code_block` owned an `optional(';')` after its `end` under a
  `prec.right` that made it greedy, so it consumed the terminator before anything
  downstream of a then-branch could test for one. That is why the dangling-`else` fix
  below could not be made to hold: its guard —
  `choice(seq(else_keyword, _else_branch), optional(';'))` — never fired, because the
  `;` was already gone. Three targeted workarounds were tried and every one had worse
  collateral than the bug, because each was fighting the greedy `optional(';')` instead
  of removing it.
  Terminators are now external everywhere: `code_block` ends at `end_keyword`,
  `if_statement` carries no trailing `optional(';')`, `fieldedStatement()` no longer
  appends one, and neither does `preproc_split_else_begin_over_endif`. The `;` is taken
  by whatever encloses the construct — `_statement` in statement position, `case_branch`
  and the `preproc_split_case_*` rules in a case branch, `_routine_regular_body`,
  `preproc_split_procedure_preamble`, `_preproc_branch_statement` and `case_else_branch`
  for a block. The four rules that newly expose an optional trailing `;` take
  `prec.right` for the shift/reduce that creates. `empty_statement` moves from
  `_statement_inner` to `_statement` and `fieldedStatement`, because an empty statement
  *is* a terminator and leaving it in `_statement_inner` would have let every
  `_statement_inner` position keep swallowing a `;`.
  **This re-spans trees at scale and is the reason this release is a major bump.**
  Every `code_block`, and every `if_statement` or loop statement that ended in `;`, now
  ends one byte earlier: **402,192 nodes** — 126,120 of them `if_statement` — plus every `begin … end;` in
  the corpus. What does *not* change is as important: `if_statement` (129,950),
  `code_block` (277,131) and `case_branch` (22,047) counts are identical, ERROR and
  MISSING stay at 0, and `src/node-types.json` is byte-identical — no node type and no
  field changed. `case_else_branch` moves 1,445 → 1,470 and `empty_statement`
  2,354 → 2,358 (four stray `;` in BC.History that were absorbed as an anonymous
  terminator token and are now their own node), both of which are the dangling-`else`
  repair below rather than the restructure itself.
  A consumer that read a body or branch field and expected the `;` to be inside the
  construct's byte range must adjust; one that reads the field's single named child is
  unaffected.
  - **The dangling-`else` tie is now resolved directionally.** `prec.dynamic(20)` on the
    whole `if_statement` gave the with-else and without-else productions the same score,
    so the winner was decided by tree-sitter's structural tiebreak on symbol id — not a
    decision about AL, and it flipped to the wrong parse the moment this restructure
    renumbered the symbols. The else arm now carries `prec.dynamic(30)`: prefer the
    parse that *binds* the else. That is only safe because the `;` cases no longer
    depend on precedence at all — `case 1: if C then A; else B; end;` has no with-else
    parse under any precedence now. `_then_branch_no_semi` and its declared conflict are
    deleted; with no then-branch form carrying a `;`, it and `_then_branch` had become
    the same rule.
  - **A self-terminating then-branch terminates the `if`, so no `else` may follow.** Two
    then-branch forms still own a `;` and so still left the else arm available:
    `empty_statement` (`if C then ; else …`) and `call_statement`, which owns its `;`
    internally (`if C then Foo; else …`). Neither can simply be dropped from the
    then-branch — removing `empty_statement` makes `if C then ;` unparseable, and
    removing `call_statement` degrades the node to a bare `identifier`, which reads as
    recovery debris rather than a call — so they became separate `if_statement` arms
    with no `else` after them. This took the dangling-`else` census from 1 to **0**,
    against 25 before the restructure, and moved exactly one corpus file
    (`Manufacturing/Document/CopyProductionOrderDocument.Report.al:79`). BC.History
    contains zero parenless call statements, so no census site witnesses the
    `call_statement` half; it is the same defect without a corpus example.

- **Every statement body and branch field now holds exactly one node instead of
  the statement plus its `;`.** `_statement` is a hidden rule that expands to
  `<statement> optional(';')`, so any `field(name, $._statement)` labelled the
  terminator as well. For `while i > 0 do i := 2;` a consumer calling
  `children_by_field_name('body')` received `[assignment_statement, ';']` — two
  nodes for one body, with `multiple: true`. The `;` was never *inside* the
  statement node; it was a loose sibling that inherited the field. All 14
  affected fields are now `multiple: false` over a single named node:
  `case_branch.body`, `for_statement.body`, `foreach_statement.body`,
  `while_statement.body`, `with_statement.body`,
  `if_statement.then_branch`, `if_statement.else_branch`,
  `preproc_guarded_statement.then_branch`, `preproc_split_case_branch.body`,
  `preproc_split_case_extended.body`,
  `preproc_split_if_statement.{then,else}_branch` and
  `preproc_split_if_else_statement.{then,else}_branch`.
  (`preproc_split_if_else_statement.then_branch` stays `multiple: true` for an
  unrelated and legitimate reason — that rule has one `then_branch` per
  `#if`/`#elif`/`#else` header — but it too no longer carries a `;`.) This
  makes the 14 consistent with `case_else_branch.body`, which was given the
  single-node shape earlier in this release for the textobject queries
  (issue #19); until now one construct honoured that invariant and fourteen
  siblings contradicted it. Implemented by splitting `_statement` into
  `_statement_inner` plus its terminator and fielding the inner statement at
  each site. **No parse tree changes** — this only removes a field label from a
  `;` that was already present, all 15,358 BC.History trees are byte-identical,
  and highlight/tag/textobject capture counts are unchanged to the site.

- **Seven fields that name a dotted reference no longer hand you the `.`
  separators.** `field('reference', $._namespaced_or_simple_ref)` wrapped the
  whole dotted name in a single `field()` call, so every separator inherited
  the field. On `Record System.Reflection.Field`, a consumer calling
  `children_by_field_name('reference')` received five nodes —
  `[System, '.', Reflection, '.', Field]` — and had to filter punctuation back
  out. It now receives the three name parts only. Affected:
  `record_type.reference`, `dotnet_type.reference`,
  `object_reference_type.reference`, `simple_table_relation.table`,
  `report_dataitem.table_name`, `query_dataitem.table_name` and
  `tabledata_permission.table_name`. `tabledata_permission.table_name`
  deliberately still admits the anonymous `*` — in `Permissions = tabledata *
  = RIMD` the wildcard *is* the table name, the same way an `operator` field's
  token is its value. **No parse tree changes**: this only removes a field
  label from punctuation that was already there, and all 15,358 BC.History
  trees stay byte-identical. Highlighting improves as a side effect: queries
  matching `reference:`/`table_name:` previously captured only the *first*
  segment of a namespaced name, so `Microsoft.Foundation.UOM."Unit of Measure
  Management"` had one `@type` site and now has four (0 capture sites lost,
  +82 gained across a 1,500-file sample). Implemented with a new
  `namespacedRefFielded()` helper in `grammar.js` plus one hidden variant per
  distinct field name; costs +1.4% parser states.

- **A negated `CalcFormula` is now one `aggregate_formula` node that includes
  its sign, instead of a loose `-` beside the formula.** `CalcFormula = -
  sum(...)` was built as `seq('-', $.aggregate_formula)` inside the *hidden*
  `_calc_formula_expression`, so the `-` landed as a direct child of
  `property` and inherited the `value` field:
  `children_by_field_name('value')` returned `['-', aggregate_formula]`, two
  nodes for one value. The optional sign now lives inside `aggregate_formula`
  itself, so the field holds exactly one node. **This moves trees** — the only
  tree movement in this change — extending the `aggregate_formula` node left
  to cover its sign: 103 node instances across 34 of 15,358 BC.History files.
  No node type is added, removed, or re-parented; a
  `negated_aggregate_formula` wrapper was deliberately *not* introduced,
  because a new node type risks an unhandled-variant failure in downstream
  consumers that switch exhaustively on node type.

- **Correction to two earlier entries in this release.** The `array_type.sizes`
  and `link_value.value` entries under *Fixed* below described those defects as
  affecting only the declared `node-types.json` surface and stated that the
  runtime field assignment "never produces that". **That is wrong, and the
  fixes were more valuable than recorded: both were reachable at runtime.**
  The claim was verified with `tree-sitter parse -c`, which cannot show field
  names on *anonymous* nodes at all — `additive_expression.operator` is a
  declared field over an anonymous `'+'`, and `-c` prints that `"+"` with no
  field either. Re-checked against the pre-fix parsers with a `TSTreeCursor`
  walk (the mechanism `children_by_field_name` actually uses),
  `array[10,20] of Integer` returned `sizes` = `[10, ',', 20]` and a dotted
  `DataItemLink` returned `value` = `[Parent, '.', "No."]`. The corrected
  shapes those entries describe, and the parse-tree evidence that no tree
  moved, are both unaffected. The sentences making the runtime claim have been
  amended in place.

- **Every keyword node now has the same shape: exactly one anonymous child,
  typed as the canonical lowercase spelling.**
  **This changes the anonymous layer of essentially every tree.** A named rule
  whose entire body is a single token collapses *into* that token, so the
  token's visibility decided the node's shape: `kw()` builds a
  `token(PATTERN)`, and tree-sitter renders anonymous *pattern* tokens as
  hidden `aux_sym_*` symbols (`.visible = false`), unlike anonymous *string*
  tokens such as `";"`, which are visible. The 84 keyword rules were split
  across four forms — 51 bare `kw()` (childless leaves), 18 `alias(kw(w), w)`,
  13 explicit case `choice()` (both with a visible anonymous child), and 2
  external tokens (childless). A consumer could not predict which shape a
  given keyword had, and `node-types.json` could not tell them: it lists
  anonymous children only when they sit inside a field, and none of these do,
  so all 84 looked childless there regardless of reality.
  Every grammar keyword rule is now `alias(kw('word'), 'word')`, or
  `kwCases('word', …)` for the 13 compound (CamelCase) keywords whose
  case-spelling whitelist is load-bearing and must not become a
  case-insensitive regex — `eNuM` is a legal AL variable name and is
  deliberately absent from `enum_keyword`'s list. `kwCases()` aliases each
  accepted spelling to the canonical lowercase form, so the child's type no
  longer depends on how the source spelled the keyword: `XmlPort` now yields
  `(xmlport_keyword "xmlport")` where it previously yielded
  `(xmlport_keyword "XmlPort")`. The node's own text is unchanged, so reading
  a keyword's text from the node itself — always the recommended approach —
  is unaffected.
  `node-types.json` **adds 50** anonymous types (`actions`, `analysisview`,
  `analysisviews`, `area`, `asserterror`, `column`, `cuegroup`, `customizes`,
  `dataitem`, `dataset`, `elements`, `entitlement`, `event`, `extends`,
  `fieldgroup`, `fieldgroups`, `fields`, `filter`, `fixed`, `grid`, `group`,
  `implements`, `interface`, `internal`, `key`, `keys`, `labels`, `layout`,
  `local`, `namespace`, `page`, `part`, `procedure`, `profile`, `protected`,
  `query`, `rendering`, `repeater`, `report`, `requestpage`, `schema`,
  `systempart`, `table`, `temporary`, `trigger`, `usercontrol`, `using`,
  `var`, `view`, `views`) and **removes 57** — every non-canonical case
  spelling of the 13 compound keywords (`CODEUNIT`, `CodeUnit`, `Codeunit`,
  `codeUnit`, `COdeunit`, `XMLPort`, `XmlPort`, `Enum`, `eNum`,
  `PermissionSet`, `ControlAddIn`, and so on), which now all collapse to their
  canonical lowercase type. **No named node type is added, removed, or
  moved**, and all 15,358 BC.History parse trees remain byte-identical at the
  named level. 50 named entries do change in place, all of them keyword rules:
  `{"type":"x_keyword","named":true}` becomes
  `{"type":"x_keyword","named":true,"fields":{}}`. If you detect a leaf node by
  the *absence* of a `fields` key rather than by child count, those 50 now read
  as non-leaf. The 2 external tokens (`begin_keyword`, `end_keyword`) cannot
  take a child and stay childless leaves. `_tabledata_keyword` is unchanged:
  it is a hidden token helper, not a keyword node.

- **`begin` and `end` inside a `#if` block are now `begin_keyword` /
  `end_keyword` nodes. Until now they were in no node at all.**
  **This changes the parse tree** for every `#if`-wrapped `begin … end` in the
  corpus. The scanner declined `BEGIN_KEYWORD`/`END_KEYWORD` whenever the
  `#if` depth counter was above zero and handed the text to an anonymous
  `kw('begin')`/`kw('end')` — but `kw()` builds a `token(PATTERN)`, and
  tree-sitter renders anonymous *pattern* tokens as hidden `aux_sym_*` symbols
  (`.visible = false`), unlike anonymous *string* tokens such as `";"`, which
  are visible. So the keyword was lexed and then dropped: `code_block` spanned
  the text while neither a named nor an anonymous child covered `begin` or
  `end`. The CST was not lossless over the source, and both keywords were
  unhighlightable inside every `#if` block — `queries/highlights.scm` matched
  nothing there. Present since before 3.3.0.
  The depth > 0 path now reads the keyword once, calls `mark_end`, then lets
  the split lookahead choose between `PREPROC_SPLIT_BEGIN` and `BEGIN_KEYWORD`
  within a single scan (a scan that returns false discards its advances and is
  not re-entered at the same position, so the two cannot be separate blocks).
  `PREPROC_SPLIT_BEGIN`/`PREPROC_SPLIT_END` keep first refusal at depth > 0,
  so no existing split construct changes shape.
  All 17 `kw('begin')`/`kw('end')` sites in `grammar.js` are gone: begin/end
  are now scanner-exclusive at every depth, the same way `#if`/`#endif` became
  scanner-exclusive in 3.2.0, leaving no scanner/literal pair for GLR to fork
  on. Measured against the 15,358-file BC.History corpus: 742 files change
  shape, adding 6,239 `begin_keyword` and 6,476 `end_keyword` nodes; **no node
  of any type is removed or moved anywhere in the corpus**. `node-types.json`
  gains `begin_keyword`/`end_keyword` as possible children of seven
  `preproc_split_*` rules and loses nothing — the removed `kw()` tokens were
  hidden, so they were never in the anonymous layer to begin with. Cost:
  `STATE_COUNT` 11,796 → 12,293, `parser.c` 23.3 → 24.8 MB.

- **`case … else` bodies now parse into a single `statement_block` node
  instead of a flat, individually-fielded run of statements.**
  **This changes the parse tree** for every `case … else` branch whose body
  is a bare statement list (one or more statements not already wrapped in
  `begin/end`) — it is the only change in this release that moves parse trees
  *at scale*, and consumers that walk `case_else_branch.body` must update.
  For the release as a whole: this change moves 757 of the 15,358 BC.History
  files, the `exit` fix below moves exactly one
  (`Sales/Document/SalesLineReserve.Codeunit.al`, the file that bullet cites),
  and the two declared-type corrections (`array_type.sizes`,
  `link_value.value`) move none.
  `case_else_branch` used `field('body', repeat($._statement))`, which fields
  *each* statement in the repeat individually, so `body` was `multiple: true`
  — the one scoped construct not honouring the single-node `body` invariant
  every other construct (and the textobject queries, issue #19) rely on.
  `repeat_statement` already wraps its repeat in `$.statement_block`;
  `case_else_branch` now does the same, matching `if_statement.then_branch`
  and friends: `body: (statement_block ...)` instead of one or more
  `body: (...)` siblings. An `else` immediately followed by `end` with no
  statements at all is unaffected — `body` is simply absent, exactly as
  before. Measured against the 15,358-file BC.History corpus: 757 files
  change shape, adding 1,316 `statement_block` nodes; no node type other
  than `statement_block` is added or removed anywhere in the corpus, and
  the `case_branch` count is identical (22,047 before and after). Guarded by
  a new row in `tools/check-field-types.py`.

- **A single-entry `DataItemLink` / `RunPageLink` / `SubPageLink` /
  `ColumnFilter` now parses as `link_value_list` → `link_value`, the same as a
  comma-separated one. Until now it did not reach `link_value` at all.** One
  entry is still a complete `A = B` expression, so
  `property_expression` → `comparison_expression` parsed it too; the tie
  survived to a GLR ambiguity, where static precedence does not apply, and the
  arbitrary tiebreak handed every single-entry site to `property_expression`.
  Two-or-more entries were never ambiguous — the comma rules
  `property_expression` out — so `link_value` only ever modelled the
  multi-entry case. A query written against `link_value` to find link
  relationships therefore missed the single-entry form, which is the majority
  shape for `DataItemLink` (342 of 603 sites in BC.History) and 100% of
  `ColumnFilter`.

  Before, for `DataItemLink = "Customer No." = Cust."No.";`:
  ```
  value: (property_expression
    (comparison_expression
      left: (quoted_identifier)          ; "Customer No."
      operator: (comparison_operator)    ; =
      right: (member_expression
        object: (identifier)             ; Cust
        member: (quoted_identifier))))   ; "No."
  ```
  After — identical to what two entries have always produced:
  ```
  value: (link_value_list
    (link_value
      field: (quoted_identifier)         ; "Customer No."
      value: (identifier)                ; Cust
      value: (quoted_identifier)))       ; "No."
  ```
  The `field(…)` / `const(…)` / `filter(…)` / `upperlimit(…)` forms move the
  same way: the `call_expression` + `argument_list` wrapper collapses into
  `link_value`'s own `value` field (and `filter_keyword` / `filter_value` for
  the filter form), matching the multi-entry shape exactly.

  **Scope.** Only the structured right-hand sides — `field()`, `const()`,
  `filter()`, `upperlimit()` and the dotted `DataItem.Field` reference — are
  routed this way. The *bare* form (`Prop = A = B` with a plain identifier or
  quoted identifier on the right) is deliberately left as it was: in
  production that shape is never a link, it is `Implementation` /
  `DefaultImplementation` / `UnknownValueImplementation` syntax or an ordinary
  boolean property expression such as `Visible = HideActions = false`, and
  routing it through `link_value` would have mislabelled 425 such sites.
  Note that this carve-out is an **empirical** guarantee over BC.History, not a
  structural one: nothing in the grammar prevents a hand-written
  `Enabled = X = field(Y)` from being labelled `link_value`. No such
  construct is semantically legal AL, and none occurs in the 15,358-file
  corpus, but the grammar does not enforce it.

  Across all 15,358 BC.History files this moves 880 files and exactly 1,677
  property sites — 873 `RunPageLink`, 384 `SubPageLink`, 342 `DataItemLink`,
  47 `DataItemTableFilter`, 16 `LinkFields`, 15 `ColumnFilter`, which is
  every remaining single-entry site of those properties. A node-instance
  set-difference (identity = node type + exact byte range) over all 15,358
  trees shows the delta is closed: `+1,677 link_value_list`,
  `+1,677 link_value`, `+20 filter_keyword`, `+16 filter_value` against
  `-1,677 property_expression`, `-1,677 comparison_expression`,
  `-1,677 comparison_operator`, `-1,529 call_expression`/`argument_list`/
  `identifier`, `-152 member_expression`, `-2 range_expression`. No node of
  any other type is added or removed. The `-1,529` is `1,525 + 4`: 1,525
  non-dotted structured sites each shed one `call_expression` wrapper, and 4
  nested `field(filter(…))` sites shed a second — the same 4 that make
  `+20 filter_keyword` exceed `+16 filter_value`. `node-types.json` is
  unchanged — the declared shapes already covered both readings; only which
  input reaches `link_value` changed.

  **Highlighting.** Because the `field`/`const`/`upperlimit` keyword inside
  `link_value` is a hidden token rather than a named `identifier` inside a
  `call_expression`, moved sites would otherwise have lost their
  `@function.call`, `@operator` and `@variable` captures. `queries/highlights.scm`
  gains four `link_value` rules covering all **6,983** link sites in the corpus
  — the 1,677 that moved and the 5,306 comma-separated ones, which never had
  these captures either: `@property` on the target field, `@operator` on the
  inner `=`, `@variable` on the dotted form's dataitem name, and `@property` on
  the source field. Literal arguments such as `const(0)` keep their own literal
  highlighting. The one capture that cannot be restored is `@function.call` on
  the `field`/`const`/`upperlimit` token itself: it is a hidden token and no
  query can match it. `queries/tags.scm` and `queries/locals.scm` are
  *improved* by the same mechanism — they no longer emit a spurious
  `reference.call` tag and `local.reference` named `field` for `field(Code)`,
  which were never real call sites.

### Fixed

- **`parse-al-parallel.sh` counted files it had never opened as successes.** "Parsed
  OK" was `comm -23 all_files errors` — the total minus the files that *reported* an
  error. A file that was never parsed emits no error line, so it was indistinguishable
  from one that parsed cleanly. "Processed" was worse: `parsed + errors` where
  `parsed = all - errors` is algebraically `|all|`, so it always equalled "Total files"
  while looking like a reconciliation. **Every `15,358/15,358, 0 errors` figure this
  project has published rested on that subtraction**, including the ones in this
  changelog's earlier releases.
  - Demonstrated on a 40-file corpus with `CHUNK_SIZE=10`, by breaking `cygpath` — the
    exact MSYS path failure this script's own header has warned about for years, which
    makes `tree-sitter` abort a chunk at the first unreadable path and discard the rest.
    Before: `Parsed OK: 36, Errors: 4, Success rate: 90.0%`, exit 0 — **not one of those
    36 files was ever opened.** After: all four chunks named, exit 1.
  - Counts now come from `tree-sitter parse -q --json-summary`, one record per file
    actually parsed, with `successful` covering MISSING-only files as well as ERROR
    ones. The `\tParse:` text scrape is kept only to supply the failing paths and is
    cross-checked against the JSON count. Four fatal assertions: per chunk, records ==
    files listed and ok + bad == records; every chunk reported at all, so a worker that
    never ran is caught; globally, ok + bad == files enumerated; and `parsed.txt`'s row
    count == the parser's success count.
  - **A gate fixture that had silently stopped injecting anything.** The tree-based
    offsetting-loss fixture splits on `(source_file` markers, and `-q --json-summary`
    emits no trees — so against the new counter it passed the stream through unchanged.
    A fixture that injects nothing is a tautology. Replaced with
    `tools/gate-fixtures/json-offsetting-loss/`, which drops records from one chunk and
    duplicates them in another so the *global* total still reconciles; the per-chunk
    assertions catch it and `tree-sitter` exits 0 throughout.
  - Also fixed: a corpus of zero files printed a warning and exited 0. It now fails, and
    says so specifically when the root is a symlink given without a trailing slash —
    `find BC.History` yields 0 files where `find BC.History/` yields 15,358, so one
    dropped character silently turned the whole gate into a no-op. New `PARSE_OUT_DIR`
    redirects `parsed.txt`/`errors.txt` for read-only corpora; the default is unchanged.

- **`validate-grammar.sh` could not report its own failures, and its corpus step had
  never parsed a file.** Under `set -e`, a bare `OUT=$(cmd)` assignment takes the exit
  status of the command substitution, so the script aborted *at the assignment* the
  moment a tool failed — the next line that reads `$?` never ran, the step's tailored
  error message never printed, and every later step was skipped. One failure hid all the
  others. Five steps had that shape. The correct idiom
  (`OUT=$(cmd 2>&1) && STATUS=0 || STATUS=$?`) is now stated once at the top of the file
  and used everywhere.
  Step 6 was worse, with five independent defects each of which alone made it unable to
  fail: it invoked `./parse-al-parallel.sh` with **no arguments**, which that script
  treats as a help request (so the step ran against usage text, never against AL); it
  captured `$( … | tail -5 )`, whose status is always `tail`'s 0; its
  `grep -q "Success rate:"` had no `else`, so an absent string skipped the check in
  silence; a shortfall called `print_warning`, which does not set `VALIDATION_FAILED`;
  and the threshold was 90% on a project that holds 100%, so 1,382 broken files would
  have gone green. Renaming `test/corpus` away used to print "All tests passed" and
  "0 test files" in the same run. A **missing tracked helper** now fails instead of
  warning at all five sites — the historical incident is three helpers left untracked,
  which turned three gates into green no-ops on a fresh clone. Genuine environment gaps
  (no C compiler, no vendored runtime, no `BC.History`) stay warnings.

- **`tools/tree-harness.sh` hashed `tree-sitter`'s own diagnostic bytes into the tree.**
  Fixed so a snapshot records the tree and nothing else. Separately, the harness is
  2–7x faster and can no longer report a clean run it did not earn — see its own entry
  further down.

- **Five directive regexes accepted words the compiler rejects.** `pragma`,
  `region`, `endregion`, `define` and `undef` matched their keyword with no
  trailing word boundary, so `#regionX` lexed as a whole `preproc_region`. alc
  18.0.37.11445 rejects `#regionX`, `#pragmaX` and `#endregionX` with `AL0621`
  while `#region Foo` and a bare `#region` compile clean. `3bcd3d1` had aligned
  the *scanner* to this over-permissive grammar because that was the only
  tree-neutral option at the time; this moves the grammar, which is the correct
  end state, and flips the scanner's five `TRANSPARENT_DIRECTIVES` entries to
  whole-word to match.
  - **`` cannot be used, and neither can lookahead.** tree-sitter's lexer
    compiler rejects zero-width assertions outright — both forms fail with
    `Grammar error: Unexpected rule ExpandRegex(Assertion)`, and this is
    tree-sitter's regex-to-automaton step rather than a `RustRegex` limitation:
    a plain JavaScript regex with `` fails identically. The boundary is
    therefore expressed as a **mandatory non-word character** absorbed by the
    trailing wildcard the five already had.
  - **`#else` and `#elif` could not be fixed and are unchanged.** They have no
    trailing wildcard to absorb that character, and giving them one would make
    the token swallow the rest of the line — moving every `#else` with a
    trailing comment. So `#elseX` still lexes as `#else` plus an identifier, and
    the scanner's two `whole_word = false` entries still correctly mirror that.
    `DirectiveMatch.whole_word` is therefore **not** dead weight: it now carries
    a real three-way distinction, and both halves are documented at the table.
  - One consequence is honest rather than ideal: because the boundary is a
    mandatory character rather than an assertion, `#regionX` still matches
    `#region` as a seven-character prefix and leaves the tail loose, instead of
    failing to match at all. The file is rejected either way.
  - Four fixtures that asserted the old permissive behaviour are now negatives
    in `test/corpus/directive_word_boundary_test.txt`, where the rejection is
    the assertion. **No BC.History tree changed** — all 15,358 byte-identical,
    confirming these forms appear nowhere in code that compiles.

- **A dangling `else` in a case branch bound to the `case`, not to the inner
  `if`.** The only defect in this release that changes what the program *means*.
  For `case X of 1: if C then A else B; else C; end;` the `if` lost its `else`
  entirely, `case_else_branch` swallowed `B`, and the real case-`else` was
  demoted to a bare `identifier`. `B` should run when `C` is false; in that tree
  it ran as the case's else-branch. Zero ERROR nodes throughout, so no gate saw
  it.
  - **Confirmed against alc 18.0.37.11445 rather than by appeal to Pascal.** The
    discriminator: if the inner `else` bound to the case, the outer `else` would
    be a second case-else and the file would not compile. It compiles, so the
    `else` binds to the nearest unmatched `if`. Separately, `if C then A; else B;`
    with **no** enclosing case is rejected — `AL0110, Orphaned ELSE statement` —
    so a `;` *terminates* the `if`, while the same `;` inside a case branch is
    legal and hands the `else` to the case.
  - That makes the `;` the disambiguator, and it is now **structural**: the
    then-branch and the `else` are mutually exclusive alternatives after the
    then-branch, so `if C then A; else B;` can only read the `else` as the
    case's. Previously the then-branch swallowed the `;`, both readings were
    complete parses, and a `prec.dynamic` picked the wrong one.
  - **"9 sites" was the size of the detectable residue, not of the defect.**
    133 files changed: 179 wrongly-formed `case_else_branch` removed, 183
    `else_branch:` gained, and exactly 9 `identifier` removed. The harness's
    `reserved|else|statement_block` detector finds this defect only where the
    case *also* had an `else` of its own, leaving a stray keyword-as-identifier
    behind; in the other ~170 the case had no else, nothing was left over, and
    the detector was blind to it. A stray-`else` census over all 15,358 files
    now returns **0**.
  - `_if_statement_no_else` and its `prec.dynamic(10)` from `0f1871e` are
    **unchanged**. It reads like the cause and is not: deleting it entirely
    leaves the misparse identical, because the losing reading uses plain
    `if_statement` without its else arm. The contest is a GLR ambiguity between
    two complete parses, so it is settled by *dynamic* precedence — static
    `prec.right(30)` on the else arm had no effect at all.
  - One new conflict (`_then_branch` / `_then_branch_no_semi`), verified
    required; `STATE_COUNT` 14,063 → 14,088 (+25).

- **`where(X = field(N))`, `where(X = const(N))` and `where(X = upperlimit(N))`
  produced byte-identical trees.** Not a cosmetic omission — a semantic misread.
  `const(N)` means "X equals the literal N", `field(N)` means "X equals the value
  of field N in the current record", and `upperlimit(N)` is a range bound: three
  different queries against the database, and nothing in the tree recorded which
  one was written. `where_condition` showed only `field:` and `value:`. All the
  markers were bare `kw()`, i.e. hidden pattern tokens.
  - `filter(…)`, in the *same* `choice()`, was already correct as the named
    `filter_keyword` — which is how the inconsistency stayed invisible: one of
    the four siblings produced a node and three produced nothing. The fix copies
    that precedent exactly: `where_keyword`, `field_keyword`, `const_keyword`,
    `upperlimit_keyword`.
  - **The construct is duplicated**, in `where_condition` and again in
    `link_value`, so `DataItemLink`, `RunPageLink`, `SubPageLink` and
    `ColumnFilter` had the same defect. Both sites fixed; a census confirmed
    there is no third.
  - `where_keyword` keeps `kw()`'s second argument (`kw('where', 15)`), which
    promotes parse precedence into *lexical* precedence — dropping it can make
    other rules unreachable.
  - **The field *declaration* keyword is deliberately untouched.** `field` is
    also `field(1; A; Code[10])` and `field(Name; Source)`, and appears in
    `keyword_as_identifier`. `field_keyword` is used only by the where/link
    markers; the four declaration sites and the identifier use keep their bare
    `kw('field')`, and a fixture pins that `procedure P(field: Integer)` and a
    variable named `const` still parse.
  - **`queries/highlights.scm` carried a comment stating these keywords "cannot
    be captured by any query, so it carries no highlight".** That was true and is
    now false; the comment is corrected and the three markers join
    `filter_keyword` in the structure-keyword list. Measured on a four-marker
    file: 1 captured marker before, 8 after.
  - 29,017 node instances gained across 2,651 of 15,358 files, none lost:
    12,844 `field_keyword`, 8,925 `const_keyword`, 7,208 `where_keyword`,
    40 `upperlimit_keyword`. `STATE_COUNT` 14,059 → 14,063 (+4).

- **`i := 1` and `i += 2` produced byte-identical trees; the assignment operator
  is now a node.** `_assignment_operator` was a *hidden* rule over a single
  token, so `field('operator', …)` on `assignment_statement` and
  `assignment_expression` had nothing visible to attach to and the field was
  dropped from `node-types.json` altogether — both types declared only `left`
  and `right`. Unlike a mislabelled field this had no text fallback either: the
  operator bytes belonged to **no node at all**, so a consumer could not recover
  the operator by reading source ranges. Any dataflow analysis read every
  compound assignment as a plain one. Renaming the rule to `assignment_operator`
  makes it visible; `operator` now appears on both types and carries the
  operator text.
  - **`queries/highlights.scm` could never highlight an assignment.** Its
    `":=" @operator` pattern matches the anonymous literal `':='`, which only
    `for_statement` uses — the assignment operator is a *different*, atomic
    token. Measured on a file with three assignments and one `for`: the shipped
    pattern captured **1** site, the for-statement one. It now also captures
    `(assignment_operator)`, taking that file from 1 to 4, and covers `+=`,
    `-=`, `*=` and `/=`, which no pattern matched before.
  - The `token()` wrapper is load-bearing and stays: it is what keeps this token
    distinct from `for_statement`'s literal `':='`. Dropping it to mirror
    `comparison_operator`'s shape makes the two collide and the grammar no
    longer generates.
  - **243,044 `assignment_operator` nodes gained across 8,559 of 15,358 files,
    nothing else changed** — no other node type, and no node instance removed.
    Corroborated against the raw text: 241,368 literal `:=` in 8,563 files, the
    surplus being the compound operators and the shortfall the `for` statements.
  - `STATE_COUNT` unchanged at 14,059 — this renames a rule rather than adding
    one.
  - `is_expression.operator` and `as_expression.operator` declare the same field
    over hidden tokens and are deliberately untouched: their node *types* already
    encode the operator, so nothing is recoverable that is not already there.

- **Six fields that wrapped a bare `kw()` were silently empty; they now carry a
  named keyword node.** `field('x', kw('word'))` declares a field over an
  anonymous *pattern* token, and tree-sitter renders those as hidden `aux_sym_*`
  symbols — the bytes are consumed and the field disappears. (An anonymous
  *string* token such as `";"` is visible; a pattern one is not.) Routing each
  alternative through a named `alias(kw('word'), 'word')` rule, the same shape as
  the 82 existing `*_keyword` rules, is what makes the field reachable.
  **29,770 node instances gained across 5,212 of 15,358 BC.History files, and
  none lost.** Three distinct manifestations:
  - **Field present but `None` on some branches.** `object_reference_type.object_type`
    already routed eight of its ten alternatives through named rules; only
    `testpage` and `testrequestpage` were bare, so `Page X` carried the field and
    `TestPage X` did not. `interface_declaration.access_value` had the same 2-of-3
    shape (`internal_keyword` worked, `kw('public')` did not).
    (`docs/query-coverage-findings.md` puts this site at "17,440 occurrences". That
    figure is a 500-file extrapolation and it counted `object_reference_type`
    occurrences rather than the `testpage`/`testrequestpage` split, so it is not a
    count of this defect. The verified figure for the change is the corpus-wide
    node-instance total below. Sample-extrapolated counts in that document run high —
    its `:=` figure implies ~705,000 corpus-wide against a true 243,044 — so census
    before quoting any of them.)
  - **Field DECLARED but absent on every real instance — the misleading case.**
    `area_section.type` and `action_area_section.type` end their alternative lists
    with `$.identifier` as future-proofing. That fallback kept the field alive in
    `node-types.json` with type `['identifier']` alone, so a consumer reading the
    schema was told the field exists and then got `None` for `area(content)` and
    every other real page, because no real page takes the fallback branch. The
    schema was *wrong*, not merely incomplete. Both now declare all their keyword
    types; the `$.identifier` fallbacks are deliberate and stay.
  - **Field absent entirely.** `xmlport_element.element_type` and
    `xmlport_attribute.attribute_type` have no fallback, so with every alternative
    bare the field never appeared in `node-types.json` at all — both types exposed
    only `['body', 'name', 'source']`.
  - 23 new `*_keyword` rules (82 → 105). `processing`, `prompting` and
    `systemactions` each appear in two of the sites and share one rule.
    Deliberately **not** `kwCases()`: that rule governs narrowing a keyword *from*
    an explicit spelling whitelist, whereas these alternatives were already bare
    `kw()` and already case-insensitive, so the alias changes visibility only and
    cannot claim a spelling that was not already being claimed.
  - **312 corpus fixtures across 149 files had been written against the trees
    where the keyword was invisible** and were updated. The update is provably
    inert beyond this change: 445 lines added, **0 removed**, and every added line
    is a `*_keyword` node.
  - Cost: `STATE_COUNT` 14,036 → 14,059 (+0.2%).

- **A `begin`/`end` pair separated from its block by a `#if` boundary is no longer
  lost.** Three shapes, all silent — zero ERROR nodes, stable tree hash, corpus
  green, `parse-al-parallel.sh` reporting 100%. In each, `begin` fell back to a
  bare `identifier`, `end;` reparsed as a `call_statement` (a call to a function
  named `end`), and **no `code_block` was produced at all**, so the bracketed
  statements became siblings of the `begin` instead of its children. Any consumer
  reading control flow got a different program.
  - **A complete block inside one branch** — `#if C … #else begin A(); end; #endif`.
    Nothing is split here, which is the clearest proof the cause was a grammar gap
    rather than split detection: `preproc_conditional_statement`'s branches were
    `repeat($._statement)`, and `code_block` is not a `_statement`, so a branch
    could not hold the block that the enclosing `case_else_branch` accepts
    directly. Branch content is now `_preproc_branch_statement`, a statement or a
    complete `code_block`.
  - **A block bracketing a whole conditional** — `#if C begin A(); #endif B();
    #if C end; #endif`. New rule `preproc_split_code_block_over_endif`, the
    sibling of `preproc_fragmented_else_tail` for when a statement follows the
    `begin`, so `PREPROC_SPLIT_BEGIN`'s lookahead declines and a plain
    `begin_keyword` arrives instead.
  - **`end else begin` inside a conditional with the else block's `end;` outside
    it** — `if C then begin A(); #if D end else begin B(); #endif end;`. New rule
    `preproc_split_else_begin_over_endif` in `code_block`'s ending choice;
    `preproc_split_code_block_end` declines because its `_preproc_end_branch`
    requires the else block to close inside the same conditional.
  - **Trees move, at exactly three files** of BC.History's 15,358 — the three real
    sites, one per shape. Enumerated by node-instance set difference (type + byte
    range): 13 instances removed, 12 added, every one an intended repair. Seven
    stray `identifier` nodes become `begin_keyword`/`else_keyword`/`end_keyword`,
    two misapplied `preproc_conditional_statement` wrappers and two `call_statement`
    misreads are replaced by the correct block or split node. No other file changes.
  - **Two shipped corpus fixtures asserted the broken tree** and were updated:
    "Case statement with preprocessor conditional in else branch" and "Nested case
    with multiple preprocessor conditions" both pinned `(identifier)` plus a loose
    `(call_statement)` where a `code_block` belongs. Error-count assertions are
    worthless for this class; the new fixtures pin node structure.
  - `code_block` was deliberately **not** added to `_statement_inner`, which would
    have been the more general statement of the same truth — alc 18.0.37.11445 does
    accept a bare `begin … end;` compound statement anywhere (verified). That makes
    every `while … do begin`, `if … then begin` and `for … do begin` ambiguous
    between "loop/branch body" and "standalone block", forcing a dangling-block
    conflict on each host and a GLR fork on every `begin` in the corpus. A bare
    compound statement outside a preprocessor branch therefore still produces an
    ERROR; that is a separate, pre-existing gap, recorded rather than fixed here.
  - Cost: `STATE_COUNT` 12,604 → 14,036 (+11.4%), `src/parser.c` 27.5 MB → 32.7 MB.
  - `call_statement` now occurs **nowhere** in BC.History. Both of its former
    instances were this defect; the rule itself stays valid for parenless calls
    (`Initialize;`) and is exercised by the corpus.

- **A partially matched keyword no longer eats the identifier behind it.** The
  scanner tried `begin`, then `end`, then `continue`, then `property_name`, each
  with its own read. `read_keyword_ci` stops on the first mismatching character
  with the matching prefix **already consumed**, and a scan cannot give
  characters back, so the next branch started in the middle of an identifier.
  Two consequences:
  - `b1 = 1;` was an ERROR where `x7 = 7;` in the identical position was a
    property. Parse states 20 and 22 — an object body just after a procedure
    header, of which an interface procedure with a return type is the common
    shape — offer `property_name` and `begin_keyword` together; the failed
    `begin` match ate the `b`, and `PROPERTY_NAME`'s identifier-*start* check
    then saw the `1` and declined. Every strict prefix of `begin` was affected
    (`b1`, `be2`, `beg3`, `begi4`, `begin5`) while `beginx` worked, because `x`
    is a legal identifier start — which is what made the shape look arbitrary.
  - a leading `b` was absorbed into a following `VAR_ATTRIBUTE_OPEN`, producing
    a two-column `[` token whose text was `b[`, with the identifier byte in no
    node at all.

  The four identifier-initial tokens now share **one** read
  (`read_identifier_word`) — the rule `peek_directive_ci_skip_extras` already
  applied to directive words — and `VAR_ATTRIBUTE_OPEN`, the only `[`-initial
  token, is dispatched ahead of them. This also retires the documented
  constraint that no parse state may offer `PREPROC_SPLIT_BEGIN` and
  `END_KEYWORD` at the same position: one read makes it moot.

- **The scanner and the grammar now agree on what counts as a directive.**
  `pragma`, `preproc_region`, `preproc_endregion`, `preproc_define` and
  `preproc_undef` are `(?i)#[ \t]*NAME[^\n\r]*` regexes, and `preproc_else` and
  `preproc_elif` are `(?i)#[ \t]*else`/`elif`. None carries a trailing word
  boundary, so the parser accepts `#regionX Foo`, `#pragmaX …`, `#elseX` and
  `#elifX`. The scanner's split-construct lookahead classified directive words
  whole-word only, declined, and `PREPROC_SPLIT_END` was never emitted: with any
  of those four between an `end;` and its continuation, the `end;` degraded to
  `(call_statement (identifier))` and the branch shredded into loose
  identifiers. Each directive now carries the match mode of the rule that
  produces it — prefix for the regex-matched ones, whole word for `#endif`,
  which only the scanner's own `#` dispatch can produce, so `#endifX` is still
  (correctly) not an `#endif`. An over-long directive word is no longer rejected
  outright either: `#regionAAAAAAAAAAAAAA` is a region to the parser. The BOM is
  now stepped over too, and so is the vertical tab — `grammar.js` declares both
  as extras, so the parser skips either anywhere, and a BOM or a `` between a
  split `end;` and its `#else` had been dropping the token the same way a comment
  once did. `is_extra_space()` now enumerates all seven single-character extras
  explicitly (` `, `	`, `
`, `
`, ``, ``, U+FEFF): the first version of
  that comment claimed to cover "the single-character members" while listing six
  of the seven, and an adjective is not a specification. The bound is exactly
  those seven — U+0085, U+00A0, U+1680, U+2000, U+2028, U+2029, U+202F, U+205F
  and U+3000 are rejected by the *parser* as well, since tree-sitter's `\s` is
  not Unicode-aware here, so they are a different failure and out of scope.
  - **This aligns the scanner with the grammar, and the grammar is over-permissive
    relative to the compiler.** alc 18.0.37.11445 rejects `#regionX`, `#pragmaX`,
    `#elseX` and `#elifX` with `AL0621`; `#region Foo` compiles clean. The root
    cause is the missing trailing word boundary in the seven regexes at
    `grammar.js:3025,3030,3355,3357,3359,3382,3384`, and `DirectiveMatch`'s
    `whole_word` flag exists only to model that defect faithfully. Aligning the
    scanner was the right local call — it was the only tree-neutral option, and
    changing the grammar's token boundaries was out of this change's scope — but
    it means four of the fixtures pin trees for input the compiler rejects.
    **Tightening those regexes to require a word boundary is an open follow-up**;
    doing it would retire `whole_word` entirely and make prefix-vs-whole-word a
    non-question. This entry is not a claim that the directive surface is
    correct, only that the two halves of the parser no longer disagree about it.

- **`#iendif` is no longer silently accepted as `#endif`.** The `#` dispatch tried
  `if` and then, on failure, `endif`, with two separate matches that walk the
  lexer. The defence written into the comment — that the two words differ at
  their first character, so a failed `if` consumes nothing — is a statement
  about the two *candidates* and says nothing about the *input*. On `#iendif`
  the `if` attempt matched the `i` before failing on `e`, leaving it consumed;
  the `endif` attempt then read the remaining `endif` and **returned true**.
  Result: a `preproc_close` node spanning all seven bytes of `#iendif`, the
  `#if` depth counter decremented, `tree-sitter parse` exiting 0 with no ERROR
  node — for a directive the grammar accepts nowhere. `#ifendif` did the same
  through `if`'s whole-word check. `#xendif` was always an honest ERROR, because
  `x` matches no prefix of `if` and so consumed nothing; that contrast is the
  whole mechanism. The dispatch now reads the directive word once and compares
  it whole, so a partial candidate match can neither leak into the next
  comparison nor return true. `#elif` and `#else` also burned a character on the
  failed `endif` attempt, but harmlessly — the next statement is `return false`,
  and tree-sitter discards a failed scan's advances.
  - With this, **no code in `src/scanner.c` matches a keyword against the live
    lexer any more.** Every comparison — directive words, `begin`/`end`/
    `continue`, the split lookaheads — goes through one buffered `read_word_ci`.
    The walking matcher that made all three variants of this defect possible has
    been deleted rather than documented.

- **A supplementary-plane identifier is no longer lexed as `begin` on Windows.**
  `lexer->lookahead` is `int32_t` and `wint_t` is 16 bits under MSVC, so every
  `towlower(lexer->lookahead)` truncated a codepoint above U+FFFF to its low 16
  bits (MSVC warned C4244 on all five call sites). U+20062 — a CJK Extension B
  ideograph, and an ordinary identifier start under the grammar's
  `[\p{L}_][\p{L}\p{N}_]*` — has low bits `0x62`, so `<U+20062>egin: Integer;`
  matched `begin` and the variable declaration was swallowed into a
  `begin_keyword`. The same file parsed correctly on Linux, where `wint_t` is
  32 bits: the parser disagreed with itself across platforms. Keyword and
  directive comparison now goes through `keyword_byte()`, which lowercases
  ASCII and folds every other codepoint to a byte no keyword contains.

- **The `#if` depth counter no longer wraps at 256.** It was a `uint8_t`, so the
  256th simultaneously-open `#if` reset it to 0 and every `state->depth > 0`
  guard read genuine nesting as "not nested": a split construct whose own `#if`
  was the 256th lost its `PREPROC_SPLIT_*` token. Measured exactly — with 255
  enclosing `#if` blocks the split `end;` degraded to a `call_statement`; at 254
  and at 256 it did not. The deepest nesting across BC.History's 15,358 files is
  3, so no real AL came close. It is now a `uint32_t` (serialized as 4 bytes),
  which no file that fits in memory can reach, with a compile-time assertion so
  a revert fails the build rather than one deeply nested file.

  These are scanner-only. **No parse tree changes**: all 15,358 BC.History trees
  are byte-identical to the pre-change snapshot.

- **`#elif` after a preprocessor-split `end;` no longer degrades the block.**
  `#if COND / end; / #elif COND / … / #endif` produced a wrong tree: the `end;`
  became `(call_statement (identifier))` and the following branch shredded into
  loose `(identifier)` nodes, all flattened into `preproc_conditional_statement`
  instead of forming one `preproc_split_code_block_end`. The identical source
  with `#else` had parsed correctly since 3.3.1. alc accepts the `#elif` form,
  so this was a wrong tree for valid AL.
  - **Unlike the other misparses in this release, this one was not silent.** It
    left a `MISSING end_keyword`, `tree-sitter parse` exited non-zero, and
    `parse-al-parallel.sh` did count it — that script greps every `\tParse:`
    line, which quiet mode emits for MISSING as well as ERROR. The error gate
    caught it, which is why no such file was ever able to reach BC.History's
    100% clean run. An earlier note recorded it as producing "zero ERROR nodes",
    which is true but incomplete: it checked ERROR without checking MISSING.
  - Two layers had to change. The scanner's `PREPROC_SPLIT_END` lookahead target
    set gained `"elif"` alongside `"else"`/`"endif"`, so the token is emitted at
    all; and `preproc_split_code_block_end` gained `#elif` branches, without
    which the emitted token had no rule to land in.
  - The rule is now branch-symmetric. Every `#if`/`#elif`/`#else` branch is an
    alternative completion of the same block, so each independently contributes
    either a bare `end;` or the longer `end … else begin … end;` tail, via a new
    hidden `_preproc_end_branch`. That symmetry also repaired two `#else` shapes
    — see the next entry.
  - Factoring the branch into one shared hidden rule made the parser **smaller**:
    `STATE_COUNT` 12709 → 12604 (-105), `parser.c` 27,593,402 → 27,490,081 bytes
    (-101 KB). No `conflicts` entry was needed. `node-types.json` changed by
    exactly one entry, 4 lines — `preproc_elif` added to
    `preproc_split_code_block_end`'s children — with the anonymous layer
    untouched, and all 15,358 BC.History parse trees stayed byte-identical.

- **Two `#else` split-code-block shapes were also degrading, and are fixed by the
  same change.** These sit on the path 3.3.1 was believed to have left sound.
  That release hardened this path's *lookahead* — making it step over comments,
  and reaching its previously-unreachable `#endif` arm — but it did not touch
  which branch **arrangements** the rule accepts, and these two were never
  accepted by it at all. Both produced a wrong tree with a `MISSING end_keyword`,
  identical to the `#elif` case above:
  - **A bare `end;` in the *final* branch** — `#if COND / end; / #else / end; / #endif`.
  - **The tail in the *first* branch** — `#if COND / end else begin … end; / #else / end; / #endif`.

  Only one arrangement previously parsed: the bare `end;` first and the
  `end … else begin … end;` tail last. That asymmetry was the defect — nothing
  in AL requires the branches to be ordered that way, since each is an
  alternative completion of the same block. Making
  `preproc_split_code_block_end` branch-symmetric fixed `#elif` and both of
  these together. Found by measuring the `#else` analogue of every `#elif`
  variant before designing the fix, rather than assuming the `#else` path was
  sound. All five `#elif` shapes and both `#else` shapes are pinned in
  `test/corpus/preproc_split_code_block_end_elif_test.txt` — 7 fixtures.

- **`tools/tree-harness.sh` is 2-7x faster and can no longer report a clean run
  it did not earn.** Measured on BC.History (15,358 files, `NUM_THREADS=16`):
  `snapshot` 44.1s → 16.1s, a clean `verify` 24.6s → 11.2s, a 20-file delta
  30.9s → 15.3s, and a 757-file delta **2m56s → 22.3s**. The mismatch report was
  spending ~230ms per changed file on process creation — one `diff` spawn each —
  so it now runs a single `diff -r` over the changed trees; report output is
  byte-identical (`cmp -s` against the previous implementation at both delta
  sizes: 10,041 bytes / 20 headers and 422,909 bytes / 757 headers). `build_trees`
  no longer materialises 15,358 individual tree files, hashes them in a second
  pass and tars them in a third: `tree-sitter parse` already concatenates each
  chunk's trees, so that blob is kept as-is and the new `tools/tree_blob.py`
  splits and hashes it in-process. Tree boundaries and hashes are unchanged — a
  snapshot taken by either implementation has the same `manifest sha256`.
  Snapshots taken before this change still verify; their archive is read through
  a legacy path rather than being stranded.
  Every route to a false clean is now asserted shut, each demonstrated by
  deliberately provoking it: a chunk that returns no trees names the chunk,
  its `tree-sitter` exit status and the first lines of its output, and preserves
  them on disk (the old code's `|| true` plus `rm -f` destroyed the evidence, and
  its global count could be fooled by two chunks losing and gaining the same
  number); manifests that differ while no path disagrees on its hash now abort
  instead of printing "0 file(s) changed"; an extraction that yields nothing
  aborts; and an empty file list aborts. Two latent traps in the extraction are
  gone with the `tar` it replaced: an empty member list extracted the **entire**
  archive (confirmed: 280 of 280 members) and now extracts nothing, and a member
  missing from the archive aborted the whole extraction and now degrades to a
  note against that one file. Tooling only — no grammar, parser or query change.

- **`VAR_ATTRIBUTE_OPEN`'s remaining skips are no longer comment- and
  newline-blind — this completes the work 3.3.1 started.** 3.3.1 fixed the
  bracket-scan's comment-blindness and the name-list's quoted-name/`,`
  structure, but left four other hand-rolled whitespace loops in the same
  block untouched: the skip after the closing `]`, the inter-attribute skip
  in the chained-attribute loop, and the two name-list skips (before `:` and
  after `,`) — all comment-blind, and the two name-list skips newline-blind
  too since they only listed `' '`/`'\t'`. Six shapes each gave 3 ERROR nodes,
  identical before and after 3.3.1: a comment after the `]`, a comment inside
  the name list, a comment before the `:`, a newline after the `,`, a newline
  before the `:`, and `[InDataSet]` then `"My Var",` newline `Other:
  Boolean;` — the last of which means 3.3.1's quoted-name fix was **partial**:
  it made `"My Var", Other: Boolean;` work on one line but not across a
  newline, while the grammar itself already parses `Alpha,` newline `Beta:
  Boolean;` cleanly with no attribute present, so the scanner was internally
  inconsistent with its own grammar. All four skips now route through the
  `skip_whitespace_and_comments` helper 3.3.1 introduced, in both the main
  bracket-scan loop and the chained-attribute loop (`[A][B] Name: Type` with
  a comment between the two attributes is covered by a dedicated test).
  Every one of these skips runs after `mark_end` has pinned the token to the
  `[`, so all route through the non-marking form; none regress to
  `skip_whitespace`'s marking `advance(lexer, true)`, which would collapse
  the token to zero width. All six shapes produced ERROR nodes before this
  fix, so no currently-clean BC.History tree can depend on them — the harness
  reports 0 changed files.

- **Control-flow keywords and word operators are now genuinely
  case-insensitive.** AL is a fully case-insensitive language, but the Tier-1
  keyword rules and the word-operator rules spelled out exactly three casings
  (`'if'`, `'IF'`, `'If'`). Every other casing failed, and because `_statement`
  carries `optional(';')` the failure was **silent**:
  `iF x = 0 tHEN x := 1 eLSe x := 2;` compiles under alc, but parsed into a
  flat run of `(identifier)` and `(assignment_statement)` nodes with the entire
  if-structure gone and **zero ERROR or MISSING nodes** — a consumer had no way
  to detect that it had been handed the wrong tree. The 19 Tier-1 keywords
  (`if`, `then`, `else`, `case`, `of`, `for`, `foreach`, `while`, `do`,
  `repeat`, `until`, `exit`, `continue`, `break`, `with`, `asserterror`, `in`,
  `to`, `downto`), the word operators (`and`, `or`, `xor`, `not`, `div`, `mod`)
  and the preprocessor `not` now use the case-insensitive `kw()` regex form
  that most of the grammar already used.
  The **named** parse tree is unchanged: all 15,358 BC.History trees are
  byte-identical to the pre-change snapshot. The parser also got *smaller*
  (`STATE_COUNT` 11,879 → 11,796, `parser.c` 23.5 → 22.2 MB), since one regex
  token replaces three string literals per keyword.

  **Anonymous node types removed — action required for some queries.** Each
  keyword and word operator previously contributed one anonymous node type per
  spelled-out casing; it now contributes exactly one, lowercase, whatever the
  source casing. **48 anonymous node types are removed and none are added:**
  the 36 upper- and title-case Tier-1 keyword forms (`"IF"`, `"If"`, `"THEN"`,
  `"Then"`, … for all 18 of `if`, `then`, `else`, `case`, `of`, `for`,
  `foreach`, `while`, `do`, `repeat`, `until`, `exit`, `continue`, `break`,
  `with`, `in`, `to`, `downto`) and the 12 upper- and title-case operator forms
  (`"AND"`, `"And"`, `"OR"`, `"Or"`, `"XOR"`, `"Xor"`, `"NOT"`, `"Not"`,
  `"DIV"`, `"Div"`, `"MOD"`, `"Mod"`). **Every lowercase name is retained** —
  `"if"`, `"then"`, `"exit"`, `"and"`, `"div"` and the rest all still exist and
  now match every casing. A query referencing a lowercase name keeps working
  unchanged and gains coverage; a query referencing an uppercase or title-case
  name **fails to compile** with `Invalid node type` and must drop it.
  `queries/highlights.scm` is updated accordingly. `in` is additionally
  matchable via the named `(in_keyword)` node.

  For a consumer reading the full CST, the anonymous child under a keyword node
  is now normalised to lowercase: source `IF` yields `(if_keyword "if")` where
  it previously yielded `(if_keyword "IF")`. The node text is untouched — only
  the type name normalises — and the named tree is unaffected, which is why the
  harness reports no change. As an upper bound, 3,072 of 15,358 BC.History
  files (20%) contain a non-lowercase spelling of one of these words somewhere
  in the file; the true figure is lower, since that count also matches comments,
  string literals and identifiers such as `IfBlank`.
  - The `10` precedence on the Tier-1 keywords stays *outside* `kw()`, so it
    remains parse precedence. Moving it inside `token()` would make it
    lexical, where it outranks the prec-0 `integer` token in the keyword lexer
    and stops `Integer` from ever matching past `In` — silently demoting
    `basic_type` to `identifier`. Identifiers that merely begin with a keyword
    (`ifCondition`, `Then`, `NotFlag`, `Divisor`, `Order`, `Modify`) are
    unaffected and covered by a regression test.

- **`exit` followed by whitespace before its `(...)` no longer silently drops
  the return value.** `exit_statement` used `token.immediate('(')`, so any
  whitespace — a space, or the parenthesis on the next source line — split the
  statement into a bare `(exit_statement (exit_keyword))` plus a detached
  sibling `(parenthesized_expression ...)`. **No ERROR node.** alc accepts the
  whitespace freely; AL tokenization is whitespace-insensitive between tokens.
  Confirmed against real shipped Microsoft code, not just a synthetic case:
  `BaseApp/Source/Base Application/Sales/Document/SalesLineReserve.Codeunit.al`,
  `VerifyPickedQtyReservToInventory`, has `exit` with its parenthesised
  three-line boolean condition starting on the *next* source line — every
  release through v3.3.1 silently dropped that entire return condition from
  the parse tree with zero ERROR nodes. `'('` is now a plain literal, and
  `exit_statement` is a `choice` of two `prec`-differentiated alternatives
  (parenthesised form higher) rather than one `seq` with an optional trailing
  group, because `exit` followed by `(` is a genuine shift/reduce ambiguity —
  continue the exit vs. reduce and start a new parenthesized-expression
  statement — that a `prec` nested inside `optional()` does not resolve.
  - **Behaviour change worth calling out:** `exit (x + y) * 2;` now produces an
    ERROR node where it previously produced a *silent* wrong tree. This is the
    correct outcome, not a regression — alc rejects that form (`'end' expected`),
    and the unspaced `exit(x + y) * 2;` has always errored. The spaced and
    unspaced forms now agree with each other and with the compiler. Code that
    means to return the product must parenthesise it: `exit((x + y) * 2);`.

- **A call to a quoted-identifier procedure, e.g. `"My Proc"(42);`, no longer
  splits silently.** `call_expression`'s `function` field choice omitted
  `quoted_identifier`, even though the parenless `call_statement` already
  accepted it. With an argument, the call split into a bare
  `(quoted_identifier)` sibling followed by a detached
  `(parenthesized_expression (integer))` — **no ERROR node**. With no
  arguments, `"My Proc"();` produced a `(MISSING identifier)` inside the
  parenthesized expression. alc accepts both forms; `quoted_identifier` is
  now a valid `call_expression` function alongside `identifier`,
  `member_expression`, `qualified_enum_value`, `keyword_identifier`, and
  `subscript_expression`.

- **Parenthesized preprocessor conditions no longer produce an ERROR node.**
  `#if (FOO)` and `#if not (FOO and BAR)` both compile under alc, but
  `_preproc_expression` only accepted a bare `identifier` as an atom — the
  `(` became an `ERROR` node, the condition fell back to reading whatever
  identifier followed, and the trailing `)` leaked into the branch body as a
  detached expression statement. Added `preproc_parenthesized_expression`
  (`'(' _preproc_expression ')'`) as a new alternative in
  `_preproc_expression`, alongside `identifier`, `preproc_not_expression`,
  `preproc_or_expression`, and `preproc_and_expression`.

- **`#elif`/`#else` now tolerate any amount of horizontal whitespace after the
  `#`, not just zero or one space.** `preproc_elif`/`preproc_else` spelled out
  literal zero-space and one-space alternatives, while scanner-owned
  `#if`/`#endif` already accept `[ \t]*`. `#  elif BAR` (two spaces) and
  `#\telse` (a tab) are legal AL — alc accepts both — but were an ERROR.
  Replaced the literal-choice lists with `(?i)#[ \t]*elif` /
  `(?i)#[ \t]*else` regexes; `elif`/`else` carry no external-scanner token and
  touch no `#if`/`#endif` depth state, so this is a plain literal-vs-regex
  swap with no scanner interaction.

- **`node-types.json` no longer declares that `array_type.sizes` can contain a
  comma.** A multi-dimensional declaration like `array[10,20] of Integer`
  wrapped its whole comma-separated size list in one `field('sizes',
  seq($.integer, repeat(seq(',', $.integer))))`. That single `field()` call
  made the generated `node-types.json` record `sizes` as `multiple: true` with
  type set `[',', 'integer']` — declaring the anonymous `,` as a possible
  member of the field. The compiled parser produced that too: at runtime
  `children_by_field_name('sizes')` on `array[10,20] of Integer` returned
  `[10, ',', 20]`, the comma included. (An earlier revision of this entry
  claimed the runtime was unaffected, on the strength of `tree-sitter parse
  -c`; that tool cannot display field names on anonymous nodes, so it could
  not have shown the comma either way. Corrected after re-checking the pre-fix
  parser with a `TSTreeCursor` walk.) The parse-tree harness still shows 0 of
  15,358 BC.History production trees changed, because a field label is not
  part of the tree. It matters because typed bindings (Rust, TypeScript) and other
  tooling generate their `sizes` accessor type from `node-types.json`, not
  from a live parse, and would have exposed a `sizes` accessor typed to
  include a comma the fix removes. Each size dimension
  now carries its own `field('sizes', $.integer)`; the declared `sizes` type
  set is `['integer']` only, matching what the parser actually produces.
  Guarded by `tools/check-field-types.py`, run as part of
  `./validate-grammar.sh`.

- **`node-types.json` no longer declares that `link_value.value` can contain a
  `.`.** The `DataItem.FieldName` dotted reference form of `link_value`
  (used by `DataItemLink`, `SubPageLink`, etc.) wrapped both identifiers and
  the `.` between them in one `field('value', seq(id, '.', id))`. That single
  `field()` call made the generated `node-types.json` record `value` with
  type set including `.`. The compiled parser produced that too: at runtime
  `children_by_field_name('value')` on a dotted `DataItemLink` returned
  `[Parent, '.', "No."]`, the dot included. (As with `array_type.sizes` above,
  an earlier revision of this entry claimed the runtime was unaffected on the
  strength of `tree-sitter parse -c`, which cannot display field names on
  anonymous nodes; corrected after re-checking the pre-fix parser with a
  `TSTreeCursor` walk.) The parse-tree harness still shows 0 of 15,358
  BC.History production trees changed, because a field label is not part of
  the tree. Same class of bug as the `array_type.sizes` fix above, and it
  matters for the same reason: typed bindings and tooling generate their `value`
  accessor type from `node-types.json`, not from a live parse. Each
  identifier now carries its own `field('value', $._identifier_or_quoted)`;
  the declared `value` type set no longer includes `.`. Guarded by a new row
  in `tools/check-field-types.py`.

- **`validate-grammar.sh`'s Step 5 duplicate check now examines the whole
  grammar instead of almost nothing.** `tools/analyze_duplicates.py` only
  ever inspected rules matching `*_property` — 2 of them in the V2 grammar,
  where V1 had 291 — so the step always printed "no duplicates found" having
  checked 2 of grammar.js's 442 rule definitions. It could not have caught
  the very bug it exists to catch: `grammar.js`'s `rules: { ... }` is one
  JavaScript object literal, and a repeated key is valid syntax that
  JavaScript resolves by silently keeping the *last* value and discarding the
  rest. Task 10 (see "Removed" below) found exactly this — `empty_statement`
  defined twice, identically, in two different places in the file — by a
  human reading the file, because nothing else did. Repurposed the script to
  parse `rules: { ... }` well enough to recover every top-level `key: value`
  entry (a small hand-rolled scanner: comment/string/regex-aware
  bracket-depth counting, not a full JS parser) and report any key that
  appears more than once, distinguishing two cases that matter differently:
  an IDENTICAL duplicate (both definitions agree byte-for-byte — harmless in
  that the grammar behaves as written, but dead weight and a trap for whoever
  next edits only one copy) from a DIFFERING one (a live bug — the earlier
  definition is silently discarded, so the grammar does not do what it says).
  Both fail the check: an "identical, so it's harmless" duplicate is exactly
  the kind of thing that goes unnoticed and later bit-rots into a differing
  one. Verified by temporarily reintroducing both cases (an identical and a
  differing duplicate of the `integer` rule, plus a mid-file duplicate of the
  `identifier` rule to exercise the raw regex-literal handling) and
  confirming each is reported and fails the script, then reverting — no
  grammar change, `git status --short src/` stayed empty throughout.

- **`validate-grammar.sh`'s Step 8 grammar health check now fails when it has
  nothing to compare against, instead of reporting a pass.** `check_grammar_health.py
  --ci` exited 0 whenever `.grammar_baseline.json` was absent — the state of
  the repo before this fix — because `compare_to_baseline(None)` returns an
  empty `regressions` list, and an empty list read as "no regressions" instead
  of "nothing was checked." Step 8 then printed `✓ Health check passed`, so
  one of the script's eight steps was green because it had run zero
  comparisons. The health checker now treats a missing baseline as
  `STATUS: FAILED` and returns exit 1 under `--ci`; Step 8 reports a specific,
  actionable error ("Grammar health baseline missing... run --save-baseline")
  instead of the generic "regressions detected" message. `.grammar_baseline.json`
  is now tracked in git — it was previously neither tracked nor ignored, the
  same class of defect as `grammar_analysis.json` before it was gitignored
  above. A baseline that lives only on one machine cannot detect drift across
  commits, which is the entire point of the check; tracking it means a fresh
  clone always has one, so a missing baseline signals a broken checkout, not a
  routine first run, and failing loudly on it is safe rather than a nuisance.
  Self-seeding on first run was considered and rejected: it would silently
  bless whatever state happens to be on disk — possibly already regressed — as
  the new "good" baseline, with nobody the wiser.
  Making the exit code real also exposed that Step 8's own output capture was
  dead code: `HEALTH_OUTPUT=$(python3 tools/check_grammar_health.py --ci 2>&1)`
  is a bare assignment, and under `set -e` a non-zero exit from that command
  substitution aborted the whole script on that line, before `HEALTH_EXIT_CODE`
  was even read — skipping the new error message and every step after it.
  Rewritten as `cmd && VAR=0 || VAR=$?` so the step's own handling actually
  runs. (Steps 2, 4, 5, 5b and 5c capture their tool output the same fragile
  way — a bare `VAR=$(cmd)` followed by a `$?` check; Step 6 looks similar but
  does not read `$?` at all, so it is not in this class, though it has its own
  problems, tracked separately. None of the five were touched here — out of
  scope for this task, flagged as a follow-up.) Also fixed:
  `tools/find_unused_definitions.py` was missing its trailing newline.
  Demonstrated three ways: `validate-grammar.sh` exits 1 with the
  missing-baseline message when `.grammar_baseline.json` is absent; exits 0
  with "No regressions from baseline" once the baseline exists; and a
  temporary, non-committed edit to a copy of the baseline (dropping one
  already-known missing definition) reproduces a genuine
  `[ERROR] New missing definitions` regression and exit 1 — proving the
  comparison logic itself works, not just the present/absent gate. No grammar
  change — `git status --short src/` stayed empty throughout.

### Removed

- **Dead code cleanup: no parse tree changes.** Dropped `chartpart_keyword`
  (referenced nowhere but its own definition and absent from
  `node-types.json`, so it could never appear in a tree), the `_named_section`
  helper function (never called), and the first of two identical
  `empty_statement` definitions (the second silently shadowed it, so the rule
  itself was unaffected). Also corrected a misleading comment on
  `variable_declaration`'s Label arm: it said the type "must be" `Label`, but
  the rule accepts any `basic_type` — parse structure, don't validate; the
  "must" is a linter's job. Confirmed via `tools/tree-harness.sh verify`: all
  15,358 BC.History parse trees byte-identical before and after.

### Validation

| Gate | Result |
|---|---|
| `tree-sitter test` | **1,615** tests, 0 failed |
| `parse-al-parallel.sh ./BC.History/` | 15,358 / 15,358 files parsed, 0 errors — and for the first time that is a count of files read, reconciled per chunk, not a subtraction |
| `parse-al-parallel.sh` (second production estate) | **20,643 / 20,643**, 0 errors — an independent corpus added at release time |
| `tools/validate_al_file.py` over both corpora | **0 byte-roundtrip failures, 0 silent tears** across all 36,001 files. This is the row that matters: an error count cannot see a token that was lexed and dropped, and every defect in this release had a clean one |
| `validate-grammar.sh --full` | exit 0 |
| `qc run` (59-file manifest, the gating scope) | no regressions |
| `pytest tools/query_coverage/tests` | 178 passed |
| `tools/gate_selftest.py` | 23 cases + 2 controls, 0 failed |
| `tools/tree-harness.sh verify` | every tree-moving change enumerated by node-instance set difference and stated in its own entry above |

Parser metrics at this release: `STATE_COUNT` 13,764, `SYMBOL_COUNT` 933,
`src/parser.c` 31,528,907 bytes, `grammar.js` 4,959 lines, 154 named keyword node
types (152 grammar rules + 2 external scanner tokens), 9 scanner tokens, 6 query files.
`src/node-types.json` declares 155 named `*_keyword` types — one more than 154,
because `object_type_keyword` is built by `alias()` and has no rule of its own.

**Re-derive every number in this paragraph after the final integration merge.**
It has been wrong before in a way no gate could catch: two branches independently
defined `record_keyword`, `system_keyword` and `action_keyword`, and because a
grammar.js rule table is a JS object literal, the duplicate keys were silently
accepted with the last definition winning. `tree-sitter generate` succeeded and
every test passed. The only thing that surfaced it was counting the rules and
finding 155 definition lines against 152 unique names.

### Parser metrics at 4.0.0

Measured on the released tree, not carried from a branch. Three different test
counts circulated during development and two were arithmetic from a stale table.

| Metric | 3.3.1 | 4.0.0 |
|---|---|---|
| `STATE_COUNT` | 13,764 | **14,442** |
| `SYMBOL_COUNT` | 933 | **954** |
| `parser.c` | 30.1 MiB | **30.9 MiB** (32,445,756 bytes) |
| `grammar.js` | 4,959 lines | **5,303 lines** |
| Named node types | — | **467** |
| Named keywords | 154 | **153** (151 rules + 2 external) |
| Corpus tests | 1,594 | **1,615** |
| qc baseline clusters | — | **710** |

Validated against **36,001 files across two independent production codebases** —
BC.History (15,358) and a second estate (20,643) — at 0 errors and 100% byte
coverage in both. The second corpus was added at release time and found no parser
defect; it did find a 16% false-alarm rate in the per-file validator, whose
byte-coverage check counted a UTF-8 BOM as dropped bytes because `bytes.strip()`
removes ASCII whitespace only. BC.History contains no BOMs, which is why that had
looked clean.

## [3.3.1] — 2026-08-09

Six external-scanner defects, all pre-existing and all found by a review of
`src/scanner.c` rather than by the corpus — BC.History and DO.Support-Agents
contain no instance of any of them, which is why 100% parse success never
flagged them.

### Fixed

- **Lookaheads now step over comments, not just directives.** Comments are
  `extras` exactly like `#pragma`/`#region`, but every hand-rolled lookahead in
  the scanner treated only directives as transparent. Two concrete failures:

  - `PREPROC_SPLIT_BEGIN` declined on a trailing comment, so
    `if not Ok then begin // note` before `#endif` produced 4 ERROR nodes where
    the identical file without the comment parsed as
    `preproc_split_if_begin_asymmetric`.
  - `PREPROC_SPLIT_END` skipped nothing at all — neither comments nor
    `#pragma`. **This one failed silently**: `end; // note` before `#else`
    dropped the token and reparsed the run as `(call_statement (identifier))`
    with **zero** ERROR nodes, so neither `parse-al-parallel.sh` nor
    `validate-grammar.sh` could see it. Both gates are error-count based and
    structurally cannot catch this class.

  New `skip_comment` and `skip_whitespace_and_comments` helpers handle `//` and
  `/* */`, and both split lookaheads now route through
  `peek_directive_ci_skip_extras`.

- **`PREPROC_SPLIT_END`'s `#endif` arm was unreachable** (no observable change
  today — see below). `read_keyword_ci(lexer, "else") || read_keyword_ci(lexer,
  "endif")` consumes the shared `e` on the failed `else` attempt, so the `endif`
  attempt started at `n` and could never match. `scanner.c`, `grammar.js` and
  the docs all describe `end; #endif` as producing the token; it could not.
  Nothing depends on that today — the only consumer,
  `preproc_split_code_block_end`, requires a `#else` after the token, and
  `end; #endif` is served by `_preproc_end_guard` — so parse trees are identical
  before and after. The value is that the branch is no longer silently dead: the
  rewritten helper takes a target *set* and tests all of them against one
  buffered read of the directive word, so a future rule relying on the
  `end; #endif` form will actually work. This is the same shared-prefix hazard
  documented for the `#endif`/`#endregion` pair in 3.3.0, which was sitting live
  twenty lines away.

- **`VAR_ATTRIBUTE_OPEN` declined a quoted name leading a multi-name
  declaration.** `[InDataSet]` followed by `"My Var", Other: Boolean;` gave 4
  ERROR/MISSING nodes; `Other, "My Var": Boolean;` was fine. The quoted branch
  checked only for `:` and had no `,` continuation. Quoted and bare names are
  now handled by one loop, so either may appear in any position.

- **`VAR_ATTRIBUTE_OPEN`'s bracket scan was comment-blind.** A `]` inside a
  comment within an attribute closed the scan early and declined the token.

- **`PROPERTY_NAME` rejected a newline before `=`.** The identifier-to-`=`
  whitespace skip listed `' '`, `'\t'`, `'\r'` and `'\f'` but not `'\n'`, while
  the leading skip did include it. `Caption` with `= 'Test';` on the next line
  produced 2 ERROR nodes; **alc accepts it** (verified). Comments between the
  name and the `=` are skipped too.

### Removed

- `peek_keyword_ci` — defined, never called.
- `paren_depth` in `VAR_ATTRIBUTE_OPEN` — incremented and decremented, never
  read, with a comment claiming it mattered.
- A comment in `CONTINUE_AS_IDENTIFIER` claiming "the scanner will be called
  again for the same position if we return false". It is not: tree-sitter
  discards the advances and runs the internal lexer. Replaced with the actual
  invariant that makes the early return safe.

## [3.3.0] — 2026-08-09

Additive-only — no previously-valid parse tree changes shape (verified via
`tools/tree-harness.sh`: all 15,358 BC.History `.al` files byte-identical to
the pre-change baseline; `parse-al-parallel.sh` re-confirms 15358/15358, 0
errors, 100%; `tree-sitter test` 1482/1482).

### Added

- **`#define` and `#undef` are now recognized**, as the new node types
  `preproc_define` and `preproc_undef`. Both are single-line regex tokens in
  `extras`, alongside `pragma`/`preproc_region`/`preproc_endregion`: they are
  line-level, take a single symbol name, and never touch the external scanner's
  `#if`/`#endif` depth counter. Case-insensitive, and tolerant of horizontal
  whitespace between `#` and the keyword (`# define`), matching the other
  directives.

  Microsoft documents both directives, and Microsoft's own Highlight.js AL
  grammar lists them, but BC.History contains zero occurrences — the base
  application declares its symbols via `preprocessorSymbols` in `app.json`
  rather than in source — so the gap went unnoticed and the fixtures in
  `test/corpus/preproc_define_undef_test.txt` are synthetic.

  The `extras` placement is deliberately more permissive than the compiler,
  which accepts these directives ONLY before the first real token of a file
  (`error AL0625`); comments, `#pragma`, `#region` and whole `#if`/`#endif`
  blocks may still precede or wrap them. Per "parse structure, don't validate",
  that positional rule belongs in a linter. `docs/preproc-define-undef.md`
  records the full compiler-verified accept/reject matrix (alc 18.0.37).

  `queries/highlights.scm` captures both as `@keyword.directive`. They are not
  added to `queries/folds.scm` — single-line directives that open nothing.

### Changed

- **The external scanner's `#endif` lookahead now steps over every transparent
  directive, not just `#pragma`.** `peek_keyword_ci_skip_pragma` is renamed
  `peek_keyword_ci_skip_extras` and skips `#pragma`, `#region`, `#endregion`,
  `#define` and `#undef` (`TRANSPARENT_DIRECTIVES`, kept in sync with the
  `extras` array). It now reads the directive word after `#` once into a buffer
  and classifies it, rather than trying candidate keywords in sequence —
  consuming `#` is irreversible within one scan, and so is consuming the `end`
  prefix shared by `endif` and `endregion`.

  Beyond the new directives this fixes `#region`/`#endregion` between a split
  `begin` and its `#endif`, which previously blocked `PREPROC_SPLIT_BEGIN`. No
  BC.History file relied on the old behaviour (tree harness: byte-identical).

## [3.2.0] — 2026-07-05

Additive-only — no previously-valid parse tree changes shape (verified via
`tools/tree-harness.sh` before/after on the full BC.History corpus [16,898
`.al` files], run TWICE from a clean `tree-sitter` build cache, manifest
sha256 identical both times: byte-identical to the pre-change baseline;
`parse-al-parallel.sh` re-confirms 16898/16898, 0 errors, 100% both runs;
`tree-sitter test` 1469/1469, confirmed byte-stable across 5 repeated
clean-cache runs).

### Fixed

- **`# if` / `# endif` (a single horizontal space between `#` and the
  keyword) is now recognized** — closing the limitation 3.1.0 documented and
  reviewed-and-rejected (see that entry's "Not supported" note below, now
  resolved). The external scanner's `PREPROC_OPEN`/`PREPROC_CLOSE` consume
  `#`, then optional horizontal whitespace (`' '`/`'\t'` only, via
  `lexer->advance(lexer, false)` so it counts as part of the token — never
  skipped as an extra, never a bare `isspace()`/`\s` test that could span a
  newline), then the case-insensitive keyword, as ONE token — so a spaced
  open/close increments/decrements the scanner's depth counter exactly like
  the unspaced form. **Scanner-exclusive ownership**: the grammar's
  `preproc_if`/`preproc_endif` rules now carry ONLY `$.preproc_open`/
  `$.preproc_close` — every grammar-literal fallback (`'#if'`, `'#IF'`,
  `'#If'`, `'#endif'`, `'#ENDIF'`, `'#Endif'`, `'# endif'`, `'# ENDIF'`,
  `'# Endif'`) is REMOVED. This retires a latent bug the old `'# endif'`
  literal fallback carried since its introduction (commit `500c1eb`): matching
  a spaced close via the grammar literal bypassed the scanner entirely, so the
  depth counter never decremented for it — a `# endif` anywhere in a real file
  would have silently corrupted `begin`/`end` keyword naming for the rest of
  the file. No corpus instance of this ever fired (BC.History has zero spaced
  `#endif` occurrences), so nothing was silently wrong in production, but the
  bug was real and is now closed at the root by making the scanner the sole,
  depth-correct route.
- **`# elif` (a single horizontal space)** is now recognized too — added as a
  plain grammar-literal variant (`'# elif'`, `'# ELIF'`, `'# Elif'`), mirroring
  the pre-existing, long-safe `preproc_else` spaced-literal pattern. `elif`
  carries no external-scanner token and touches no depth state (unlike
  `if`/`endif`), so this is a literal-vs-literal addition, not a
  scanner/literal split — there is no scanner token for elif to fork against.

### Why this is safe (the reverted 3.1.0 attempt was not)

The 3.1.0 attempt added `# if`/`# elif` as NEW grammar-literal alternatives
running ALONGSIDE the existing (already scanner-owned, for `if`) or
literal-only (for `elif`) routes — a genuine scanner/literal split for `if`,
which is a categorical GLR trap (two token-production routes for overlapping
text let the parser's conflict resolution fork non-deterministically across
process states). This time, `if`/`endif` are made **scanner-exclusive** (the
literal alternatives are REMOVED, not added-to) — there is only ONE route to
either token, spaced or not, so there is nothing for GLR to fork on. `elif`
(and `else`) never had a scanner token to fork against in the first place, so
adding their spaced literal is the same safe shape as the pre-existing,
long-working `preproc_else` variants.

Validation:
- `tree-sitter test`: 1469/1469 (1459 pre-existing + 10 new/updated: 9 in
  `test/corpus/preproc_if_elif_whitespace_tolerance_test.txt` [renamed from
  `..._not_recognized_test.txt` — the honest-rejection fixtures flip to
  positives, including the depth-correctness nesting proof, a
  case-insensitivity check, an unspaced regression control, a `# ifx`
  non-directive negative, and the cross-line negatives which STAY errors] + 1
  new GLR-stability repro appended to
  `preproc_split_if_then_begin_else_shared.txt` [the exact reviewer repro
  construct from 3.1.0, now with a spaced open] + 1 pre-existing test in
  `preproc_compound_conditions.txt` ("Preprocessor with spaced endif")
  corrected from the old buggy depth-bypassing shape to the new depth-correct
  one). Confirmed byte-stable across 5 repeated clean-cache
  `tree-sitter test` runs (identical 1469/1469 every time) and 5 repeated
  clean-cache parses of the GLR-stability repro and the nesting-depth-proof
  repro (md5-identical tree output every time — the non-determinism class
  from 3.1.0 does not reproduce).
- `tools/tree-harness.sh`: BC.History (16,898 `.al` files) manifest sha256 is
  IDENTICAL before/after this change
  (`d96393c178907dcc405b0e5b410fe4d86b82a86122af726e585c094fda72d60b`),
  confirmed on 2 separate clean-cache runs — proves zero shape change to any
  previously-valid tree and zero spaced-directive corpus hits (expected: BC
  source doesn't use this spacing style).
- `parse-al-parallel.sh`: 16898/16898, 0 errors, 100.0% success, both before
  and after (2 clean-cache runs post-change).
- Serialization untouched: the scanner's `ScannerState` (a 1-byte `depth`
  counter) and its `serialize`/`deserialize` lifecycle functions are
  byte-for-byte unchanged — only the token-matching body of
  `tree_sitter_al_external_scanner_scan` gained the whitespace-consuming loop.

Version 3.1.0 -> 3.2.0 (additive-only, minor bump per the v2.5.2->v2.6.0 /
v3.0.1->v3.1.0 precedent).

## [3.1.0] — 2026-07-04

Additive-only — no previously-valid parse tree changes shape (verified via
`tools/tree-harness.sh` before/after on the CDO source corpus + zero
divergence in the consuming engine's `cargo test --workspace` and the full
CDO resolution harness; `tree-sitter test` 1463/1463, confirmed byte-stable
across 5 repeated clean-cache runs — see the review note at the end of this
entry).

### Fixed

- **`OptionMembers = TableData,...` first-position collision.** Bare, unquoted
  `TableData` as the FIRST `OptionMembers` member case-insensitively collided
  with the `tabledata` keyword that starts `tabledata_permission` — GLR chose
  the keyword read, so the option list restarted from the second member and
  the first was dropped as an ERROR (a real production hit: MS `System`'s
  `Object.Table.al`, `NAVAppObjectPrerequisites.Table.al`,
  `DatabaseLocks.Table.al` all define an `Option` field whose first member is
  `TableData`). Fixed via a hidden `_tabledata_keyword` rule shared between
  `tabledata_permission` (unchanged shape — the token was already anonymous)
  and a new `alias($._tabledata_keyword, $.identifier)` arm in `option_member`
  (mirrors the existing `table_keyword`-via-`keyword_as_identifier` route for
  the same class of keyword-as-option-member). No new visible node kind; after
  the spaced-if revert `node-types.json` is byte-identical to the previous
  release (the `# pragma`/`# region` fixes are regex-value changes with no
  node-types entry).
- **`# pragma` (a space between `#` and `pragma`) not recognized at all.**
  `pragma` was `#pragma[^\n\r]*` with zero whitespace tolerance (a real
  production hit: Continia System Application's `Http.Codeunit.al`). Now
  `#[ \t]*pragma[^\n\r]*` — HORIZONTAL whitespace only (never `\s*`, which
  would let the extras token span a newline and silently swallow the next
  line's real source — see the region audit below, which found exactly that
  latent bug already present elsewhere in the grammar). Negative tests
  confirm `#\npragma` still does not match.
- **`preproc_region`/`preproc_endregion` cross-line hazard (audit).** Both used
  `#\s*region[^\n\r]*` / `#\s*endregion[^\n\r]*` — the regex crate's `\s`
  matches `\n`/`\r`, so `#` at the end of one line followed by `region`/
  `endregion` on the NEXT line was silently accepted as a single directive
  spanning both lines, swallowing whatever the `#` actually belonged to.
  Confirmed pre-fix via a scratch fixture. Tightened to `[ \t]*`
  (horizontal-only) alongside the pragma fix, closing the same bug class in
  the one other place it existed. The already-accepted single-horizontal-space
  form (`# region`, `# endregion`) is unaffected.

### Not supported (reviewed and explicitly rejected)

- **`# if` / `# elif`** (single horizontal space) — a preventive literal-variant
  fix (mirroring the pre-existing `# else`/`# endif` variants) was drafted and
  then DROPPED after empirical review found it introduced (a) genuine GLR
  non-determinism: the pre-existing `preproc_split_if_then_begin_else_shared`
  construct, fed a spaced `#if`-equivalent open, produced two mutually-
  exclusive stable parses across process states for byte-identical input (a
  small localized `ERROR` vs. a giant procedure-swallowing `ERROR`) — even
  `tree-sitter test`'s own pass count flapped (1453 ↔ 1463) with zero source
  change; and (b) a silent no-`ERROR` shape defect under `#if`-nesting: the
  literal-variant token doesn't participate in the external scanner's depth
  counter (the same trade-off `# else`/`# endif` already accept, which is
  fine for THEM since they carry no nesting-sensitive payload), so a spaced
  `# if` nested inside a real `#if` undercounted depth and the enclosing
  `code_block` silently lost its `begin_keyword`/`end_keyword` naming. The
  feature had zero corpus instances (purely preventive), so removing it costs
  nothing real. **Current, intentional behavior:** a spaced `# if`/`# elif` is
  NOT recognized as a preprocessor directive at all — the file `Recover`s
  (parses with an honest `ERROR` node) rather than silently producing a wrong
  or non-deterministic tree. The consuming engine's `ParseStatus::Recovered`
  diagnostic is the designed detection path: if a real corpus instance ever
  surfaces, it will be flagged for triage instead of passing silently. See
  `test/corpus/preproc_if_elif_whitespace_not_recognized_test.txt` for the
  documented-non-support fixtures (including the honest recovery shape). A
  future fix, if warranted by a real corpus hit, belongs in the external
  scanner (so it participates in the depth counter) — NOT another literal
  variant.

  **RESOLVED in 3.2.0** (2026-07-05): the external-scanner route this note
  called for has landed — `PREPROC_OPEN`/`PREPROC_CLOSE` now consume optional
  horizontal whitespace as part of the token, participating in the depth
  counter exactly as this note anticipated. Scanner-exclusive ownership (the
  grammar-literal fallback for `if`/`endif` is REMOVED, not extended)
  eliminates the scanner/literal split that caused the GLR non-determinism
  described above. See the [3.2.0] entry. The renamed fixture file is
  `test/corpus/preproc_if_elif_whitespace_tolerance_test.txt`.

## [3.0.1] — 2026-06-17

### Added

- Rust binding now exports `TEXTOBJECTS_QUERY` (alongside `HIGHLIGHTS_QUERY`,
  `LOCALS_QUERY`, `TAGS_QUERY`, `FOLDS_QUERY`, `INDENTS_QUERY`) so Rust consumers can
  load `queries/textobjects.scm` directly. The query file shipped in 3.0.0 but was not
  exposed as a crate constant.

No grammar or parse-tree changes — parser is byte-identical to 3.0.0.

## [3.0.0] — 2026-06-17

**Breaking parse-tree restructure.** Every scoped construct now exposes its content
as a single node via a `body` field, instead of as a flat list of direct children.
This enables editor textobjects (Helix / nvim-treesitter `@class.inside` etc.) and
cleaner code-navigation queries (GitHub issue #19), but it changes the tree shape, so
any consumer that walks the tree or writes structural queries must update.

Pure highlighting that matches node *types* (not child relationships) is unaffected.

### Migrating

#### 1. Bodies moved under a `body` field (the big one)

Content that used to be direct children of objects, sections, declarations, code
blocks, loops, `case`, and `var` is now nested under a `body` field.

Before:
```scheme
(page_declaration (layout_section) (actions_section))
(code_block (begin_keyword) (assignment_statement) (end_keyword))
(case_statement (case_branch) (case_branch))
(var_section (variable_declaration) (variable_declaration))
```
After:
```scheme
(page_declaration body: (declaration_body (layout_section) (actions_section)))
(code_block (begin_keyword) body: (statement_block (assignment_statement)) (end_keyword))
(case_statement body: (case_body (case_branch) (case_branch)))
(var_section body: (var_body (variable_declaration) (variable_declaration)))
```

- **Tree-walkers:** descend through `body` (one level) before reading members.
- **Queries:** replace child-anchored patterns like `(code_block (assignment_statement) @s)`
  with field-based ones: `(code_block body: (statement_block (assignment_statement) @s))`,
  or use the universal `(_ body: (_) @inside)`.

#### 2. New named node types (handle in exhaustive switches / regenerate bindings)

`declaration_body`, `statement_block`, `case_body`, `var_body`, `fields_body`,
`keys_body`, `fieldgroups_body`, `labels_body`, `layout_body`, `layout_container_body`,
`action_body`, `action_group_body`, `views_body`, `views_mod_body`, `dataset_body`,
`dataset_mod_body`, `report_body`, `rendering_body`, `analysisviews_body`,
`elements_body`, `query_body`, `schema_body`, `xmlport_body`, `assembly_body`,
`dotnet_body`, `controladdin_body`, `interface_body`.

Rust / TypeScript typed bindings: regenerate against the new `src/node-types.json` and
add the new kinds (or a default arm) to any exhaustive `match`/`switch`.

#### 3. New fields

- `parameters` on `procedure`, `trigger`, and `event_declaration` (previously an
  unnamed `parameter_list` child). Positional access still finds the same node;
  `parameters: (parameter_list)` now also works.
- `body` on every scoped construct, the loop statements, and `code_block`.

#### 4. `case` closing `end` is now a named node

The closing `end` of a `case … of … end` is now `(end_keyword)` at preprocessor
depth 0 (it was an anonymous `"end"` token), matching `code_block`. Update queries /
walkers that keyed on the anonymous string.

#### 5. Empty bodies emit no node

`{ }`, `begin end`, and an empty `var` produce **no** `body` node (tree-sitter forbids
a rule that matches the empty string). Never assume `body` is present — guard for its
absence. `(_ body: (_))` simply does not match empty constructs, which is correct.

#### 6. `repeat` body always wraps; other loops do not

`repeat_statement` body is always `(statement_block)`. `for` / `foreach` / `while` /
`with` bodies remain `choice(<single statement>, code_block)` — a single-statement body
has no wrapper. Do not assume symmetry across loop kinds.

### Added

- `queries/textobjects.scm` — Helix / nvim-treesitter textobject queries
  (`@class.inside/around`, `@function.inside/around`, `@parameter`, generic
  `@block.inside/around`). Query files: 5 → 6.
- `body` field across all scoped constructs; `parameters` field on procedure/trigger/event.
- Content-only `statement_block` node inside `code_block`, reused by `repeat_statement`
  and the preprocessor-split routine bodies.
- `case_body`, `var_body`, and the per-construct `*_body` nodes listed above.

### Changed

- Renamed the shared `_body_element` wrapper node `object_body` → `declaration_body`
  (it is reused well beyond objects — fields, keys, enum values, etc.).
- `case` closing `end` exposed as `end_keyword` (see migration §4).

### Unchanged / not affected

- In-repo queries `highlights.scm`, `locals.scm`, `tags.scm`, `indents.scm`,
  `folds.scm` (they match node types, not the now-nested children).
- Production parse coverage: **15,358 / 15,358 BC.History files, 0 errors (100%)**.
- 1,451 corpus tests passing; external scanner ABI unchanged.

### Decisions / known limitations

- **Attributes remain siblings**, not children/fields of their target declaration
  (preprocessor directives can sit between an attribute and its declaration; the
  first-class-statement model is deliberate — see `.claude/rules/attributes.md`).
  Associating attributes with targets is a post-parse / LSP concern.
- Empty bodies and single-statement loop bodies have no wrapper node — by design
  (see migration §5 and §6).
- See `docs/superpowers/specs/2026-06-17-body-field-textobjects-design.md` for the
  full design and rationale.
