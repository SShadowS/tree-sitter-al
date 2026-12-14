# External Scanner Rules

The external scanner (`src/scanner.c`) handles what the grammar alone cannot express. Each
rule here carries its one-line why; the defects and measurements behind them are in
`docs/scanner-design-notes.md`, and the comment at each site in `src/scanner.c` is the other home.

## Scanner State

`ScannerState.depth` counts `#if`/`#endif` nesting: a **`uint32_t`, serialized as 4 bytes**.
It was a `uint8_t` and wrapped at 256 open blocks (silently, the split tokens just stopped);
a `_Static_assert` on `sizeof(depth) >= 4` fails the build if anyone narrows it again.

## Scanner Tokens

| Token | Purpose | Depth Effect |
|-------|---------|-------------|
| `PROPERTY_NAME` | `identifier` followed by `=` (not `:=`) — property/variable disambiguation | none |
| `CONTINUE_AS_IDENTIFIER` | `continue` followed by `:=` `(` `.` `[` `::` `+=` `-=` `*=` `/=` — used as a name, not the statement | none |
| `VAR_ATTRIBUTE_OPEN` | the `[` of a variable attribute (one character, `mark_end` right after it): the lookahead scans past the attribute, then requires every path through what follows (more attributes, `#if` groups) to reach a variable name list ending at its `:` (`var_name_list_follows`); otherwise declines and the `[` is a procedure `attribute_item` | none |
| `PREPROC_OPEN` | `#if` | depth++ |
| `ENDIF_MARK` | hidden `_endif_mark`, **zero-width**, valid only in the one state right after the grammar's `#endif` regex (`preproc_endif: seq(preproc_close, _endif_mark)`), so it returns at once. It carries the decrement because scanner state is saved only with a returned token. `#endif` itself was the external `PREPROC_CLOSE` until state review C1 (see "External tokens must not follow a construct") | depth-- |
| `BEGIN_KEYWORD` | `begin` at any depth — named node for queries | none |
| `PREPROC_SPLIT_BEGIN` | `begin` at depth > 0, immediately before `#endif` — split detection | none |
| `PREPROC_SPLIT_END` | `end` at depth > 0, followed by an optional `;` then `#elif`/`#else`/`#endif` — split detection (the `;` optional since item 69: `#if X end #else end #endif ;`). First refusal before the grammar's `end_keyword` (the scanner is asked before the lexer); not a split end, it declines and the lexer reads `end`. There is no `END_KEYWORD` since state review C3 (`end_keyword` is a grammar token, `.claude/rules/contextual-keywords.md`) | none |
| `CALC_FORMULA_PROPERTY_NAME` | `CalcFormula` followed by `=` — keyed by name; falls back to `PROPERTY_NAME` where the grammar does not offer it | none |
| `ML_PROPERTY_NAME` | one of the compiler's 13 ML names (`ML_PROPERTY_NAMES` in `scanner.c`, never a suffix match) followed by `=` (B4); same fallback | none |
| `NAMESPACES_PROPERTY_NAME` | `Namespaces` followed by `=` (B4); same fallback | none |
| `TABLE_RELATION_PROPERTY_NAME` | `TableRelation` followed by `=` (whole word; `ValidateTableRelation` stays `WORD_OTHER`) (B5); same fallback | none |
| `LINK_PROPERTY_NAME` | one of the six link-family names (`LINK_PROPERTY_NAMES` in `scanner.c`: `ColumnFilter`, `DataItemLink`, `DataItemTableFilter`, `LinkFields`, `RunPageLink`, `SubPageLink`; never a suffix match) followed by `=` (B5b); same fallback | none |
| `OPTION_MEMBERS_PROPERTY_NAME` | `OptionMembers` followed by `=` (B13, deferred item 37); same fallback | none |
| `IMPLEMENTATION_PROPERTY_NAME` | one of the compiler's three Implementation names, `Implementation`, `DefaultImplementation`, `UnknownValueImplementation` (whole word; `FooImplementation` stays `WORD_OTHER`), followed by `=` (IMPL-01, deferred item 117.1): the value is an `implementation_value_list` only, so a single qualified pair `NsA."I" = "Impl"` is no longer a comparison; same fallback | none |
| `DIRECTIVE_EOL` | the ONE `\n` ending an `#if`/`#elif` line, after skipping every extra-space character except `\n` (`is_extra_space`), hidden `_directive_eol`. Valid alone, so it returns without trying other tokens. A lexical newline took the LAST of a run of blank lines; skipping only space and tab left `\f\n` a hidden MISSING. A lone `\r` ends the line too (issue #45): the token is then empty, just past it (a CRLF's token is still its `\n`) | none |
| `DIRECTIVE_CR_COMMENT` | hidden `_directive_cr_comment`, aliased to `comment`: a trailing `//` comment on an `#if`/`#elif` line that ends at a lone `\r`, `\r` included (issue #45). The comment token takes its `\r`, leaving no line end for `DIRECTIVE_EOL`, so this comment is the line's terminator (`_directive_line_end`); same tree as the LF twin. Valid exactly where `DIRECTIVE_EOL` is; declines for a comment ending at `\n`, `\r\n` or EOF, which the lexer takes as the extra | none |
| `NEGATIVE_INTEGER` / `NEGATIVE_DECIMAL` | `-1` / `-1.5` as one signed literal, emitted only when `;` `,` `#` or EOF follows; otherwise declines and `-` is unary minus (as lexical tokens `Visible = -1 < X;` ERRORed). Only a `-` commits the block | none |
| `PREPROC_OPEN_BEFORE_ELSE` | hidden `_preproc_open_before_else`, aliased to `preproc_open`: an `#if` whose group holds only directives, comments and extras and is followed (after any more such groups) by the word `else` (`empty_group_then_else`, issue #39). Every `preproc_if` accepts it, so it stands in exactly the lookahead sets `#if` does (a token valid only after an if's then-branch split every state below it: +9,206 states); only the if's else decoration requires it | depth++ |
| `MALFORMED_DIRECTIVE` | hidden `_malformed_directive`, in **no** grammar rule, emitted unasked for a `#` line alc rejects (AL0621 not a directive, AL0631 trailing text or block comment, AL0629 incomplete condition): the line becomes an ERROR (B2/B3). A directive after code on the same line (AL0620) is NOT caught (deferred item 26). Also emitted (issue #40/#41) for the word `end` where `BEGIN_KEYWORD` is valid and neither `CONTINUE_AS_IDENTIFIER` nor `PREPROC_SPLIT_END` is: a var section's next declaration or a procedure's return-value name, where alc reserves `end` (AL0519). At a statement start the grammar's reserved set `statement_names` does that job since state review C3, killing the GLR version that would read `end;` as a call (it used to survive to the end of an arm, one per block of an if / else-if chain, until tree-sitter's `MAX_VERSION_COUNT`/`MAX_LINK_COUNT` dropped the right one). The clause rests on the generated table: `end_keyword` is valid in no state whose external row offers `begin_keyword` without `continue_as_identifier` (`tools/config_oracle/tests/test_end_name_positions.py` asserts it and pins every name position against main). `End` as a value has no `BEGIN_KEYWORD` and is untouched (`test/corpus/end_as_value_test.txt`) | none |
| `SCANNER_HOOK` | hidden `_scanner_hook`, in `extras`, **never emitted**. Exists only so every parse state has a valid external token and calls the scanner, so the `#` gatekeeper sees every directive line. **Never return it** | none |

**Scan function order:** error recovery guard → ENDIF_MARK → DIRECTIVE_EOL → NEGATIVE_INTEGER/DECIMAL → the
`#` dispatch (PREPROC_OPEN_BEFORE_ELSE / PREPROC_OPEN / MALFORMED_DIRECTIVE) → VAR_ATTRIBUTE_OPEN →
identifier dispatch (`BEGIN_KEYWORD` | `PREPROC_SPLIT_BEGIN` | the `end` clause of
`MALFORMED_DIRECTIVE` | `PREPROC_SPLIT_END` | the seven keyed property names / `PROPERTY_NAME` |
`CONTINUE_AS_IDENTIFIER`).
`VAR_ATTRIBUTE_OPEN` runs **before** the identifier tokens: after them, a leading `b` was
absorbed into a following `[`.

## Single-Read Identifier Dispatch

**Every identifier-initial token is decided in ONE scan over ONE read of the word.** Ten
tokens compete for the same text (`end` is classified for `PREPROC_SPLIT_END` and the
`MALFORMED_DIRECTIVE` clause only, since C3) and cannot be sequential blocks that each do their own read,
for two reasons that each produced live bugs:

- A scan that returns false **discards every advance and is not re-entered at the same
  position**, so a block that reads, fails and declines destroys every later block's chance.
- A walking matcher stops at the first mismatch **with the matched prefix already consumed**,
  so the next branch starts mid-identifier (`b1 = 5;` lost its property; `#iendif` parsed as `#endif`).

```c
enum IdentifierWord word = read_identifier_word(lexer);  // ONE read, into a buffer
lexer->mark_end(lexer);                                  // pin the token to the word
// then classify: the split tokens get first refusal at depth > 0,
// BEGIN_KEYWORD is the fallback at EVERY depth; a non-split `end` declines to the lexer.
```

`mark_end` before any lookahead is what makes the fallback safe: a failed lookahead is not a
failed scan, `begin` is still a `begin`. **Nothing in this scanner matches a keyword against
the live lexer; do not reintroduce anything that does.** Every word goes through
`read_word_ci` into a buffer and is compared whole (`word_in`); the buffer is sized to the
longest word tested, and a longer word is `WORD_OTHER`.

The keyed property names are emitted in the order CalcFormula → ML → Namespaces →
TableRelation → Link → OptionMembers → Implementation → generic `PROPERTY_NAME` → decline, each
only if `valid_symbols` offers it. **Every keyed token must be added to all three guards that list them** (the error-recovery
all-valid guard, the identifier-dispatch entry guard, the property-block entry guard); missing
one leaves the token unreachable in some states, and each of B4, B5, B5b, B13 and IMPL-01 needed all three.

**Do not assert that two symbols are never co-valid without reading
`ts_external_scanner_states` in `src/parser.c`**: that table is the exhaustive universe of
`valid_symbols` combinations, and reasoning about it instead has been wrong every time.

## The `#` dispatch is the gatekeeper

`#elif`, `#else`, `#endif` and the five directive extras are grammar regexes (making them external
tokens was measured at +60% states and +70% parser.c; `#endif` joined them in C1). A regex cannot refuse a prefix or a
trailing token, so the dispatch reads every `#` word once, calls `mark_end`, checks the rest of
the line, and either claims a malformed line as `MALFORMED_DIRECTIVE` or declines a well-formed
line to its regex. **Two `#` conventions, do not mix them:** `peek_directive_ci_skip_extras`
takes BARE directive words and consumes the `#` itself; the `PREPROC_OPEN`
dispatch advances past `#` manually before reading its word.

`SCANNER_HOOK` makes the gatekeeper run in every state (before it, a quarter of the states
never called the scanner and `#elsebegin` parsed clean). It costs ~5% on incremental parses
(every leaf reuse now needs an exact lex-mode match). **It cannot change a tree, and must stay
that way:** never return it, and keep every other emitted token guarded by `valid_symbols`
(only `MALFORMED_DIRECTIVE` is emitted unasked, and only for lines alc rejects and for an `end`
read as a name in a var section's next declaration or a return-value name, which alc rejects too).

Error recovery after a malformed line is wide on purpose: the ERROR is visible and on the
right line, and narrowing it would add scanner state for input alc already rejects.

## External tokens must not follow a construct

**An external token may open a construct or sit inside one; it must not be able to FOLLOW a
construct unless it follows that construct in every host.** Why: the generator never merges two
parse states that differ by an external lookahead token, and the refusal propagates back through
every predecessor, so a follower external clones everything it can follow once per host context.
`#endif` as the external `PREPROC_CLOSE` made 77% of all states such copies; as a regex plus the
zero-width `ENDIF_MARK` (valid in one state only) it cost 10,876 states less (C1); `end` as a
grammar token instead of the external `END_KEYWORD` cost 2,178 less (C3), and the enum was
renumbered (`PREPROC_SPLIT_BEGIN = 5` … `OPTION_MEMBERS_PROPERTY_NAME = 19`, same order as
`externals`; later tokens are appended: `DIRECTIVE_CR_COMMENT = 20`, `IMPLEMENTATION_PROPERTY_NAME = 21`). A state carrying
depth (or any scanner state) moves to a mark like that, never back onto the follower. Mechanism and
instruments: `docs/state-reduction-method.md`, "External tokens in a follow set bar state merging".

## Transparent Extras

Every lookahead must step over everything `grammar.js` declares as `extras`, comments
included: a lookahead that stops on an extra does not always produce an ERROR (a
`PREPROC_SPLIT_END` that failed on a trailing comment reparsed as a clean `call_statement`).
Helpers: `skip_comment` (returns false for a bare `/`), `skip_whitespace_and_comments`,
`peek_directive_ci_skip_extras(lexer, targets)` with `TRANSPARENT_DIRECTIVES` = `pragma`,
`region`, `endregion`, `define`, `undef`, and `var_name_list_follows`, which parses directive
lines itself. **Keep `TRANSPARENT_DIRECTIVES` in sync with the `extras` array.**

## Line ends

A line ends at `\n`, at `\r\n` (one line end) or at a lone `\r`: alc ends a directive line and a
`//` comment at a lone CR (issue #45; a CR-only file was one ERROR, or one comment). **Every
line-end test goes through `at_line_end`**, never `!= '\n'`. **It is a pure peek (`\n` or `\r`)
and must stay one**: a loop stops BEFORE the line end, so whatever runs next (`consume_line`,
`skip_to_eol`, a whitespace skip) still sees it. A version that consumed the `\r` (28569aca) left
the lookahead on the next line after a lone `\r`, and the `#if` dispatch's continuations read that
line as the rest of this one: `empty_group_then_else` skipped a group's `#endif` unread (issue #39
shapes lost their `else`) and a malformed line's token ran over the next line. Stopping at a
CRLF's `\r` instead of its `\n` changes no token, because the lookaheads only read and
`consume_line` marks non-space characters only; the one mark that took a CRLF's `\r`
(`opener_line_is_malformed`, a dangling or unbalanced condition) restores it explicitly and then
reports the line as read. Gate: the CR-vs-LF-twin shape tests in
`tools/config_oracle/tests/test_cr_line_ends.py`. DIRECTIVE_EOL has its
own form because it must keep the CRLF token (and `DIRECTIVE_CR_COMMENT` for a comment ending at a
lone `\r`). The grammar side: `comment` is `//[^\r\n]*\r?` (a
CRLF comment keeps its `\r`; `[^\r\n]*` alone would move every CRLF comment's end), text literals
and quoted identifiers exclude `\r`, the directive extras already stopped at `[^\n\r]`.

## `var_name_list_follows` (B7b-1)

`VAR_ATTRIBUTE_OPEN`'s recognizer: after the attribute it reads further attributes, names, commas
and `#if`/`#elif`/`#else`/`#endif` lines and accepts at a `:` at local depth 0 with a name seen
and no comma just before. **Every path the attribute can precede must reach a variable's `:`**
(item 45): a `:` inside a group settles that arm (the rest is skipped, `skip_to_arm_end`), and the
group counts only if every arm settles and it has `#else`; otherwise the scan goes on after its
`#endif`. It declines at `(`, `;`, `{`, `}`, EOF, the word `procedure`, a name after a name, a
malformed directive, so a procedure attribute before a conditional header stays a procedure
attribute, and so does an attribute whose target is a variable in one configuration and a procedure
in another (item 76). It reads `ScannerState.depth` (never writes it) only to know how many groups
opened before the `[` it may close; its own nesting is a local, every advance non-marking. The full
shape is in `docs/scanner-design-notes.md`.

## PROPERTY_NAME Token

When the parser state allows both properties and variables, the scanner reads the identifier,
skips whitespace, and emits `PROPERTY_NAME` iff the next char is `=` and not part of `:=` or
`==`; otherwise it declines and the grammar reads an `identifier`. **`PROPERTY_NAME` must never
be in `valid_symbols` inside `var_section` or statement contexts**; the grammar ensures this
because properties appear only in object/section bodies.

## Adding Scanner Features

1. Add the token to the `TokenType` enum in `src/scanner.c` and to `externals` in `grammar.js` (same order).
2. Implement the lookahead inside the existing dispatch (one read, `mark_end`, then classify); never a new sequential block.
3. Add the token to every guard that lists its siblings. Every binding's source list must name `src/scanner.c` (`Package.swift`, `bindings/go/binding.go`, `setup.py`, `binding.gyp`, `bindings/c/build.sh`, `bindings/rust/build.rs`, the `Makefile` wildcard): Swift and Go once shipped the template placeholder and could not link the five `tree_sitter_al_external_scanner_*` symbols, and `go build` on a library package compiles without linking, so it passed.
4. Create grammar rules using the token; test with edge cases, including a `has_error` check if the token is hidden.

## Debugging

`#define SCANNER_DEBUG 1` in `src/scanner.c`, then trace `valid_symbols` at the lookahead:
```c
if (SCANNER_DEBUG) {
    fprintf(stderr, "SCANNER: valid_symbols PROPERTY_NAME=%d CONTINUE=%d at '%c'\n",
            valid_symbols[PROPERTY_NAME], valid_symbols[CONTINUE_AS_IDENTIFIER],
            (char)lexer->lookahead);
}
```
