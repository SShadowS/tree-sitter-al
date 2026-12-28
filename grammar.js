/**
 * @file AL for Business Central (V2)
 * @author Torben Leth <sshadows@sshadows.dk>
 * @license MIT
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// Case-insensitive keyword via regex
function kw(word, precedence = null) {
  const regex = new RustRegex(`(?i)${word}`);
  return precedence !== null ? token(prec(precedence, regex)) : token(regex);
}

// Explicit case-spelling whitelist for compound (CamelCase) keywords.
//
// Unlike kw()'s case-insensitive regex, this matches ONLY the listed spellings,
// so every other case permutation stays available as an identifier — AL code
// really does use `eNuM` as a variable name, and `(?i)enum` would swallow it.
// The whitelist is load-bearing; do not "simplify" these rules to kw().
//
// Each spelling is aliased to the canonical lowercase form so that the node
// shape and the child's type match every other keyword rule, regardless of how
// the source spelled it.
function kwCases(canonical, ...spellings) {
  return choice(...spellings.map(s => s === canonical ? s : alias(s, canonical)));
}

// Dotted-name helper for fields over a namespaced reference.
//
// `field('x', $._namespaced_or_simple_ref)` puts the WHOLE dotted seq in one
// field, so the separating '.' inherits the field too and a consumer calling
// children_by_field_name('x') on `Record System.Reflection.Field` gets back
// [System, '.', Reflection, '.', Field]. Fielding each name part individually
// keeps the separators out of the field — the same fix applied to
// array_type.sizes and link_value.value.
//
// The field name differs per call site (reference / table / table_name), so
// this cannot live inside the shared `_namespaced_or_simple_ref` rule; each
// distinct field name gets its own hidden variant built from this helper.
function namespacedRefFielded($, name) {
  return choice(
    field(name, $.integer),
    prec.right(seq(
      field(name, $._plain_name),
      repeat(seq('.', field(name, $._identifier_or_quoted)))
    )),
  );
}

// A statement in body/branch position, holding exactly one node.
//
// `_statement` is hidden and expands to `<statement> optional(';')`, so
// `field(name, $._statement)` labels the ';' too: a consumer calling
// children_by_field_name('body') on `while c do x := 1;` received
// [assignment_statement, ';'] -- two nodes for one body, and `multiple: true`.
//
// Since the terminator restructure this helper no longer carries an
// `optional(';')` of its own. Terminators are EXTERNAL to every branch rule and
// to `code_block`: the ';' belongs to the enclosing statement wrapper
// (`_statement`) or, for a case branch, to `case_branch` itself. That is what
// makes `if C then A; else B;` structurally impossible to read as one
// if_statement -- see the note on if_statement.
//
// The ';' is owned by the host ROUTE, never by the statement (B7b-3): the
// `_statement` wrapper, `case_branch`, or the guard sequence of
// `_preproc_guard_block`. A parenless call (`call_statement`) is a bare name in
// statement position and is reached through `_statement_inner` like any other
// statement. `empty_statement` IS a ';' and is listed separately: it is
// reachable in branch position (`while C do ;`) but not from
// `_statement_inner`, so the then-branch of an if can bar it.
// `( target ; element {, element} )` -- the argument list of every move*
// modification. A LIST of elements is legal (alc, runtime 15.0) and first
// appears in BC 29: `moveafter("Address 2"; City, CountyGroup)`. A helper, not
// a hidden rule, so the fields stay on the four visible move rules.
// `key(Name; fields)` without its body: the header half of a split key.
function keyHeader($) {
  return seq(
    $.key_keyword,
    '(',
    field('name', $._identifier_or_quoted),
    ';',
    field('fields', $.field_list),
    ')',
  );
}

// `modify(Target)` without its body: the header half of a split modify.
function modifyHeader($) {
  return seq($.modify_keyword, '(', field('target', $._identifier_or_quoted), ')');
}

// B7b-1: the element list after the fixed `;` accepts #if groups at any separator
// (strictListBody, family move_elements). An element inside an arm is `element:` on
// preproc_conditional_move_elements, so `element` is not required on the four move rules.
// B7b-3 spec 5.1: a group may also replace the target, supply the fixed `;`, or span
// header and elements (family move_args, separator `;` or `,`). Three routes, disjoint at
// their first tokens: 1 `name ;` (flat / B7b-1, unchanged), 2 `name #if`, 3 `#if`. The
// mixed separator and any missing content are reachable only after a group, so the flat
// grammar stays strict; which separator stands where is per-configuration validation
// (config oracle). Fields (spec 5.2): route 2's first raw name keeps `target`; every other
// name on routes 2-3 is unfielded (its role depends on the configuration, spec 5.3), so
// `target` is not required on the host.
function moveArgs($) {
  const sep = choice(';', ',');
  return seq('(', choice(
    // 1. Flat / B7b-1 route, unchanged: the element region stays required.
    seq(field('target', $._identifier_or_quoted), ';', ...strictListBody($, 'move_elements', ',')),
    // 2. A raw target, then a group (the witness), then any further run.
    seq(field('target', $._identifier_or_quoted), $._move_args_t, repeat(seq(sep, $._move_args_e))),
    // 3. A group first (spanning or replacing the target), then any further run.
    seq($._move_args_t, repeat(seq(sep, $._move_args_e))),
  ), ')');
}

// One hidden seam unit per strict delimited list (B7b-1 spec
// docs/superpowers/specs/2026-10-07-b7b-1-strict-conditional-lists-design.md §3):
// a `#if` group may stand anywhere in the list -- before or after a separator,
// holding only a separator, holding both, replacing the first item, nested,
// adjacent to another group. `atom` is a function ($) => rule for ONE raw item,
// fielded as the host fields its items (fields propagate through the hidden
// helpers to the host, or to preproc_conditional_<family> inside an arm).
// Spread into `rules`: `...strictConditionalList('<family>', $ => <atom>, '<sep>')`,
// and write the list itself in the host with strictListBody($, '<family>', '<sep>')
// in place of the old `item, repeat(seq(sep, item))`; the host keeps its delimiters.
//   (body) item-or-group runs joined by separators -- the spec's _F_list
//   _e     a raw item with an optional trailing group, or a group alone
//   _t     a group followed by an optional further _e (A G B, G G, G B)
//   _b     an arm body: a leading separator and an optional run, or a run
//   _r     a run inside an arm, with an optional trailing separator
// No helper matches empty, so there is no empty-derivation ambiguity; a
// trailing separator inside an arm is shifted first and the next token (an item
// or a directive) decides, with no competing partial-prefix run.
//
// Why the list body is inlined into the host instead of being a hidden _F_list
// rule (Task 4 spike refinement): the B7a audit keys a separator by the rule and
// member path it sits at (`occ:implements_clause:2.0.0`) and by that rule's
// visible callers (its routes). Inlined, the host's own separator keeps its key
// and routes, so the frozen manifest's cell ids stay valid; a hidden _F_list
// would move it to `occ:_F_list:1.0.0` with the host as its only route. The
// language and the tree are the same either way: _F_list was hidden.
// `groupDynamic` (optional): a dynamic precedence for the visible group, for a
// host where a group can also be read as a neighbouring conditional and both
// readings complete (var_names); 0 leaves the group rule unwrapped.
// `emptyNeverLast`: for a host that can also own a group after the list as a sibling (a
// property, caption_value). An all-empty group (`_e_g`) is part of the list only when more of
// the list follows it, so an empty trailing group stays the host's and a GLR tie the host
// already resolves by version order sees no third reading. The arms-bearing form (`_w_g`)
// is witnessed (witnessConditional: never all-empty) and keeps groupDynamic. Both alias G.
function strictConditionalList(family, atom, sep, groupDynamic = 0, emptyNeverLast = false) {
  const E = `_${family}_e`, T = `_${family}_t`,
        G = `preproc_conditional_${family}`, B = `_${family}_b`, R = `_${family}_r`,
        GW = `_${family}_w_g`, GE = `_${family}_e_g`;
  const group = $ => seq(
    $.preproc_if, optional($[B]),
    repeat(seq($.preproc_elif, optional($[B]))),
    optional(seq($.preproc_else, optional($[B]))),
    $.preproc_endif);
  const rules = {
    [E]: $ => choice(seq(atom($), optional($[T])), $[T]),
    [B]: $ => choice(seq(sep, optional($[R])), $[R]),
    [R]: $ => seq($[E], repeat(seq(sep, $[E])), optional(sep)),
  };
  if (!emptyNeverLast) {
    rules[T] = $ => seq($[G], optional($[E]));
    rules[G] = groupDynamic ? $ => prec.dynamic(groupDynamic, group($)) : group;
    return rules;
  }
  rules[T] = $ => choice(
    seq(alias($[GW], $[G]), optional($[E])),
    seq(alias($[GE], $[G]), $[E]),
  );
  const witness = $ => witnessConditional($, $[B], null);
  rules[GW] = groupDynamic ? $ => prec.dynamic(groupDynamic, witness($)) : witness;
  rules[GE] = $ => seq($.preproc_if, repeat($.preproc_elif), optional($.preproc_else), $.preproc_endif);
  return rules;
}

// The spec's `_F_list` body, written into the host (see strictConditionalList).
function strictListBody($, family, sep) {
  const E = `_${family}_e`;
  return [$[E], repeat(seq(sep, $[E]))];
}

// One arm of preproc_split_report_dataitem_open_over_endif.
function reportDataitemOpen($) {
  return [$._report_dataitem_header, '{', optional(field('conditional_body', $.report_body))];
}

// B7b-1d (item 46, docs/superpowers/specs/2026-11-10-b7b-1d-label-tails-design.md): a
// label's text and comma-led attribute tail, written into the host in place of the old
// value + repeat. The text is first and positional (POSITIONAL_FIRST in the B7a generator),
// so the tail is strictListBody with the first item fixed: `text [group] (, item)*`.
// `trailingOk`: `'a',;` (a comma with no attribute after it; alc accepts it, AL0301 rejects
// `'a', Locked = true,;`, tools/alc_probe/cases/b7b1d/).
function labelCommaTail($, family, trailingOk) {
  const E = $[`_${family}_e`];
  return trailingOk
    ? optional(seq(',', optional(seq(E, repeat(seq(',', E))))))
    : repeat(seq(',', E));
}

// The value slot, written into the host before labelCommaTail (the host's own slot index,
// so the tail's commas keep their B7a census keys): `L = #if X 'a', Locked = true #else 'a'
// #endif;`: the text inside a group (the label analogue of a whole-value property group),
// an arm of only `,` before the text (valid only where the arm is inactive), or a plain
// value, each with a group directly after it.
function labelText($, family) {
  const text = field('value', choice($.string_literal, $.verbatim_string));
  const G = $[`preproc_conditional_${family}`];
  const T = $[`_${family}_t`], H = alias($[`_${family}_h`], G), HW = alias($[`_${family}_hw`], G);
  // Text-less arms only with a text after the group: the `label` arm takes any basic_type,
  // so a group with no text would turn `A: Integer #if X #endif ;` into a label.
  return choice(seq(optional(H), text, optional(T)), seq(HW, optional(T)));
}

function labelTextRules(family, atom, trailingOk) {
  const H = `_${family}_h`, HW = `_${family}_hw`, A = `_${family}_a`;
  return {
    ...strictConditionalList(family, atom, ','),
    [A]: $ => seq(field('value', choice($.string_literal, $.verbatim_string)),
      optional($[`_${family}_t`]), labelCommaTail($, family, trailingOk)),
    [H]: $ => seq(
      $.preproc_if, optional(','),
      repeat(seq($.preproc_elif, optional(','))),
      optional(seq($.preproc_else, optional(','))),
      $.preproc_endif),
    [HW]: $ => witnessConditional($, $[A], ','),
  };
}

// B7b-2 spec 5.1 (execution amendments: the root rule): an expression slot that is a
// region root, i.e. may be followed by a preproc_conditional_expression_tail.
// `choice(f(expr), prec.dynamic(dyn, seq(f(_continuation_operand), tail)))`: the
// tail-bearing arm takes `_continuation_operand` (removal, spec 5.2), so a root whose
// expression is a ternary or a range has no tail of its own and the tail attaches to
// the inner else / range-right root. `fieldName` fields both arms (null: unfielded);
// `dyn` is the tail arm's dynamic precedence (1; 11 inside assignment's 10, where a
// nested prec.dynamic keeps the larger absolute value). Used inline at the assignment
// root, otherwise as the body of a hidden `_region_root*` rule (see there, and the
// census.py note on how the B7a census keeps the hosts' slot keys).
//
// B7b-2 Phase C (spec 6.3 `first`): a third arm, LEADING operand prefixes before
// the region's operand, `x := #if X 2 + #endif 2 + 1;`. The prefixes are
// unfielded children of the host (spec 3.1: a root-to-leading-prefix edge); the
// operand after them is a `_continuation_operand` (no ternary or range: a prefix
// cannot cross into a ternary's condition, which has its own leading arm).
function contSlot($, expr, fieldName = null, dyn = 1) {
  const f = r => (fieldName ? field(fieldName, r) : r);
  return choice(
    f(expr),
    prec.dynamic(dyn, seq(f($._continuation_operand), $.preproc_conditional_expression_tail)),
    leadingPrefixed($, f),
  );
}

// The leading-prefix arm of a region root (contSlot, _ternary_condition,
// _ternary_else, _range_right): prefixes, the operand, an optional tail.
function leadingPrefixed($, f) {
  return seq(
    repeat1($.preproc_operand_prefix),
    f($._continuation_operand),
    optional($.preproc_conditional_expression_tail),
  );
}

// Issue #44 (F1): `#if arm (#elif arm)* #else arm #endif`, every arm closing the list.
function parenClose($, arm) {
  return seq($.preproc_if, arm, repeat(seq($.preproc_elif, arm)), $.preproc_else, arm, $.preproc_endif);
}

// Issue #44 (F1): an argument list (after its `(`) whose `)` is in every arm of the
// closing group. Spelled out with `_argument_expression_list`'s right-leaning shape,
// the group the end of a last element: any reduction before the group's `#if` would
// have to be decided there, before the arm's `)` is seen.
function argumentListClosedInArms($, closing) {
  return choice(
    closing,
    seq($._argument_element, repeat(seq(',', $._argument_element)), ',', closing),
  );
}

// A call's callee: call_expression and issue #44's `semi_call_expression` (one list, two
// rules). The latter takes no subscript callee (`X[1](..)`): the B7a census keys of
// subscript_expression are live aliases of retired keys (key-aliases.tsv), which may not
// gain a host, and a subscript callee whose list closes inside `#if` arms has no known use.
function callFunction($, subscript = true) {
  return reserved('code_names', choice(
    $.identifier,
    // `Continue(X)`: the scanner hands `continue` back as a name when `(`
    // follows (issue #22); it is a different symbol from $.identifier, so
    // it has to be listed here even though the tree shows an identifier.
    alias($.continue_as_identifier, $.identifier),
    // `Table()`: the `table` / `order` tokens are live in expression
    // states (see _value_start_keyword_name), so the word may arrive as
    // one of them.
    alias($._value_start_keyword_name, $.identifier),
    $.quoted_identifier,      // "My Proc"(42) — alc accepts; call_statement
                              // already allowed this, call_expression did not
    $.member_expression,
    $.qualified_enum_value,
    $.keyword_identifier,     // System(), Dialog(), etc.
    ...(subscript ? [$.subscript_expression] : []),   // X[1]()
    // B7b-2 spec 3.4 (Task 10 fix round 1, review M4): a receiver group as
    // the callee, `#if X Foo #else Bar #endif (1)`; arms are postfix-safe
    // atoms, as at a member object. +57 STATE, +14 LARGE.
    alias($._receiver_group, $.preproc_conditional_operand),
  ));
}

// The loop / with statements over a body: `_body_branch`, or issue #44's
// `_semi_statement` for their semi_* variants (see _semi_while_statement).
function forStatement($, body) {
  return prec.right(seq(
    $.for_keyword,
    field('variable', choice(
      $.identifier,
      alias($._value_start_keyword_name, $.identifier),  // see _value_start_keyword_name
      $.quoted_identifier,
      $.member_expression,
    )),
    ':=',
    $._region_root_start,
    field('direction', choice(
      $.to_keyword,
      $.downto_keyword,
    )),
    $._region_root_end,
    $.do_keyword,
    body,
  ));
}
function foreachStatement($, body) {
  return prec.right(seq(
    $.foreach_keyword,
    field('variable', choice($.identifier, $.quoted_identifier)),
    $.in_keyword,
    $._region_root_iterable,
    $.do_keyword,
    body,
  ));
}
function whileStatement($, body) {
  return prec.right(seq($.while_keyword, $._region_root_condition, $.do_keyword, body));
}
function withStatement($, body) {
  return prec.right(seq($.with_keyword, $._region_root_record, $.do_keyword, body));
}

// Issue #44 (F1): a body that is a `_semi_statement`, with item 67's directive-only
// decoration before it as in fieldedStatement (without it `while C do #if X #endif V(..);..`
// read the empty group as the body and the call as a sibling, clean and wrong). A
// production's dynamic precedence is the largest nested one, so inside a prec.dynamic(N)
// rule the decoration needs N+1 to beat the sibling reading (an if with the group as its
// branch, N, plus the call, 0).
function semiBody($, name, dyn = 1) {
  return choice(
    field(name, $._semi_statement),
    prec.dynamic(dyn, seq(repeat1(stmtEmptyGroup($)), field(name, $._semi_statement))),
  );
}

// B7b-3 spec 4.2.2: the decoration before a case branch's own `;`.
function caseEmptyGroup($) { return alias($._case_empty_group, $.preproc_conditional_case); }

// Issue #39: the same decoration between an if's then-branch and its `else`.
// The outer group opens with _preproc_open_before_else; nested ones with either.
function stmtElseDecoration($) { return alias($._stmt_else_decoration, $.preproc_conditional_statement); }
function stmtEmptyGroup($) { return alias($._stmt_empty_group, $.preproc_conditional_statement); }

function fieldedStatement($, name) {
  return choice(
    field(name, $.empty_statement),
    field(name, $._statement_inner),
    // Deferred item 67: directive-only groups BEFORE the body (`while R do #if F #endif A();`)
    // decorate it; alc reads the statement after them as the body. An empty group can also
    // read as the body itself with the statement a sibling, and both parses complete: the
    // dynamic precedence picks the decoration, which is what the preprocessor leaves.
    prec.dynamic(1, seq(repeat1(stmtEmptyGroup($)), field(name, $._statement_inner))),
  );
}

// A #if group with at least one present arm (the witness, spec 2026-10-05 §4.1). `arm` is a
// present arm; `gap` is what a non-witness slot may hold besides nothing (null: absent only).
// The group is never directive-only empty, so it cannot read the same text as
// _empty_value_conditional, the one rule that may.
function witnessConditional($, arm, gap) {
  const slot = gap ? choice(arm, gap) : arm;
  const lead = gap ? optional(gap) : blank();
  const rest = seq(
    repeat(seq($.preproc_elif, optional(slot))),
    optional(seq($.preproc_else, optional(slot))),
    $.preproc_endif,
  );
  return seq($.preproc_if, choice(
    seq(arm, rest),
    seq(lead, repeat(seq($.preproc_elif, lead)), choice(
      seq($.preproc_elif, arm, rest),
      seq($.preproc_else, arm, $.preproc_endif),
    )),
  ));
}

// B11: the #if that OPENS a permission or implementation list at a property value
// (spec 2026-10-05 §3: emptiness is recursive). Its witness is a branch holding a list
// element, a `,` or (permissions) a `;` somewhere, recursively: a branch of only nested
// all-absent conditionals does not count, so `#if X #if Y #endif #endif` is a decoration
// of the value like `#if X #endif`, never this opener. Rules, for prefix p:
//   p_empty_conditional -- the recursive all-absent conditional (aliased to `cond`)
//   p_open_conditional  -- the witnessed opener, built from tail units ending at #endif
//   p_branch_w / p_seq_w -- a branch / sequence with an element (the witness)
// `withSemi`: a branch may also be witnessed by the property's `;` (permissions).
function listOpenerRules(p, cond, branch, seq_, run, more, withSemi) {
  const n = x => `${p}_${x}`;
  const empty = $ => alias($[n('empty_conditional')], $[cond]);
  return {
    [n('empty_conditional')]: $ => seq(
      $.preproc_if, repeat(empty($)),
      repeat(seq($.preproc_elif, repeat(empty($)))),
      optional(seq($.preproc_else, repeat(empty($)))),
      $.preproc_endif,
    ),
    [n('open_conditional')]: $ => choice(
      seq($.preproc_if, $[n('branch_w')], $[n('open_rest')]),
      seq($.preproc_if, optional($[n('branch_e')]), $[n('open_lead')]),
    ),
    [n('open_rest')]: $ => choice(
      seq($.preproc_elif, optional($[branch]), $[n('open_rest')]),
      seq($.preproc_else, optional($[branch]), $.preproc_endif),
      $.preproc_endif,
    ),
    [n('open_lead')]: $ => choice(
      seq($.preproc_elif, optional($[n('branch_e')]), $[n('open_lead')]),
      seq($.preproc_elif, $[n('branch_w')], $[n('open_rest')]),
      seq($.preproc_else, $[n('branch_w')], $.preproc_endif),
    ),
    [n('branch_e')]: $ => repeat1(empty($)),
    [n('branch_w')]: $ => choice(
      withSemi ? seq(',', optional($[seq_]), optional(';')) : seq(',', optional($[seq_])),
      withSemi ? seq($[n('seq_w')], optional(';')) : $[n('seq_w')],
      ...(withSemi ? [seq(repeat1(empty($)), ';')] : []),
    ),
    [n('seq_w')]: $ => prec.right(seq(repeat(empty($)), choice(
      seq($[run], optional($[more])),
      seq(alias($[n('open_conditional')], $[cond]), optional($[run]), optional($[more])),
    ))),
  };
}

// B11 (spec 2026-10-05-property-value-runs-design.md §3, §4): a property value made of a
// run of #if groups, `;` inside every arm (§3.1 step 2). One generator per family keeps
// the six families from drifting. Slots of a group are:
//   arm_t  -- a present arm that ends in `;` in every configuration: a value then `;`,
//             a terminated nested group, or decorations then `;` (empty-value)
//   arm_nt -- a present arm that may not: a non-terminated nested group or sequence
//   gap    -- decorations only (or nothing at all)
// group_t  -- #else present and every slot arm_t: every configuration has emitted `;`
//             by #endif (terminated)
// group_nt -- core-bearing and not terminated: some slot is arm_t or arm_nt, and #else
//             is missing or some slot is arm_nt or a gap
// The two are disjoint by construction and share their all-arm_t prefix (the same
// `repeat(seq(#elif, arm_t))`), so the slot after #else decides between them with no
// declared conflict. A directive-only empty group is neither: it is _empty_value_conditional.
// sequence_in -- 2+ core-bearing groups, every non-last one group_nt (§4.3); each step
//             after the first carries prec.dynamic(1), so a longer run outranks a shorter
//             run followed by a conditional body block that also parses (§4.3).
// in_core  -- the core of a `;`-inside property site: one group or a sequence.
// `listValue`: the family's value is a list whose own element conditionals already read a
// directive-only empty group next to the list (link, §3.1 step 3), so the arm takes no
// decorations around a plain value -- they would be a second reading of the same text.
function valueRunRules(p, value, listValue, terminatedValue) {
  const n = s => `${p}_${s}`;
  const deco = $ => repeat($._value_decoration);
  const groupT = $ => alias($[n('group_t')], $.preproc_conditional_property_value);
  const groupNt = $ => alias($[n('group_nt')], $.preproc_conditional_property_value);
  return {
    [n('arm_t')]: $ => choice(
      // decorations before and after the value (§3.2 at an arm site); none after a
      // terminated nested group, whose arms already ended the site
      listValue ? seq(field('value', value($)), ';')
        : seq(deco($), field('value', value($)), deco($), ';'),
      // an empty-value terminated arm (§3 "Bare `;` arms"), only after at least one
      // decoration -- never a bare `;`. In every family, the required-core ones
      // (TableRelation, CalcFormula) included: their whole-value conditional admitted it
      // before B11 (`#if X A; #else #if Y #endif ; #endif`, valid when X is defined), and
      // only the property site's core is required (§3.2 matrix). (listValue: a list of
      // only directive-only empty element conditionals reads the same text;
      // prec.dynamic hands it to the empty-value arm, §3.2)
      listValue ? prec.dynamic(1, seq(repeat1($._value_decoration), ';'))
        : seq(repeat1($._value_decoration), ';'),
      seq(deco($), field('value', groupT($))),
      // a `;`-inside core (one group or a sequence) followed DIRECTLY by `;`: that `;`
      // is the arm's own, as at the property site (§3.2 "directly after the run", at
      // every value site)
      seq(deco($), field('value', $[n('in_core')]), ';'),
      // a value whose `;` is inside the value (TableRelation: item 81)
      ...(terminatedValue ? [seq(deco($), field('value', terminatedValue($)))] : []),
    ),
    [n('arm_nt')]: $ => seq(deco($), field('value', choice(
      groupNt($),
      alias($[n('sequence_in')], $.preproc_conditional_property_value_sequence),
    ))),
    [n('gap')]: $ => repeat1($._value_decoration),
    // The tails are complete units ending at #endif (docs/state-reduction-method.md §2),
    // one per state of the slots read so far, right-recursive over #elif:
    //   tail_t    -- every slot arm_t so far; the group can still be group_t
    //   tail_10   -- every slot arm_t so far; this group_nt still needs its gap or no #else
    //   tail_any  -- core and gap both seen: any slot, any ending
    //   tail_lead -- only gaps so far: a later slot must be the witness
    // tail_t and tail_10 read the same `#elif arm_t` steps in parallel; the slot after
    // #else (or a bare #endif) decides which reduces, with no declared conflict. Spelled
    // as one inline choice per group alternative, the slots' item sets multiplied with
    // the `;`-after group's: +2,263 states more (21,499 against 19,236), same trees.
    [n('group_t')]: $ => seq($.preproc_if, $[n('arm_t')], $[n('tail_t')]),
    [n('tail_t')]: $ => choice(
      seq($.preproc_elif, $[n('arm_t')], $[n('tail_t')]),
      seq($.preproc_else, $[n('arm_t')], $.preproc_endif),
    ),
    [n('group_nt')]: $ => choice(
      seq($.preproc_if, $[n('arm_t')], $[n('tail_10')]),
      seq($.preproc_if, $[n('arm_nt')], $[n('tail_any')]),
      seq($.preproc_if, optional($[n('gap')]), $[n('tail_lead')]),
    ),
    [n('tail_10')]: $ => choice(
      seq($.preproc_elif, $[n('arm_t')], $[n('tail_10')]),
      seq($.preproc_elif, optional(choice($[n('arm_nt')], $[n('gap')])), $[n('tail_any')]),
      seq($.preproc_else, optional(choice($[n('arm_nt')], $[n('gap')])), $.preproc_endif),
      $.preproc_endif,
    ),
    [n('tail_any')]: $ => choice(
      seq($.preproc_elif, optional(choice($[n('arm_t')], $[n('arm_nt')], $[n('gap')])), $[n('tail_any')]),
      seq($.preproc_else, optional(choice($[n('arm_t')], $[n('arm_nt')], $[n('gap')])), $.preproc_endif),
      $.preproc_endif,
    ),
    [n('tail_lead')]: $ => choice(
      seq($.preproc_elif, optional($[n('gap')]), $[n('tail_lead')]),
      seq($.preproc_elif, choice($[n('arm_t')], $[n('arm_nt')]), $[n('tail_any')]),
      seq($.preproc_else, choice($[n('arm_t')], $[n('arm_nt')]), $.preproc_endif),
    ),
    [n('sequence_in')]: $ => seq(
      field('value', groupNt($)),
      repeat($[n('seq_step_nt')]),
      $[n('seq_step_last')],
    ),
    [n('seq_step_nt')]: $ => prec.dynamic(1, seq(deco($), field('value', groupNt($)))),
    [n('seq_step_last')]: $ => prec.dynamic(1, seq(deco($), field('value', choice(groupNt($), groupT($))))),
    [n('in_core')]: $ => choice(
      groupT($),
      groupNt($),
      alias($[n('sequence_in')], $.preproc_conditional_property_value_sequence),
    ),
  };
}

// B11: a keyed family's `;`-after group (§3.1 steps 3-4, §4.2), the family form of the
// generic _property_value_conditional: its witness is an arm WITHOUT its own `;`
// (after_branch), so a group whose every present arm ends in `;` is only the `;`-inside
// group (valueRunRules) and an all-absent group only _empty_value_conditional. The other
// slots may be terminated arms, non-terminated nested groups or decorations. Needs the
// same family's valueRunRules (arm_t, arm_nt). `listValue` as in valueRunRules.
function afterGroupRules(p, value, listValue) {
  const n = s => `${p}_${s}`;
  const deco = $ => repeat($._value_decoration);
  const slot = $ => choice($[n('after_branch')], $[n('after_gap')]);
  return {
    [n('after_group')]: $ => choice(
      seq($.preproc_if, $[n('after_branch')], $[n('after_rest')]),
      seq($.preproc_if, optional($[n('after_gap')]), $[n('after_lead')]),
    ),
    // (listValue: a list of only directive-only empty element conditionals reads the
    // same text as decorations; prec.dynamic hands it to the decorations, §3.2)
    [n('after_gap')]: $ => choice($[n('arm_t')], $[n('arm_nt')],
      listValue ? prec.dynamic(1, repeat1($._value_decoration)) : repeat1($._value_decoration)),
    [n('after_rest')]: $ => choice(
      seq($.preproc_elif, optional(slot($)), $[n('after_rest')]),
      seq($.preproc_else, optional(slot($)), $.preproc_endif),
      $.preproc_endif,
    ),
    [n('after_lead')]: $ => choice(
      seq($.preproc_elif, optional($[n('after_gap')]), $[n('after_lead')]),
      seq($.preproc_elif, $[n('after_branch')], $[n('after_rest')]),
      seq($.preproc_else, $[n('after_branch')], $.preproc_endif),
    ),
    [n('after_branch')]: $ => listValue ? field('value', value($))
      : seq(deco($), field('value', value($)), deco($)),
  };
}

// B11 §3.1 step 4: a keyed family's `;`-after run of complete values (CalcFormula,
// TableRelation, ML, Namespaces). Two complete values of these families cannot concatenate
// (a formula is closed, a relation's continuations are not complete relations, pair lists
// join only through `,`), and a `,`-edge arm is not a complete value (step 5, B13).
// Every group is core-bearing; at least one is a `;`-after group (an arm without its own
// `;`), else the run is the `;`-inside sequence (sequence_in) and the `;` the property's own.
// A terminated group ends the site (§4.2): it is never a step, only the last group of
// sequence_after_t, after which the site has ended -- a directly following `;` is the
// property's own, anything after a following block is body content (§3.2).
// Needs the family's valueRunRules and afterGroupRules.
//   sequence_after_lead -- non-terminated `;`-inside groups, then the first `;`-after group
function afterSequenceRules(p) {
  const n = s => `${p}_${s}`;
  const deco = $ => repeat($._value_decoration);
  const grp = (r) => $ => alias($[n(r)], $.preproc_conditional_property_value);
  return {
    [n('sequence_after')]: $ => choice(
      seq(field('value', grp('after_group')($)), repeat1($[n('sequence_after_step')])),
      seq($[n('sequence_after_lead')], repeat($[n('sequence_after_step')])),
    ),
    [n('sequence_after_t')]: $ => seq(
      choice(field('value', grp('after_group')($)), $[n('sequence_after_lead')]),
      repeat($[n('sequence_after_step')]),
      deco($),
      field('value', grp('group_t')($)),
    ),
    [n('sequence_after_lead')]: $ => seq(
      field('value', grp('group_nt')($)),
      repeat(seq(deco($), field('value', grp('group_nt')($)))),
      deco($),
      field('value', grp('after_group')($)),
    ),
    [n('sequence_after_step')]: $ => seq(deco($), field('value', choice(
      grp('after_group')($),
      grp('group_nt')($),
    ))),
  };
}

// B11: the declared conflicts of a keyed `;`-after family (valueRunRules + afterGroupRules +
// afterSequenceRules, not listValue), all generator-required, first measured on ML (Task 5).
// `afterLeadEmpty: false` drops the after_lead / empty-group entry, for a family where
// another conflict already subsumes it (the generator reports it unnecessary).
function keyedRunConflicts($, p, value, { afterLeadEmpty = true } = {}) {
  const r = s => $[`${p}_${s}`];
  return [
    // sequence continuation (§4.3): after a non-terminated group the run continues or the
    // property ends there; a step is the last one or not until the token after its #endif
    [r('seq_step_nt'), r('seq_step_last')],
    // slot kind: arm_t / arm_nt / gap / (`;`-after group) a gap slot or the witness arm,
    // until the `;`, the nested group's #endif or the next directive
    [r('arm_t'), r('arm_nt'), r('tail_10')],
    [r('arm_t'), r('arm_nt'), r('tail_lead')],
    [r('arm_nt'), r('tail_10')],
    [r('arm_t'), r('arm_nt'), r('tail_lead'), r('after_gap'), r('after_branch')],
    // `;` inside against `;` after (§3.1: placement is decided by arm termination)
    [r('group_t'), r('group_nt'), r('after_gap')],
    [r('group_nt'), r('after_gap')],
    [r('tail_lead'), r('after_gap')],
    // directive-only empty against core-bearing (§4.1 witness)
    [r('arm_t'), r('arm_nt'), r('group_nt'), r('after_gap'), r('after_branch'), $._empty_value_conditional],
    [r('tail_lead'), r('after_lead'), $._empty_value_conditional],
    [r('after_gap'), $._empty_value_conditional],
    [r('tail_lead'), $._empty_value_conditional],
    ...(afterLeadEmpty ? [[r('after_lead'), $._empty_value_conditional]] : []),
    // step 4 against step 2: a run of non-terminated `;`-inside groups is the `;`-inside
    // sequence or the lead of a `;`-after sequence until a group with an arm without `;`
    // appears or the run ends; a `;`-after sequence is open or ends in a terminated group
    // until its last group's #endif
    [r('sequence_in'), r('in_core'), r('sequence_after_lead')],
    [r('seq_step_nt'), r('seq_step_last'), r('sequence_after_lead')],
    [r('seq_step_nt'), r('sequence_after_lead')],
    [value, r('sequence_after'), r('sequence_after_t')],
    [r('sequence_after'), r('sequence_after_t')],
  ];
}

// One #if group whose every arm is `arm`.
function armGroup($, arm) {
  return seq(
    $.preproc_if, arm,
    repeat(seq($.preproc_elif, arm)),
    optional(seq($.preproc_else, arm)),
    $.preproc_endif,
  );
}

// The name slot of an object declaration: `table 50100 #if A "T1" #else "T2" #endif {`.
function nameSlot($) {
  return field('object_name', choice($._identifier_or_quoted, $.preproc_conditional_object_name));
}

// Number and name, or a group of both: `table #if A 50100 "T1" #else 50101 "T2" #endif {`.
function idNameSlot($) {
  return choice(
    seq(field('object_id', $.integer), nameSlot($)),
    $.preproc_conditional_object_id_name,
  );
}

// `extends <base>`, or a group of them: `#if A extends "T1" #else extends "T2" #endif {`.
function extendsSlot($, keyword_name) {
  return choice(
    seq($.extends_keyword, _base_slot($, keyword_name)),
    EXTENDS_BY_NUMBER.includes(keyword_name)
      ? $.preproc_conditional_base_clause
      : alias($._preproc_conditional_named_base_clause, $.preproc_conditional_base_clause),
  );
}
function extendsBase($, keyword_name) {
  return seq($.extends_keyword, field('base_object', _base_object($, keyword_name)));
}

// Every object header with a declaration_body, as one #if arm holds it whole.
function objectHeaders($) {
  const idName = [field('object_id', $.integer), field('object_name', $._identifier_or_quoted)];
  return [
    seq(choice($.codeunit_keyword, $.enum_keyword), ...idName, optional($.implements_clause)),
    seq(choice($.table_keyword, $.page_keyword, $.report_keyword, $.query_keyword, $.xmlport_keyword, $.permissionset_keyword),
      ...idName),
    seq(choice($.tableextension_keyword, $.pageextension_keyword, $.reportextension_keyword, $.enumextension_keyword),
      ...idName, extendsBase($, 'tableextension')),
    seq($.permissionsetextension_keyword, ...idName, extendsBase($, 'permissionsetextension')),
  ];
}

// Object declaration helper — with object ID
function _object_with_id(keyword_name) {
  return $ => seq(
    $[keyword_name + '_keyword'],
    idNameSlot($),
    $._declaration_body_block
  );
}

// Object declaration helper — without object ID
function _object_without_id(keyword_name) {
  return $ => seq(
    $[keyword_name + '_keyword'],
    nameSlot($),
    $._declaration_body_block
  );
}

// Issue #34: the extensions whose base object may be named by its number (`extends 50101`).
// alc 18.0.41 accepts it for these four and rejects it for permissionsetextension (AL0653);
// tools/alc_probe/cases/issue34/.
const EXTENDS_BY_NUMBER = ['tableextension', 'pageextension', 'reportextension', 'enumextension'];

// Issue #36: a namespace-qualified object name (`extends Contoso.Sales.Customer`,
// `implements Contoso.Sales.IFoo`) is one `qualified_name` node, one child per segment.
// A single name keeps its plain identifier / quoted_identifier. A node rather than a
// field on every segment (record_type's form): an implements list holds several names,
// and per-segment fields would merge them.
// The body of grammar rule _trigger_header (issue #32).
function triggerHeader($) {
  return [
    $.trigger_keyword,
    field('name', $._trigger_name),
    '(',
    optional(field('parameters', $.parameter_list)),
    ')',
    optional(choice(
      $._procedure_return_specification,
      $._procedure_named_return,
    )),
  ];
}

function _object_name_ref($) {
  return choice($._identifier_or_quoted, alias($._dotted_object_name, $.qualified_name));
}

function _base_object($, keyword_name) {
  return EXTENDS_BY_NUMBER.includes(keyword_name)
    ? choice(_object_name_ref($), $.integer)
    : _object_name_ref($);
}

// An extension declaration's base slot: the base, or a group of bases, one per #if arm
// (`extends #if A "T1" #else "T2" #endif`). The group is itself the `base_object`.
function _base_slot($, keyword_name) {
  return field('base_object', choice(
    _base_object($, keyword_name),
    EXTENDS_BY_NUMBER.includes(keyword_name)
      ? $.preproc_conditional_base_object
      : alias($._preproc_conditional_named_base, $.preproc_conditional_base_object),
  ));
}

// The `#if` group of a preproc_split_declaration, each arm one `header`:
// #if A header #elif B header #else header #endif, or #else #if ... #endif #endif.
// The rule's own precedence is repeated here because repeat1 makes the group a rule of its own
// without it; _object_header then wins statically and the all-interface reading is never tried.
function splitHeaders($, header) {
  return prec(25, seq(
    $.preproc_if,
    header,
    repeat(seq($.preproc_elif, header)),
    optional(seq($.preproc_else, choice(
      header,
      // Nested: #else #if ... #endif
      seq(
        $.preproc_if,
        header,
        repeat(seq($.preproc_elif, header)),
        optional(seq($.preproc_else, header)),
        $.preproc_endif,
      ),
    ))),
    $.preproc_endif,
  ));
}

// One element of a dataset section, also of each arm of its #if groups.
function datasetElement($) {
  return choice(
    $._report_dataitem_variant,
    $.attribute_item,
    $.preproc_conditional_dataset,
    // Extension modifications for dataset
    $.addfirst_dataset_modification,
    $.addlast_dataset_modification,
    $.addafter_dataset_modification,
    $.addbefore_dataset_modification,
    $.add_dataset_modification,
    $.modify_modification,
  );
}

// Extension declaration helper — with object ID
function _extension_with_id(keyword_name) {
  return $ => seq(
    $[keyword_name + '_keyword'],
    idNameSlot($),
    extendsSlot($, keyword_name),
    $._declaration_body_block
  );
}

// Extension declaration helper — without object ID
function _extension_without_id(keyword_name) {
  return $ => seq(
    $[keyword_name + '_keyword'],
    nameSlot($),
    // profileextension only. Qualified base as #36 (item 70: alc accepts
    // `extends Contoso.Sales."BASE PROF"`, tools/alc_probe/cases/item70-profileextension/).
    extendsSlot($, keyword_name),
    $._declaration_body_block
  );
}

module.exports = grammar({
  name: "al",

  word: $ => $.identifier,

  // Reserved-word sets (tree-sitter >= 0.25). `global` is deliberately empty:
  // AL keyword-vs-identifier disambiguation is contextual and handled by the
  // grammar (see keyword_as_identifier) and the scanner. The contextual sets
  // below are applied with reserved('name', rule): the first two at exactly one
  // site each, `code_names` on the expression rules (`_expression`,
  // `_continuation_operand`, `_postfix_operand`, `call_expression`'s `function`
  // choice), `statement_names` on the two statement starts (`_expression_statement`,
  // `_assign_target`); see their comments.
  reserved: {
    global: $ => [],
    // `true`/`false` inside an implementation mapping. A one-entry
    // `Implementation = A = B` is also a complete comparison, and the two
    // readings are settled by prec.dynamic in implementation_value's favour.
    // Lexing is per GLR fork, and in the implementation fork `boolean` is not a
    // valid token, so `Visible = HideActions = false;` lexed `false` as an
    // identifier there and the mapping reading won -- 4 real BC.History sites.
    // Reserving the two boolean spellings in that fork rejects the identifier,
    // the fork dies, and the comparison reading is the only one left.
    // Since IMPL-01 the mapping is reachable only under a keyed Implementation name
    // and no comparison fork exists; the set stays so that `true`/`false` are still
    // not names there.
    // Entries must be rule symbols (or a token already extracted elsewhere); a
    // fresh kw() here fails generate with "Reserved word must be a token".
    implementation_names: $ => [$._true_token, $._false_token],
    // `if`, `else` and `where` inside a TableRelation target segment (B5, spec 2026-10-04
    // rev 4 item 5). alc's lexer makes them keywords everywhere, so `If."No."`,
    // `Else."No."` and `Where."No."` are rejected (Task 1 probes
    // tools/alc_probe/cases/table-relation-keying/kw-{if,else,where}-first-rejected.al); without this set keyword
    // extraction lexed `Else`/`Where` at value start as an identifier, because no
    // keyword is valid there but `if`, and the reject parsed as a clean target.
    // Sits on _qualified_name_segment, the rule that names $.identifier directly.
    relation_target_names: $ => [$._if_token, $._else_token, $._where_token],
    // B6: in code, alc never reads these seven words as a bare identifier: a statement
    // starting with one is AL0104 and an expression reading one is AL0224
    // (tools/alc_probe/cases/expression-statement). Declaring one is fine
    // (`procedure and()`, `value(0; and)`, a field `div`), and is then referenced
    // quoted. `is`/`as` are names in code and are NOT here. Without this set a torn
    // keyword-operator continuation (`until A #if X and (B) #endif ;`) read as a call
    // to a function named `and`, with no ERROR.
    // Applied on the three rules that name $.identifier directly in code: `_expression`
    // (the expression primary), `call_expression`'s `function` choice (the callee) and
    // `_expression_statement` (the statement start), for +0 states. A generic property
    // value shares its first parse state with `option_member`, so the set reaches a first
    // option member too. alc accepts the seven words as option members
    // (tools/alc_probe/cases/expression-statement/accept-option-member-operator-words.al),
    // so `option_member` has seven arms that take the tokens back as identifiers (+2 states).
    // `else` (deferred item 43): an orphan `else` (`if C then Bar; else Baz;`, alc AL0110) read as a
    // parenless call named `else` with no ERROR; reserved, it is an ERROR (+0 states, no production tree).
    code_names: $ => [$._and_token, $._or_token, $._xor_token, $._div_token,
                      $._mod_token, $._in_token, $._not_token, $._else_token],
    // State review C3: `code_names` plus `end`, on the two statement-start rules
    // (`_expression_statement`, `_assign_target`). `end` is a grammar token (end_keyword),
    // and at a statement start it is never a name (issue #40/#41, alc AL0519): reserved,
    // the GLR version that would read `end;` as a call dies at once instead of surviving
    // to the end of an arm (the scanner's MALFORMED_DIRECTIVE did this while `end` was
    // external). An expression keeps `code_names`, so `End` as a value is untouched
    // (test/corpus/end_as_value_test.txt). The entry is the rule symbol, whose body is
    // the one token.
    // `until` (alc AL0104/AL0111/AL0224 at a statement start,
    // tools/alc_probe/cases/state-c3/): C3 merged the states after a statement in a
    // repeat body and in a begin..end body, so an incremental parse may REUSE an old
    // `until_keyword` node where a fresh parse lexes `until`, reduces, and then (not
    // reserved) switches it to an identifier. tree-sitter's keyword->word switch tests
    // only a leaf's is_keyword flag, never a reused named-keyword node, so the two parses
    // diverged (fresh: a call `until`, incremental: a repeat with a MISSING `repeat`).
    // Reserved, neither parse switches (+0 states, no production tree).
    statement_names: $ => [$._and_token, $._or_token, $._xor_token, $._div_token,
                           $._mod_token, $._in_token, $._not_token, $._else_token,
                           $.end_keyword, $._until_token],
  },

  extras: $ => [
    /\s/,
    $.comment,
    $.multiline_comment,
    $.pragma,
    $.preproc_region,
    $.preproc_endregion,
    $.preproc_define,
    $.preproc_undef,
    /\uFEFF/,  // BOM
    // Never emitted (see externals). As an extra it is valid in EVERY parse
    // state, so every state calls the scanner and its '#' gatekeeper sees
    // every directive line.
    $._scanner_hook,
  ],

  externals: $ => [
    $.property_name,            // [0] identifier followed by = (not :=)
    $.continue_as_identifier,   // [1] 'continue' followed by := ( . [ :: += -= *= /= (used as a name)
    $.preproc_open,             // [2] #if — depth++
    $._endif_mark,              // [3] zero-width, right after the `#endif` regex — depth--
    $.begin_keyword,            // [4] 'begin' — any depth, unless split claims it
                                //     (`end` is a grammar token since state review C3: end_keyword)
    $.preproc_split_begin,      // [5] 'begin' at depth > 0, immediately before #endif
    $.preproc_split_end,        // [6] 'end' at depth > 0, followed by [;] then #elif/#else/#endif
    $.var_attribute_open,       // [7] '[' when attribute is followed by variable declaration
    $.calc_formula_property_name, // [8] `CalcFormula` followed by = -- the one name-keyed property
    $._directive_eol,           // [9] the ONE newline ending an #if/#elif line (hidden)
    $._negative_integer,        // [10] `-1` as one signed literal, only before ; , # or EOF
    $._negative_decimal,        // [11] `-1.5`, likewise
    $._malformed_directive,     // [12] a `#` line alc rejects (AL0621/AL0631). In NO rule:
                                //      the scanner returns it only to make that line an ERROR
    $._scanner_hook,            // [13] NEVER emitted. In `extras` only, so that every parse
                                //      state has a valid external token and calls the scanner
    $._ml_property_name,        // [14] one of the 13 compiler ML names followed by = (B4)
    $._namespaces_property_name, // [15] `Namespaces` followed by = (B4)
    $._table_relation_property_name, // [16] `TableRelation` followed by = (B5)
    $._link_property_name,  // [17] one of the six compiler link-family names followed by = (B5b)
    $._preproc_open_before_else, // [18] #if of a directive-only group followed by `else` (issue #39)
    $._option_members_property_name, // [19] `OptionMembers` followed by = (B13, deferred item 37)
    $._directive_cr_comment,    // [20] a `//` comment ending an #if/#elif line at a lone CR (issue #45)
    $._implementation_property_name, // [21] one of the three compiler Implementation names followed by = (IMPL-01)
  ],

  conflicts: $ => [
    // Issue #52: `[A(x, • #if`: a split attribute's shared head vs a group in a
    // plain attribute's argument list; the arm (`)]` or not) decides.
    [$.attribute_argument_list, $._split_attribute_args_lead],
    [$._split_attribute_args_lead],
    // B7b-2 Phase A (spec execution amendments, Task 3 conflict delta and Task 4).
    // `#if` after a root tail's #endif: a consecutive tail (the last child of
    // the tail before it) vs the host's own groups that follow.
    [$.preproc_conditional_expression_tail],
    // Root fork `e • #if`: the root's tail-bearing production
    // (`_continuation_operand` + tail) vs a plain `_expression` followed by
    // the host's own group (preproc_conditional_arguments, _statement) vs a
    // ternary-condition tail. The argument and assignment entries supersede
    // the old `[_argument_expression]` and `[assignment_statement]`.
    [$._expression, $._ternary_condition],
    [$._expression, $._ternary_condition, $._argument_expression],
    [$.assignment_statement, $._expression, $._ternary_condition],
    [$._expression, $._range_right, $._ternary_condition],
    [$._expression, $._ternary_condition, $._ternary_else],
    // B7b-2 Phase B (Task 7): the same fork at the region roots contSlot adds.
    [$._expression, $._ternary_condition, $._region_root_left, $._region_root_list_element],
    [$._expression, $._ternary_condition, $._region_root_condition],
    [$._region_root, $._argument_expression],
    [$._expression, $._ternary_condition, $._region_root, $._argument_expression],
    // A case pattern followed by a pattern group vs the same atom as a
    // ternary condition with a tail (a range's left is `_expression`).
    [$._single_pattern, $._continuation_operand],
    // The same inside a case group arm, where the atom may also be a statement.
    [$.call_statement, $._single_pattern, $._continuation_operand],
    [$._expression_statement, $._single_pattern, $._continuation_operand],
    // B7b-2 Phase C (spec 6, execution amendments Task 3 conflict delta).
    // Each is demanded by generate; the symbol sequence is in the amendment.
    [$._case_pattern_run],
    [$._postfix_operand, $._continuation_operand],
    [$._property_value, $.option_member, $._postfix_operand, $._continuation_operand],
    [$.property_expression, $._postfix_operand, $._continuation_operand],
    [$.call_statement, $._postfix_operand],
    [$._expression_statement, $._postfix_operand],
    [$.preproc_conditional_expression_tail, $._nested_tail],
    [$._attribute_argument, $._postfix_operand],
    [$._attribute_argument, $._literal_value],
    [$._operand_arm, $._expression],
    [$._assign_target, $._continuation_operand],
    [$._postfix_operand, $._single_pattern, $._continuation_operand],
    [$.call_statement, $._postfix_operand, $._single_pattern, $._continuation_operand],
    [$._expression_statement, $._postfix_operand, $._single_pattern, $._continuation_operand],
    [$.call_statement, $._single_pattern],
    [$._expression_statement, $._single_pattern],
    // A binary property value before `#if`: property_expression (a B11 arm
    // value) vs `_continuation_operand` (an operand-group arm or a tail root).
    [$.property_expression, $._continuation_operand],
    // Leading prefixes (spec 6.3): after `prefix+ _continuation_operand • #if`
    // the root's own tail vs a ternary-condition tail (the root fork of Phase A,
    // reached through the leading arm), at each root kind; and an operand
    // group arm or prefix arm opening with prefixes vs a list item.
    [$._ternary_condition, $._ternary_else],
    [$._ternary_condition, $._argument_expression, $._region_root],
    [$._range_right, $._ternary_condition],
    [$._operand_arm, $._argument_expression],
    [$._ternary_condition, $._region_root_condition],
    [$.assignment_statement, $._ternary_condition],
    [$._ternary_condition, $._argument_expression],
    [$._ternary_condition, $._region_root_left, $._region_root_list_element],
    [$._operand_arm, $._dangling_operand, $._expression, $._ternary_condition],
    // A prefixed case pattern (`_prefixed_pattern`) vs the same atom as an
    // operand before a group (a tail, a pattern group).
    [$._prefixed_pattern, $._continuation_operand],
    // A prefixed property value (property_expression's leading arm) before
    // `#if`, vs a ternary-condition tail; inside a whole-value arm, vs an
    // operand-group or prefix arm.
    [$.property_expression, $._ternary_condition],
    [$.property_expression, $._operand_arm],
    [$.property_expression, $._operand_arm, $._dangling_operand, $._ternary_condition],
    // A nested tail in an arm that is an operand-group arm or a prefix arm
    // until the arm's end shows a dangling operator.
    [$._tail_item, $._dangling_tail_item],
    // Item 61: `Prop = #if X not • #endif` is a unary-only prefix arm or an
    // option member named `not`; what follows the #endif decides.
    [$.option_member, $._prefix_arm],
    // A typed right that is an operand group: `in #if X [1] • in` (typed
    // prefix arm) vs `[1] in ...` inside a general arm.
    [$._in_dangling_operand, $._continuation_operand],
    // B7b-1 var_names (Task 11): a variable declaration may now START with a #if
    // group (`#if X A #else B #endif , C: T;`, preproc_conditional_var_names), so
    // at a declaration start the same `#if` also opens the conditional of the
    // enclosing context. Reading 1: the context's own conditional
    // (preproc_conditional_var in a var_body; in a preproc_split_var_section_tail,
    // whose declarations are followed by body elements, the body-level kinds
    // below; the layout and actions sets are reached by a split var section
    // tail inside interface layout/actions bodies). Reading 2: the name group of the next declaration. Only the arm
    // content tells them apart (names and commas vs declarations or body
    // elements), and a run of empty arms (`#if A`, `#elif B`, `#endif`) reduces
    // before any content is seen, so LR(1) cannot choose: GLR explores both and
    // the content settles it. Where both readings complete -- an empty group
    // directly before a declaration in a var_body -- the group's dynamic
    // precedence (-1, strictConditionalList's groupDynamic) keeps the sibling
    // preproc_conditional_var, the tree that input had before. The generator
    // requires each set exactly as listed (one per enclosing body kind).
    [$.preproc_conditional_var, $.preproc_conditional_var_names],
    [$.preproc_conditional_var_names, $.preproc_conditional],
    [$.preproc_conditional_var_names, $.preproc_conditional, $.preproc_conditional_actions],
    [$.preproc_conditional_var_names, $.preproc_conditional_actions],
    [$.preproc_conditional_var_names, $.preproc_conditional, $.preproc_conditional_layout],
    [$.preproc_conditional_var_names, $.preproc_conditional_layout],
    [$.preproc_conditional_controladdin, $.preproc_conditional_var_names, $.preproc_conditional],
    [$.preproc_conditional_report, $.preproc_conditional_var_names, $.preproc_conditional],
    [$.preproc_conditional_xmlport, $.preproc_conditional_var_names, $.preproc_conditional],
    [$.preproc_conditional_query, $.preproc_conditional_var_names, $.preproc_conditional],
    // An empty #if/#endif (pragma-only, pragmas are extras) after a bodiless
    // field can attach either field-internally (preproc_pragma_only, then `{`
    // body) or at section level (preproc_conditional_fields). GLR explores both;
    // the field-internal path is the only one that doesn't orphan the body.
    [$.field_declaration],
    // A file-leading pragma-only #if/#endif before the namespace can read as
    // preproc_pragma_only or an empty preproc_conditional_object; GLR explores
    // both and the pragma-only path is the one that lets the namespace follow.
    [$.preproc_pragma_only, $.preproc_conditional_object],
    [$._property_value, $.option_member],
    [$.caption_value, $.option_member],
    // B7b-1d: a string then `#if`: a caption sub-field group, or the value with a
    // sibling group, an expression tail, an option member. The arm content decides.
    [$._property_value, $.caption_value, $.option_member, $._literal_value],
    [$._property_value, $.caption_value, $._literal_value],
    // A group's two forms (witnessed, all-empty) until an arm decides.
    [$._caption_subfields_w_g, $._caption_subfields_e_g],
    // ... and after a tail element, `#if` is more of the tail or the property's sibling group.
    [$._caption_subfields_t],
    [$._caption_subfields_e],
    // `'a', • #if`: the tail continues with a group, or a trailing comma ended the value.
    [$.caption_value],
    // B6: narrowing _expression_statement exposes the decision at `x := e • #if`:
    // continue the right-hand side (preproc_conditional_expression_tail) or end the
    // assignment and open a preproc_conditional_statement. Only the arm content
    // decides, so it stays a GLR fork; static precedence would commit first (see
    // _expression_continuation's comment for what that did). Since B7b-2 the
    // fork is `[assignment_statement, _expression]` (top of this array).
    [$.preproc_conditional, $.preproc_conditional_layout],
    [$.preproc_conditional, $.preproc_conditional_layout, $.preproc_conditional_layout_mixed],
    [$.preproc_conditional, $.preproc_conditional_layout_mixed],
    [$.preproc_conditional_layout, $.preproc_conditional_layout_mixed],
    [$.preproc_conditional, $.preproc_conditional_actions],
    // After an argument, a `#if` either CONTINUES it (preproc_conditional_expression_tail,
    // branches open with an operator) or supplies further arguments
    // (preproc_conditional_arguments, branches open with `,` or an argument).
    // Decided past the condition, so GLR explores both. Since B7b-2 the fork is
    // `[_expression, _argument_expression]` (top of this array).
    // A bodiless key header before a directive: a complete key_declaration, or
    // the header half of a preproc_split_key. Only the `{` after #endif decides.
    [$.preproc_split_key, $.key_declaration],
    // preproc_split_block_close_after_endif lets a block's statements run into
    // a `#endif` before its `end`, which every "begin left open at #endif" rule
    // also reads; and preproc_split_block_end_in_else lets a block end inside an
    // #else. GLR keeps the reading whose remaining structure completes.
    [$.statement_block, $._open_begin],
    [$.code_block, $._open_begin],
    [$.statement_block, $._preproc_begin_body_to_endif],
    [$._reopen_block, $.statement_block],
    [$.code_block, $._reopen_block],
    // D1 C2: _split_stmts_end stands in for the three rules it was factored out of
    // (preproc_split_else_begin_over_endif, preproc_split_if_then_begin, _preproc_end_guard),
    // here and in the seven-member set below.
    [$._split_stmts_end, $._preproc_end_branch],
    // Item 68: _preproc_end_branch_later is the first arm of preproc_split_code_block_end too,
    // so it joins these sets (here and in the seven-member set below); `#if stmts end ;` is
    // decided by the token after the `;` (a branch directive, or `end`/`else`).
    [$._split_stmts_end, $._preproc_end_branch_later, $._preproc_end_branch, $._preproc_branch_statement],
    [$._split_stmts_end, $._preproc_end_branch_later],
    // _reopen_block: `if E then begin …` left open at #endif, or a complete
    // if_statement among the reopened block's statements (retargeted for issue #44:
    // _semi_if_statement shares the if's prefix, so it joins the set).
    [$._preproc_if_header, $.if_statement, $._semi_if_statement],
    // After container body items a `#if` continues the body, or opens
    // preproc_split_container_reopen; the `}` after the condition decides.
    [$.layout_container_body],
    // preproc_split_open_statement. In case_body a `#if` may now open case
    // patterns or statements, and a case-else, so patterns and expressions meet;
    // everywhere else it overlaps the fixed-shape split rules, which win by
    // prec.dynamic when both complete. GLR decides all of these past the
    // condition. (The patterns/statement entries that stood here are covered by
    // the B7b-3 entries at the end of this list, which generate required.)
    [$._open_branch, $.case_else_branch],
    [$.preproc_split_open_statement, $._statement],
    [$._open_prefix, $.preproc_split_if_else_statement],
    [$.preproc_split_if_statement, $._open_prefix],
    // _open_branch: preproc_split_open_statement's branch reads the same prefix.
    // D1 C1: _split_if_begin_else_head stands in for preproc_split_if_then_begin_else_shared and
    // preproc_split_if_begin_else, the two rules it was factored out of (here and in the next set).
    [$._open_branch, $._preproc_split_then_begin_open, $._split_if_begin_else_head, $._preproc_branch_statement],
    // Inside a preprocessor branch a statement can be read as belonging to the
    // conditional or to an enclosing statement_block. The two were previously
    // indistinguishable because both used `repeat($._statement)` and tree-sitter
    // shared one generated repeat symbol; giving the conditional its own branch
    // content (which also admits a code_block) separates them and exposes the
    // ambiguity that was always there. GLR resolves it by which parse completes.
    [$._open_branch, $._preproc_split_then_begin_open, $._split_stmts_end, $._split_if_begin_else_head,
     $._preproc_end_branch_later, $._preproc_end_branch, $._preproc_branch_statement],
    [$.filter_value, $._literal_value],
    [$.filter_value, $._continuation_operand],
    [$._body_element, $._action_element],
    [$._body_element, $._layout_element],
    [$.modify_modification, $.modify_action_modification],
    [$._signed_integer, $.option_member],
    [$.option_member, $._literal_value],
    // `#if [A] •` before an arm or a body element (the header's attribute run is one
    // hidden rule since item 82, shared with a nested header group's arm).
    [$._body_element, $._attribute_run],
    [$._body_element, $._action_element, $._attribute_run],
    [$.page_field, $._field_header],
    // Fielded variant inherits the property-value ambiguity that the unfielded
    // `_namespaced_or_simple_ref` used to carry here.
    // `Prop = table Foo.Bar` is object_reference_value (unfielded ref) until
    // the '=' that would make it a tabledata_permission (fielded ref) appears,
    // so both dotted-name forms stay live across the dots.
    [$.addafter_modification, $.addafter_views_modification],
    [$.addbefore_modification, $.addbefore_views_modification],
    [$._report_body_element, $.preproc_conditional],
    [$._query_body_element, $.preproc_conditional],
    // area_section wraps its leading layout content in layout_body, but its
    // closing brace may be a preproc_split_brace_close (#if-led). GLR must
    // decide whether a #if continues layout_body or opens the split brace.
    [$.layout_body],
    [$.preproc_conditional_report, $.preproc_conditional],
    [$.preproc_conditional_query, $.preproc_conditional],
    [$._xmlport_body_element, $.preproc_conditional],
    [$.preproc_conditional_xmlport, $.preproc_conditional],
    // At value start `Order` / `Table` are the keyword (`order(descending)`,
    // `RunObject = Table X`) or a name (`Visible = Order = Order::X`) until
    // the next token. sorting_value's order-first arm carries prec.dynamic
    // for the one string both readings complete on.
    [$.order_keyword, $._value_start_keyword_name],
    [$.table_keyword, $._value_start_keyword_name],
    // `Prop = identifier . = ...` at value start: the identifier may open a
    // comparison, a where_condition / ml_value_pair (via _plain_name) or an
    // option list. GLR carries them all to the discriminating token. See _plain_name
    // for why value-start heads do not use _identifier_or_quoted. B5b: link_value left
    // the generic value start (it is keyed), and tree-sitter then reported
    // [_implementation_head, _plain_name] unnecessary, so it is gone. IMPL-01 did the
    // same for implementation_value: [_implementation_head, _continuation_operand,
    // _plain_name] and issue #47's [_implementation_head, _postfix_operand] are gone.
    [$._continuation_operand, $._plain_name],
    // Issues #48/#50: after `Database::KA.T` a `.` extends the qualified name or
    // opens a member call (`Database::KA.T.ToText()`); see database_reference.
    [$.database_reference, $._dotted_reference_name],
    [$._plain_name, $._identifier_or_quoted],
    // [preproc_conditional_link_values, preproc_conditional_permissions] stood here
    // (a link value starting with `table` against `table X = RIMD`). Gone in B5b: a
    // link list is reachable only under a keyed link name, a permission list never is.
    // `[$._single_pattern, $._expression]` used to live here and is GONE: the
    // separator fix made it unnecessary. It existed because a case pattern list
    // whose commas were optional could not be told apart from a single
    // expression mid-parse. Requiring the separator removes the ambiguity
    // outright, and tree-sitter now reports the declaration as unnecessary.
    // It was declared again later, and B6's narrowing of `_expression_statement`
    // made it unnecessary once more (2026-10-06), so the entry is absent.
    // Two `case_branch`/`preproc_split_case_branch` conflicts went the same way.
    //
    // The four-way [link_values, permissions, impl_values, table_relation]
    // conflict went the same way when the G3 two-way
    // [preproc_conditional_table_relation, _table_relation_whole_conditional]
    // was declared (itself gone since G8, see below; the hidden rule is
    // _property_value_conditional since G6).
    //
    // A property whose whole value is a #if (_property_value_conditional,
    // see _property_with_terminator_in_if) is one more reading of an empty or
    // directive-only branch.
    // [_permission_branch, _impl_value_branch] (a bare `,` opening a #if branch of a
    // permission or implementation list) stood here. Gone in IMPL-01, as the link
    // entries in B5b: an implementation list is reachable only under a keyed name.
    // The four G11 entries for _property_value_conditional_in_if (a whole value whose
    // `;` sits inside the arms) stood here; B11 replaced that rule by the generic
    // valueRunRules family and the entries below, and removed the G11/item 2 entries
    // that tree-sitter then reported unnecessary.
    // B11 (spec 2026-10-05 §3.2): after a complete value a `#if` opens a suffix
    // decoration (`Caption = 'a' #if X #endif ;`) or continues the value
    // (preproc_conditional_expression_tail, whose arms open with an operator); a lone
    // member is also an option_member. The arm content after the #if line decides.
    // Generator-required.
    [$._property_value, $._property_value_with_split],
    [$._property_value, $._property_value_with_split, $.option_member],
    [$._property_value, $._literal_value],
    [$._property_value, $.option_member, $._continuation_operand],
    [$._property_value, $.option_member, $._literal_value],
    // B11: a `#if` at a value site, or nested in a slot, is a directive-only empty group
    // (_empty_value_conditional, a decoration) until some arm holds a value or a `;`;
    // every core-bearing reading -- the `;`-after group's leading-gap tail, the generic
    // `;`-inside group's, the witnessed list openers, a list-internal conditional --
    // reads the same directive-only arms until then. Generator-required.
    [$._empty_value_conditional, $._generic_tail_lead],
    // B11: inside a group a slot is arm_t (value then `;`, or a terminated nested
    // group), arm_nt (a non-terminated nested group or sequence), a gap, or -- in the
    // `;`-after group -- an arm without its own `;` (_property_value_branch), until the
    // `;`, the nested group's #endif or the next directive. At the property site the
    // `;`-inside groups and the `;`-after group (whose non-witness slots,
    // _property_value_gap, are the same arm_t / arm_nt / gap) read the same slots until
    // an arm without `;` appears or the run ends. Generator-required.
    [$._generic_arm_t, $._generic_arm_nt, $._generic_tail_lead],
    [$._generic_arm_t, $._generic_arm_nt, $._generic_tail_10],
    [$._generic_arm_nt, $._generic_tail_10],
    [$._empty_value_conditional, $._generic_arm_t, $._generic_arm_nt, $._generic_group_nt, $._property_value_gap, $._property_value_branch],
    [$._generic_group_t, $._generic_group_nt, $._property_value_gap],
    [$._generic_group_nt, $._property_value_gap],
    [$._empty_value_conditional, $._property_value_gap],
    [$._generic_tail_lead, $._property_value_gap],
    [$._generic_arm_t, $._generic_arm_nt, $._generic_tail_lead, $._property_value_gap, $._property_value_branch],
    // B11: at a value start, an all-absent #if is a decoration; at the hosts with no
    // decoration slot (permissions_property, the split Permissions heads and tail;
    // option_type's own list since B7b-1e) it opens a list (_permission_empty_conditional);
    // everywhere it reads the same directives as
    // the witnessed openers' leading-gap tails (_permission_open_lead,
    // _impl_value_open_lead) and the generic groups' until an arm, a list element or
    // the property's end. Emptiness is recursive (_impl_value_empty_conditional,
    // nested). Generator-required.
    [$._empty_value_conditional, $._permission_empty_conditional],
    [$._empty_value_conditional, $._impl_value_empty_conditional],
    [$._permission_empty_conditional, $._permission_open_lead],
    [$._impl_value_empty_conditional, $._impl_value_open_lead],
    // B11: inside a witnessed list opener (listOpenerRules), a branch is witnessed
    // (_branch_w / _seq_w: an element, a `,` or a `;`) or all-absent until that token;
    // the opener and the plain list both read the run before a #if; a one-member
    // branch is also an option_member_list; the two slot-less empty-open lists read
    // the same conditional until its end. Generator-required.
    [$._permission_branch_w, $.option_member_list],
    [$._permission_empty_conditional, $._permission_open_conditional, $._permission_branch_w, $._permission_seq_w],
    [$.tabledata_permission_list, $._permission_seq_w],
    // Item 23: after a group whose arms carry the `;`, a #if is more of the list or the
    // next body element; only its content decides (see _permission_more).
    [$.tabledata_permission_list],
    [$._permission_list_empty_open],
    [$._impl_value_open_conditional, $._impl_value_seq_w],
    [$.implementation_value_list, $._impl_value_seq_w],
    [$._impl_value_empty_conditional, $._impl_value_open_conditional, $._impl_value_seq_w],
    [$._permission_open_conditional, $._permission_branch_w, $._permission_seq_w],
    [$._permission_list_empty_open, $._permission_list_empty_any],
    // B11 (§4.3): after a non-terminated group the run either continues (a sequence
    // step) or the property ends there and the `#if` is body content; a step is the
    // last one or not until the token after its #endif. Every step carries
    // prec.dynamic(1), so when both complete the longer sequence wins.
    [$._generic_sequence_in, $._generic_in_core],
    [$._generic_seq_step_nt, $._generic_seq_step_last],
    // A link list OPENED by a #if (`SubPageLink = #if X A = field(B), #endif
    // B = field(A);`): before the directive the arm is both a whole value's
    // link_value_list and a list-internal _link_value_branch. G11: both now
    // carry prec 6, so GLR keeps both and the text after #endif decides.
    [$.link_value_list, $._link_value_branch],
    // B11 spike 2 (link), the same readings as the generic family's entries above.
    // All generator-required.
    // Sequence continuation (§4.3): after a non-terminated group the run continues or the
    // property ends there; a step is the last one or not until the token after its #endif.
    [$._link_sequence_in, $._link_in_core],
    [$._link_seq_step_nt, $._link_seq_step_last],
    // Slot kind: arm_t / arm_nt / gap / (`;`-after group) a gap slot, until the `;`, the
    // nested group's #endif or the next directive.
    [$._link_arm_t, $._link_arm_nt, $._link_tail_10],
    [$._link_arm_t, $._link_arm_nt, $._link_tail_lead],
    [$._link_arm_nt, $._link_tail_10],
    [$._link_arm_t, $._link_arm_nt, $._link_tail_lead, $._link_after_gap],
    // `;` inside against `;` after (§3.1 placement is decided by arm termination): a group
    // whose slots so far all end in `;` is a `;`-inside group or the gap prefix of a
    // `;`-after group until an arm without `;` appears or the group ends.
    [$._link_group_t, $._link_group_nt, $._link_after_gap],
    [$._link_group_nt, $._link_after_gap],
    [$._link_tail_lead, $._link_after_gap],
    // Directive-only empty against core-bearing (§4.1 witness): a #if is a decoration
    // until some arm holds a value or a `;`; for link also a list element conditional
    // (step 3), which reads directive-only arms the same way.
    [$._link_arm_t, $._link_arm_nt, $._link_group_nt, $._link_after_gap, $._empty_value_conditional],
    [$._link_tail_lead, $._link_after_lead, $._empty_value_conditional, $.preproc_conditional_link_values],
    [$._empty_value_conditional, $.preproc_conditional_link_values],
    [$._link_after_gap, $._empty_value_conditional],
    [$._link_tail_lead, $._empty_value_conditional],
    [$._link_after_lead, $.preproc_conditional_link_values],
    // OptionMembers (B13, item 37): the link family's readings again, the list element
    // group being _option_values_conditional. All generator-required.
    [$._option_values_sequence_in, $._option_values_in_core],
    [$._option_values_seq_step_nt, $._option_values_seq_step_last],
    [$._option_values_arm_t, $._option_values_arm_nt, $._option_values_tail_10],
    [$._option_values_arm_t, $._option_values_arm_nt, $._option_values_tail_lead],
    [$._option_values_arm_nt, $._option_values_tail_10],
    [$._option_values_arm_t, $._option_values_arm_nt, $._option_values_tail_lead, $._option_values_after_gap],
    [$._option_values_group_t, $._option_values_group_nt, $._option_values_after_gap],
    [$._option_values_group_nt, $._option_values_after_gap],
    [$._option_values_tail_lead, $._option_values_after_gap],
    // A group arm holding one member is a whole value's (the `;`-after group, each arm the
    // flat value) or a list element group's, until the token after #endif.
    [$._option_values_property_value, $.option_member],
    [$._option_values_list, $._option_values_rest],
    [$._option_values_lone, $.option_member],
    [$._option_values_arm_t, $._option_values_arm_nt, $._option_values_group_nt, $._option_values_after_gap, $._empty_value_conditional],
    [$._option_values_tail_lead, $._option_values_after_lead, $._empty_value_conditional, $._option_values_conditional],
    [$._empty_value_conditional, $._option_values_conditional],
    [$._option_values_after_gap, $._empty_value_conditional],
    [$._option_values_tail_lead, $._empty_value_conditional],
    [$._option_values_after_lead, $._option_values_conditional],
    // B7b-1e: an option type ends where its host goes on: at a parameter, a return type or an
    // interface procedure's return type a #if (or a keyword such as `local`) after a member is
    // more of the list or the host's next item, and the arm's content decides; the witnessed
    // and the all-empty list group read the same directives until an arm.
    [$._option_type_members],
    [$._option_type_more],
    [$._option_type_group_w, $._option_type_group_e],
    // The keyed `;`-after families (ML, Namespaces, CalcFormula, TableRelation; B11 §3.1
    // steps 2 and 4): the same readings, one family each, listed by keyedRunConflicts
    // with their comments.
    // B7b-1c: after a pair list element a #if is more of the list (a further group) or
    // the value's trailing decoration, and at the value start the list group is the
    // family's whole-value groups' competitor; the arm content and the token after
    // #endif decide. All generator-required.
    [$._ml_pairs_t],
    [$._ml_pairs_e],
    [$.ml_value_list, $._ml_pairs_r],
    [$._ml_tail_lead, $._ml_after_lead, $._empty_value_conditional, $.preproc_conditional_ml_pairs],
    [$._empty_value_conditional, $.preproc_conditional_ml_pairs],
    [$._ml_after_lead, $._empty_value_conditional, $.preproc_conditional_ml_pairs],
    [$._namespace_pairs_t],
    [$._namespace_pairs_e],
    [$.namespace_value_list, $._namespace_pairs_r],
    [$._namespaces_tail_lead, $._namespaces_after_lead, $._empty_value_conditional, $.preproc_conditional_namespace_pairs],
    [$._empty_value_conditional, $.preproc_conditional_namespace_pairs],
    [$._namespaces_after_lead, $._empty_value_conditional, $.preproc_conditional_namespace_pairs],
    // (afterLeadEmpty: the after_lead / empty-group reading is in the three-way entries above)
    ...keyedRunConflicts($, '_ml', $._ml_property_value, { afterLeadEmpty: false }),
    ...keyedRunConflicts($, '_namespaces', $._namespaces_property_value, { afterLeadEmpty: false }),
    ...keyedRunConflicts($, '_calc_formula', $._calc_formula_value),
    // TableRelation: its after_lead / empty-group reading is subsumed by the
    // conditional-head entries below (reported unnecessary)
    ...keyedRunConflicts($, '_table_relation', $._table_relation_property_value, { afterLeadEmpty: false }),
    // IMPL-01: the keyed Implementation family. keyedRunConflicts without the `;`-after
    // sequence entries: like the generic family it has no _sequence_after, since a pair
    // list continues across groups through its own element conditionals.
    [$._implementation_sequence_in, $._implementation_in_core],
    [$._implementation_seq_step_nt, $._implementation_seq_step_last],
    [$._implementation_arm_t, $._implementation_arm_nt, $._implementation_tail_10],
    [$._implementation_arm_t, $._implementation_arm_nt, $._implementation_tail_lead],
    [$._implementation_arm_nt, $._implementation_tail_10],
    [$._implementation_arm_t, $._implementation_arm_nt, $._implementation_tail_lead, $._implementation_after_gap, $._implementation_after_branch],
    [$._implementation_group_t, $._implementation_group_nt, $._implementation_after_gap],
    [$._implementation_group_nt, $._implementation_after_gap],
    [$._implementation_tail_lead, $._implementation_after_gap],
    [$._implementation_arm_t, $._implementation_arm_nt, $._implementation_group_nt, $._implementation_after_gap, $._implementation_after_branch, $._empty_value_conditional],
    [$._implementation_after_gap, $._empty_value_conditional],
    [$._implementation_tail_lead, $._empty_value_conditional],
    // a #if at the value start: a decoration, a `;`-inside or `;`-after group, or the
    // list's own opener, until an arm's content
    [$._implementation_tail_lead, $._implementation_after_lead, $._empty_value_conditional, $._impl_value_open_lead],
    [$._implementation_tail_lead, $._implementation_after_lead, $._empty_value_conditional, $._impl_value_empty_conditional, $._impl_value_open_lead],
    [$._implementation_after_lead, $._empty_value_conditional, $._impl_value_open_lead],
    [$._implementation_after_lead, $._empty_value_conditional, $._impl_value_empty_conditional, $._impl_value_open_lead],
    // _property_whole_value_in_if at an action area (G11, item 17): there a
    // #if after `Name =` also opens an option-member list. Generator-required
    // (not needed for the assembly_body host alone, measured).
    // A keyed TableRelation value that starts with #if (B5) has two readings until
    // the token after #endif: the whole-value wrapper (B5's _table_relation_whole_conditional,
    // since B11 the family's groups) or the relation's conditional head
    // (preproc_conditional_table_relation) with a shared `else` tail, which alc accepts (Task 1 probe
    // tools/alc_probe/cases/table-relation-keying/decide-value-start-if-continuation.al;
    // spec 2026-10-04 rev 4 item 3). Both generator-required, one per level:
    // the arm content (whole-value arm _table_relation_head vs conditional-head arm
    // table_relation_expression) ...
    [$._table_relation_head, $.table_relation_expression],
    // ... and the #elif repeat. B11: the whole-value wrapper is now the family's groups
    // (valueRunRules / afterGroupRules), so the conditional head meets each of them, and
    // the directive-only empty group, until the arm content or the token after #endif.
    [$._table_relation_tail_lead, $._table_relation_after_lead, $._empty_value_conditional, $.preproc_conditional_table_relation],
    [$._empty_value_conditional, $.preproc_conditional_table_relation],
    [$._table_relation_after_lead, $._empty_value_conditional, $.preproc_conditional_table_relation],
    // Item 78: after a conditional head's shared where, a #if opens a group of else arms or
    // ends the value (an empty group is a decoration) until the arm content; where the host
    // also takes the `;`-inside split, that reading too.
    [$._table_relation_rooted],
    [$._table_relation_rooted, $._table_relation_keyed_split],
    // Item 84: after a where, `#if Y else C;` opens item 78's group or a complete group with
    // a `;`-only arm until a later arm shows which.
    [$._table_relation_else_arm, $._table_relation_else_t_else],
    // An option-member list OPENED by a #if (`OptionMembers = #if X A,
    // #endif B, C;`, G11 item 2): at value start a #if may now also open
    // preproc_conditional_option_members, one more reading of an empty or
    // list-shaped arm beside every conditional above, and before the directive
    // an arm `A,` is both a whole value's option_member_list and an
    // _option_members_branch.
    [$.option_member_list, $._option_members_branch],
    // B11 §3.1 step 3 (the entirely conditional OptionMembers list): its leader
    // (_option_members_run_open, witnessed by an arm with a `,`) is one more reading of
    // every value-start #if above, and of the G11 opener, until an arm, a list element
    // or the token after #endif; a branch with a `,` (_option_members_branch_c: blank
    // slots, `A,`) is also a whole-value arm's option_member_list, or a permission
    // branch opening with `,`, until the directive or the next token.
    // The entries with _option_members_run_open replace the same entries without it.
    // All generator-required. (IMPL-01 dropped the implementation-list readings: the
    // list is reachable only under a keyed Implementation name.)
    [$._empty_value_conditional, $._generic_tail_lead, $._property_value_conditional_lead, $._permission_empty_conditional, $._permission_open_lead, $._option_members_open_conditional, $._option_members_run_open],
    [$._empty_value_conditional, $._generic_tail_lead, $._property_value_conditional_lead, $._permission_open_lead, $._option_members_open_conditional, $._option_members_run_open],
    [$._empty_value_conditional, $._property_value_conditional_lead, $._permission_empty_conditional, $._permission_open_lead, $._option_members_open_conditional, $._option_members_run_open],
    [$._empty_value_conditional, $._property_value_conditional_lead, $._permission_open_lead, $._option_members_open_conditional, $._option_members_run_open],
    // Item 66: at a property value, `Prop = #if X #else A • #if`: a prefix arm
    // whose operand takes tail items (`_dangling_operand`) vs the arm's whole
    // value (`_expression`, or `property_expression` after a leading prefix)
    // vs a ternary-condition tail, until the operator after the operand.
    [$._dangling_operand, $._expression, $._ternary_condition],
    [$.property_expression, $._dangling_operand, $._ternary_condition],
    [$.option_member_list, $._option_members_branch, $._option_members_run_open],
    [$._option_members_branch, $._option_members_run_open],
    [$.option_member_list, $._option_members_branch_c],
    [$._permission_branch_w, $.option_member_list, $._option_members_branch_c],
    // A whole-value arm is one _property_value (G8), so a list arm ending in a
    // directive (`A, B #else`) is also a link, permission or implementation
    // branch until the directive, and a permission/implementation list arm is
    // also that conditional's branch. Generator-required, all five (seven until
    // B5b removed the link-only readings). They
    // subsume the two G3 entries that stood here, which tree-sitter now
    // reports as unnecessary. B11: four of the five moved to the witnessed openers'
    // branches (_permission_branch_w, _impl_value_branch_w, below) once a list opened
    // by a #if needed one; the plain-branch entries were then reported unnecessary.
    // IMPL-01: the last one, [preproc_conditional_permissions,
    // preproc_conditional_impl_values], went too (the implementation list is keyed).
    [$.preproc_conditional_controladdin, $.preproc_conditional],
    [$.procedure, $.interface_procedure_suffix],
    // Issue #46: an interface header in a split group, all interfaces or mixed kinds.
    [$._object_header, $.preproc_split_declaration],
    // _procedure_tail (and its _procedure_regular_tail arm) is the text after a
    // signature, shared by procedure and preproc_split_procedure. It inherits
    // procedure's `procedure P();` vs interface_procedure ambiguity, hence
    // these counterparts of the procedure entries. All generator-required.
    [$._procedure_regular_tail, $.interface_procedure_suffix],
    [$._procedure_tail, $._procedure_regular_tail, $._procedure_header, $.interface_procedure_suffix],
    [$._procedure_tail, $._procedure_regular_tail, $._procedure_header],
    [$._procedure_tail, $._procedure_regular_tail, $.interface_procedure_suffix],
    [$._procedure_regular_tail, $._procedure_header, $.interface_procedure_suffix],
    [$._procedure_regular_tail, $._procedure_header],
    [$.procedure, $._procedure_header, $.interface_procedure_suffix],
    [$._procedure_header, $.interface_procedure_suffix],
    [$.procedure, $._procedure_header],
    [$.procedure, $._procedure_header, $.interface_procedure],
    [$.preproc_conditional_case, $.preproc_split_case_branch, $.preproc_conditional_case_patterns],
    // Was [$._preproc_guard_block, $._statement]; splitting the terminator out
    // of `_statement` moved this reduction to `_statement_inner`, so the entry
    // is retargeted rather than added to. Guard-block terminator vs statement
    // terminator: `#if C  stmt; if X then  #endif  shared;`
    [$._preproc_guard_block, $._statement_inner],
    // NOTE: `[$.if_statement, $._if_statement_no_else]` used to sit here, labelled
    // "dangling-else in case branches". The generator reported it as an
    // UNNECESSARY conflict on every run -- no LR conflict requires it any more,
    // because the then-branch restructure moved that ambiguity onto the
    // `[$.if_statement, $._then_branch]` entry below, which is still required
    // (generation fails without it). The RULE `_if_statement_no_else` stays:
    // `_case_body_branch` needs it so the case's `else` cannot bind to an
    // inner if.
    // if_statement hangs its `else` off `_then_branch_open` directly, while
    // `_if_statement_no_else` and the preproc_split_if_* rules take the whole
    // `_then_branch`. After a then-branch that could be either, only the NEXT
    // token says which — LR cannot see that far, so GLR explores both and the
    // lookahead settles it. Required: generation fails without it. (This
    // replaces the old [$._then_branch, $._then_branch_no_semi] entry, which
    // was the same ambiguity between the pre-restructure then-branch variants.)
    [$.if_statement, $._then_branch],
    // The same decision where issue #44's _semi_if_statement shifts the `else` too:
    // no new fork, both ifs shift into one state.
    [$.if_statement, $._then_branch, $._semi_if_statement],
    // Deferred item 67: in a body slot a `#if` opens either a decoration before the body
    // (_stmt_empty_group, every arm empty) or the body itself (preproc_conditional_statement);
    // empty arms read the same, so only the content, or the token after #endif, decides.
    [$._stmt_empty_group, $.preproc_conditional_statement],
    // statement_block vs preproc_split_code_block_end after the statement run
    [$.statement_block],
    // var_body run terminates at the following begin (no closing delimiter)
    [$.var_body],
    // `_else_begin_block` ends in `optional(';')`, and in
    // preproc_split_if_then_begin_else_shared it is the LAST element of the
    // rule — so a trailing `;` can read either as that optional or as a
    // following `empty_statement`. Its sibling preproc_split_if_then_begin has
    // no such ambiguity because `preproc_endif` anchors the tail.
    //
    // A declared conflict rather than prec.right, per the note on
    // test/corpus/preproc_arg_continuation_test.txt: prec.right commits before
    // the deciding token is in sight, and doing that here would silently prefer
    // one reading of every `end else begin … end;` in the corpus.
    [$._else_begin_block],
    // `_preproc_end_guard` now allows statements AFTER its `end [;]`, and
    // `empty_statement` is itself just `';'` — so the semicolon terminating the
    // end can equally start the statement run that follows it. GLR explores
    // both; the reading that consumes the `;` as the terminator is the one that
    // lets the rest of the branch reduce.
    [$._preproc_end_guard, $.empty_statement],
    // The split report-dataitem rules place a second `report_body` run after a
    // first one (either side of a directive), and `report_body` is a repeat1
    // with no closing delimiter of its own — so at each element boundary the
    // parser cannot yet know whether the run continues or a new one begins.
    // GLR decides it at the directive.
    [$.report_body],
    // After a dataitem closed by a preproc_split_report_brace_close, a further `#if` group is
    // another close of the same dataitem, or the enclosing body's.
    [$.report_dataitem],
    // ([$.case_body] stood here, for preproc_split_case_statement_end's dangling
    // `pattern :` after a repeat1 body; since item 22 that body is the hidden
    // _case_body_items and the generator reports the conflict unnecessary.)
    // In `pattern : #if <statement> …`, that first statement can be the split
    // branch's BODY (_case_body_branch) or an ordinary statement of the run
    // that follows the case. Nothing before the `end` distinguishes them.
    [$._statement, $._case_body_branch],
    // B7b-3 spec 4.1: in case_body an arm's lone `;` is the case group's
    // empty_statement (preproc_conditional_case) or a statement of
    // preproc_split_open_statement's branch, which must end in an open prefix.
    // Only what follows the run (`#endif` vs `if E then`) decides it.
    [$._statement, $._case_group_item],
    // B7b-3 spec 4.2.1: a `#if` inside a case group's arm opens a nested
    // preproc_conditional_case, a split branch's pattern group, or (when the
    // outer `#if` is preproc_split_open_statement's) a statement conditional;
    // with an empty first arm all four read `#if … #elif` alike.
    [$.preproc_conditional_statement, $.preproc_conditional_case, $.preproc_split_case_branch, $.preproc_conditional_case_patterns],
    // Same prefix, completed: `#if #if #endif ;` -- the inner empty group is a
    // nested preproc_conditional_case of a case arm, or a statement of
    // preproc_split_open_statement's branch.
    [$.preproc_conditional_statement, $.preproc_conditional_case],
    // ... or a split branch's empty pattern group (`#if #endif 1:` in an arm).
    [$.preproc_conditional_case, $.preproc_conditional_case_patterns],
    // B7b-3 spec 4.2.2: after a branch body an empty `#if … #endif` is a
    // decoration (a `;` of this branch follows) or a sibling
    // preproc_conditional_case (no `;` follows). Only the token after
    // `#endif` decides, so GLR keeps both; prec.right would shift every empty
    // group and ERROR on `1: X #if A #endif 2: Y;`.
    [$.case_branch],
    // One level deeper (`#if #if #if #endif #elif` in case_body): the
    // innermost empty group is a nested preproc_conditional_case, a pattern
    // group, or a statement conditional of preproc_split_open_statement.
    [$.preproc_conditional_statement, $.preproc_conditional_case, $.preproc_conditional_case_patterns],
    // The [$.case_branch] decision in the two split hosts: an empty group after
    // the shared body is a decoration (the host's `;` follows) or a sibling
    // preproc_conditional_case (it does not).
    [$.preproc_split_case_branch],
    [$.preproc_split_case_extended],
    // Deferred item 50: the same decision in the split case's end branch, whose
    // sibling groups stand inside the rule, before the case's `end`. With both
    // readings in one rule an empty group after the body is a decoration or a
    // sibling group (or, nested, a pattern group) until the token after
    // `#endif` (`;` vs anything else); GLR keeps them, the three sets below.
    [$.preproc_conditional_case, $._case_empty_group],
    [$.preproc_conditional_case, $._case_empty_group, $.preproc_split_case_branch, $.preproc_conditional_case_patterns],
    [$.preproc_conditional_case, $._case_empty_group, $.preproc_conditional_case_patterns],
    // Deferred item 47: preproc_split_case_branch's `_case_pattern` step has no
    // static prec, so `#if 1, #endif • 2` (a split branch's pattern group, or a
    // pattern group opening an ordinary branch's patterns) is a GLR decision.
    [$.preproc_split_case_branch, $.preproc_conditional_case_patterns],
  ],

  // Trivial pass-through wrappers — macro-substituted to drop a layer of indirection.
  inline: $ => [
    $._field_source,
    // item 77: a wrapper reduction would conflict with _procedure_preamble at `#elif`
    $._procedure_header_arm,
    $._procedure_preamble_arm,
    $._trigger_preamble_arm,
  ],

  rules: {
    source_file: $ => seq(
      // BC wraps file-leading `#pragma warning disable` in `#if not CLEANxx`
      // before the namespace. Pragmas are extras, so this block is pragma-only.
      repeat($.preproc_pragma_only),
      optional($.namespace_declaration),
      repeat(choice(
        $.using_statement,
        $._object,
        $.preproc_conditional_object,
      )),
    ),

    // Preprocessor conditional wrapping entire objects or using statements
    preproc_conditional_object: $ => seq(
      $.preproc_if,
      optional($.namespace_declaration),
      repeat(choice($.using_statement, $._object, $.preproc_conditional_object)),
      repeat(seq(
        $.preproc_elif,
        optional($.namespace_declaration),
        repeat(choice($.using_statement, $._object, $.preproc_conditional_object)),
      )),
      optional(seq(
        $.preproc_else,
        optional($.namespace_declaration),
        repeat(choice($.using_statement, $._object, $.preproc_conditional_object)),
      )),
      $.preproc_endif,
    ),

    // --- Namespace / Using ---

    namespace_declaration: $ => seq(
      $.namespace_keyword,
      field('name', $.namespace_name),
      ';'
    ),

    using_statement: $ => seq(
      $.using_keyword,
      field('namespace', $.namespace_name),
      ';'
    ),

    namespace_name: $ => prec.right(seq(
      $.identifier,
      repeat(seq('.', $.identifier))
    )),

    // --- Object types ---

    _object: $ => choice(
      $.table_declaration,
      $.tableextension_declaration,
      $.page_declaration,
      $.pageextension_declaration,
      $.pagecustomization_declaration,
      $.codeunit_declaration,
      $.report_declaration,
      $.reportextension_declaration,
      $.query_declaration,
      $.xmlport_declaration,
      $.enum_declaration,
      $.enumextension_declaration,
      $.interface_declaration,
      $.controladdin_declaration,
      $.dotnet_declaration,
      $.profile_declaration,
      $.profileextension_declaration,
      $.permissionset_declaration,
      $.permissionsetextension_declaration,
      $.entitlement_declaration,
      $.preproc_split_declaration,
    ),

    // Preprocessor-split object declaration:
    // #if ... codeunit 1 "Name" implements A #else codeunit 1 "Name" implements B #endif { body }
    // Also handles nested: #if A header1 #else #if B header2 #else header3 #endif #endif { body }
    // Several groups in a row are the headers of one object, each for its own build:
    // #if A header1 #endif #if not A header2 #endif { body }
    // Issue #46: header groups of interfaces only have an interface's body (bodiless procedures);
    // groups that mix kinds (alc accepts `#if X codeunit 1 A #else interface B #endif { }`) keep
    // the plain one. Which it is shows only at the last arm, so both readings run until then.
    preproc_split_declaration: $ => prec(25, choice(
      seq(repeat1(splitHeaders($, $._object_header)), $._declaration_body_block),
      prec.dynamic(1, seq(repeat1(splitHeaders($, $._interface_header)), $._interface_body_block)),
      // Each arm opens the body: #if A header1 { #else header2 { #endif body }
      seq(armGroup($, $._object_header_open), optional(field('body', $.declaration_body)), '}'),
    )),

    // Object header without body (used in preproc split declarations)
    _object_header: $ => choice(
      ...objectHeaders($),
      // preproc_split_declaration's own precedence, or its all-interface reading wins statically
      // and `#if X interface A #else codeunit 1 B #endif { }` ERRORs.
      prec(25, $._interface_header),
    ),
    // A header with its `{`. A rule of its own: written into each arm it costs 650 states more.
    _object_header_open: $ => seq(choice(...objectHeaders($)), '{'),

    // Parts of one object's header in #if arms (nameSlot, idNameSlot, extendsSlot).
    preproc_conditional_object_name: $ => armGroup($, field('object_name', $._identifier_or_quoted)),
    preproc_conditional_object_id_name: $ => armGroup($, seq(field('object_id', $.integer), field('object_name', $._identifier_or_quoted))),
    preproc_conditional_base_clause: $ => armGroup($, extendsBase($, 'tableextension')),
    _preproc_conditional_named_base_clause: $ => armGroup($, extendsBase($, 'permissionsetextension')),

    // The base of an extension chosen by #if (_base_slot). The second takes no number.
    preproc_conditional_base_object: $ => armGroup($, field('base_object', _base_object($, 'tableextension'))),
    _preproc_conditional_named_base: $ => armGroup($, field('base_object', _base_object($, 'permissionsetextension'))),

    // --- With ID, no extends ---

    table_declaration: _object_with_id('table'),
    // Issue #19: content-only body node under `body` field for textobject
    // queries. Delimiters `{` `}` stay on the declaration; the declaration_body node
    // spans exactly the content (no braces) so Helix `@class.inside` can capture
    // a single node. declaration_body uses repeat1 (tree-sitter forbids a named rule
    // that matches the empty string), so it is wrapped in optional(): an empty
    // `{ }` emits NO body node. Consumers must tolerate the missing node.
    page_declaration: $ => seq(
      $.page_keyword,
      idNameSlot($),
      $._declaration_body_block
    ),
    declaration_body: $ => repeat1($._body_element),
    report_declaration: _object_with_id('report'),
    query_declaration: _object_with_id('query'),
    xmlport_declaration: _object_with_id('xmlport'),
    permissionset_declaration: _object_with_id('permissionset'),

    // --- With ID + optional implements ---

    codeunit_declaration: $ => seq(
      $.codeunit_keyword,
      idNameSlot($),
      optional($.implements_clause),
      $._declaration_body_block
    ),

    enum_declaration: $ => seq(
      $.enum_keyword,
      idNameSlot($),
      optional($.implements_clause),
      $._declaration_body_block
    ),

    // --- With ID + extends ---

    tableextension_declaration: _extension_with_id('tableextension'),
    pageextension_declaration: _extension_with_id('pageextension'),
    reportextension_declaration: _extension_with_id('reportextension'),
    enumextension_declaration: _extension_with_id('enumextension'),
    permissionsetextension_declaration: _extension_with_id('permissionsetextension'),

    // --- Without ID ---

    controladdin_declaration: $ => seq(
      $.controladdin_keyword,
      nameSlot($),
      '{',
      optional(field('body', $.controladdin_body)),
      '}'
    ),
    controladdin_body: $ => repeat1(choice($._body_element, $.interface_procedure, $.preproc_conditional_controladdin)),

    // Preprocessor conditional inside controladdin bodies (needs interface_procedure support)
    preproc_conditional_controladdin: $ => seq(
      $.preproc_if,
      repeat(choice($._body_element, $.interface_procedure, $.preproc_conditional_controladdin)),
      repeat(seq(
        $.preproc_elif,
        repeat(choice($._body_element, $.interface_procedure, $.preproc_conditional_controladdin)),
      )),
      optional(seq(
        $.preproc_else,
        repeat(choice($._body_element, $.interface_procedure, $.preproc_conditional_controladdin)),
      )),
      $.preproc_endif,
    ),
    profile_declaration: _object_without_id('profile'),
    entitlement_declaration: _object_without_id('entitlement'),

    // --- Without ID + extends ---

    profileextension_declaration: _extension_without_id('profileextension'),

    // --- Interface (without ID, optional extends) ---

    interface_declaration: $ => seq($._interface_header, $._interface_body_block),
    // Shared by interface_declaration and a header torn across #if arms (issue #46).
    _interface_header: $ => seq(
      $.interface_keyword,
      nameSlot($),
      optional(seq(
        $.extends_keyword,
        // B7b-1 strict list (issue #43): parents are a comma list that accepts #if groups at any
        // separator, as `implements` does; the body is inlined, the item is fielded here.
        // alc accepts an empty list (`interface I extends { }`, unlike `implements { }`, AL0107).
        optional(seq(...strictListBody($, 'extends', ',')))
      )),
      // NOTE: there is deliberately no `Access = X` clause here. AL writes
      // interface access as a BODY PROPERTY (`interface I { Access = Internal; }`),
      // which the generic `property` rule already handles. The header form was
      // accepted here until 4.0.0 and carried a field('access_value', ...) that
      // no valid AL could ever populate — 0 occurrences in BC.History's 15,358
      // files, and alc 18.0.33 rejects both spellings outright:
      //   interface I Access = Internal { }            -> AL0104 "'{' expected"
      //   interface I extends B access = Internal { }  -> AL0104 "',' expected"
      // Keeping it turned a compiler error into a clean parse and left a
      // permanently-empty field in node-types.json. See
      // test/corpus/interface_access_negative_test.txt, which pins the ERROR.
    ),
    _interface_body_block: $ => seq(
      '{',
      optional(field('body', $.interface_body)),
      '}'
    ),
    ...strictConditionalList('extends', $ => field('extends_interface', _object_name_ref($)), ','),
    interface_body: $ => repeat1(choice($._body_element, $.interface_procedure)),

    // --- Pagecustomization (without ID, uses customizes) ---

    pagecustomization_declaration: $ => seq(
      $.pagecustomization_keyword,
      nameSlot($),
      $.customizes_keyword,
      field('target_page', $._identifier_or_quoted),
      $._declaration_body_block
    ),

    // --- Dotnet (no ID, no name) ---

    dotnet_declaration: $ => seq(
      $.dotnet_keyword,
      '{',
      optional(field('body', $.dotnet_body)),
      '}'
    ),
    dotnet_body: $ => repeat1($.assembly_declaration),

    // --- Implements clause ---

    // B7b-1: the interface list accepts #if groups at any separator. A raw
    // interface outside a group is `interface:` here; one inside an arm is
    // `interface:` on preproc_conditional_implements, so `interface` is no
    // longer required on this node (a list may consist of groups only).
    implements_clause: $ => seq(
      $.implements_keyword,
      ...strictListBody($, 'implements', ','),
    ),
    ...strictConditionalList('implements', $ => field('interface', _object_name_ref($)), ','),

    // =====================================================================
    // Body elements — all sections/declarations that can appear in object bodies
    // =====================================================================

    _body_element: $ => choice(
      $.property,
      alias($.permissions_property, $.property),
      $.preproc_split_permissions_property,
      alias($._property_with_terminator_in_if, $.property),
      $.empty_statement,
      // Table internals
      $.fields_section,
      $.keys_section,
      $.fieldgroups_section,
      // Enum values
      $.enum_value_declaration,
      // Labels
      $.labels_section,
      // Page layout & actions
      $.layout_section,
      $.actions_section,
      $.views_section,
      $.analysisviews_section,
      // Report sections
      $.dataset_section,
      $.requestpage_section,
      $.rendering_section,
      // Query sections
      $.elements_section,
      // XMLport sections
      $.schema_section,
      // DotNet internals
      $.assembly_declaration,
      // Code structure
      $.procedure,
      $.trigger_declaration,
      $.var_section,
      $.attribute_item,
      // Issue #52: an attribute whose brackets are cut by #if
      $.preproc_split_attribute,
      // ControlAddIn event declarations
      $.event_declaration,
      // Preprocessor-split procedure: header variants in #if/#else, shared body
      $.preproc_split_procedure,
      // Preprocessor-split procedure preamble: header+var in #if/#else, shared body after #endif
      $.preproc_split_procedure_preamble,
      $.preproc_split_trigger_preamble,
      // Preprocessor conditionals
      $.preproc_conditional,
      // A conditional that continues the preceding var section AND then
      // starts the procedures that follow it
      $.preproc_split_var_section_tail,
      // Extension modifications (table/page extensions)
      $.modify_modification,
    ),

    // =====================================================================
    // Properties
    // =====================================================================

    // --- Generic property: Name = Value ; ---
    // The scanner's PROPERTY_NAME token disambiguates from variables (Name : Type)
    // All properties share this structure; complex value types are part of _property_value.
    property: $ => choice(
      seq(
        field('name', $.property_name),   // Scanner token: identifier followed by =
        '=',
        // B11 (spec 2026-10-05 §3.1 steps 1-2, §3.2): directive-only empty groups
        // around the value are decorations, unfielded; only the core is fielded. An
        // all-empty value is decorations alone (one alternative, so prefix and suffix
        // never compete for the same groups). A core whose every arm ends in `;` is the
        // next alternative, never this one.
        optional(choice(
          repeat1($._value_decoration),
          seq(
            repeat($._value_decoration),
            field('value', $._property_value),
            repeat($._value_decoration),
          ),
          // No suffix decoration after a permission list (item 23): the list's own
          // _permission_more reads a trailing #if, and a suffix here made `property`
          // a reduce/reduce with permissions_property at a `#if` after the list,
          // which prec(-1) gave to `property` before the #if's content was seen.
          seq(repeat($._value_decoration), field('value', $.tabledata_permission_list)),
        )),
        ';'
      ),
      // A `;`-inside core (one group or a sequence, every present arm ending in `;`)
      // followed DIRECTLY by `;`: that `;` is the property's own (§3.1 step 2). No
      // suffix decoration: after such a core the site has ended (§3.2 rows 4 and 7), so
      // `#if Y #endif ;` after it is body content and an empty_statement.
      // prec(1): the `;` is shifted here, never left to end the property at the core
      // (_generic_in_core) and start an empty_statement. Only that `;` is decided: a
      // `#if` after a non-terminated group still forks (continuation, §4.3).
      prec(1, seq(
        field('name', $.property_name),
        '=',
        repeat($._value_decoration),
        field('value', $._generic_in_core),
        ';'
      )),
      // CalcFormula is the one property whose value has a grammar of its own
      // rather than an expression: sum/count/exist/min/max/average/lookup over
      // a field reference with an optional where(). The scanner emits
      // calc_formula_property_name instead of property_name when the word
      // before '=' is `CalcFormula` (any case), so this arm -- and only this
      // arm -- parses the value. Before that, `sum("T".N)` was ALSO a complete
      // call_expression, the tie went to GLR where static prec is void, and
      // the arbitrary tiebreak handed it to property_expression (issue #21).
      // Only the aggregates WITHOUT a where() were ambiguous -- a where clause
      // is not a call argument, so the 1,348 with one were never in doubt --
      // which is 22 of BC.History's 2,553 CalcFormula sites, in 12 files, all
      // measured by tree-harness against a pre-change baseline. lookup never
      // qualified, because lookup_keyword is not an identifier. Keying on the
      // name is what the
      // compiler does, and it is the only discriminator there is:
      // `DataCaptionExpression = Caption(Rec);` and `CaptionClass = Format(Rec."No.")`
      // are real calls with exactly the shape of a formula, so a dynamic-prec
      // tiebreak in aggregate_formula's favour would have stolen them.
      // The alias keeps the node shape: name is still a property_name.
      seq(
        field('name', alias($.calc_formula_property_name, $.property_name)),
        '=',
        // `#if X #endif sum(S.A);` (B8): an all-empty #if before the formula is
        // valid AL and stays inside this property, unfielded. A formula is not a
        // list, so no list-element prefix can absorb it as one absorbs it elsewhere.
        // B11: decorations after the core too, and a `;`-after run (§3.1 step 4); the
        // core is required (§3.2 matrix).
        repeat($._value_decoration),
        field('value', choice(
          $._calc_formula_value,
          alias($._calc_formula_sequence_after, $.preproc_conditional_property_value_sequence),
        )),
        repeat($._value_decoration),
        ';'
      ),
      prec(1, seq(
        field('name', alias($.calc_formula_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', choice(
          $._calc_formula_in_core,
          alias($._calc_formula_sequence_after_t, $.preproc_conditional_property_value_sequence),
        )),
        ';'
      )),
      // The 13 ML properties and Namespaces are keyed by NAME, like CalcFormula:
      // the scanner emits _ml_property_name / _namespaces_property_name for
      // exactly those words. A one-pair value `ENU='x'` is also a complete
      // comparison expression, so no value-shape rule can tell `CaptionML = ENU='x';`
      // from `Visible = A = 'b';` -- only the name can. The name list is the
      // compiler's own (alc 18.0.41, ObjectParser / PropertyNameToSyntaxDefinition;
      // spec 2026-10-01-pair-list-property-keying-design.md), never a suffix match.
      // B11: decorations around the core, as the generic arm (§3.1 step 1); the core may
      // be a `;`-after run of complete ML values (step 4, _ml_sequence_after).
      seq(
        field('name', alias($._ml_property_name, $.property_name)),
        '=',
        optional(choice(
          repeat1($._value_decoration),
          seq(
            repeat($._value_decoration),
            field('value', choice(
              $._ml_property_value,
              alias($._ml_sequence_after, $.preproc_conditional_property_value_sequence),
            )),
            repeat($._value_decoration),
          ),
        )),
        ';'
      ),
      // a `;`-inside ML core followed directly by `;` (§3.1 step 2), as the generic arm;
      // and a `;`-after run whose last group is terminated: the site ends there, so no
      // suffix decoration, only the directly following `;` (§3.2)
      prec(1, seq(
        field('name', alias($._ml_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', choice(
          $._ml_in_core,
          alias($._ml_sequence_after_t, $.preproc_conditional_property_value_sequence),
        )),
        ';'
      )),
      // Namespaces (B11): the ML arms again.
      seq(
        field('name', alias($._namespaces_property_name, $.property_name)),
        '=',
        optional(choice(
          repeat1($._value_decoration),
          seq(
            repeat($._value_decoration),
            field('value', choice(
              $._namespaces_property_value,
              alias($._namespaces_sequence_after, $.preproc_conditional_property_value_sequence),
            )),
            repeat($._value_decoration),
          ),
        )),
        ';'
      ),
      prec(1, seq(
        field('name', alias($._namespaces_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', choice(
          $._namespaces_in_core,
          alias($._namespaces_sequence_after_t, $.preproc_conditional_property_value_sequence),
        )),
        ';'
      )),
      // TableRelation is keyed by NAME too (B5): its value is the compiler's relation
      // grammar, and `Customer."No."` cannot be told from a member access otherwise.
      // No optional(): `TableRelation = ;` is AL0107 (Task 1 probe), so it is a negative.
      // B11: decorations around the core and a `;`-after run (§3.1 step 4); the core is
      // required (§3.2 matrix). After a plain relation a `#if` stays the relation's own
      // continuation (preproc_conditional_table_relation, whose arms may be absent):
      // _table_relation_rooted's prec.right shifts it, so a trailing empty group there is
      // the preserved form, not a decoration (§4.4).
      seq(
        field('name', alias($._table_relation_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', choice(
          $._table_relation_property_value,
          alias($._table_relation_sequence_after, $.preproc_conditional_property_value_sequence),
        )),
        repeat($._value_decoration),
        ';'
      ),
      prec(1, seq(
        field('name', alias($._table_relation_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', choice(
          $._table_relation_in_core,
          alias($._table_relation_sequence_after_t, $.preproc_conditional_property_value_sequence),
        )),
        ';'
      )),
      // The six link-family names are keyed by NAME (B5b): a one-entry `A = field(B)` is
      // also a complete comparison, so only the name can choose the link reading.
      // optional(): an empty DataItemLink value is rejected only semantically (AL0171,
      // Task 1 probes), so the parser accepts it; `RunPageLink = ;` (AL0107) is the
      // same arm's structural over-acceptance (Ruling S').
      // B11: the `;`-after placement keeps the list's own element conditionals (§3.1
      // step 3), so a directive-only empty group next to the list stays a list element and
      // only an all-empty value is decorations (prec.dynamic: the same text is also a
      // list of empty element conditionals).
      seq(
        field('name', alias($._link_property_name, $.property_name)),
        '=',
        optional(choice(
          field('value', $._link_property_value),
          prec.dynamic(1, repeat1($._value_decoration)),
        )),
        ';'
      ),
      // a `;`-inside link core followed directly by `;` (§3.1 step 2), as the generic arm
      prec(1, seq(
        field('name', alias($._link_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', $._link_in_core),
        ';'
      )),
      // OptionMembers is keyed by NAME (B13, deferred item 37): alc parses its value with
      // its own grammar (OPTIONMEMBERS -> OptionValues, ParseOptionValuesPropertyValue,
      // tools/alc_facts/property-hosts.tsv; the only property of that kind). Under the
      // generic name a comma-free run of conditional members could not be told from the
      // generic step-5 run, and an all-`,` run read as a permission list (item 38). The
      // arms are the link family's (a list whose element conditionals read an adjacent
      // directive-only group; only an all-empty value is decorations).
      seq(
        field('name', alias($._option_members_property_name, $.property_name)),
        '=',
        optional(choice(
          field('value', $._option_values_property_value),
          prec.dynamic(1, repeat1($._value_decoration)),
        )),
        ';'
      ),
      prec(1, seq(
        field('name', alias($._option_members_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', $._option_values_in_core),
        ';'
      )),
      // Implementation, DefaultImplementation, UnknownValueImplementation are keyed by NAME
      // (IMPL-01, deferred item 117.1): the compiler parses the value with its
      // CommaSeparatedIdentifierEqualsIdentifierList grammar, and a one-pair value with a
      // qualified name (`NsA."Dep Iface" = "Impl"`) is also a complete comparison of member
      // accesses, which only the name can rule out. The arms are the generic ones with the
      // value narrowed to the implementation list: an empty value is semantic only (AL0153),
      // anything but pairs is AL0107 (tools/alc_probe/cases/impl-01/). Last in the choice so
      // that the B7a census keys of the arms above keep their member index.
      seq(
        field('name', alias($._implementation_property_name, $.property_name)),
        '=',
        optional(choice(
          repeat1($._value_decoration),
          seq(
            repeat($._value_decoration),
            field('value', $._implementation_property_value),
            repeat($._value_decoration),
          ),
        )),
        ';'
      ),
      prec(1, seq(
        field('name', alias($._implementation_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', $._implementation_in_core),
        ';'
      )),
    ),

    // A keyed value is the family's list, or a whole-value #if whose arms are that
    // list again (spec 2026-10-01 §3.3). Until B11 ONE conditional per family
    // (keyedValueConditional, an optional `;` in each arm) served both placements. B11:
    // each keyed family's `;`-inside groups (valueRunRules) and `;`-after group
    // (afterGroupRules) are disjoint, as the generic family's, because a run of groups (a
    // sequence) needs each group's placement decided; every arm still holds the family's
    // own value, never _property_value, so a one-pair arm cannot become a comparison.
    _ml_property_value: $ => choice(
      $.ml_value_list,
      alias($._ml_after_group, $.preproc_conditional_property_value),
    ),
    // B11: the ML `;`-inside rules and the `;`-after group (witnessed by an arm without
    // its own `;`).
    ...valueRunRules('_ml', $ => $._ml_property_value),
    ...afterGroupRules('_ml', $ => $._ml_property_value),
    ...afterSequenceRules('_ml'),
    // B11: Namespaces is structurally the ML family again (a pair list, optional core,
    // both placements, a `;`-after sequence, §3.1 steps 2 and 4).
    _namespaces_property_value: $ => choice(
      $.namespace_value_list,
      alias($._namespaces_after_group, $.preproc_conditional_property_value),
    ),
    ...valueRunRules('_namespaces', $ => $._namespaces_property_value),
    ...afterGroupRules('_namespaces', $ => $._namespaces_property_value),
    ...afterSequenceRules('_namespaces'),

    // TableRelation's value is the compiler's relation grammar (ParseTableRelationPropertyValue:
    // optional if(...), ONE ParseQualifiedName target, optional where, optional else).
    // A value-start #if is the whole-value wrapper, UNLESS a shared `else` continuation follows
    // #endif (alc accepts `#if X if (..) A #else if (..) B #endif else C`, Task 1 probe):
    // then it is the relation's conditional head, mirroring the existing
    // `relation preproc_conditional_table_relation` split (spec 2026-10-04 §3.2 item 4, rev 4).
    _table_relation_head: $ => choice($.simple_table_relation, $.if_table_relation),
    // B11: a value-start group is the keyed family's `;`-after group (afterGroupRules) or,
    // `;` inside, its valueRunRules groups (§3.1 steps 2 and 4), with a REQUIRED core
    // (`TableRelation = #if X #endif ;` is AL0107 in every configuration,
    // tools/alc_probe/cases/value-runs/all-empty-tablerelation.al). The relation's own
    // continuation forms (§4.4) are unchanged.
    _table_relation_property_value: $ => choice(
      alias($._table_relation_rooted, $.table_relation_value),
      alias($._table_relation_after_group, $.preproc_conditional_property_value),
    ),
    _table_relation_rooted: $ => choice(prec.right(5, choice(
      seq(
        alias($._table_relation_head, $.table_relation_expression),
        // item 29: a conditional tail may be followed by a shared else tail
        // (`if (..) A #if X else if (..) B #endif else C`; alc accepts every configuration,
        // tools/alc_probe/cases/item29-relation-chain/)
        optional(seq($.preproc_conditional_table_relation, optional($.else_table_relation_fragment))),
      ),
      // the conditional head with a shared tail: else, or (item 29) a where clause
      // (`#if X A #else B #endif where(..)`), and (item 75) a where then an else
      // (`#if X if (..) A #else if (..) B #endif where(..) else C`; alc accepts both
      // configurations, tools/alc_probe/cases/item29-relation-chain/s5-*)
      // (item 78) either else may also be a group of else arms (`#if X if (..) A #else
      // if (..) B #endif where(..) #if Y else C #else else D #endif`; alc accepts every
      // configuration, with or without the where, tools/alc_probe/cases/item29-relation-chain/s7*, s8*)
      seq($.preproc_conditional_table_relation, $._table_relation_shared_else),
    )),
    // Non-associative, outside prec.right(5): at a `#if` after the where, the else group
    // (shift) and a value that ends at the where (reduce, the group a decoration) both stay
    // alive until the arm content (declared in `conflicts`). Under prec.right the shift won
    // and `where(..) #if Y #endif ;` ERRORed.
    prec(5, seq($.preproc_conditional_table_relation, $.where_clause,
      optional($._table_relation_shared_else))),
    ),
    // at a following `;` it beats _table_relation_keyed_split's item-78 alternative (prec 5)
    _table_relation_shared_else: $ => prec(6, choice(
      $.else_table_relation_fragment,
      alias($._table_relation_else_group, $.preproc_conditional_table_relation),
    )),
    // Item 78: a group whose present arms are else fragments only, at least one present
    // (an all-empty group after the value stays a decoration). The witness arm is spelled
    // first or after leading empty slots, as _property_value_conditional's.
    _table_relation_else_group: $ => seq($.preproc_if, choice(
      seq($._table_relation_else_arm, $._table_relation_else_rest),
      $._table_relation_else_lead,
    )),
    // an arm may itself be a nested group of else arms (`#if Y #if Z else C #else else D #endif ; #else ...`)
    _table_relation_else_arm: $ => seq(choice(
      $.else_table_relation_fragment,
      alias($._table_relation_else_group, $.preproc_conditional_table_relation),
    ), optional(';')),
    _table_relation_else_rest: $ => seq(
      repeat(seq($.preproc_elif, optional($._table_relation_else_arm))),
      optional(seq($.preproc_else, optional($._table_relation_else_arm))),
      $.preproc_endif,
    ),
    _table_relation_else_lead: $ => choice(
      seq($.preproc_elif, choice(
        seq($._table_relation_else_arm, $._table_relation_else_rest),
        $._table_relation_else_lead,
      )),
      seq($.preproc_else, $._table_relation_else_arm, $.preproc_endif),
    ),
    // Items 81/84: the `;` groups. Every one is COMPLETE: every arm present, #else required,
    // every arm supplying exactly the property's `;`. Then the value ends inside the group in
    // every configuration and whatever follows is the body's (a `;` after it is an
    // empty_statement, a second `;` group the body's conditional). A group that supplies the
    // `;` only in some configurations (one arm, an empty arm, `#if X ; #endif #if not X ; #endif`)
    // has no one correct tree when anything follows it, so it ERRORs (items 98, 99).
    // Item 81: a terminator after a relation that supplies its `;`: empty groups then `;`, or a
    // complete `;` group (alc accepts every configuration: s12-*, tools/alc_probe/cases/item81/).
    _table_relation_terminator: $ => choice(
      seq(repeat1($._value_decoration), ';'),
      seq(repeat($._value_decoration),
        alias($._table_relation_semi_group, $.preproc_conditional_table_relation)),
    ),
    // right-recursive, as _table_relation_else_t_need_else, so the two share every prefix
    _table_relation_semi_group: $ => seq($.preproc_if, $._table_relation_semi_arm, $._table_relation_semi_rest),
    _table_relation_semi_rest: $ => choice(
      seq($.preproc_elif, $._table_relation_semi_arm, $._table_relation_semi_rest),
      seq($.preproc_else, $._table_relation_semi_arm, $.preproc_endif),
    ),
    _table_relation_semi_arm: $ => choice(
      ';',
      alias($._table_relation_semi_group, $.preproc_conditional_table_relation),
    ),
    // Item 84: after a shared where, a complete group of else arms in which some arm is only
    // the `;` or has a `;` group / decorations before its `;` (`#if Y else C; #else ; #endif`,
    // s13-*), so not item 78's group. At least one arm is an else fragment (a group of only
    // `;` is _table_relation_semi_group). _t_else is item 78's arm with its `;`, _t_both an
    // arm that is both an else fragment and new: the rules track which of the two is still owed.
    _table_relation_else_t_group: $ => seq($.preproc_if, choice(
      seq($._table_relation_else_t_both, $._table_relation_else_t_rest),
      seq($._table_relation_else_t_else, $._table_relation_else_t_need_new),
      seq($._table_relation_semi_arm, $._table_relation_else_t_need_else),
    )),
    _table_relation_else_t_rest: $ => seq(
      repeat(seq($.preproc_elif, $._table_relation_else_t_arm)),
      $.preproc_else, $._table_relation_else_t_arm, $.preproc_endif,
    ),
    _table_relation_else_t_need_new: $ => choice(
      seq($.preproc_elif, $._table_relation_else_t_else, $._table_relation_else_t_need_new),
      seq($.preproc_elif, $._table_relation_else_t_new, $._table_relation_else_t_rest),
      seq($.preproc_else, $._table_relation_else_t_new, $.preproc_endif),
    ),
    _table_relation_else_t_need_else: $ => choice(
      seq($.preproc_elif, $._table_relation_semi_arm, $._table_relation_else_t_need_else),
      seq($.preproc_elif, $._table_relation_else_t_witness, $._table_relation_else_t_rest),
      seq($.preproc_else, $._table_relation_else_t_witness, $.preproc_endif),
    ),
    _table_relation_else_t_arm: $ => choice(
      $._table_relation_else_t_both, $._table_relation_else_t_else, $._table_relation_semi_arm),
    _table_relation_else_t_new: $ => choice($._table_relation_else_t_both, $._table_relation_semi_arm),
    _table_relation_else_t_witness: $ => choice($._table_relation_else_t_both, $._table_relation_else_t_else),
    _table_relation_else_t_else: $ => seq($.else_table_relation_fragment, ';'),
    _table_relation_else_t_both: $ => choice(
      seq($.else_table_relation_fragment, $._table_relation_terminator),
      alias($._table_relation_else_t_group, $.preproc_conditional_table_relation),
    ),
    // A relation whose `;` is only inside a following group (`T #if X ; #else ; #endif`):
    // a value site with no `;` after it, as _table_relation_keyed_split.
    _table_relation_semi_split: $ => seq(
      alias($._table_relation_head, $.table_relation_expression),
      alias($._table_relation_semi_group, $.preproc_conditional_table_relation),
    ),
    ...valueRunRules('_table_relation', $ => $._table_relation_property_value, false,
      $ => alias($._table_relation_semi_split, $.table_relation_value)),
    ...afterGroupRules('_table_relation', $ => $._table_relation_property_value),
    ...afterSequenceRules('_table_relation'),
    // `;` inside the arms (no `;` after #endif): the keyed form of the old
    // generic _table_relation_split_value.
    _table_relation_keyed_split: $ => choice(
      seq(alias($._table_relation_head, $.table_relation_expression),
          $.preproc_conditional_table_relation),
      alias($._table_relation_open_if, $.table_relation_expression),
      // item 78: a conditional head, an optional shared where, then a group of else arms.
      // prec 5 as the rooted value's where alternative: at a `#if` after the where a lower
      // shift precedence here let the reduce win outright (the else group ERRORed).
      prec(5, seq($.preproc_conditional_table_relation, optional($.where_clause),
          alias($._table_relation_else_group, $.preproc_conditional_table_relation))),
      // After a shared where the `;` is still owed, so a `;` group or item 84's group can only
      // be it (s13). Without a where it could follow a head whose arms have theirs (then the
      // group's `;` is the body's in a configuration alc accepts): not offered.
      prec(5, seq($.preproc_conditional_table_relation, $.where_clause, choice(
          alias($._table_relation_semi_group, $.preproc_conditional_table_relation),
          alias($._table_relation_else_t_group, $.preproc_conditional_table_relation)))),
      $._table_relation_semi_split,
    ),

    // The six link-family names reach the compiler's TableFilter / ReportDataItemLink /
    // QueryDataItemLink grammars (spec 2026-10-05 §2.1). One neutral union grammar
    // (link_value) serves all three: deliberate over-acceptance, not equivalence.
    _link_property_value: $ => choice(
      $.link_value_list,
      alias($._link_after_group, $.preproc_conditional_property_value),
    ),
    // B11: the link `;`-inside rules (step 2) and the `;`-after group (witnessed by an arm
    // without its own `;`; mixed placement is valid AL, the compiler's property list
    // accepts a standalone `;`, ObjectParser.cs:7505-7516). They replace B5b's
    // _link_whole_conditional / _link_whole_conditional_in_if, whose termination witness
    // (spec 2026-10-05 §3.2 item 2) is now group_t / group_nt's. A list arm takes no
    // decorations: its element conditionals read them (listValue).
    ...valueRunRules('_link', $ => $._link_property_value, true),
    ...afterGroupRules('_link', $ => $._link_property_value, true),

    // IMPL-01: the three Implementation names' value, the generic family's shapes with every
    // arm narrowed to the implementation list (its own element conditionals unchanged).
    _implementation_property_value: $ => choice(
      $.implementation_value_list,
      alias($._implementation_after_group, $.preproc_conditional_property_value),
    ),
    ...valueRunRules('_implementation', $ => $._implementation_property_value),
    ...afterGroupRules('_implementation', $ => $._implementation_property_value),

    // const(...)'s numeric argument: sign and magnitude are ONE value node. Local `-`, not the
    // external NEGATIVE_* tokens, which decline before `)` (spec 2026-10-05 §3.2 item 6).
    // No unary `+`: alc rejects it (AL0104, Task 1 probes decide-const-plus-*.al).
    _const_unsigned_numeric: $ => choice($.integer, $.decimal, $.biginteger_literal),
    _const_numeric: $ => choice(
      $._const_unsigned_numeric,
      alias($._const_negative, $.unary_expression),
    ),
    // A rule of its own, not alias(seq(...)): an alias over a bare seq renames each
    // CHILD (giving `operator: (unary_expression) operand: (unary_expression ...)`),
    // while an alias over a rule symbol makes the one wrapping node.
    _const_negative: $ => seq(field('operator', '-'), field('operand', $._const_unsigned_numeric)),

    // --- Permissions property: Name = tabledata_permission_list (no trailing ;) ---
    // Used when the terminating ';' is consumed inside the permission list's preproc branch.
    // Pattern: Permissions = tabledata Foo = rimd, tabledata Bar = rimd #if ... ; #endif
    // The alias ensures the AST node type remains 'property'.
    // Lower precedence than 'property' so 'property' (with ';') is preferred when ';' follows.
    //
    // B11: tabledata_permission_list's opening #if needs a witness (an empty one is a
    // decoration of `property`'s value). Here, where the `;` is inside a branch, no
    // decoration slot exists, so a list opened by an all-absent #if keeps its base tree:
    // the empty conditional is the list's first element (_permission_list_empty_open).
    // When `property` also completes (`Permissions = #if X #endif tabledata A = R;`,
    // whose `;` this reading leaves to an empty_statement), prec.dynamic(-1) gives the
    // text to `property`, as prec(-1) did when both read one list.
    permissions_property: $ => prec(-1, choice(
      seq(
        field('name', $.property_name),
        '=',
        field('value', $.tabledata_permission_list),
      ),
      prec.dynamic(-1, seq(
        field('name', $.property_name),
        '=',
        field('value', alias($._permission_list_empty_open, $.tabledata_permission_list)),
      )),
    )),

    // `Permissions =` repeated per branch, each branch ending in a comma that
    // runs into a shared tail after #endif (local.permissionset.al:16, NO layer,
    // BC 29; alc accepts both configs):
    //   #if not CLEAN29
    //       Permissions = tabledata A = RIMD,
    //                     tabledata B = RIMD,
    //   #else
    //       Permissions = tabledata B = RIMD,
    //   #endif
    //                     tabledata C = RIMD;
    // The same split-prefix / shared-tail shape as preproc_split_call_statement.
    // A list-internal #if (`Permissions = a, #if … b, #endif c;`) is not this:
    // it is preproc_conditional_permissions inside an ordinary property.
    preproc_split_permissions_property: $ => prec(25, seq(
      $.preproc_if,
      $._permissions_head,
      repeat(seq($.preproc_elif, $._permissions_head)),
      optional(seq($.preproc_else, $._permissions_head)),
      $.preproc_endif,
      // B11: the tail continues the heads' lists, so an all-absent #if opening it is a
      // list element, as before the witness (no decoration slot here).
      field('value', choice(
        $.tabledata_permission_list,
        alias($._permission_list_empty_any, $.tabledata_permission_list),
      )),
      ';',
    )),

    _permissions_head: $ => seq(
      field('name', $.property_name),
      '=',
      field('value', choice(
        $.tabledata_permission_list,
        alias($._permission_list_empty_any, $.tabledata_permission_list),
      )),
    ),

    // --- Property variant whose terminating `;` sits inside a #if arm ---
    // The property's own `;` is not after the value: it is inside the arms of a
    // conditional that ends the value. Two value forms:
    //   - a whole-property-value conditional (preproc_conditional_property_value),
    //       Caption = #if X 'A'; #else 'B'; #endif
    //     whose every nonempty arm ENDS the property: a value then `;`, or a
    //     nested conditional of the same kind (B11: _generic_in_core, one group or a
    //     sequence of groups, spec 2026-10-05 §3.1 step 2).
    //     An empty arm still leaves its configuration without a value or `;`;
    //   - a relation continued into a #if whose arms carry the `;` (aliased to
    //     table_relation_value, the node a flat parse of one configuration
    //     gives: grammar finding G1):
    //       TableRelation = if (...) Item else #if BC24 if (...) T; #else T2; #endif
    // It is aliased to property in _body_element only; the two hosts that list
    // `$.property` directly take _property_whole_value_in_if (below).
    // It is not the only such variant: permissions_property is a separate one
    // for a permission list whose `;` is inside a list-internal #if.
    // The alias keeps the AST node type `property`.
    // Lower precedence than 'property' so 'property' (with ';') is preferred when ';' follows.
    _property_with_terminator_in_if: $ => prec(-1, choice(
      // B11: the generic core is one group or a sequence of groups (§3.1 step 2),
      // decorations before it unfielded.
      seq(
        field('name', $.property_name),
        '=',
        repeat($._value_decoration),
        field('value', $._generic_in_core),
      ),
      // TableRelation (B5): the relation forms are reachable through its name only.
      // B11: one group or a sequence (§3.1 step 2), or a `;`-after run ending in a
      // terminated group (step 4); the relation splits stay a separate alternative (§4.4).
      seq(
        field('name', alias($._table_relation_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', choice(
          $._table_relation_in_core,
          alias($._table_relation_sequence_after_t, $.preproc_conditional_property_value_sequence),
          alias($._table_relation_keyed_split, $.table_relation_value),
        )),
      ),
      // CalcFormula (B8): `;` inside the arms. B11: one group or a sequence (§3.1 step 2),
      // or a `;`-after run ending in a terminated group (step 4), as ML.
      seq(
        field('name', alias($.calc_formula_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', choice(
          $._calc_formula_in_core,
          alias($._calc_formula_sequence_after_t, $.preproc_conditional_property_value_sequence),
        )),
      ),
      // The keyed names (B4): their arms hold the family's list only. B11: the ML core
      // is one group or a sequence (§3.1 step 2), or a `;`-after run ending in a terminated
      // group (step 4): the site ends at that group, so a block after it and an
      // unconditional `;` after the block are body content (§3.2, last row).
      seq(
        field('name', alias($._ml_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', choice(
          $._ml_in_core,
          alias($._ml_sequence_after_t, $.preproc_conditional_property_value_sequence),
        )),
      ),
      seq(
        field('name', alias($._namespaces_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', choice(
          $._namespaces_in_core,
          alias($._namespaces_sequence_after_t, $.preproc_conditional_property_value_sequence),
        )),
      ),
      // The link family (B5b): `;` inside the arms. B11: one group or a sequence (§3.1
      // step 2); the termination witness is group_t / group_nt's.
      seq(
        field('name', alias($._link_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', $._link_in_core),
      ),
      // OptionMembers (B13): `;` inside the arms, as the link family.
      seq(
        field('name', alias($._option_members_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', $._option_values_in_core),
      ),
      // Implementation (IMPL-01): `;` inside the arms, as the generic arm.
      seq(
        field('name', alias($._implementation_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', $._implementation_in_core),
      ),
    )),

    // The whole-value conditional of _property_with_terminator_in_if: the
    // same node and arm shape as _property_value_conditional, but an arm's `;`
    // is REQUIRED, because nothing after #endif can end the property (G11).
    // With the `;` optional, as it was, a #if that OPENS a list continued after
    // #endif -- `SubPageLink = #if X A = field(B), #endif B = field(A);` -- had
    // a reading that ended the property at #endif with no terminator and then
    // started a second property `B`: a silent misparse. A list prefix never
    // carries the `;`, so that reading no longer exists. Nested, an arm may be
    // this conditional again (`#if X #if Y 'a'; #else 'b'; #endif #else ...`),
    // or through _property_value the `;`-after-#endif kind followed by `;`.
    // _property_with_terminator_in_if without the relation form, for the two
    // hosts that list `$.property` directly outside _body_element:
    // _action_element (area level) and assembly_body (G11, deferred-work item
    // 17). alc accepts `ToolTip = #if X 'a'; #else 'b'; #endif` on
    // area(Embedding) and an assembly `Version =` split the same way, in all
    // four configurations; both ERRORed. No relation property is valid at
    // either host (TableRelation there is AL0124, as is Permissions, so
    // permissions_property is not needed either), and the relation form costs
    // most of the states: the full variant at both hosts was +217, this one
    // +89 (action +66, assembly +28, measured separately). prec(-2): in an
    // action `group`, whose body has both _action_element and _body_element,
    // the two variants reduce the same text to the same `property` node, and
    // the lower precedence hands it to _property_with_terminator_in_if.
    _property_whole_value_in_if: $ => prec(-2, choice(
      seq(
        field('name', $.property_name),
        '=',
        repeat($._value_decoration),
        field('value', $._generic_in_core),
      ),
      seq(
        field('name', alias($._ml_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', choice(
          $._ml_in_core,
          alias($._ml_sequence_after_t, $.preproc_conditional_property_value_sequence),
        )),
      ),
      seq(
        field('name', alias($._namespaces_property_name, $.property_name)),
        '=',
        repeat($._value_decoration),
        field('value', $._namespaces_in_core),
      ),
      // B11: the `;`-inside core (spec 2026-10-05 §4.4), and for ML also a `;`-after run
      // ending in a terminated group (step 4), as _property_with_terminator_in_if: the
      // site ends at that group, so a following block is host content (§3.2, controller
      // ruling 1). alc accepts ML at the action area. Namespaces takes the core only:
      // both hosts reject it (AL0124).
      // No keyed TableRelation arm: both hosts reject TableRelation (AL0124, deferred-work
      // item 17), and it cost ~102 states (spec 2026-10-04 rev 4 item 6, Ruling M).
      // No keyed link arm either: RunPageLink on an action area is AL0124 (B5b Task 1,
      // tools/alc_probe/cases/link-keying/decide-runpagelink-action-area.al).
    )),

    // B11: the directive-only empty group (spec 2026-10-05 §3, §4.1), shared by every
    // family: directive headers and nested empty groups, no value, no `;`. It is the only
    // rule that may read an empty group; every core-bearing group rule has a witness.
    _empty_value_conditional: $ => seq(
      $.preproc_if, repeat($._value_decoration),
      repeat(seq($.preproc_elif, repeat($._value_decoration))),
      optional(seq($.preproc_else, repeat($._value_decoration))),
      $.preproc_endif,
    ),
    _value_decoration: $ => alias($._empty_value_conditional, $.preproc_conditional_property_value),
    // The generic family's `;`-inside rules. They replace G11's
    // _property_value_conditional_in_if, which allowed an all-absent group and a single
    // group only.
    ...valueRunRules('_generic', $ => choice($._property_value, $.tabledata_permission_list)),

    // A whole-property-value conditional: the entire value of a property is a
    // #if, and each nonempty arm holds ONE property value, fielded `value`,
    // then an optional `;` outside the field:
    //   MinValue = #if X 1 #else 2 #endif;               (`;` after #endif)
    // This is _property_value's whole-value alternative, so the `;` after
    // #endif belongs to the property. When the `;` is inside the arms and
    // nothing follows #endif (`Caption = #if X 'A'; #else 'B'; #endif`), the
    // same node comes from _generic_group_t / _generic_group_nt (G11, B11).
    // Arms and terminators are both optional here, so the node does not promise
    // that every configuration supplies a value or a `;`. Each arm's value has
    // the shape a flat parse of that arm gives: a bare name is an `identifier`
    // or `quoted_identifier`, `A.B` a property_expression (B5: relations are
    // TableRelation's keyed groups only).
    //
    // History. This was `_table_relation_whole_conditional`, aliased to
    // preproc_conditional_table_relation although only some of its arms are
    // relations (grammar finding G6). Its arms were table_relation_expression,
    // which no flat parse gives (G2); it then gained literal leaves (G4) and a
    // nested whole value (G3); and since G8 an arm is one _property_value.
    // Relation CONTINUATIONS -- an if/else chain extended by a #if -- remain
    // preproc_conditional_table_relation.
    //
    // B11: the `;`-after group. Its witness (witnessConditional) is an arm WITHOUT its
    // own `;` (_property_value_branch): a group whose every present arm ends in `;`,
    // recursively, is the `;`-inside placement (§3.1), _generic_group_t / _group_nt,
    // and a group with no present arm is _empty_value_conditional. The other slots
    // may be terminated arms, non-terminated nested groups or decorations.
    // Right-recursive tail units ending at #endif, as the generic `;`-inside groups
    // (valueRunRules): spelled through witnessConditional's hidden repeats, the leading
    // `#elif` slots met _generic_tail_10's in one auxiliary symbol, a conflict the
    // generator cannot be told about.
    _property_value_conditional: $ => choice(
      seq($.preproc_if, $._property_value_branch, $._property_value_conditional_rest),
      seq($.preproc_if, optional($._property_value_gap), $._property_value_conditional_lead),
    ),
    // a slot that is not the witness: a terminated arm, a non-terminated nested group
    // or sequence, or decorations only
    _property_value_gap: $ => choice($._generic_arm_t, $._generic_arm_nt, repeat1($._value_decoration)),
    // after the witness: any slot
    _property_value_conditional_rest: $ => choice(
      seq($.preproc_elif, optional(choice($._property_value_branch, $._property_value_gap)),
        $._property_value_conditional_rest),
      seq($.preproc_else, optional(choice($._property_value_branch, $._property_value_gap)),
        $.preproc_endif),
      $.preproc_endif,
    ),
    // before the witness: gaps, then the witness in an #elif or the #else slot
    _property_value_conditional_lead: $ => choice(
      seq($.preproc_elif, optional($._property_value_gap), $._property_value_conditional_lead),
      seq($.preproc_elif, $._property_value_branch, $._property_value_conditional_rest),
      seq($.preproc_else, $._property_value_branch, $.preproc_endif),
    ),
    // An arm is ONE property value, the same `_property_value` a flat parse of
    // that arm uses, then an optional `;` (grammar finding G8; since B11 an arm with its
    // own `;` is _generic_arm_t, through _property_value_gap). Before G8 the
    // arm listed its kinds by hand -- names and table relations (G2), literal
    // leaves (G4), a nested whole value (G3) -- and every other value ERRORed:
    // `OptionMembers = #if X A,B; #else C; #endif`, a Caption with `, Locked =
    // true`, ML lists, object references, expressions, where/sorting, links,
    // OrderBy, Implementation. Reusing the flat rule is what gives the arm the
    // flat shape in most cases -- `A` stays an identifier and `A.B` a
    // property_expression (B5), and a nested #if is _property_value's own
    // whole-value alternative -- but not in every lookahead context (the ML
    // single-pair arm, grammar finding G9). The `;` is kept outside the field
    // so the field carries only the value (G6). +85 states at G8 and the seven
    // conflicts documented at the conflicts list.
    // B11: the arm without its own `;` (an arm with one is _generic_arm_t); decorations
    // before and after the value, unfielded (§3.2 at an arm site).
    _property_value_branch: $ => choice(
      seq(
        repeat($._value_decoration),
        field('value', $._property_value),
        repeat($._value_decoration),
      ),
      // A permission list reads a trailing #if itself (see `property`).
      // prec.dynamic(-1): `Permissions = #if X a #else b #endif;` is also a list opened
      // by its element conditional, and both complete. main settled that tie by subtree
      // comparison (symbol order) in favour of the list; this keeps it the list, now on
      // purpose (item 23 moved the list out of _property_value and flipped the order).
      prec.dynamic(-1, seq(repeat($._value_decoration), field('value', $.tabledata_permission_list))),
    ),

    // prec(-1), as on _property_with_terminator_in_if: at a following `;` the ordinary
    // property reading (table_relation_value -> table_relation_expression) wins.
    _table_relation_open_if: $ => prec(-1, $.if_table_relation),

    _property_value: $ => choice(
      // A value continued across a #if boundary:
      //   MinValue = 1 #if X + 2 #endif ;
      // alc accepts it. The tail here is REQUIRED, not optional -- that is the
      // whole reason this is a separate alternative rather than a suffix on the
      // others. An optional tail overlaps every simple value form and is a
      // reduce/reduce at `;`, and attaching it to `property` itself made the
      // tail BEAT preproc_conditional_option_members, turning a correct
      // option_member_list into an ERROR (caught by two fixtures while
      // BC.History stayed at 0 errors). Requiring the tail means this
      // alternative simply does not exist unless a #if actually follows.
      //
      // Aliased to property_expression: flat `MinValue = 1 + 2;` wraps a binary
      // value in property_expression, and a continued value is binary in every
      // configuration whose tail is live. Until the fix the expression and the
      // tail sat bare under `value` (grammar finding G5), so `1 * 3 #if X + 2
      // #endif` matched no configuration's flat parse. The one shape the tree
      // cannot carry -- a simple prefix (`1`) whose tail is inactive, where
      // flat gives a bare `integer` -- is the oracle lowering's to unwrap
      // (contract expression-continuation, property-expression-unwrap).
      alias($._property_value_with_split, $.property_expression),
      // Simple values
      $.boolean,
      $.integer,
      $.decimal,
      // A negative literal in a declarative slot is ONE signed literal, which
      // is how the AL compiler models it (Int32SignedLiteralValue); it uses a
      // unary node only in executable code. Until issue #23 `MinValue = -1500;`
      // reached property_expression -> unary_expression here (57 BC.History
      // sites, plus 7 single-entry `OptionOrdinalValues = -1;`). These two
      // tokens are valid only at a property-value start and inside
      // signed_integer_list, never in an expression, so `X := 5 -3` in code is
      // untouched. Where both this and the bare '-' of unary_expression are
      // valid, the scanner decides: the literal only when the value ends after
      // it (`;` `,` `#` or EOF), unary minus otherwise (G7, see
      // _negative_integer). Aliased so the value stays a plain integer/decimal
      // leaf whose text carries the sign.
      alias($._negative_integer, $.integer),
      alias($._negative_decimal, $.decimal),
      $.string_literal,
      $.verbatim_string,
      $.identifier,
      $.quoted_identifier,
      // Complex value types
      $.caption_value,              // 'Text', Locked = true, Comment = '...'
      alias($._ml_value_list_flat, $.ml_value_list),  // ENU='English', DEU='German'
      $.order_by_list,              // ascending("No.", Name)
      // No implementation_value_list: only the three keyed Implementation names take it
      // (IMPL-01), so `Visible = A = B;` is a comparison under any other name.
      $.option_member_list,        // Option1, Option2, "Option 3"
      // A whole value that is a #if with one value per arm, `;` after #endif.
      // The same node and arm shape as _property_with_terminator_in_if's
      // (`;` inside the arms, _generic_in_core), so both
      // placements of the terminator give one shape.
      alias($._property_value_conditional, $.preproc_conditional_property_value),
      $.sorting_value,              // sorting("Starting Date")
      $.property_expression,        // Expressions used as property values
      $.keyword_identifier,         // Keywords used as simple property values (TestIsolation = Codeunit)
      // `Image = Order;` / `Visible = Table;`: a word whose keyword token is
      // live at value start, handed back as the identifier leaf any other
      // bare name gets. See _value_start_keyword_name.
      alias($._value_start_keyword_name, $.identifier),
      $.where_clause,               // SourceTableView/SubPageView = where(...)
      $.object_reference_value,     // RunObject = Codeunit "BOM-Explode BOM"
      $.decimal_range_value,        // DecimalPlaces = 0 : 5
      $.signed_integer_list,        // OptionOrdinalValues = -1, 0, 1
      $.time_literal,               // InitValue = 000000T
      $.date_literal,               // InitValue = 0D
      $.datetime_literal,           // InitValue = 0DT
    ),

    // Decimal range: N : M (used by DecimalPlaces property)
    decimal_range_value: $ => prec(5, seq(
      field('min', $.integer),
      ':',
      optional(field('max', $.integer))
    )),

    // Signed integer list: -1, 0, 1, 2 (used by OptionOrdinalValues)
    // prec.dynamic(1): in a whole-value arm ending at a directive (G8),
    // `-1, 0 #else` is also an option_member_list until the directive; flat,
    // the `;` settles it for signed_integer_list, and so must the arm.
    signed_integer_list: $ => prec.dynamic(1, prec.left(5, seq(
      $._signed_integer,
      repeat1(seq(',', $._signed_integer))
    ))),

    _signed_integer: $ => choice(
      $.integer,
      alias($._negative_integer, $.integer),  // `-1` as one signed literal (issue #23)
      seq('-', $.integer),                     // `- 1` with whitespace, as before
    ),

    // _negative_integer / _negative_decimal are EXTERNAL (scanner.c), not
    // token(seq('-', /\d+/)): a lexical token won by longest match wherever it
    // was valid, so in `Visible = -1 < Rec.O;` it took `-1`, after which only a
    // terminator could follow and the rest ERRORed (grammar finding G7). The
    // scanner emits the signed literal only when a terminator follows it (`;`,
    // `,`, `#` or end of input, after whitespace and comments) -- the only
    // places a signed literal ends -- and otherwise declines, so `-` lexes as
    // unary minus and the value is property_expression, exactly as `- 1 < X`.

    // Object reference as property value: Codeunit "BOM-Explode BOM"
    // Also supports namespace: Page Microsoft.Sales."Sales Order"
    object_reference_value: $ => prec(3, seq(
      choice(
        $.codeunit_keyword,
        $.page_keyword,
        $.report_keyword,
        $.query_keyword,
        $.xmlport_keyword,
        $.table_keyword,
      ),
      $._namespaced_or_simple_ref,
    )),

    // Expressions that can appear as property values (member access, function calls, etc.)
    _property_value_with_split: $ => seq(
      // A signed literal may be continued too (G7, split form):
      // `MinValue = -1 #if X + 2 #endif ;`. The scanner emits `-1` as one
      // literal before `#`, the tail-inactive configuration's flat reading;
      // the oracle declares the tail-live configuration one-reading. +1 state.
      choice($._expression, alias($._negative_integer, $.integer), alias($._negative_decimal, $.decimal)),
      $.preproc_conditional_expression_tail
    ),

    // B7b-2 Phase C (execution amendments Task 10): the four binary rules are
    // outside the prec(-2). In a whole-value #if arm (`Visible = #if X A and B
    // #else C #endif ;`) `A and B • #else` reduces to property_expression (the
    // B11 arm) or to `_continuation_operand` (an operand-group arm); at -2 the
    // operand group won statically and died at `;`, so the value ERRORed. At 0
    // the two are a declared fork ([property_expression,
    // _continuation_operand]) and the reading that completes wins. Four
    // corpora byte-identical.
    property_expression: $ => choice(
      prec(-2, choice(
        $.call_expression,
        $.member_expression,
        $.qualified_enum_value,
        $.database_reference,
        $.unary_expression,
        $.ternary_expression,         // DataCaptionExpression = Cond ? A : B
        $.parenthesized_expression,
        $.subscript_expression,
      )),
      $.additive_expression,
      $.multiplicative_expression,
      $.comparison_expression,
      $.logical_expression,
      // B7b-2 Phase C (spec 6.3 `first`): leading operand prefixes at a value
      // start, `Visible = #if X Ok and #endif true and Ok;`, unfielded beside
      // the value's expression as at a region root. The optional tail is
      // leadingPrefixed's (item 62): `Visible = #if X Ok and #endif Ok #if Y or Ok #endif;`.
      leadingPrefixed($, r => r),
    ),

    // The two spellings are hidden token rules rather than inline kw() so that
    // the `reserved` block at the top can name them. `boolean` is still a
    // childless leaf: hidden terminals do not appear in the tree.
    boolean: $ => choice($._true_token, $._false_token),
    _true_token: $ => kw('true'),
    _false_token: $ => kw('false'),
    // B6: the operator words as rule symbols, so the `code_names` reserved set can list
    // them (a reserved entry must be a symbol, not a fresh kw()).
    _and_token: $ => kw('and'),
    _or_token: $ => kw('or'),
    _xor_token: $ => kw('xor'),
    _div_token: $ => kw('div'),
    _mod_token: $ => kw('mod'),
    _in_token: $ => kw('in'),
    _not_token: $ => kw('not'),

    decimal: $ => token(seq(/\d+/, '.', /\d+/)),

    // --- Caption value with sub-fields (Locked, Comment, MaxLength) ---
    // 'My Caption', Locked = true, Comment = 'text', MaxLength = 100
    // Also handles trailing comma: Caption = 'text',;
    // Uses property_name (scanner token) since the sub-fields follow Name = Value pattern
    // B7b-1d (deferred item 46, spec docs/superpowers/specs/2026-11-10-b7b-1d-label-tails-design.md):
    // a #if group may stand at any separator of the tail; the text stays first. A group
    // right after the text forks on `#if` (a value with a sibling group or an expression
    // tail); groupDynamic -1 keeps those readings where both complete (an empty group).
    // Not prec.right: a right associativity on the reduce silently kills the sibling reading
    // at `'a', • #if` (the shift into a group would win with no conflict reported).
    // prec.dynamic (not prec, which would keep the wrapper but move a path element, the B7a
    // census keys hold either way): `'a', #if X #endif;` ties with option_member_list('a',
    // group) and the caption reading must win (caption_value + the property's sibling group,
    // the only tree that matches flat `'a',;`). That is a CHANGE from main, which took the
    // option_member_list when another member followed the property; the exact shape family
    // (and the lone-`,` group, which main also took as option_member_list) is in CHANGELOG
    // [Unreleased] and spec section 3.
    caption_value: $ => prec.dynamic(1, seq(
      choice($.string_literal, $.verbatim_string),
      choice(
        seq(repeat1(seq(',', $._caption_subfields_e)), optional(',')),  // optional: trailing comma
        ',',  // Trailing comma only (no sub-fields): Caption = 'text',;
        seq($._caption_subfields_t, repeat(seq(',', $._caption_subfields_e)), optional(',')),
      ),
    )),
    ...strictConditionalList('caption_subfields', $ => seq(
      $.property_name, '=', choice($.boolean, $.string_literal, $.integer)), ',', -1, true),

    // --- ML (Multilingual) value list ---
    // ENU='English', DEU='German'
    // There is no `, Locked = <boolean>` tail: alc 18.0.41 rejects it with
    // AL0219 in all three hosts (ML property, TextConst, Namespaces), and 0
    // corpus files use it (B4; tools/alc_probe/cases/pair-list-keying/).
    // B7b-1c: the keyed ML hosts and TextConst take a strict conditional list (family
    // ml_pairs); a group anywhere in the pairs parses, a `#if` at the value start that
    // is a whole value (no comma at an arm's edge, nothing beside it) stays the keyed
    // family's whole-value group, because the list group has prec.dynamic(-1). Not past
    // 8 empty groups after the value: from 9 the no-list reading is gone before dynamic
    // precedence decides and the first n-8 become list groups (deferred item 91, pinned).
    ml_value_list: $ => seq(...strictListBody($, 'ml_pairs', ',')),
    ...strictConditionalList('ml_pairs', $ => $.ml_value_pair, ',', -1),
    // A generic property's pair list (`FooML = ENU='x', DAN='y'`): flat, because a #if at
    // a generic value is _property_value's own conditional (the name is not keyed).
    _ml_value_list_flat: $ => prec.right(seq(
      $.ml_value_pair,
      repeat(seq(',', $.ml_value_pair)),
    )),

    ml_value_pair: $ => seq(
      field('language', $._plain_name),
      '=',
      field('value', $.string_literal)
    ),

    // --- Namespaces value list (XmlPort) ---
    // "" = 'urn:a', cac = 'urn:b'. The same list grammar as ml_value_list in
    // alc, but its own node: a prefix and a URI, not a language and a text.
    // Reached ONLY from property's Namespaces arm; adding it to _property_value
    // would make it a second, identically shaped list for every unknown name.
    // B7b-1c: a strict conditional list (family namespace_pairs), as ml_value_list.
    namespace_value_list: $ => seq(...strictListBody($, 'namespace_pairs', ',')),
    ...strictConditionalList('namespace_pairs', $ => $.namespace_pair, ',', -1),

    namespace_pair: $ => seq(
      field('prefix', $._plain_name),
      '=',
      field('uri', $.string_literal)
    ),

    // --- CalcFormula values ---
    // sum("Ledger Entry".Amount where("No." = field("No.")))
    _calc_formula_expression: $ => choice(
      $.lookup_formula,
      $.aggregate_formula,
    ),
    // A whole-value #if around the formula (B8, deferred-work item 16; alc accepts every
    // shape, tools/alc_probe/cases/calcformula-conditional). B11: the keyed family's
    // `;`-inside groups, `;`-after group and sequences (§3.1 steps 2 and 4), with a
    // REQUIRED core: `CalcFormula = #if X #endif ;` is AL0104/AL0107 in every
    // configuration (tools/alc_probe/cases/value-runs/all-empty-calcformula.al), so an
    // all-empty site, which B8's optional-arm conditional read as a value, is an ERROR.
    // An arm is a formula (or a nested group), never a call (issue #21).
    _calc_formula_value: $ => choice(
      $._calc_formula_expression,
      alias($._calc_formula_after_group, $.preproc_conditional_property_value),
    ),
    ...valueRunRules('_calc_formula', $ => $._calc_formula_value),
    ...afterGroupRules('_calc_formula', $ => $._calc_formula_value),
    ...afterSequenceRules('_calc_formula'),

    lookup_formula: $ => seq(
      $.lookup_keyword,
      '(',
      field('target', $.calc_field_reference),
      optional($.where_clause),
      ')'
    ),

    aggregate_formula: $ => prec(15, seq(
      // Negated formulas (CalcFormula = -Sum(...)). The sign belongs to the
      // formula: as a sibling branch `seq('-', $.aggregate_formula)` under the
      // hidden `_calc_formula_expression`, the '-' landed as a direct child of
      // `property` and inherited the `value` field, so
      // children_by_field_name('value') returned ['-', aggregate_formula].
      optional('-'),
      field('function', alias($.identifier, $.aggregate_function)),
      '(',
      field('target', $.calc_field_reference),
      optional($.where_clause),
      ')'
    )),

    // Table.Field or "Table"."Field" or Namespace.Table."Field" reference used in CalcFormula
    calc_field_reference: $ => prec.left(seq(
      choice($._identifier_or_quoted, $.keyword_identifier),
      repeat(seq('.', choice($._identifier_or_quoted, $.keyword_identifier)))
    )),

    // WHERE(conditions) clause — shared by CalcFormula, TableRelation, etc.
    where_clause: $ => seq(
      $.where_keyword,
      '(',
      $.where_conditions,
      ')'
    ),

    // SEPARATOR RULE, shared by every comma-separated list in this grammar.
    //
    // The old shape was `repeat1(choice(seq(X, optional(',')), P))`, which lets
    // two adjacent X stand with NO separator between them: `where(A = const(1)
    // B = const(2))` parsed cleanly as two conditions. alc rejects that with
    // AL0104 ("')' expected"), so the parser was accepting a compile error and
    // silently returning a DIFFERENT STRUCTURE rather than an error — the same
    // defect class as the `..` and precedence fixes, and invisible to a gate
    // that counts ERROR nodes.
    //
    // The invariant the old shape failed to express, and the reason the
    // `optional` was there at all:
    //
    //   a list's LEADING and TRAILING comma are optional, and a comma may sit
    //   on the far side of a #if boundary from the item it separates — but the
    //   separator BETWEEN two adjacent items in the same branch is mandatory.
    //
    // So the comma is required after every item except the last, and a
    // preproc group may still abut without one, because its own comma may live
    // inside it.
    // A list is a sequence of RUNS of plain items, separated by preproc groups.
    // Inside a run the comma is mandatory; at a run's edges it is optional,
    // because the separator may live on the far side of a #if boundary — real
    // AL does exactly that:
    //     Permissions = tabledata Foo = rimd,
    //                   tabledata Bar = rimd      <- no comma here...
    //     #if not CLEAN29
    //                   ,                          <- ...it is in here
    //                   tabledata Baz = Rim;
    //     #endif
    where_conditions: $ => $._where_seq,

    // prec.right: after a run, `preproc_open` is a shift/reduce — extend the
    // list or close it. A list extends as far as it can, same as every other
    // list rule here.
    _where_seq: $ => prec.right(choice(
      $._where_run,
      seq(
        optional($._where_run),
        repeat1(seq($.preproc_conditional_where, optional($._where_run))),
      ),
    )),

    _where_run: $ => prec.right(seq(
      $.where_condition,
      repeat(seq(',', $.where_condition)),
      optional(','),
    )),

    preproc_conditional_where: $ => seq(
      $.preproc_if,
      optional($._where_branch),
      repeat(seq($.preproc_elif, optional($._where_branch))),
      optional(seq($.preproc_else, optional($._where_branch))),
      $.preproc_endif,
    ),

    // One #if/#elif/#else branch: items comma-separated, trailing comma
    // optional because the next item may live past the #endif.
    // A branch may open with the comma belonging to the item BEFORE the #if.
    _where_branch: $ => choice(
      seq(',', optional($._where_seq)),
      $._where_seq,
    ),

    where_condition: $ => seq(
      field('field', $._plain_name),
      '=',
      choice(
        // field("No.") or field(upperlimit("Date Filter")) or field(filter(Totaling))
        seq(
          choice($.field_keyword, $.upperlimit_keyword),
          '(',
          choice(
            field('value', $._identifier_or_quoted),
            // field(filter(...)) — field with filter applied
            seq($.filter_keyword, '(', field('value', $._identifier_or_quoted), ')'),
            // field(upperlimit(...)) — field with upperlimit
            seq($.upperlimit_keyword, '(', choice(
              field('value', $._identifier_or_quoted),
              // upperlimit(filter(...)) — upperlimit with filter
              seq($.filter_keyword, '(', field('value', $._identifier_or_quoted), ')'),
            ), ')'),
          ),
          ')'
        ),
        // const(value) — also accepts keyword identifiers like Report, Page, Codeunit, Action
        // Numbers are _const_numeric, as in a link's const (B5b): sign and magnitude are ONE
        // value node, so const(-1), const(1.5) and const(1000L) parse (deferred-work 34).
        seq($.const_keyword, '(', optional(field('value', choice(
          $.string_literal, $.identifier, $.quoted_identifier, $._const_numeric, $.boolean,
            alias($._value_start_keyword_name, $.identifier),
          $.database_reference, $.qualified_enum_value, $.keyword_identifier,
          $.datetime_literal, $.date_literal, $.time_literal,
        ))), ')'),
        // filter(expression)
        seq($.filter_keyword, '(', field('value', $.filter_value), ')'),
      )
    ),

    // Filter values — simplified, allows comparison operators, ranges, etc.
    filter_value: $ => repeat1(choice(
      $.string_literal,
      $.identifier,
      alias($._value_start_keyword_name, $.identifier),
      $.quoted_identifier,
      $.integer,
      $.decimal,
      $.boolean,               // true/false in filters
      $.date_literal,          // 0D, 20200101D
      $.time_literal,          // 0T, 120000T
      $.datetime_literal,      // 0DT
      $.biginteger_literal,    // 1000L
      $.qualified_enum_value,  // Enum::Value references
      $.database_reference,    // Report::"Name", Page::"Name", etc.
      $.keyword_identifier,    // Keywords used as filter values (Page, Codeunit, etc.)
      '..',  // Range operator
      $.filter_group,          // (1|2)&3: a parenthesised sub-filter (deferred-work 31)
      seq('-', $.integer),     // Negative integer: -1, -100
      '-',   // Negation sign (standalone)
      $.filter_operator,
    )),

    // AL filter operators: <> | = > < >= <= & @ * %, in any run.
    //
    // Named, not an inline token(). As an inline token(PATTERN) it was an
    // anonymous hidden symbol, so `Type = const(Item) & "No." <> ''` covered the
    // bytes of `&` and `<>` with no node — 890 occurrences across BC.History,
    // 354 of them the bare `|` alternation. The pattern is a run, so two
    // adjacent operators separated only by whitespace surfaced as one gap
    // ("& <>"), which is why the cluster list read like a set of compound
    // operators that do not exist in AL.
    //
    // Same shape as assignment_operator and permission_type: a named rule whose
    // whole body is one token collapses INTO that token, giving a visible
    // childless leaf that covers its own bytes. This is deliberately NOT
    // comparison_operator — that rule is a choice of string literals for
    // *expression* comparison, already visible, and its members are single
    // operators rather than the runs a filter allows.
    filter_operator: $ => token(prec(-1, /[<>=|&@*%]+/)),

    // A parenthesised group inside a filter, `filter((1|2)&3)`: alc groups alternatives
    // and ranges this way, at link and where hosts alike, nested to any depth, and refuses
    // unbalanced parentheses (AL0104; tools/alc_probe/cases/deferred-31-32-34). Recursive,
    // so the parentheses must balance; a `(` inside a string literal stays text.
    filter_group: $ => seq('(', $.filter_value, ')'),

    // --- Sorting/SourceTableView value ---
    // sorting("Starting Date") order(ascending) where("Status" = const(Active))
    // B7b-1: the field list inside sorting( ... ) is strict -- a #if group may
    // stand at any separator (preproc_conditional_sorting_fields); the order( )
    // and where( ) suffixes are not part of it. Items stay unfielded children.
    sorting_value: $ => prec(5, choice(
      seq(
        $.sorting_keyword,
        '(',
        ...strictListBody($, 'sorting_fields', ','),
        ')',
        optional($._order_clause),
        optional($.where_clause),
      ),
      // `SourceTableView = order(descending);` -- a view with no sorting()
      // part. Until this arm existed the value fell through to
      // property_expression -> call_expression `order(descending)` (issue
      // #21). Same node as the sorting form so a consumer reads one shape.
      //
      // prec.dynamic because `order` is also a NAME at value start now
      // (`Visible = Order = Order::X;`, issue #27), so `order(descending)` has
      // a complete call_expression reading beside this one. A view value is
      // never a call, so the view reading wins the tie.
      prec.dynamic(1, seq(
        $._order_clause,
        optional($.where_clause),
      )),
      // `sorting()`: alc accepts the empty interior on every view route (B7b-1
      // Task 2, empty-interior), so an emptied configuration is valid flat text.
      // Its own arm, after the others, so the list separator keeps its B7a
      // census key occ:sorting_value:0.0.3.0.0.
      seq(
        $.sorting_keyword,
        '(',
        ')',
        optional($._order_clause),
        optional($.where_clause),
      ),
    )),
    ...strictConditionalList('sorting_fields', $ => $._identifier_or_quoted, ','),

    _order_clause: $ => seq(
      $.order_keyword,
      '(',
      choice($.ascending_keyword, $.descending_keyword),
      ')',
    ),

    // --- Link value list ---
    // "Field" = field(OtherField), "Field2" = const(Value)
    // Used by SubPageLink, SubPageView, DataItemLink, etc.
    // See the separator rule on `where_conditions`.
    link_value_list: $ => prec.left(6, $._link_value_seq),

    // prec.right: after a run, `preproc_open` is a shift/reduce — extend the
    // list or close it. A list extends as far as it can, same as every other
    // list rule here.
    _link_value_seq: $ => prec.right(choice(
      $._link_value_run,
      seq(
        optional($._link_value_run),
        repeat1(seq($.preproc_conditional_link_values, optional($._link_value_run))),
      ),
    )),

    _link_value_run: $ => prec.right(seq(
      $.link_value,
      repeat(seq(',', $.link_value)),
      optional(','),
    )),

    preproc_conditional_link_values: $ => seq(
      $.preproc_if,
      optional($._link_value_branch),
      repeat(seq($.preproc_elif, optional($._link_value_branch))),
      optional(seq($.preproc_else, optional($._link_value_branch))),
      $.preproc_endif,
    ),

    // prec(6) on the bare-seq arm matches link_value_list's prec.left(6)
    // (G11). A #if that OPENS a link list has, before the directive, both this
    // arm and a whole-value arm's link_value_list; tree-sitter resolves a
    // reduce/reduce by precedence before it consults `conflicts`, so at 0
    // against 6 the list-internal reading was dropped at generation time and
    // only the whole-value reading was ever tried (the G8 regression). Equal
    // precedence plus the declared conflict leaves it to GLR.
    _link_value_branch: $ => choice(
      seq(',', optional($._link_value_seq)),
      prec(6, $._link_value_seq),
    ),

    link_value: $ => seq(
      field('field', $._plain_name),
      '=',
      choice(
        // --- Structured link forms -------------------------------------------
        // field()/const()/filter()/upperlimit() and the dotted DataItem.Field
        // reference. Until B5b a one-entry list was also a complete `A = B`
        // comparison under the generic property name, and a prec.dynamic(1)
        // here settled that tie for the link reading. That competitor is gone:
        // link_value_list is reachable only through the six keyed link names
        // (_link_property_value), and a generic name goes to the expression path
        // (spec 2026-10-05 §3.2 item 5). What still competes is the G11
        // whole-value against list-opening `#if` choice, and prec.dynamic never
        // decided that one: both readings hold the same pairs and received the
        // same increment. The keyed conditionals' structure and the declared
        // conflicts decide it.
        choice(
          seq(
            choice($.field_keyword, $.upperlimit_keyword),
            '(',
            choice(
              field('value', $._identifier_or_quoted),
              seq($.filter_keyword, '(', field('value', $._identifier_or_quoted), ')'),
              seq($.upperlimit_keyword, '(', choice(
                field('value', $._identifier_or_quoted),
                seq($.filter_keyword, '(', field('value', $._identifier_or_quoted), ')'),
              ), ')'),
            ),
            ')'
          ),
          seq($.const_keyword, '(', optional(field('value', choice(
            $.string_literal, $.identifier, $.quoted_identifier, $._const_numeric, $.boolean,
            alias($._value_start_keyword_name, $.identifier),
            $.database_reference, $.qualified_enum_value, $.keyword_identifier,
            $.datetime_literal, $.date_literal, $.time_literal,
          ))), ')'),
          seq($.filter_keyword, '(', field('value', $.filter_value), ')'),
          // Direct reference: DataItem.FieldName (used in query DataItemLink).
          // Each identifier carries its own field; wrapping the seq put the
          // anonymous '.' inside the value field's declared type set.
          prec(3, seq(
            field('value', $._identifier_or_quoted),
            '.',
            field('value', $._identifier_or_quoted)
          )),
        ),
        // --- Bare value: Field = "Value" or Field = Value ---------------------
        // Reachable only under a link-family name (B5b). `Implementation = A = B`
        // and `Visible = HideActions = false` never get here: their names send them
        // to implementation_value_list (keyed, IMPL-01) / property_expression.
        field('value', prec(-1, $._identifier_or_quoted)),
      )
    ),

    // --- TableRelation value ---
    // Customer where("No." = field("Customer No."))
    // if("Type" = const(Item)) Item else Resource
    // `table_relation_value` is an alias name only since B5: the keyed
    // _table_relation_rooted and _table_relation_keyed_split produce it.

    // Preprocessor conditionals inside TableRelation value
    preproc_conditional_table_relation: $ => seq(
      $.preproc_if,
      optional($._table_relation_branch_slot),
      repeat(seq($.preproc_elif, optional($._table_relation_branch_slot))),
      optional(seq($.preproc_else, optional($._table_relation_branch_slot))),
      $.preproc_endif,
    ),
    // Item 81: decorations without a `;` leave the arm open, as a bare relation does
    _table_relation_branch_slot: $ => choice(
      $._table_relation_branch,
      seq($._table_relation_branch_content,
        choice($._table_relation_terminator, repeat1($._value_decoration))),
    ),

    // One #if/#elif/#else branch of a TableRelation conditional
    _table_relation_branch: $ => seq(
      $._table_relation_branch_content,
      optional(';'),
    ),

    // Branch content inside preproc_conditional_table_relation.
    // Can be a full table_relation_expression OR an else-continuation fragment
    // (e.g. 'else if (Type = const("Alloc")) "Table"' which is the tail of an
    // if_table_relation chain whose head is outside the #if block).
    // Item 29: also a where clause alone, the conditional tail of the target before the #if
    // (`Customer #if X where(..) #endif`).
    _table_relation_branch_content: $ => choice(
      $.table_relation_expression,
      $.else_table_relation_fragment,
      $.where_clause,
    ),

    // Fragment for 'else <table_relation_expression>' inside a preproc branch.
    // Used when the preceding if-chain ends before the #if and this branch continues it.
    else_table_relation_fragment: $ => prec.right(15, seq(
      $.else_keyword,
      field('else_relation', $.table_relation_expression),
    )),

    table_relation_expression: $ => choice(
      $.simple_table_relation,
      $.if_table_relation,
      $.preproc_conditional_table_relation,
    ),

    if_table_relation: $ => prec.right(15, seq(
      $.if_keyword,
      '(',
      $.where_conditions,
      ')',
      // item 29: the target may be a #if (`if (..) #if X A #else B #endif`)
      field('then_relation', choice($.simple_table_relation, $.preproc_conditional_table_relation)),
      optional(seq(
        $.else_keyword,
        field('else_relation', $.table_relation_expression)
      ))
    )),

    simple_table_relation: $ => prec.right(20, seq(
      field('target', $.qualified_name),
      optional(prec(25, $.where_clause)),
    )),

    // The relation target, as alc's ParseQualifiedName reads it: identifier-token segments.
    // In the keyed TableRelation states the only keyword tokens are `if` (value start) and
    // `where` / `else` (after a target), so every other word -- `System`, `Table`, `Begin`,
    // `Then` -- extracts as `identifier`, matching alc (Task 1 probes: begin/end/then and the
    // 36 keyword-segment cases accepted; if/else/where rejected). That is not enough at the
    // first segment, where only `if` is a live keyword: `Else."No."` and `Where."No."` parsed
    // clean, so `relation_target_names` reserves if/else/where (spec rev 4 item 5). Segments carry no field:
    // which one is the table needs symbol resolution (spec 2026-10-04 §3.2 item 1, rev 4).
    qualified_name: $ => prec.right(seq(
      $._qualified_name_segment,
      repeat(seq('.', $._qualified_name_segment)),
    )),
    _qualified_name_segment: $ => reserved('relation_target_names', choice($.identifier, $.quoted_identifier)),

    // Issue #36: a dotted object name after `extends` / `implements`, two segments or more
    // (one segment stays a plain name), aliased to qualified_name. See _object_name_ref().
    _dotted_object_name: $ => seq(
      $._identifier_or_quoted,
      repeat1(seq('.', $._identifier_or_quoted)),
    ),

    // Issues #48/#50: the same name after `Database::` and the other `X::` prefixes. Its
    // own rule for the prec(300): it ties database_reference's, so every `.` is a declared
    // GLR conflict rather than a static reduce (see database_reference). Left recursion,
    // not repeat1(): the repeat's helper rule carries no precedence, so the reduce won
    // statically and `Database::A.B.C` took two segments. Hidden, so it stays flat.
    // prec.dynamic per level: dynamic precedence sums over a subtree, so the reading that
    // takes the most segments into the name wins (a flat +1 tied A.B.C against A.B + .C).
    _dotted_reference_name: $ => prec.dynamic(1, prec(300, seq(
      choice($._identifier_or_quoted, $._dotted_reference_name),
      '.',
      $._identifier_or_quoted,
    ))),

    // --- Permissions value list ---
    // tabledata Customer = R, tabledata "Sales Header" = RIMD
    // Permission list that allows preprocessor conditionals between items
    // Items separated by commas, with preproc blocks interleaved
    // See the separator rule on `where_conditions`. alc on the omitted comma:
    //   Permissions = tabledata T1 = R tabledata T2 = R;  -> AL0104 "',' expected"
    // B11: a list OPENED by a #if needs a witness in that #if; an empty opening #if is a
    // decoration of the value (spec 2026-10-05 §3.1 step 1). Branches keep _permission_seq.
    tabledata_permission_list: $ => choice(
      $._permission_run,
      seq($._permission_run, $._permission_more),
      seq(alias($._permission_open_conditional, $.preproc_conditional_permissions),
        optional($._permission_run), optional($._permission_more)),
    ),
    ...listOpenerRules('_permission', 'preproc_conditional_permissions', '_permission_branch',
      '_permission_seq', '_permission_run', '_permission_more', true),
    // A permission list opened by an all-absent #if, for the hosts with no decoration
    // slot (permissions_property, preproc_split_permissions_property and its heads):
    // the shape tabledata_permission_list had before B11's witness.
    // At permissions_property, never the empty conditional alone: then nothing is a
    // list there, and the property would end at the #endif of an empty value.
    _permission_list_empty_open: $ => seq(
      alias($._permission_empty_conditional, $.preproc_conditional_permissions),
      choice(seq($._permission_run, optional($._permission_more)), $._permission_more),
    ),
    // In a split head or tail the list may be that conditional alone (base tree).
    _permission_list_empty_any: $ => prec.right(seq(
      alias($._permission_empty_conditional, $.preproc_conditional_permissions),
      optional($._permission_run), optional($._permission_more),
    )),
    // Item 23: no prec.right here or on the lists that end in it. After a group whose
    // arms carry the property's `;`, a following #if may be more of the list or the next
    // body element (`#if X procedure ...`), so the shift forks ([tabledata_permission_list],
    // [_permission_list_empty_open]). Both complete only for an empty `#if Y #endif` next;
    // see deferred item 23 for how that tie falls (no dynamic precedence here: +1 per group
    // outweighed the B11 `;`-inside sequence's own steps and broke two fixtures).
    _permission_more: $ => repeat1(seq($.preproc_conditional_permissions, optional($._permission_run))),

    // prec.right: after a run, `preproc_open` is a shift/reduce — extend the
    // list or close it. A list extends as far as it can, same as every other
    // list rule here.
    _permission_seq: $ => prec.right(choice(
      $._permission_run,
      seq(optional($._permission_run), $._permission_more),
    )),

    _permission_run: $ => prec.right(seq(
      $.tabledata_permission,
      repeat(seq(',', $.tabledata_permission)),
      optional(','),
    )),

    // Preprocessor conditionals inside permission lists
    // Comma may appear inside #if when wrapping trailing entries
    // Semicolon may also appear when the property's terminating ; is inside the #if block
    preproc_conditional_permissions: $ => seq(
      $.preproc_if,
      optional($._permission_branch),
      repeat(seq($.preproc_elif, optional($._permission_branch))),
      optional(seq($.preproc_else, optional($._permission_branch))),
      $.preproc_endif,
    ),

    // One non-empty #if/#elif/#else branch of a permission list:
    // [,] item [, item]* [, | ;]  — the leading comma or at least one item.
    // The leading comma belongs to the item BEFORE the #if; the trailing ';' is
    // the property's own terminator when it falls inside the branch, which is
    // why it may only appear after the last entry and never between two.
    // The trailing ';' is the PROPERTY's own terminator, which real AL puts
    // inside the #if when the last entry is conditional. It belongs only here,
    // never in `_permission_run`: at the top level a ';' after an entry is
    // always the property terminator, and offering both readings is an
    // unresolvable shift/reduce.
    _permission_branch: $ => choice(
      seq(',', optional($._permission_seq), optional(';')),
      seq($._permission_seq, optional(';')),
    ),

    // Visible since the losslessness pass. It was `_tabledata_keyword`, a hidden
    // rule over a bare kw(), and was the largest single byte-gap cluster left
    // after the type keywords: 23,481 occurrences across BC.History where
    //   Permissions = tabledata Customer = R, table Customer = X;
    // covered the bytes spelling `table` with `table_keyword -> "table"` and the
    // bytes spelling `tabledata` with nothing at all.
    //
    // `OptionMembers = TableData,...` and `Option TableData,...` take the same
    // token as a leaf identifier, `_tabledata_identifier`, in `option_member` and
    // `_option_values_lone` (deferred item 27). Those sites aliased THIS rule
    // before, which gave that one identifier an anonymous "tabledata" child.
    tabledata_keyword: $ => alias(kw('tabledata'), 'tabledata'),
    // ONE occurrence on purpose: the generator names an unnamed token after its
    // most-used alias, and two `identifier` uses outvoting this one 'tabledata' use
    // renamed the keyword's child (grammar_name 'identifier' in every Permissions).
    _tabledata_identifier: $ => alias(kw('tabledata'), $.identifier),

    tabledata_permission: $ => seq(
      choice(
        $.tabledata_keyword,
        $.table_keyword,
        $.codeunit_keyword,
        $.page_keyword,
        $.report_keyword,
        $.query_keyword,
        $.xmlport_keyword,
        // Must be the SAME `system_keyword` rule that `keyword_identifier` uses,
        // not a bare kw(). Both rules are reachable from a property value, so
        // with one side named and the other bare the parser has to decide which
        // rule owns the token before it can see the `*`/name that disambiguates,
        // and `tree-sitter generate` fails with an unresolved conflict between
        // `tabledata_permission` and `system_keyword`. Routing both through the
        // one rule removes the choice instead of forking on it.
        //
        // It also gives `system` a node here, which it did not have before —
        // the same leaf gap `tabledata_keyword` carried until the losslessness
        // pass closed it, one entry above.
        $.system_keyword,
      ),
      // '*' keeps the field: the wildcard IS the table name, so an anonymous
      // node in this field's type set is correct here (cf. operator fields).
      choice($._namespaced_ref_table_name, field('table_name', '*')),
      '=',
      field('permission', $.permission_type)
    ),

    permission_type: $ => token(prec(-1, new RustRegex('[rRiImMdDxX]+'))),

    // --- OrderBy value list ---
    // ascending("No.", Name)
    // The outer comma list is property-value routing and stays NOT strict
    // (B7b-1 spec section 2): a #if group between two items is an ERROR.
    // An item may have an empty interior, `ascending()` (alc accepts it, B7b-1
    // Task 2, empty-interior): _order_by_item_empty, aliased to order_by_item.
    // It is a separate rule rather than an arm of order_by_item so that both
    // separators keep their B7a census keys (occ:order_by_item:3.0.0,
    // occ:order_by_list:0.1.0.0).
    order_by_list: $ => prec.left(5, seq(
      choice($.order_by_item, alias($._order_by_item_empty, $.order_by_item)),
      repeat(seq(',', choice($.order_by_item, alias($._order_by_item_empty, $.order_by_item))))
    )),

    // B7b-1: the field list inside ascending( ... ) / descending( ... ) is
    // strict -- a #if group may stand at any separator
    // (preproc_conditional_order_by_fields). Items stay unfielded children.
    order_by_item: $ => seq(
      choice($.ascending_keyword, $.descending_keyword),
      '(',
      ...strictListBody($, 'order_by_fields', ','),
      ')'
    ),
    ...strictConditionalList('order_by_fields', $ => $._identifier_or_quoted, ','),

    _order_by_item_empty: $ => seq(
      choice($.ascending_keyword, $.descending_keyword),
      '(',
      ')'
    ),

    // --- Implementation value list ---
    // "My Interface" = "My Codeunit"
    // See the separator rule on `where_conditions`.
    // B11: as tabledata_permission_list, the opening #if needs a witness.
    implementation_value_list: $ => prec.right(choice(
      $._impl_value_run,
      seq($._impl_value_run, $._impl_value_more),
      seq(alias($._impl_value_open_conditional, $.preproc_conditional_impl_values),
        optional($._impl_value_run), optional($._impl_value_more)),
    )),
    ...listOpenerRules('_impl_value', 'preproc_conditional_impl_values', '_impl_value_branch',
      '_impl_value_seq', '_impl_value_run', '_impl_value_more', false),
    _impl_value_more: $ => prec.right(repeat1(seq($.preproc_conditional_impl_values, optional($._impl_value_run)))),

    // prec.right: after a run, `preproc_open` is a shift/reduce — extend the
    // list or close it. A list extends as far as it can, same as every other
    // list rule here.
    _impl_value_seq: $ => prec.right(choice(
      $._impl_value_run,
      seq(optional($._impl_value_run), $._impl_value_more),
    )),

    _impl_value_run: $ => prec.right(seq(
      $.implementation_value,
      repeat(seq(',', $.implementation_value)),
      optional(','),
    )),

    preproc_conditional_impl_values: $ => seq(
      $.preproc_if,
      optional($._impl_value_branch),
      repeat(seq($.preproc_elif, optional($._impl_value_branch))),
      optional(seq($.preproc_else, optional($._impl_value_branch))),
      $.preproc_endif,
    ),

    _impl_value_branch: $ => choice(
      seq(',', optional($._impl_value_seq)),
      $._impl_value_seq,
    ),

    // Reachable only under the three keyed Implementation names (IMPL-01, deferred
    // item 117.1). A one-entry list is also a complete `A = B` comparison, and until
    // IMPL-01 the list sat in the generic _property_value, where that tie was settled
    // by prec.dynamic(1) here, prec.dynamic(-2) on a dotted name (so `StyleExpr =
    // Rec."Related Table ID" = SourceTableId;` stayed a comparison, and so did a single
    // qualified Implementation pair, wrongly) and the reserved set below (`Visible =
    // HideActions = false;`). Keyed by name there is no comparison reading left, so
    // both dynamic precedences are gone (BC.History trees byte-identical without them).
    // The reserved set stays: `true`/`false` are not names here either.
    //
    // Issue #47: either name may be namespace-qualified (`NsA."Dep Iface" =
    // "Impl"`), one qualified_name.
    implementation_value: $ => seq(
      field('interface', choice(
        $._implementation_head,
        alias($._dotted_implementation_name, $.qualified_name),
      )),
      '=',
      field('implementation', choice(
        $._implementation_name,
        alias($._dotted_implementation_name, $.qualified_name),
      )),
    ),

    // Issue #47: a dotted interface or codeunit name in implementation_value. The
    // first segment is a value-start head (see _implementation_head), so a name
    // rooted at a keyword word (`System.Foo.I`) is not covered: deferred item 117.
    _dotted_implementation_name: $ => seq(
      $._implementation_head,
      repeat1(seq('.', $._identifier_or_quoted)),
    ),

    // _identifier_or_quoted under the `implementation_names` reserved set.
    // reserved() marks the steps of the rule it wraps, and the table builder
    // gives a parse state the largest set among items whose NEXT STEP IS
    // `identifier` ITSELF (build_parse_table.rs, `keyword_capture_token`). So
    // the set has to live on the rule that names $.identifier directly:
    // wrapping `reserved(..., $._identifier_or_quoted)` marks a non-terminal
    // step, the closure item `_identifier_or_quoted: . identifier` still
    // carries the global set, and nothing is reserved. Measured, not argued.
    _implementation_name: $ => reserved('implementation_names', choice(
      $.identifier,
      $.quoted_identifier,
      alias($.keyword_as_identifier, $.identifier),
    )),

    // implementation_value's interface is a value-start head, so it does not
    // offer keyword_as_identifier (see _plain_name). The implementation side is
    // not at value start and keeps _implementation_name. The reserved set sits
    // here too, on the rule that names $.identifier directly (before IMPL-01 it kept
    // `Visible = HideActions = false;` from becoming an implementation_value).
    _implementation_head: $ => reserved('implementation_names', choice(
      $.identifier,
      $.quoted_identifier,
    )),

    // --- OptionMembers value list ---
    // Option1, Option2, "Option 3"
    // Also supports leading/trailing commas for blank entries: ,Sale,"Total Sale"
    // ORDINALS COME FROM SEPARATOR POSITION, NOT FROM CHILD INDEX.
    //
    // An empty slot produces NO node, so `OptionMembers = Accepted,Posted,,"X",Y`
    // yields four `option_member` children for five ordinals, and a consumer
    // counting children reads "X" as ordinal 2 when it is ordinal 3. In AL an
    // option's stored value IS its ordinal, so that is a wrong answer, not a
    // cosmetic one. 48 of BC.History's 15,358 files contain an empty slot.
    //
    // This is not a defect and it is not fixable here: tree-sitter REJECTS a
    // token that can match the empty string ("Error when generating parser",
    // measured, not assumed), so a zero-width placeholder node cannot exist.
    // tree-sitter-javascript has the identical behaviour for array holes
    // `[1,,2]`.
    //
    // Nothing is lost. The commas are real anonymous tokens in the tree and are
    // queryable — `(option_member_list "," @sep)` — so the ordinal of every
    // member is recoverable from separator positions, and two ADJACENT commas
    // are exactly an empty ordinal. A genuinely dropped member is a different
    // and detectable thing: its bytes would belong to no leaf, which
    // tools/validate_al_file.py's byte-roundtrip check reports.
    //
    // Shape pinned by test/corpus/option_empty_members_test.txt.
    option_member_list: $ => prec.right(choice(
      // Standard: Member, Member, ... (also supports empty slots: Member,,Member)
      // A #if/#endif may wrap comma-terminated members (BC gates legacy
      // IncludedPermissionSets entries behind `#if not CLEANxx`). The preproc
      // block is gated behind a comma so a bare `value #if` (next property
      // guarded) does NOT fork the single-value case.
      // A #if may also OPEN the list, its members continued after #endif
      // (`OptionMembers = #if X A, #endif B, C;`, alc-accepted in every
      // configuration; it ERRORed until G11). A member must follow the
      // #endif: with nothing after it the #if is a whole value instead.
      seq(
        choice(
          $.option_member,
          // B11: the opening #if has a witness, so an empty one is a decoration of the
          // value, never a list opener (spec 2026-10-05 §3.4, the generic empty prefix).
          seq(alias($._option_members_open_conditional, $.preproc_conditional_option_members), $.option_member),
        ),
        repeat(choice(
          seq(',', optional($.option_member)),
          $._option_members_comma_conditional,
        ))
      ),
      // B11 §3.1 step 3: an entirely conditional OptionMembers list, `;` after: element
      // conditionals carry their own `,` and blank slots stay (spec §5.3, hole-aware), as
      // the link list's conditional-led form does. Separators are the oracle's per
      // configuration (list validator), not the grammar's. The leading #if must have an arm
      // holding a `,` (`#if X A #endif , B;` is an ERROR, B13 debt), so a run of
      // comma-free single values (`Caption = #if X 'a' #endif #if not X 'b' #endif ;`)
      // stays the generic step 5 ERROR (B13): without the property name, a run of bare
      // members is indistinguishable from it. The element after the leader is never a
      // member: that is the first alternative's (`#if X A, #endif B, C`).
      // prec.dynamic(-1): where another reading completes (an all-`,` run is also a
      // Permissions list of `,` arms), that reading, the tree before B11, stays.
      prec.dynamic(-1, seq(
        alias($._option_members_run_open, $.preproc_conditional_option_members),
        choice($.preproc_conditional_option_members, ','),
        repeat(choice($.preproc_conditional_option_members, ',', $.option_member)),
      )),
      // With leading commas (blank entries): ,,,Member,Member
      // Used at generic property values: ,Sale,"Total Sale" (the Option type has its own
      // list since B7b-1e, the keyed OptionMembers property since item 37)
      seq(
        repeat1(','),
        optional(seq(
          $.option_member,
          repeat(seq(',', optional($.option_member)))
        ))
      ),
    )),

    // #if/#endif wrapping comma-terminated option members inside a list value
    // (e.g. IncludedPermissionSets entries gated by `#if not CLEANxx`). Each
    // wrapped member keeps its trailing comma so the list continues cleanly.
    preproc_conditional_option_members: $ => seq(
      $.preproc_if,
      optional($._option_members_branch),
      repeat(seq($.preproc_elif, optional($._option_members_branch))),
      optional(seq($.preproc_else, optional($._option_members_branch))),
      $.preproc_endif,
    ),

    // `, #if ... #endif [member]` inside an option list. A rule of its own,
    // prec.right(1), B11: after a `,` a #if is a mid-list conditional, never the end of
    // the list (an empty slot) followed by a suffix decoration. Inside the list's repeat
    // the two were one auxiliary symbol's items, which tree-sitter marks a repetition
    // conflict and resolves to the reduce at runtime (lib/src/parser.c,
    // `shift.repetition`), so precedence there was never consulted; out here the
    // shift's prec(1) beats the reduce (right: a member after #endif is shifted, as the
    // list did).
    _option_members_comma_conditional: $ => prec.right(1, seq(
      ',', $.preproc_conditional_option_members, optional($.option_member))),
    // B11: the #if that OPENS an option list at a property has a witness (an empty one
    // is a decoration of the value).
    _option_members_open_conditional: $ => witnessConditional($, $._option_members_branch, null),
    // One branch's members: `A, B,` or `A, B` -- the same text in every branch,
    // so one rule. Non-empty (tree-sitter forbids empty rules): the list-internal
    // conditional wraps it in optional(), witnessConditional takes it as the witness.
    // B11 (spec 2026-10-05 §4.1, §5.3 hole-aware): a branch may also hold blank slots --
    // a leading `,`, consecutive `,,` and a trailing `,` -- so that every comma and
    // every ordinal of an entirely conditional list survives. Either one member, or a
    // branch with at least one `,` (_option_members_branch_c), which the entirely
    // conditional list uses as its witness.
    _option_members_branch: $ => choice(
      $._option_members_branch_c,
      $.option_member,
    ),
    // Right-recursive: no two members adjacent. (A repeat here would be merged with
    // option_member_list's identical `repeat1(',')` into one auxiliary symbol.)
    _option_members_branch_c: $ => choice(
      seq(',', optional($._option_members_branch)),
      seq($.option_member, ',', optional($._option_members_branch)),
    ),
    // The leader of the entirely conditional list (option_member_list, B11): a #if with
    // an arm holding a `,` (every other present arm one member).
    _option_members_run_open: $ => witnessConditional($, $._option_members_branch_c, $.option_member),

    // --- OptionMembers, keyed by name (B13, deferred item 37) ---
    // The value a flat parse gives keeps its shape: one bare member is the leaf the generic
    // value gave it (an identifier, quoted_identifier, ...; 146 production sites), anything
    // else an option_member_list. A #if group may stand at any separator, hold members,
    // blank slots (`,`) and nested groups, or replace a member: the list is a run of
    // members, `,` and groups in which no two members are adjacent (`C D` stays an ERROR;
    // `A #if X #endif B` is the oracle's per configuration, as in every strict list).
    // Blank slots are kept (ordinals come from separator positions, see option_member_list),
    // so the units are not strictListBody's `item (sep item)*`. A list that is ONE group is
    // also the whole-value `;`-after group (each arm the flat value); that reading wins.
    _option_values_property_value: $ => choice(
      $.identifier,
      $.quoted_identifier,
      $.string_literal,
      $.integer,
      alias($._negative_integer, $.integer),
      $.boolean,
      $.keyword_identifier,
      alias($._value_start_keyword_name, $.identifier),
      alias($._option_values_list, $.option_member_list),
      // prec.dynamic(1): a list that is ONE group reads the same text; the whole value wins
      prec.dynamic(1, alias($._option_values_after_group, $.preproc_conditional_property_value)),
    ),
    ...valueRunRules('_option_values', $ => $._option_values_property_value, true),
    ...afterGroupRules('_option_values', $ => $._option_values_property_value, true),
    _option_values_list: $ => choice(
      // a lone member whose flat reading is a one-member list (`OptionMembers = Internal;`)
      alias($._option_values_lone, $.option_member),
      seq($.option_member, $._option_values_more),
      $._option_values_more,
    ),
    // the option_member kinds that are not one of the bare leaves above
    _option_values_lone: $ => choice(
      prec.dynamic(-2, seq('-', $.integer)),
      $._tabledata_identifier,
      $.local_keyword,
      $.internal_keyword,
      $.protected_keyword,
      $.public_keyword,
      alias($._and_token, $.identifier),
      alias($._or_token, $.identifier),
      alias($._xor_token, $.identifier),
      alias($._div_token, $.identifier),
      alias($._mod_token, $.identifier),
      alias($._in_token, $.identifier),
      alias($._not_token, $.identifier),
    ),
    // (separator member?)+ ; a separator is `,` or a group
    _option_values_more: $ => repeat1(seq(
      choice(',', $._option_values_group),
      optional($.option_member),
    )),
    // a group's arm, and the list after a leading `,`: any non-empty run
    _option_values_rest: $ => choice(
      seq($.option_member, optional($._option_values_more)),
      $._option_values_more,
    ),
    _option_values_group: $ => alias($._option_values_conditional, $.preproc_conditional_option_members),
    _option_values_conditional: $ => seq(
      $.preproc_if,
      optional($._option_values_rest),
      repeat(seq($.preproc_elif, optional($._option_values_rest))),
      optional(seq($.preproc_else, optional($._option_values_rest))),
      $.preproc_endif,
    ),

    option_member: $ => choice(
      $.identifier,
      $.quoted_identifier,
      $.string_literal,
      $.integer,             // Numeric option members (ValuesAllowed = 0, None, Partial)
      // A signed member loses every GLR fork (prec.dynamic(-2), like
      // unary_expression): after an operand group, `G - 1` / `G -1` is the
      // additive (group -1) and not a comma-less group-then-member reading
      // (0 - 2) (B7b-2 Task 10 fix round 3). Unforked parses ignore it.
      prec.dynamic(-2, alias($._negative_integer, $.integer)),  // `-1` as one signed literal (issue #23)
      prec.dynamic(-2, seq('-', $.integer)),   // `- 1` with whitespace, as before
      $.keyword_identifier,  // System, Action, etc.
      // Not keyword_as_identifier: option_member heads a value (see
      // _plain_name). Only the two words whose tokens are live there anyway.
      alias($._value_start_keyword_name, $.identifier),
      $._tabledata_identifier,  // TableData; a leaf, like every identifier (item 27)
      $.local_keyword,       // 'Local' as option member
      $.internal_keyword,    // 'Internal' as option member
      $.protected_keyword,   // 'Protected' as option member
      // 'Public' as option member. AL's four access levels are Local, Internal,
      // Protected and Public; the first three were named here and the fourth was
      // not, so `Access = Public;` produced `value: (identifier)` while
      // `Access = Internal;` produced `value: (option_member_list (option_member
      // (internal_keyword)))` — the same property with two shapes depending on
      // which level was written. This is also the only remaining reference to
      // $.public_keyword now that interface_declaration's dead header clause is
      // gone, so dropping it would orphan that rule.
      $.public_keyword,      // 'Public' as option member
      $.boolean,             // true/false as option member
      // B6: the seven `code_names` operator words, which alc accepts as option
      // members in any position (`OptionMembers = and,or;`; production: BCApps
      // TaxTestConditionItem.Table.al, `" ",and,or`). A first member shares its
      // parse state with the generic property value's `_expression`, whose
      // `code_names` set then reserves the word, so the identifier arm cannot take
      // it; the keyword token arrives instead and is renamed back to an identifier.
      alias($._and_token, $.identifier),
      alias($._or_token, $.identifier),
      alias($._xor_token, $.identifier),
      alias($._div_token, $.identifier),
      alias($._mod_token, $.identifier),
      alias($._in_token, $.identifier),
      alias($._not_token, $.identifier),
    ),

    // =====================================================================
    // Table internals
    // =====================================================================

    // --- Fields section ---
    // fields { field(1; "No."; Code[20]) { } }
    fields_section: $ => seq(
      $.fields_keyword,
      '{',
      optional(field('body', $.fields_body)),
      '}'
    ),
    fields_body: $ => repeat1(choice(
      $.field_declaration,
      $.attribute_item,
      $.preproc_conditional_fields,
      $.preproc_split_table_field,
      $.preproc_split_table_field_open,
      // Extension modifications inside fields section
      $.modify_modification,
    )),

    preproc_conditional_fields: $ => seq(
      $.preproc_if,
      optional($._field_branch_items),
      repeat(seq($.preproc_elif, optional($._field_branch_items))),
      optional(seq($.preproc_else, optional($._field_branch_items))),
      $.preproc_endif,
    ),

    // Shared by preproc_conditional_fields and preproc_split_table_field_open,
    // so both reach the same repeat symbol (same device as _key_branch_items).
    _field_branch_items: $ => repeat1(choice(
      $.field_declaration, $.attribute_item, $.modify_modification, $.preproc_conditional_fields,
    )),

    // A field whose BODY is opened inside a #if and closed after #endif:
    //   #if not CLEANSCHEMA26
    //       field(13; A; Code[10])
    //       {
    //           ObsoleteState = Removed;
    //   #endif
    //           trigger OnValidate() begin … end;
    //       }
    // Only the #if-taken configuration compiles (alc: symbol undefined ACCEPT,
    // defined REJECT, AL0104) -- Microsoft ships these as removed-field schema
    // blocks nobody builds clean (FixedAssetShift.Table.al, SOASetup.Table.al,
    // BankAccount.Table.al, BC 29). So the tree is that one reading, and it is
    // unambiguous. The branch may lead with complete fields. Table-field
    // analogue of preproc_split_code_block_over_endif.
    //
    // Issue #44 (F3): with `#elif` / `#else` arms that open the field too, every
    // configuration compiles (tools/alc_probe/cases/issue44/f3/):
    //   #if V15  field(10; R; Enum E) {  #else  field(10; R; Option) {  #endif  shared }
    preproc_split_table_field_open: $ => seq(
      $.preproc_if,
      $._table_field_open_arm,
      repeat(seq($.preproc_elif, $._table_field_open_arm)),
      optional(seq($.preproc_else, $._table_field_open_arm)),
      $.preproc_endif,
      optional(field('body', $.declaration_body)),
      '}',
    ),

    _table_field_open_arm: $ => choice(
      seq(
        optional($._field_branch_items),
        $._table_field_header,
        '{',
        optional(field('body', $.declaration_body)),
      ),
      $.preproc_conditional_table_field_open,
    ),

    // A nested `#if` whose arms open the field (named like item 77's header group).
    preproc_conditional_table_field_open: $ => seq(
      $.preproc_if,
      $._table_field_open_arm,
      repeat(seq($.preproc_elif, $._table_field_open_arm)),
      optional(seq($.preproc_else, $._table_field_open_arm)),
      $.preproc_endif,
    ),

    field_declaration: $ => seq(
      // Shared with preproc_split_table_field(_open), which must reduce the
      // same unit at the hard ')'.
      $._table_field_header,
      // A pragma-only #if/#endif may sit between the field header and its body
      // (Microsoft BC wraps `#pragma warning disable/restore ASxxxx` in
      // `#if not CLEANxx`/`#endif`). It only attaches here when a `{` body
      // follows, so an #if-wrapped sibling field stays at section level.
      // Zero preproc → repeat matches nothing → tree is byte-identical.
      optional(seq(
        repeat($.preproc_pragma_only),
        $._declaration_body_block
      ))
    ),

    // --- Keys section ---
    // keys { key(PK; "No.") { Clustered = true; } }
    keys_section: $ => seq(
      $.keys_keyword,
      '{',
      optional(field('body', $.keys_body)),
      '}'
    ),
    keys_body: $ => repeat1(choice(
      $.key_declaration,
      $.attribute_item,
      $.preproc_conditional_keys,
      $.preproc_split_key,
    )),

    // A key whose HEADER differs per branch and whose body is shared after
    // #endif. A branch may lead with complete keys, which is what
    // ItemLedgerEntry.Table.al:717 (IT layer, BC 29) does:
    //   #if not CLEAN28 key(K21; ...) { } ... key(Key24; SystemModifiedAt)
    //   #else key(Key21; SystemModifiedAt) #endif { }
    // The body is required: without it the text is a preproc_conditional_keys.
    // alc accepts both configs. Sibling of preproc_split_table_field.
    //
    // NO prec: a bodiless `key(K; A)` before `#else` is a complete key_declaration
    // too, and only the `{` after `#endif` tells the readings apart. prec(25)
    // resolved that shift/reduce silently and broke every plain
    // `#if key(A; B) #else key(A; C) #endif`. GLR decides via the declared conflict.
    preproc_split_key: $ => seq(
      $.preproc_if,
      optional($._key_branch_items),
      $._key_header,
      repeat(seq($.preproc_elif, optional($._key_branch_items), $._key_header)),
      optional(seq($.preproc_else, optional($._key_branch_items), $._key_header)),
      $.preproc_endif,
      $._declaration_body_block,
    ),

    preproc_conditional_keys: $ => seq(
      $.preproc_if,
      optional($._key_branch_items),
      repeat(seq($.preproc_elif, optional($._key_branch_items))),
      optional(seq($.preproc_else, optional($._key_branch_items))),
      $.preproc_endif,
    ),

    _key_header: $ => keyHeader($),

    // Shared by preproc_conditional_keys and preproc_split_key, so the two
    // reach the same repeat symbol and differ only after the branch's items.
    _key_branch_items: $ => repeat1(choice($.key_declaration, $.attribute_item, $.preproc_conditional_keys)),

    key_declaration: $ => seq(
      $._key_header,
      optional($._declaration_body_block),
    ),

    // Comma-separated list of field names (keys, fieldgroups, addlast/addfirst,
    // split key headers). B7b-1: a #if group may stand at any separator. The
    // list stays unfielded: raw items outside a group are unfielded children
    // here, items inside an arm unfielded children of
    // preproc_conditional_field_list_items.
    field_list: $ => seq(
      ...strictListBody($, 'field_list_items', ','),
    ),
    ...strictConditionalList('field_list_items', $ => $._identifier_or_quoted, ','),

    // --- Fieldgroups section ---
    // fieldgroups { fieldgroup(DropDown; "No.", Name) { } }
    fieldgroups_section: $ => seq(
      $.fieldgroups_keyword,
      '{',
      optional(field('body', $.fieldgroups_body)),
      '}'
    ),
    fieldgroups_body: $ => repeat1(choice(
      $.fieldgroup_declaration,
      $.preproc_conditional_fieldgroups,
      // Extension modifications for fieldgroups
      $.addlast_fieldgroup_modification,
      $.addfirst_fieldgroup_modification,
    )),

    // The field list is optional here only: alc accepts `addlast(DropDown; )`
    // (B7b-1 Task 2, route key-fields / addlast_fieldgroup_modification,
    // empty-interior), while an empty key or fieldgroup list is AL0306.
    addlast_fieldgroup_modification: $ => seq(
      $.addlast_keyword, '(', field('target', $._identifier_or_quoted), ';',
      optional(field('fields', $.field_list)), ')',
      optional(seq('{', '}'))
    ),

    addfirst_fieldgroup_modification: $ => seq(
      $.addfirst_keyword, '(', field('target', $._identifier_or_quoted), ';',
      field('fields', $.field_list), ')',
      optional(seq('{', '}'))
    ),

    preproc_conditional_fieldgroups: $ => seq(
      $.preproc_if,
      repeat(choice($.fieldgroup_declaration, $.preproc_conditional_fieldgroups)),
      repeat(seq($.preproc_elif, repeat(choice($.fieldgroup_declaration, $.preproc_conditional_fieldgroups)))),
      optional(seq($.preproc_else, repeat(choice($.fieldgroup_declaration, $.preproc_conditional_fieldgroups)))),
      $.preproc_endif,
    ),

    fieldgroup_declaration: $ => seq(
      $.fieldgroup_keyword,
      '(',
      field('name', $._identifier_or_quoted),
      ';',
      field('fields', $.field_list),
      ')',
      optional(seq(
        $._declaration_body_block
      ))
    ),

    // =====================================================================
    // Type system
    // =====================================================================

    type_specification: $ => choice(
      prec(2, $.array_type),
      prec(2, $.list_type),
      prec(2, $.dictionary_type),
      prec(1, $.text_type),
      prec(1, $.code_type),
      $.option_type,
      $.record_type,
      $.dotnet_type,
      $.object_reference_type,  // Codeunit, Page, Report, Query, Xmlport, Enum, Interface
      $.basic_type,
      $.identifier,             // Fallback for unknown types (HttpClient, DotNet, etc.)
      $.quoted_identifier,      // Quoted type references
    ),

    // Text[100] or plain Text
    text_type: $ => choice(
      prec(11, seq($.text_keyword, '[', field('length', $.integer), ']')),
      prec(10, $.text_keyword)
    ),

    // Code[20] or plain Code
    code_type: $ => choice(
      prec(11, seq($.code_keyword, '[', field('length', $.integer), ']')),
      prec(10, $.code_keyword)
    ),

    // Option with optional member list: Option OptionA, OptionB
    // Supports leading commas: Option ,,,,"Page","Query"
    // B7b-1e (deferred item 46, spec docs/superpowers/specs/2026-11-09-b7b-1e-option-members-design.md):
    // the type has its own list, aliased option_member_list (the generic property's
    // option_member_list, item 65, is untouched): members, `,` and #if groups at any separator,
    // no two members adjacent; a group's arms are the keyed OptionMembers run (blank slots,
    // nested groups). Blank ordinals are kept, so not strictListBody (item 37).
    // The host may own a group after the type (a parameter group, a var block or pragma-only
    // group before `begin`, an interface sibling). So an all-empty group is the list's only
    // when more of the list follows (_option_type_group_e is never last: an empty trailing
    // group stays the host's, and main's pragma-only / empty var-block GLR tie, decided by
    // version order, sees no third reading), and a witnessed group loses where the host
    // reading also completes (prec.dynamic(-1): arms of nested empty groups).
    // shortcut: a trailing all-empty group in a variable's type (`V: Option A #if X #endif;`)
    // ERRORs as on main (item 80); a bare `Option` then a host group ERRORs as on main (item 79).
    option_type: $ => prec.right(1, seq(
      $.option_keyword,
      optional(alias($._option_type_members, $.option_member_list)),
    )),
    _option_type_members: $ => choice(
      seq($.option_member, optional($._option_type_more)),
      $._option_type_more,
    ),
    _option_type_more: $ => choice(
      seq(
        choice(',', alias($._option_type_group_w, $.preproc_conditional_option_members)),
        optional($.option_member),
        optional($._option_type_more),
      ),
      seq(
        alias($._option_type_group_e, $.preproc_conditional_option_members),
        choice(seq($.option_member, optional($._option_type_more)), $._option_type_more),
      ),
    ),
    _option_type_group_w: $ => prec.dynamic(-1, witnessConditional($, $._option_values_rest, null)),
    _option_type_group_e: $ => seq(
      $.preproc_if, repeat($.preproc_elif), optional($.preproc_else), $.preproc_endif),

    // Record "Customer" or Record Customer or Record 2000000041 [temporary]
    // Also: Record System.Reflection.Field temporary
    record_type: $ => prec.right(seq(
      prec(1, $.record_keyword),
      $._namespaced_ref_reference,
      optional($.temporary_keyword)
    )),

    // DotNet "System.Text.StringBuilder" or DotNet System.DateTime type reference
    dotnet_type: $ => prec.right(seq(
      $.dotnet_keyword,
      choice(
        field('reference', $.string_literal),
        $._namespaced_ref_reference,
      )
    )),

    // Object reference types: Codeunit "Sales-Post", Page "Customer Card", etc.
    // Also supports namespaced: Codeunit System.Environment."Client Type Management"
    object_reference_type: $ => prec.right(seq(
      field('object_type', choice(
        $.codeunit_keyword,
        $.page_keyword,
        $.report_keyword,
        $.query_keyword,
        $.xmlport_keyword,
        $.enum_keyword,
        $.interface_keyword,
        $.testpage_keyword,
        $.testrequestpage_keyword,
        $.controladdin_keyword,
      )),
      $._namespaced_ref_reference
    )),

    // Handles: "Name", Name, Namespace.Name, Namespace."Name", etc.
    // Unfielded form — used where the reference carries no field of its own.
    _namespaced_or_simple_ref: $ => choice(
      $.integer,
      prec.right(seq(
        $._identifier_or_quoted,
        repeat(seq('.', $._identifier_or_quoted))
      )),
    ),

    // Fielded forms of the above — one per distinct field name. Each name part
    // carries the field individually so the separating '.' does not.
    _namespaced_ref_reference: $ => namespacedRefFielded($, 'reference'),
    _namespaced_ref_table_name: $ => namespacedRefFielded($, 'table_name'),

    // array[10] of Integer, array[10,20] of Text[100]
    //
    // Each size carries its OWN field('sizes', …). Wrapping the whole
    // comma-separated seq in one field puts the anonymous ',' inside the field,
    // so children_by_field_name('sizes') yields 10, ',', 20 — the same shape
    // that made the owned-IR lowerer panic on case patterns.
    //
    // B7b-1: the dimension list between `[` and `]` accepts #if groups at any
    // separator (strictListBody, family array_dimensions). A dimension inside an
    // arm is `sizes:` on preproc_conditional_array_dimensions, so `sizes` is no
    // longer required here (a list may consist of groups only). An emptied list
    // stays a flat-grammar error (alc AL0367).
    array_type: $ => seq(
      prec(1, $.array_keyword),
      '[',
      ...strictListBody($, 'array_dimensions', ','),
      ']',
      $.of_keyword,
      field('element_type', $.type_specification)
    ),

    ...strictConditionalList('array_dimensions', $ => field('sizes', $.integer), ','),

    // List of [Integer]
    list_type: $ => seq(
      $.list_keyword,
      $.of_keyword,
      '[',
      field('element_type', $.type_specification),
      ']'
    ),

    // Dictionary of [Text, Integer]
    dictionary_type: $ => seq(
      $.dictionary_keyword,
      $.of_keyword,
      '[',
      field('key_type', $.type_specification),
      ',',
      field('value_type', $.type_specification),
      ']'
    ),

    // Common built-in types
    //
    // These ~50 bare kw()s are the largest remaining block of bare kw() in the
    // grammar, and they were CONSIDERED and deliberately left alone by the
    // losslessness pass. They are already lossless, for a reason worth knowing
    // before "fixing" them: a named rule whose body is a choice() of hidden
    // tokens has no visible child, so the `basic_type` node is ITSELF the
    // childless leaf covering the bytes. `Integer` is `(basic_type)` with text
    // `Integer` — nothing is dropped, and the byte-gap detector never flagged
    // one of them across all 15,358 BC.History files.
    //
    // record_type, code_type, text_type, option_type, array_type, list_type and
    // dictionary_type could NOT use this pattern, which is why they got keyword
    // rules instead: each has real children (a length, an element type, a
    // reference), so the enclosing node is not a leaf and the keyword's bytes
    // fall between leaves. That is the whole distinction.
    //
    // Routing these 50 through keyword rules would move every type node in the
    // corpus and buy nothing. `boolean`, `keyword_identifier` and
    // `keyword_as_identifier` are lossless by the same argument.
    basic_type: $ => choice(
      // Numeric
      prec(1, kw('integer')),
      prec(1, kw('biginteger')),
      prec(1, kw('decimal')),
      prec(1, kw('byte')),
      // Text
      prec(1, kw('char')),
      prec(10, kw('label')),
      prec(1, kw('textbuilder')),
      prec(1, kw('textconst')),
      // Date/Time
      prec(1, kw('date')),
      prec(1, kw('time')),
      prec(1, kw('datetime')),
      prec(1, kw('duration')),
      kw('dateformula'),
      // Core
      prec(1, kw('boolean')),
      prec(1, kw('guid')),
      prec(1, kw('blob')),
      prec(1, kw('recordid')),
      prec(1, kw('recordref')),
      prec(1, kw('fieldref')),
      prec(1, kw('variant')),
      prec(1, kw('dialog')),
      prec(1, kw('action')),
      prec(1, kw('secrettext')),
      // JSON
      prec(1, kw('jsontoken')),
      prec(1, kw('jsonvalue')),
      prec(1, kw('jsonarray')),
      prec(1, kw('jsonobject')),
      // Media
      prec(1, kw('media')),
      prec(1, kw('mediaset')),
      // Stream
      prec(1, kw('instream')),
      prec(1, kw('outstream')),
      // HTTP
      prec(1, kw('httpclient')),
      prec(1, kw('httpcontent')),
      prec(1, kw('httpheaders')),
      prec(1, kw('httprequestmessage')),
      prec(1, kw('httpresponsemessage')),
      // Notification
      prec(1, kw('notification')),
      // Filter/Table
      prec(1, kw('filterpagebuilder')),
      prec(1, kw('tablefilter')),
      prec(1, kw('tableconnectiontype')),
      // XML
      prec(1, kw('xmldocument')),
      prec(1, kw('xmlelement')),
      prec(1, kw('xmlnode')),
      prec(1, kw('xmlnodelist')),
      prec(1, kw('xmlattribute')),
      // Error/Session
      prec(1, kw('errorinfo')),
      prec(1, kw('sessionsettings')),
      // File
      prec(1, kw('file')),
      prec(1, kw('fileupload')),
      // Other common types
      prec(1, kw('moduleinfo')),
      prec(1, kw('verbosity')),
      prec(1, kw('datatransfer')),
      prec(1, kw('version')),
      // Web
      prec(1, kw('webserviceactioncontext')),
    ),

    // =====================================================================
    // Enum values
    // =====================================================================

    // value(0; "None") { Caption = 'None'; }
    enum_value_declaration: $ => seq(
      $.value_keyword,
      '(',
      field('value_id', $.integer),
      ';',
      field('value_name', choice($._identifier_or_quoted, $.string_literal)),
      ')',
      $._declaration_body_block
    ),

    // =====================================================================
    // Labels section (report labels)
    // =====================================================================

    labels_section: $ => seq(
      $.labels_keyword,
      '{',
      optional(field('body', $.labels_body)),
      '}'
    ),
    labels_body: $ => repeat1(choice($.label_declaration, $.preproc_conditional_labels)),

    // Report `labels { }` with label(s) wrapped in #if/#endif (BC gates legacy
    // labels behind `#if not CLEANxx`). Mirrors preproc_conditional_fields.
    preproc_conditional_labels: $ => seq(
      $.preproc_if,
      repeat($.label_declaration),
      repeat(seq($.preproc_elif, repeat($.label_declaration))),
      optional(seq($.preproc_else, repeat($.label_declaration))),
      $.preproc_endif,
    ),

    // name = 'value', Locked = true, Comment = 'text';
    label_declaration: $ => seq(
      field('name', $.identifier),
      '=',
      labelText($, 'report_label_attributes'),
      labelCommaTail($, 'report_label_attributes', true),
      ';'
    ),
    // B7b-1d (item 46): the tail's attributes; a heterogeneous item, so three fielded
    // shapes in one family (the host's own flat shape, spliced by the oracle).
    ...labelTextRules('report_label_attributes', $ => choice(
      seq($.comment_keyword, '=', field('comment', $.string_literal)),
      seq($.locked_keyword, '=', field('locked', $.boolean)),
      seq($.maxlength_keyword, '=', field('maxlength', $.integer)),
    ), true),

    // =====================================================================
    // Page layout structure
    // =====================================================================

    layout_section: $ => seq(
      $.layout_keyword,
      '{',
      optional(field('body', $.layout_body)),
      '}'
    ),
    layout_body: $ => repeat1($._layout_element),
    // Shared body for layout containers (group/repeater/cuegroup/fixed/grid):
    // they accept properties, nested layout elements, and mixed preproc blocks.
    layout_container_body: $ => repeat1(choice(
      $._body_element,
      $._layout_element,
      $.preproc_conditional_layout_mixed,
    )),

    _layout_element: $ => choice(
      $.area_section,
      $.group_section,
      $.repeater_section,
      $.cuegroup_section,
      $.fixed_section,
      $.grid_section,
      $.page_field,
      $.part_section,
      $.systempart_section,
      $.chartpart_section,
      $.usercontrol_section,
      $.label_section,
      // Preprocessor in layout
      $.preproc_conditional_layout,
      $.preproc_split_field,
      $.preproc_split_part,
      // Extension layout modifications
      $.addfirst_modification,
      $.addlast_modification,
      $.addafter_modification,
      $.addbefore_modification,
      $.modify_modification,
      $.preproc_split_modify,
      $.movefirst_modification,
      $.movelast_modification,
      $.moveafter_modification,
      $.movebefore_modification,
    ),

    // area(Content) { ... }
    area_section: $ => seq(
      $.area_keyword,
      '(',
      field('type', choice(
        $.content_keyword,
        $.factboxes_keyword,
        $.processing_keyword,
        $.rolecenter_keyword,
        $.prompting_keyword,
        $.prompt_keyword,
        $.promptoptions_keyword,
        $.systemactions_keyword,
        $.identifier,  // Fallback for future area types
      )),
      ')',
      '{',
      optional(field('body', $.layout_body)),
      choice(
        '}',
        // Split closing brace: } inside both #if and #else branches
        $.preproc_split_brace_close,
        // Split closing brace: } inside #if only (no #else)
        $.preproc_split_brace_close_if_only,
      )
    ),

    // Split closing brace: #if content } #else content } #endif
    // Used when a section's closing } differs across preprocessor branches.
    preproc_split_brace_close: $ => prec(25, seq(
      $.preproc_if,
      repeat($._layout_element),
      '}',
      $.preproc_else,
      repeat($._layout_element),
      '}',
      $.preproc_endif,
    )),

    // Split closing brace (if-only): #if content } #endif  (no #else branch)
    // Used when a section's closing } is inside a #if with no #else.
    preproc_split_brace_close_if_only: $ => prec(25, seq(
      $.preproc_if,
      repeat($._layout_element),
      '}',
      $.preproc_endif,
    )),

    // group(General) { ... }
    group_section: $ => seq(
      $.group_keyword,
      $._paren_name,
      $._layout_container_body_block
    ),

    // repeater(Lines) { ... }
    repeater_section: $ => seq(
      $.repeater_keyword,
      $._paren_name,
      $._layout_container_body_block
    ),

    // cuegroup(Cues) { ... }
    cuegroup_section: $ => seq(
      $.cuegroup_keyword,
      $._paren_name,
      $._layout_container_body_block
    ),

    // fixed(Fixed) { ... }
    fixed_section: $ => seq(
      $.fixed_keyword,
      $._paren_name,
      $._layout_container_body_block
    ),

    // grid(Grid) { ... }
    grid_section: $ => seq(
      $.grid_keyword,
      $._paren_name,
      $._layout_container_body_block
    ),

    // Page field: field(Name; SourceExpr) { }
    // Different from table field — no ID, no type, uses source expression
    page_field: $ => seq(
      $.field_keyword,
      '(',
      field('name', $._identifier_or_quoted),
      ';',
      field('source', $._field_source),
      ')',
      optional(seq(
        $._declaration_body_block
      ))
    ),

    // Source expression for page fields — uses full expression grammar
    _field_source: $ => $._expression,

    // part(PartName; PageName) { }
    // Issues #49/#51: the source page may be namespace-qualified (`part(Sub; KA.P)`, one
    // qualified_name) or a number (`part(Sub; 50162)`, as `RunObject = page 50162`);
    // alc 18.0.41 accepts both, tools/alc_probe/cases/issue47-51/.
    part_section: $ => seq(
      $.part_keyword,
      '(',
      field('name', $._identifier_or_quoted),
      ';',
      field('source', choice(_object_name_ref($), $.integer)),
      ')',
      $._declaration_body_block
    ),

    // chartpart(Chart; "Sales Chart") { } -- a reserved word in alc (AL0104 as a variable or
    // field name), valid wherever part is except a repeater (AL0376, a host rule the
    // parser does not enforce, as for part). Deferred-work 32.
    chartpart_section: $ => seq(
      $.chartpart_keyword,
      '(',
      field('name', $._identifier_or_quoted),
      ';',
      field('source', $._identifier_or_quoted),
      ')',
      $._declaration_body_block
    ),

    // systempart(Links; "Record Link") { }
    systempart_section: $ => seq(
      $.systempart_keyword,
      '(',
      field('name', $._identifier_or_quoted),
      ';',
      field('source', $._identifier_or_quoted),
      ')',
      $._declaration_body_block
    ),

    // usercontrol(ControlName; ControlAddinName) { }. Issue #49: the add-in may be
    // namespace-qualified (alc accepts it; a number is no add-in name). chartpart and
    // systempart take neither form (alc: AL0104), so they keep a plain name.
    usercontrol_section: $ => seq(
      $.usercontrol_keyword,
      '(',
      field('name', $._identifier_or_quoted),
      ';',
      field('source', _object_name_ref($)),
      ')',
      $._declaration_body_block
    ),

    // Issue #44 (F2): `#if usercontrol(A; X) #else usercontrol(A; Y) #endif { ... }` -- the
    // header differs per branch, the body is shared (alc accepts every configuration,
    // tools/alc_probe/cases/issue44/f2/). One rule for the four `kind(Name; Source) { }`
    // controls; an arm's kind is its keyword child, and the arms may differ in kind.
    // Sibling of preproc_split_field and preproc_split_modify.
    preproc_split_part: $ => prec(25, seq(
      $.preproc_if,
      $._part_header,
      repeat(seq($.preproc_elif, $._part_header)),
      optional(seq($.preproc_else, $._part_header)),
      $.preproc_endif,
      $._declaration_body_block,
    )),

    // Its own `(Name; Source)`, not a unit shared with the four sections: sharing one
    // cuts 63 states but moves the sections' `;` into a hidden rule, and the B7a census
    // keys a separator by its rule path (four frozen keys would go stale).
    // The source is the union of the four sections' (issues #49/#51): one seq keeps the
    // `;` key, so a qualified or numeric source also passes for a chartpart / systempart
    // arm, which alc rejects (AL0104). Over-acceptance only; docs/deferred-work.md item 117.
    _part_header: $ => seq(
      choice($.part_keyword, $.systempart_keyword, $.chartpart_keyword, $.usercontrol_keyword),
      '(',
      field('name', $._identifier_or_quoted),
      ';',
      field('source', choice(_object_name_ref($), $.integer)),
      ')',
    ),

    // Preprocessor-split page field: #if field(...) #else field(...) #endif { props }
    preproc_split_field: $ => prec(25, seq(
      $.preproc_if,
      $._field_header,
      repeat(seq($.preproc_elif, $._field_header)),
      optional(seq($.preproc_else, $._field_header)),
      $.preproc_endif,
      optional(seq('{', optional(field('body', $.declaration_body)), '}'))
    )),

    // Table field split: #if field(id; name; type) #else field(id; name; type) #endif { }
    preproc_split_table_field: $ => prec(25, seq(
      $.preproc_if,
      $._table_field_header,
      repeat(seq($.preproc_elif, $._table_field_header)),
      optional(seq($.preproc_else, $._table_field_header)),
      $.preproc_endif,
      optional(seq('{', optional(field('body', $.declaration_body)), '}'))
    )),

    // Page field header: field(Name; SourceExpression) — used in preproc_split_field
    _field_header: $ => seq(
      $.field_keyword,
      '(',
      field('name', $._identifier_or_quoted),
      ';',
      field('source', $._field_source),
      ')',
    ),

    // Table field header: field(id; name; type) — used in preproc_split_table_field
    _table_field_header: $ => seq(
      $.field_keyword,
      '(',
      field('id', $.integer),
      ';',
      field('name', $._identifier_or_quoted),
      ';',
      field('type', $.type_specification),
      ')',
    ),

    // label(LabelName) { ... } — page label (not report label)
    label_section: $ => seq(
      $.label_keyword,
      $._paren_name,
      $._declaration_body_block
    ),

    // =====================================================================
    // Extension layout modifications
    // =====================================================================

    // addfirst(AreaName) { field(...) { } }
    addfirst_modification: $ => seq(
      $.addfirst_keyword,
      '(',
      field('target', $._identifier_or_quoted),
      ')',
      '{',
      optional(field('body', $.layout_body)),
      choice(
          '}',
          $.preproc_split_brace_close,
          $.preproc_split_brace_close_if_only,
        )
    ),

    addlast_modification: $ => seq(
      $.addlast_keyword,
      '(',
      field('target', $._identifier_or_quoted),
      ')',
      '{',
      optional(field('body', $.layout_body)),
      choice(
          '}',
          $.preproc_split_brace_close,
          $.preproc_split_brace_close_if_only,
        )
    ),

    addafter_modification: $ => seq(
      $.addafter_keyword,
      '(',
      field('target', $._identifier_or_quoted),
      ')',
      '{',
      optional(field('body', $.layout_body)),
      choice(
          '}',
          $.preproc_split_brace_close,
          $.preproc_split_brace_close_if_only,
        )
    ),

    addbefore_modification: $ => seq(
      $.addbefore_keyword,
      '(',
      field('target', $._identifier_or_quoted),
      ')',
      '{',
      optional(field('body', $.layout_body)),
      choice(
          '}',
          $.preproc_split_brace_close,
          $.preproc_split_brace_close_if_only,
        )
    ),

    // `modify(A) #else modify(B) #endif { … }` -- the target differs per branch,
    // the body is shared (ServiceCreditMemoES.PageExt.al:144, ES layer, BC 29;
    // alc accepts both configs). One rule for both hosts, layout and actions:
    // the two modify rules differ only in which list they sit in.
    preproc_split_modify: $ => prec(25, seq(
      $.preproc_if,
      $._modify_header,
      repeat(seq($.preproc_elif, $._modify_header)),
      optional(seq($.preproc_else, $._modify_header)),
      $.preproc_endif,
      $._declaration_body_block,
    )),

    _modify_header: $ => modifyHeader($),

    // modify("Name") { Visible = false; }
    modify_modification: $ => prec(2, seq(
      $._modify_header,
      $._declaration_body_block
    )),

    // movefirst(Content; "No.")
    movefirst_modification: $ => seq($.movefirst_keyword, moveArgs($)),

    movelast_modification: $ => seq($.movelast_keyword, moveArgs($)),

    moveafter_modification: $ => seq($.moveafter_keyword, moveArgs($)),

    movebefore_modification: $ => seq($.movebefore_keyword, moveArgs($)),

    ...strictConditionalList('move_elements', $ => field('element', $._identifier_or_quoted), ','),
    ...strictConditionalList('move_args', $ => $._identifier_or_quoted, choice(';', ',')),

    // =====================================================================
    // Actions structure
    // =====================================================================

    actions_section: $ => seq(
      $.actions_keyword,
      $._action_body_block
    ),
    action_body: $ => repeat1($._action_element),

    _action_element: $ => choice(
      $.action_area_section,
      $.action_group_section,
      $.action_declaration,
      $.separator_action,
      $.actionref_declaration,
      $.systemaction_declaration,
      $.fileuploadaction_declaration,
      $.customaction_declaration,
      // Properties/triggers directly in action areas
      $.property,
      // `;` inside a #if arm (`ToolTip = #if X 'a'; #else 'b'; #endif`), G11.
      alias($._property_whole_value_in_if, $.property),
      $.trigger_declaration,
      $.attribute_item,
      // Extension action modifications
      $.addfirst_action_modification,
      $.addlast_action_modification,
      $.addafter_action_modification,
      $.addbefore_action_modification,
      $.modify_action_modification,
      $.preproc_split_modify,
      // move* is legal in actions too (alc, runtime 15.0; first in BC 29:
      // CZ VATReportCZL.PageExt.al `movebefore(Submit_Promoted; Generate_Promoted)`)
      $.movefirst_modification,
      $.movelast_modification,
      $.moveafter_modification,
      $.movebefore_modification,
      // Preprocessor in actions
      $.preproc_conditional_actions,
    ),

    // area(Processing) { ... }
    action_area_section: $ => seq(
      $.area_keyword,
      '(',
      field('type', choice(
        $.processing_keyword,
        $.reporting_keyword,
        $.navigation_keyword,
        $.creation_keyword,
        $.promoted_keyword,
        $.systemactions_keyword,
        $.sections_keyword,
        $.embedding_keyword,
        $.promptguide_keyword,
        $.prompting_keyword,
        $.identifier,  // Fallback
      )),
      ')',
      $._action_body_block
    ),

    // group(ActionGroup) { ... }
    action_group_section: $ => seq(
      $.group_keyword,
      $._paren_name,
      '{',
      optional(field('body', $.action_group_body)),
      '}'
    ),
    action_group_body: $ => repeat1(choice(
      $._action_element,
      $._body_element,
    )),

    // action(MyAction) { ... }
    action_declaration: $ => seq(
      $.action_keyword,
      $._paren_name,
      $._declaration_body_block
    ),

    // separator { } or separator(Name) { Caption = ''; IsHeader = true; }
    separator_action: $ => seq(
      $.separator_keyword,
      optional(seq('(', field('name', $._identifier_or_quoted), ')')),
      $._declaration_body_block
    ),

    // actionref(RefName; ActionName) { }
    actionref_declaration: $ => seq(
      $.actionref_keyword,
      '(',
      field('promoted_name', $._identifier_or_quoted),
      ';',
      field('action_name', $._identifier_or_quoted),
      ')',
      $._declaration_body_block
    ),

    // systemaction(Name) { }
    systemaction_declaration: $ => seq(
      $.systemaction_keyword,
      $._paren_name,
      $._declaration_body_block
    ),

    // fileuploadaction(Name) { }
    fileuploadaction_declaration: $ => seq(
      $.fileuploadaction_keyword,
      $._paren_name,
      $._declaration_body_block
    ),

    // customaction(Name) { }
    customaction_declaration: $ => seq(
      $.customaction_keyword,
      $._paren_name,
      $._declaration_body_block
    ),

    // =====================================================================
    // Extension action modifications
    // =====================================================================

    addfirst_action_modification: $ => seq(
      $.addfirst_keyword,
      '(',
      field('target', $._identifier_or_quoted),
      ')',
      $._action_body_block
    ),

    addlast_action_modification: $ => seq(
      $.addlast_keyword,
      '(',
      field('target', $._identifier_or_quoted),
      ')',
      $._action_body_block
    ),

    addafter_action_modification: $ => seq(
      $.addafter_keyword,
      '(',
      field('target', $._identifier_or_quoted),
      ')',
      $._action_body_block
    ),

    addbefore_action_modification: $ => seq(
      $.addbefore_keyword,
      '(',
      field('target', $._identifier_or_quoted),
      ')',
      $._action_body_block
    ),

    modify_action_modification: $ => prec(2, seq(
      $._modify_header,
      $._declaration_body_block
    )),

    // =====================================================================
    // Views section
    // =====================================================================

    // Page `analysisviews { analysisview("Name") { Caption=…; DefinitionFile=…; } }`
    analysisviews_section: $ => seq(
      $.analysisviews_keyword,
      '{',
      optional(field('body', $.analysisviews_body)),
      '}'
    ),
    analysisviews_body: $ => repeat1($.analysisview_declaration),

    analysisview_declaration: $ => seq(
      $.analysisview_keyword,
      $._paren_name,
      $._declaration_body_block
    ),

    views_section: $ => seq(
      $.views_keyword,
      '{',
      optional(field('body', $.views_body)),
      '}'
    ),
    views_body: $ => repeat1(choice(
      $.view_definition,
      // Extension modifications for views (with or without target)
      $.addfirst_modification,
      $.addlast_modification,
      $.addafter_modification,
      $.addbefore_modification,
      $.modify_modification,
      $.addfirst_views_modification,
      $.addlast_views_modification,
      $.addafter_views_modification,
      $.addbefore_views_modification,
    )),

    // Views extensions without target: addfirst { view(...) { } }
    addfirst_views_modification: $ => seq(
      $.addfirst_keyword,
      '{',
        optional(field('body', $.views_mod_body)),
        '}'
    ),

    addlast_views_modification: $ => seq(
      $.addlast_keyword,
      '{',
        optional(field('body', $.views_mod_body)),
        '}'
    ),

    // Views extensions with target: addafter(ViewName) { view(...) { } }
    addafter_views_modification: $ => seq(
      $.addafter_keyword,
      '(', field('target', $._identifier_or_quoted), ')',
      '{',
        optional(field('body', $.views_mod_body)),
        '}'
    ),

    addbefore_views_modification: $ => seq(
      $.addbefore_keyword,
      '(', field('target', $._identifier_or_quoted), ')',
      '{',
        optional(field('body', $.views_mod_body)),
        '}'
    ),

    views_mod_body: $ => repeat1($.view_definition),

    view_definition: $ => seq(
      $.view_keyword,
      $._paren_name,
      $._declaration_body_block
    ),

    // =====================================================================
    // Report sections
    // =====================================================================

    // dataset { dataitem(...) { column(...) { } } }
    dataset_section: $ => seq(
      $.dataset_keyword,
      '{',
      optional(field('body', $.dataset_body)),
      '}'
    ),
    dataset_body: $ => repeat1(datasetElement($)),

    // Preprocessor conditionals at dataset section level (dataitems and extension modifications)
    preproc_conditional_dataset: $ => seq(
      $.preproc_if,
      repeat(datasetElement($)),
      repeat(seq($.preproc_elif, repeat(datasetElement($)))),
      optional(seq($.preproc_else, repeat(datasetElement($)))),
      $.preproc_endif,
    ),

    // Every report dataitem form, including the preprocessor-split structural
    // variants below. Hidden, so ordinary report_dataitem trees are unchanged.
    _report_dataitem_variant: $ => choice(
      $.report_dataitem,
      $.preproc_split_report_dataitem_header,
      $.preproc_split_report_dataitem_open_over_endif,
    ),

    // `dataitem(Name; Table)` without its brace-delimited body. Hidden, so
    // report_dataitem keeps its existing visible shape and fields.
    _report_dataitem_header: $ => seq(
      $.dataitem_keyword,
      '(',
      field('name', $._identifier_or_quoted),
      ';',
      $._namespaced_ref_table_name,
      ')',
    ),

    report_dataitem: $ => seq(
      $._report_dataitem_header,
      '{',
      optional(field('body', $.report_body)),
      // Several groups in a row each close THIS dataitem in their own build
      // (`#if X } #endif #if not X } #endif`). A second group may instead close
      // the enclosing dataitem; only the count of the braces after it tells, so
      // both readings run (the [$.report_dataitem] conflict).
      choice('}', repeat1($.preproc_split_report_brace_close))
    ),

    // The dataitem HEADER differs between branches; the brace-delimited body
    // after `#endif` is shared. Sibling of preproc_split_field and
    // preproc_split_table_field. Real site: SalesShipment.Report.al:451.
    preproc_split_report_dataitem_header: $ => prec(25, seq(
      $.preproc_if,
      $._report_dataitem_header,
      repeat(seq($.preproc_elif, $._report_dataitem_header)),
      optional(seq($.preproc_else, $._report_dataitem_header)),
      $.preproc_endif,
      '{',
      optional(field('body', $.report_body)),
      '}',
    )),

    // The dataitem header AND its opening brace are inside the branch; the
    // closing brace is outside. Real site: SalesShipment.Report.al:536.
    //
    // Two separately-named body segments rather than one `body`: neither is
    // the complete body in every configuration, and saying `body` twice would
    // claim otherwise. An #elif/#else arm opens the same dataitem for its own
    // build, with its own header, `{` and `conditional_body`.
    preproc_split_report_dataitem_open_over_endif: $ => prec(25, seq(
      $.preproc_if,
      ...reportDataitemOpen($),
      repeat(seq($.preproc_elif, ...reportDataitemOpen($))),
      optional(seq($.preproc_else, ...reportDataitemOpen($))),
      $.preproc_endif,
      optional(field('shared_body', $.report_body)),
      '}',
    )),

    // A dataitem whose own closing `}` sits INSIDE a conditional branch, with
    // an #else branch that supplies further elements and no brace.
    //
    // Real site: SalesShipment.Report.al:580, closing dataitem `Total2`. The
    // consequence is that the `trigger` after `#endif` belongs to the ENCLOSING
    // dataitem in one configuration and to this one in the other — which is
    // exactly why the brace, not the dataitem, is what varies. Modelling it the
    // other way round (one node owning two physical closing braces) makes the
    // rule consume the enclosing dataitem's brace and leaves the file one short.
    //
    // The report-body sibling of preproc_split_brace_close, which is layout-only
    // (`repeat($._layout_element)`) and requires a brace in BOTH branches.
    preproc_split_report_brace_close: $ => prec(25, seq(
      $.preproc_if,
      optional($.report_body),
      '}',
      optional(seq($.preproc_else, optional($.report_body), optional('}'))),
      $.preproc_endif,
    )),
    report_body: $ => repeat1($._report_body_element),

    _report_body_element: $ => choice(
      $.report_column,
      $._report_dataitem_variant,  // Nested dataitems
      $._body_element,
      $.preproc_conditional_report,
    ),

    preproc_conditional_report: $ => seq(
      $.preproc_if,
      repeat($._report_body_element),
      repeat(seq($.preproc_elif, repeat($._report_body_element))),
      optional(seq($.preproc_else, repeat($._report_body_element))),
      $.preproc_endif,
    ),

    report_column: $ => seq(
      $.column_keyword,
      '(',
      field('name', $._identifier_or_quoted),
      ';',
      field('source', $._field_source),
      ')',
      $._declaration_body_block
    ),

    // Extension dataset modifications
    add_dataset_modification: $ => seq(
      $.add_keyword, '(', field('target', $._identifier_or_quoted), ')',
      '{', optional(field('body', $.dataset_mod_body)), '}'
    ),
    addfirst_dataset_modification: $ => seq(
      $.addfirst_keyword,
      optional(seq('(', field('target', $._identifier_or_quoted), ')')),
      '{', optional(field('body', $.dataset_mod_body)), '}'
    ),
    addlast_dataset_modification: $ => seq(
      $.addlast_keyword, '(', field('target', $._identifier_or_quoted), ')',
      '{', optional(field('body', $.dataset_mod_body)), '}'
    ),
    addafter_dataset_modification: $ => seq(
      $.addafter_keyword, '(', field('target', $._identifier_or_quoted), ')',
      '{', optional(field('body', $.dataset_mod_body)), '}'
    ),
    addbefore_dataset_modification: $ => seq(
      $.addbefore_keyword, '(', field('target', $._identifier_or_quoted), ')',
      '{', optional(field('body', $.dataset_mod_body)), '}'
    ),
    dataset_mod_body: $ => repeat1($._report_body_element),

    // requestpage { layout { ... } actions { ... } }
    requestpage_section: $ => seq(
      $.requestpage_keyword,
      $._declaration_body_block
    ),

    // rendering { layout(Name) { ... } }
    rendering_section: $ => seq(
      $.rendering_keyword,
      '{',
      optional(field('body', $.rendering_body)),
      '}'
    ),
    rendering_body: $ => repeat1(choice($.rendering_layout, $.preproc_conditional_rendering)),

    // A report `rendering` whose layout(s) are wrapped in #if/#endif (BC wraps
    // RDLC layouts in `#if not CLEANxx` as they are phased out). Mirrors
    // preproc_conditional_fields / preproc_conditional_keys.
    preproc_conditional_rendering: $ => seq(
      $.preproc_if,
      repeat($.rendering_layout),
      repeat(seq($.preproc_elif, repeat($.rendering_layout))),
      optional(seq($.preproc_else, repeat($.rendering_layout))),
      $.preproc_endif,
    ),

    rendering_layout: $ => seq(
      $.layout_keyword,
      $._paren_name,
      $._declaration_body_block
    ),

    // =====================================================================
    // Query sections
    // =====================================================================

    // elements { dataitem(...) { column(...) { } filter(...) { } } }
    elements_section: $ => seq(
      $.elements_keyword,
      '{',
      optional(field('body', $.elements_body)),
      '}'
    ),
    elements_body: $ => repeat1($.query_dataitem),

    query_dataitem: $ => seq(
      $.dataitem_keyword,
      '(',
      field('name', $._identifier_or_quoted),
      ';',
      $._namespaced_ref_table_name,
      ')',
      '{',
      optional(field('body', $.query_body)),
      '}'
    ),
    query_body: $ => repeat1($._query_body_element),

    _query_body_element: $ => choice(
      $.query_column,
      $.query_filter,
      $.query_dataitem,  // Nested dataitems
      $._body_element,
      $.preproc_conditional_query,
    ),

    preproc_conditional_query: $ => seq(
      $.preproc_if,
      repeat($._query_body_element),
      repeat(seq($.preproc_elif, repeat($._query_body_element))),
      optional(seq($.preproc_else, repeat($._query_body_element))),
      $.preproc_endif,
    ),

    query_column: $ => seq(
      $.column_keyword,
      '(',
      choice(
        // Standard: column(Name; FieldName)
        seq(
          field('name', $._identifier_or_quoted),
          ';',
          field('field_name', $._identifier_or_quoted)
        ),
        // Computed: column(Name)
        field('name', $._identifier_or_quoted)
      ),
      ')',
      $._declaration_body_block
    ),

    query_filter: $ => seq(
      $.filter_keyword,
      '(',
      field('name', $._identifier_or_quoted),
      ';',
      field('field_name', $._identifier_or_quoted),
      ')',
      $._declaration_body_block
    ),

    // =====================================================================
    // XMLport sections
    // =====================================================================

    // schema { tableelement(...) { fieldelement(...) { } } }
    schema_section: $ => seq(
      $.schema_keyword,
      '{',
      optional(field('body', $.schema_body)),
      '}'
    ),
    schema_body: $ => repeat1($.xmlport_element),

    // tableelement/fieldelement/textelement(Name; Source) { ... }
    xmlport_element: $ => seq(
      field('element_type', choice(
        $.tableelement_keyword,
        $.fieldelement_keyword,
        $.textelement_keyword,
      )),
      '(',
      field('name', $._identifier_or_quoted),
      optional(seq(
        ';',
        field('source', $._field_source)
      )),
      ')',
      '{',
      optional(field('body', $.xmlport_body)),
      '}'
    ),
    xmlport_body: $ => repeat1($._xmlport_body_element),

    _xmlport_body_element: $ => choice(
      $.xmlport_element,
      $.xmlport_attribute,
      $._body_element,
      $.preproc_conditional_xmlport,
    ),

    preproc_conditional_xmlport: $ => seq(
      $.preproc_if,
      repeat($._xmlport_body_element),
      repeat(seq($.preproc_elif, repeat($._xmlport_body_element))),
      optional(seq($.preproc_else, repeat($._xmlport_body_element))),
      $.preproc_endif,
    ),

    // fieldattribute/textattribute(Name; Source) { ... }
    xmlport_attribute: $ => seq(
      field('attribute_type', choice(
        $.fieldattribute_keyword,
        $.textattribute_keyword,
      )),
      '(',
      field('name', $._identifier_or_quoted),
      optional(seq(
        ';',
        field('source', $._field_source)
      )),
      ')',
      $._declaration_body_block
    ),

    // =====================================================================
    // DotNet internals
    // =====================================================================

    assembly_declaration: $ => seq(
      $.assembly_keyword,
      '(',
      field('name', choice(
        $.string_literal,
        $.quoted_identifier,
        $.dotnet_assembly_name
      )),
      ')',
      '{',
      optional(field('body', $.assembly_body)),
      '}'
    ),
    assembly_body: $ => repeat1(choice(
      $.type_declaration,
      $.property,
      // `;` inside a #if arm (`Version = #if X '4.0.0.0'; #else ...; #endif`), G11.
      alias($._property_whole_value_in_if, $.property),
      $.empty_statement,
    )),

    // THE THIRD COPY of an identifier-ish character class, and it deliberately
    // does NOT track `identifier`. This names a .NET assembly / namespace, not
    // an AL identifier, so it keeps the narrower `[\p{L}_][\p{L}\p{N}_]*` that
    // `identifier` carried before Nl/Mn/Mc/Pc/Cf were added to match alc's AL
    // rule. Widening it would be claiming something about .NET naming that has
    // not been measured.
    //
    // It is called out because it is a silent-drift hazard by construction:
    // `identifier` and src/scanner.c's tables are generated from one source and
    // cannot diverge, but this literal is hand-written and shares neither. It is
    // safe today only because nothing in src/scanner.c consults it -- the
    // scanner mediates PROPERTY_NAME and VAR_ATTRIBUTE_OPEN, which are about
    // `identifier`. If a scanner token ever needs this class, generate it too
    // rather than copying the regex a fourth time.
    dotnet_assembly_name: $ => token(seq(
      /[\p{L}_][\p{L}\p{N}_]*/u,
      repeat(seq('.', /[\p{L}_][\p{L}\p{N}_]*/u))
    )),

    type_declaration: $ => seq(
      $.type_keyword,
      '(',
      field('dotnet_type', choice(
        $.string_literal,
        $.quoted_identifier,
        $.dotnet_assembly_name
      )),
      ';',
      field('al_name', choice(
        $.string_literal,
        $.quoted_identifier,
        $.identifier
      )),
      ')',
      $._declaration_body_block
    ),

    // =====================================================================
    // ControlAddIn event declarations
    // =====================================================================

    // event OnReady();
    event_declaration: $ => prec.right(seq(
      $.event_keyword,
      field('name', $._identifier_or_quoted),
      '(',
      optional(field('parameters', $.parameter_list)),
      ')',
      optional(';')
    )),

    // =====================================================================
    // Procedures
    // =====================================================================

    procedure: $ => prec.right(seq(
      optional(choice(
        field('modifier', $.procedure_modifier),
        $.preproc_conditional_modifier,   // issue #44 F4
      )),
      $._procedure_head,
      // The return clause carried its own `optional(';')` AND was followed by
      // another one, so `procedure P(): T;` had two derivations for the single
      // `;`. Both put the token in the same place (a direct anonymous child of
      // `procedure`), so collapsing to one is tree-identical -- verified over
      // BC.History -- and removes the ambiguity. The redundant single-arm
      // `choice()` wrapper went with it.
      optional(seq(
        choice(
          $._procedure_return_specification,
          $._procedure_named_return,
          // Issue #35: the return clause, or only its type, inside #if arms.
          $.preproc_conditional_return,
          seq(field('return_value', $._identifier_or_quoted), ':', $.preproc_conditional_return_type),
        ),
      )),
      $._procedure_tail,
    )),

    // Issue #35: a procedure's return clause chosen by #if (`procedure P(X: Integer)
    // #if C Result: Text #else Result: Integer #endif begin`, or `: Text` / `: Integer`).
    // alc accepts every configuration. Every arm holds a return: an empty arm would read
    // the same `#if` as the var-block or pragma-only groups that may also follow `)`.
    preproc_conditional_return: $ => seq(
      $.preproc_if,
      $._return_arm,
      repeat(seq($.preproc_elif, $._return_arm)),
      optional(seq($.preproc_else, $._return_arm)),
      $.preproc_endif,
    ),
    _return_arm: $ => choice($._procedure_return_specification, $._procedure_named_return),

    // Issue #35: only the type chosen by #if (`Result: #if C Text #else Integer #endif`).
    preproc_conditional_return_type: $ => seq(
      $.preproc_if,
      field('return_type', $.type_specification),
      repeat(seq($.preproc_elif, field('return_type', $.type_specification))),
      optional(seq($.preproc_else, field('return_type', $.type_specification))),
      $.preproc_endif,
    ),

    // Everything after a signature, in every form a body can take. Shared by
    // procedure and preproc_split_procedure: the text after a split signature's
    // `#endif` is exactly the text after an ordinary one, so both must accept
    // the same set. Until this was shared, the split rule took only the first
    // arm: a split signature followed by a split body was an ERROR, and one
    // followed by a pragma-only `#if` parsed that block as an empty
    // preproc_conditional_var_block. alc accepts all three in all four
    // configurations.
    _procedure_tail: $ => choice(
      $._procedure_regular_tail,
      // Pragma-only #if/#endif between the procedure header and its body
      // (BC wraps `#pragma warning restore ASxxxx` in `#if not CLEANxx`).
      seq(
        optional(';'),
        repeat1($.preproc_pragma_only),
        $._routine_regular_body,
      ),
      seq(
        optional(';'),
        repeat($.preproc_pragma_only),
        choice(
          $.preproc_split_procedure_body,
          $.preproc_split_complete_body,
        ),
      ),
    ),

    // `[;] [var] begin … end [;]` -- the common arm of _procedure_tail.
    // prec.right, like `procedure` itself, for the trailing `;`.
    _procedure_regular_tail: $ => prec.right(seq(
      optional(';'),
      $._routine_regular_body,
    )),

    // `procedure Name(params)` -- shared by procedure, interface_procedure and
    // the preproc-split header, so all three reduce the same unit at the hard
    // ')'. Each spelling it inline gave the same text a derivation per rule.
    _procedure_head: $ => seq(
      $.procedure_keyword,
      $._procedure_name_and_params,
    ),

    // Shared procedure name + parameter list, terminating at the hard ')'
    _procedure_name_and_params: $ => seq(
      field('name', $._identifier_or_quoted),
      '(',
      optional(field('parameters', $.parameter_list)),
      ')',
    ),

    // Regular routine body: [var section] then code_block — a complete unit.
    // The code_block is exposed via the `body` field for textobject queries
    // (issue #19). Unlike brace constructs, begin/end stay inside code_block
    // (Rust `block` model) since code_block is also reused as a nested
    // statement block.
    // prec.right resolves the shift/reduce on the trailing `optional(';')`,
    // which `code_block` used to own and therefore never exposed here.
    _routine_regular_body: $ => prec.right(seq(
      optional($._routine_var_region),
      field('body', $.code_block),
      // The body's terminator. `code_block` no longer carries it — see the note
      // there. Kept outside field('body') so the field stays a single node.
      optional(';'),
    )),

    // Preprocessor split procedure body: var+begin+preamble in #if, begin in #else
    // #if / [var] begin [preamble] [if-guard then] / #else / begin / #endif / shared_stmts end;
    // The #if branch may end with an if-then guard whose then-branch is the shared code.
    preproc_split_procedure_body: $ => prec.right(25, seq(
      $._pspb_if_branch,
      $._pspb_else_branch,
      optional(field('body', $.statement_block)),
      choice($.end_keyword, $.preproc_split_code_block_end),  // item 69: a group of ends
      optional(';'),
    )),

    // #if branch of a split procedure body — complete unit ending at #else
    _pspb_if_branch: $ => seq(
      $.preproc_if,
      optional($.var_section),
      $.begin_keyword,
      optional(field('body', $.statement_block)),
      optional($._preproc_if_header),  // trailing if-then guard (body is shared code)
      $.preproc_else,
    ),

    // #else branch opener of a split procedure body — complete unit ending at #endif.
    // The branch may contribute statements of its own before the shared tail
    // (SalesInvoiceHeader.Table.al, NO layer, BC 29); alc accepts both configs.
    _pspb_else_branch: $ => seq(
      optional($.var_section),
      $.begin_keyword,
      optional(field('body', $.statement_block)),
      $.preproc_endif,
    ),

    // Preprocessor split complete body: each #if/#else branch has a full var+begin+end body
    // No shared code after #endif — the entire body differs across branches.
    // Example: trigger OnValidate() #if ... var ... begin ... end; #else ... var ... begin ... end; #endif
    preproc_split_complete_body: $ => prec.right(25, seq(
      $.preproc_if,
      $._preproc_branch_body,
      repeat(seq($.preproc_elif, $._preproc_branch_body)),
      optional(seq($.preproc_else, $._preproc_branch_body)),
      $.preproc_endif,
    )),

    // Shared body block for a single preprocessor branch: [var] begin stmts end [;]
    _preproc_branch_body: $ => seq(
      optional($.var_section),
      $.begin_keyword,
      optional(field('body', $.statement_block)),
      $.end_keyword,
      optional(';'),
    ),

    // Preprocessor-split procedure: header variants in #if/#else, shared body
    preproc_split_procedure: $ => prec(25, seq(
      $.preproc_if,
      $._procedure_header_arm,
      repeat(seq($.preproc_elif, $._procedure_header_arm)),
      optional(seq($.preproc_else, $._procedure_header_arm)),
      $.preproc_endif,
      $._procedure_tail,
    )),

    // One arm of a split header: a header, or a nested group of them (item 77:
    // `#if X #if Y procedure Q() #else procedure Q(I: Integer) #endif #else ...`,
    // alc accepts every configuration; tools/alc_probe/cases/item77/), a group with
    // attributes before it (item 82).
    _procedure_header_arm: $ => choice(
      $._procedure_header,
      seq(optional($._attribute_run), $.preproc_conditional_procedure_header),
    ),

    // A nested `#if` whose arms are procedure headers (item 77). Named so the
    // nesting is in the tree; the oracle selects its arm like the outer one.
    preproc_conditional_procedure_header: $ => prec(25, seq(  // prec as preproc_split_procedure's
      $.preproc_if,
      $._procedure_header_arm,
      repeat(seq($.preproc_elif, $._procedure_header_arm)),
      optional(seq($.preproc_else, $._procedure_header_arm)),
      $.preproc_endif,
    )),

    // Procedure preamble: header + optional var section (used in preproc_split_procedure_preamble)
    // Pragma-only groups may follow the header, before or instead of the var region (item 102
    // re-review: `#if A procedure P() #if B #endif #else ... #endif begin`, alc accepts; with a
    // var block required to hold `var`, the empty group had no owner here).
    _procedure_preamble: $ => seq(
      $._procedure_header,
      repeat($.preproc_pragma_only),
      optional($._routine_var_region),
    ),

    // Preprocessor-split procedure preamble: header+var variants in #if/#else, shared body after #endif
    // Example: procedure signature AND var section differ across branches, shared begin...end follows
    // prec.right for the trailing `optional(';')` the code_block stopped owning.
    preproc_split_procedure_preamble: $ => prec.right(25, seq(
      $.preproc_if,
      $._procedure_preamble_arm,
      repeat(seq($.preproc_elif, $._procedure_preamble_arm)),
      optional(seq($.preproc_else, $._procedure_preamble_arm)),
      $.preproc_endif,
      // Issue #33: fielded like preproc_split_procedure's shared body.
      field('body', $.code_block),
      optional(';'),
    )),

    // One arm of a split preamble: a preamble, or a nested group of them (item 83,
    // alc accepts every configuration; tools/alc_probe/cases/item77/nested-preamble.al).
    _procedure_preamble_arm: $ => choice(
      $._procedure_preamble,
      seq(optional($._attribute_run), $.preproc_conditional_procedure_preamble),  // item 82
    ),

    // A nested `#if` whose arms are preambles (item 83), named like item 77's header group.
    preproc_conditional_procedure_preamble: $ => seq(
      $.preproc_if,
      $._procedure_preamble_arm,
      repeat(seq($.preproc_elif, $._procedure_preamble_arm)),
      optional(seq($.preproc_else, $._procedure_preamble_arm)),
      $.preproc_endif,
    ),

    // Attributes before a split-header arm: one hidden rule shared by a header and a nested
    // group's arm (item 82), so the two start with the same reduction, not two repeats.
    _attribute_run: $ => seq($.attribute_item, repeat($.attribute_item)),

    // Procedure header without body (used in preproc split procedures)
    _procedure_header: $ => seq(
      optional($._attribute_run),
      optional(field('modifier', $.procedure_modifier)),
      $._procedure_head,
      optional(choice(
        seq(
          choice(
            $._procedure_return_specification,
            $._procedure_named_return,
          ),
          optional(';')
        )
      )),
    ),

    // Interface procedure declaration (no body, just signature)
    // Uses prec.dynamic to prefer full procedure when body follows
    interface_procedure: $ => prec.dynamic(-1, prec.right(-5, seq(
      $._procedure_head,
      optional($.interface_procedure_suffix),
    ))),

    // Suffix for interface_procedure: return type and/or semicolon
    // Separated as a named rule to avoid state-sharing with _procedure_header
    interface_procedure_suffix: $ => choice(
      seq($._procedure_return_specification, optional(';')),
      seq($._procedure_named_return, optional(';')),
      ';',
    ),

    procedure_modifier: $ => choice(
      $.local_keyword,
      $.internal_keyword,
      $.protected_keyword,
    ),

    // Issue #44 (F4): a procedure's access modifier chosen by #if
    // (`#if V16 internal #endif procedure A()`); alc accepts every configuration
    // (tools/alc_probe/cases/issue44/f4/). An unfielded child of `procedure` in the
    // modifier slot, like preproc_conditional_return in the return slot; each arm's
    // modifier is the group's `modifier` field. The `#if` arm must hold a modifier: an
    // all-empty group before `procedure` stays the body-level preproc_conditional.
    // No attribute inside an arm: it would sit inside `procedure`, where the flat
    // parse has it as a sibling before it (the config oracle reports a discrepancy).
    preproc_conditional_modifier: $ => {
      const mod = choice(
        field('modifier', $.procedure_modifier),
        $.preproc_conditional_modifier,
      );
      const rest = seq(
        repeat(seq($.preproc_elif, optional(mod))),
        optional(seq($.preproc_else, optional(mod))),
      );
      return seq($.preproc_if, mod, rest, $.preproc_endif);
    },

    // Return type: `: TypeSpec`
    _procedure_return_specification: $ => seq(
      ':',
      field('return_type', $.type_specification),
    ),

    // Named return: `result: TypeSpec`
    _procedure_named_return: $ => prec(15, seq(
      field('return_value', $._identifier_or_quoted),
      $._procedure_return_specification,
    )),

    // Parameter list: semicolon-separated parameters. B7b-1b (deferred item 46,
    // family parameters): a #if group may stand anywhere in the list
    // (strictListBody); an item is a parameter with its attribute bundle, both
    // unfielded children of parameter_list, or of preproc_conditional_parameters
    // inside an arm. A list that is one group is still a parameter_list, so an
    // emptied configuration reads as `()` (the host's optional() wrapper).
    parameter_list: $ => seq(
      ...strictListBody($, 'parameters', ';'),
    ),

    ...strictConditionalList('parameters', $ => seq(repeat($.attribute_item), $.parameter), ';'),

    parameter: $ => seq(
      optional(field('modifier', $.var_keyword)),
      field('name', $._identifier_or_quoted),
      ':',
      field('type', $.type_specification),
    ),

    // code_block: begin ... end;
    // `begin` is scanner-exclusive at EVERY depth: the scanner emits begin_keyword
    // unless PREPROC_SPLIT_BEGIN claims it first. `end` is the named grammar rule
    // end_keyword (state review C3); the scanner, asked before the lexer, gives
    // PREPROC_SPLIT_END first refusal. There is deliberately no ANONYMOUS
    // kw() of `begin` or `end` inside any rule: a second way to read the same word is
    // what GLR forks on, and the anonymous kw() form is a token(PATTERN), which
    // tree-sitter renders as a HIDDEN auxiliary symbol, so the keyword would vanish
    // from the tree.
    // The block does NOT own the ';' that follows its `end`. It used to, and
    // that single `optional(';')` was the root cause of the ae90aea regression:
    // being under prec.right it was GREEDY, so in `if C then begin … end; else X;`
    // the block consumed the terminator before any rule downstream of the
    // then-branch could test for one. The else arm therefore stayed available,
    // and the else bound to the if instead of to the enclosing case — 23 sites,
    // zero ERROR nodes. Three targeted workarounds were tried and all three had
    // worse collateral than the bug.
    //
    // The terminator is now EXTERNAL at every use site: `_routine_regular_body`,
    // `preproc_split_procedure_preamble`, `_preproc_branch_statement` and
    // `case_else_branch` each take their own `optional(';')`, and in statement
    // and branch position it belongs to `_statement` / `case_branch`. Do not put
    // it back here — a terminator that is inside the block is invisible to
    // everything that needs to see it.
    code_block: $ => prec.right(seq(
      $.begin_keyword,
      optional(field('body', $.statement_block)),
      choice(
        $.end_keyword,
        // Split ending: 'end' is inside #if, with different structure in #else
        // Scanner's PREPROC_SPLIT_END only fires when end;#else or end;#endif
        $.preproc_split_code_block_end,
        $.preproc_split_else_begin_over_endif,
        $.preproc_split_block_end_in_else,
        $.preproc_split_block_close_after_endif,
      ),
    )),

    // A procedure boundary inside an #else (ERMFinancialReportsIII.Codeunit.al
    // :2172, GB tests, BC 29; alc accepts both configs):
    //   procedure P() begin A();
    //   #if not CLEAN27  B();
    //   #else  C(); end;  local procedure Q(): Text begin exit('');
    //   #endif
    //   end;
    // The procedure ranges cross the #if. The tree is the #else reading, which
    // keeps both procedures as real nodes: P's block ends at the `end` inside
    // #else (preproc_split_block_end_in_else) and Q's block carries the #endif
    // before its own `end` (preproc_split_block_close_after_endif).
    // Holding Q's header inside a statement of P instead measured +1,189 states;
    // this form costs +412, nearly all of it because `end` becomes a valid
    // lookahead after #else-branch statements, which splits their states.
    // Sharing preproc_conditional_statement's branch repeat saved nothing.
    preproc_split_block_end_in_else: $ => seq(
      $.preproc_if,
      repeat($._preproc_branch_statement),
      repeat(seq($.preproc_elif, repeat($._preproc_branch_statement))),
      $.preproc_else,
      repeat($._preproc_branch_statement),
      $.end_keyword,
    ),

    preproc_split_block_close_after_endif: $ => seq(
      $.preproc_endif,
      repeat($._statement),
      $.end_keyword,
    ),

    // A code_block closed by an `end` inside a conditional, which then opens an
    // `else begin` whose own `end;` sits OUTSIDE the `#endif`:
    //
    //     if C then begin  A();  #if COND  end else begin  B();  #endif  end;
    //
    // Sibling of preproc_split_code_block_end, whose `_preproc_end_branch`
    // requires the else-block's `end` to close inside the same conditional.
    // Here it closes after `#endif`, so that rule declines.
    //
    // Silent before this existed: `end`, `else` and `begin` each fell out as a
    // bare `identifier` inside preproc_conditional_statement, the else branch's
    // statements were flattened next to them, and the whole if/else read as a
    // single then-branch. Zero ERROR nodes. Real site: BaseApp
    // Integration/D365Sales/CRMSetupDefaults.Codeunit.al:76-84.
    //
    // Generalised for ProdOrderComponent.Table.al:209 (IT layer, BC 29; alc
    // accepts both configs): the branch may open with statements, close more
    // than one block (`end; end else`), and reopen a chain of
    // `if E then begin stmts*` rather than a bare `begin`. The tail after
    // #endif still takes exactly ONE `end` -- the host block's, in the #if-not
    // reading -- so every enclosing block keeps its own `end` and the counts
    // outside this node are those of that reading.
    preproc_split_else_begin_over_endif: $ => prec.right(25, seq(
      $._split_stmts_end,
      repeat(seq(optional(';'), $.end_keyword)),
      $.else_keyword,
      $._reopen_block,
      $.preproc_endif,
      repeat($._statement),
      $.end_keyword,
    )),

    // `[if E then]* begin stmts* [<reopen>]` left open at #endif.
    _reopen_block: $ => seq(
      repeat($._preproc_if_header),
      $.begin_keyword,
      repeat($._statement),
      optional($._reopen_block),
    ),

    // Content-only statement run (no begin/end) so a statement container can
    // expose its inside as a single node. repeat1 (tree-sitter forbids
    // empty-matching rules) -> wrapped in optional() at each use site.
    statement_block: $ => repeat1($._statement),

    // =====================================================================
    // Triggers
    // =====================================================================

    trigger_declaration: $ => seq(
      $._trigger_header,
      // The same tail as a procedure: what may follow a routine header does not
      // depend on which keyword opened it. The trigger took only two of its arms,
      // so a split body (PaymentManagementFR.Codeunit.al:30, BC 29) or a
      // pragma-only #if before `begin` was an ERROR. alc accepts both.
      $._procedure_tail,
    ),

    // Issue #32: the trigger sibling of preproc_split_procedure_preamble. Each arm holds
    // a trigger header and its var region; the shared body follows #endif. alc accepts
    // `#if C trigger OnRun() var K #else trigger OnRun() var M #endif begin ... end;`
    // in both configurations.
    _trigger_preamble: $ => seq(
      $._trigger_header,
      repeat($.preproc_pragma_only),  // as _procedure_preamble (item 102 re-review)
      optional($._routine_var_region),
    ),

    // `trigger Name(params) [return]`, shared by trigger_declaration and _trigger_preamble
    // (issue #32), so the two cannot drift. A hidden rule rather than a spliced sequence:
    // splicing measured +128 states. Its one cost: inside an ERROR (input alc rejects)
    // the trigger's name loses its `name` field label (directive_line_rejected_negative_test.txt).
    _trigger_header: $ => seq(...triggerHeader($)),
    preproc_split_trigger_preamble: $ => prec.right(25, seq(
      $.preproc_if,
      $._trigger_preamble_arm,
      repeat(seq($.preproc_elif, $._trigger_preamble_arm)),
      optional(seq($.preproc_else, $._trigger_preamble_arm)),
      $.preproc_endif,
      field('body', $.code_block),
      optional(';'),
    )),

    // One arm of a split trigger preamble: a preamble, or a nested group of them (item 85,
    // alc accepts every configuration; tools/alc_probe/cases/item77/nested-trigger-header.al).
    _trigger_preamble_arm: $ => choice(
      $._trigger_preamble,
      $.preproc_conditional_trigger_preamble,
    ),

    // A nested `#if` whose arms are trigger preambles (item 85).
    preproc_conditional_trigger_preamble: $ => seq(
      $.preproc_if,
      $._trigger_preamble_arm,
      repeat(seq($.preproc_elif, $._trigger_preamble_arm)),
      optional(seq($.preproc_else, $._trigger_preamble_arm)),
      $.preproc_endif,
    ),

    // Preprocessor conditional wrapping a var section before begin. At least one arm holds a
    // var region (item 102): with every arm optional, an empty `#if/#elif/#else` group or a
    // nested empty group between a routine header and `begin` parsed clean as a var block
    // with no `var` (alc accepts both; the config oracle's `var-block-without-var`). Those
    // groups are preproc_pragma_only now, which may nest.
    // Any arm may also hold pragma-only groups: before its region, or alone (review fix 1:
    // `#if A #if B #endif #else var V #endif`, `#if A #if B #endif #if C var V #endif #endif`;
    // alc accepts every configuration, tools/alc_probe/cases/item102/).
    preproc_conditional_var_block: $ => {
      const pragmas = () => repeat($.preproc_pragma_only);
      const region = () => seq(pragmas(), $._routine_var_region);
      const any = () => seq(pragmas(), optional($._routine_var_region));
      const rest = () => seq(
        repeat(seq($.preproc_elif, any())),
        optional(seq($.preproc_else, any())),
      );
      return seq(
        $.preproc_if,
        choice(
          seq(region(), rest()),
          seq(pragmas(), repeat(seq($.preproc_elif, pragmas())), choice(
            seq($.preproc_elif, region(), rest()),
            seq($.preproc_else, region()),
          )),
        ),
        $.preproc_endif,
      );
    },

    // Issue #31: a routine's var region between its header and `begin`: one var_section, or a
    // run of conditional blocks, each arm of which is a region again (so blocks nest). alc
    // accepts `#if A var K #endif #if not A var N #endif` and `#if A #if B var K #endif #endif`
    // in every configuration. A run starts with a var block and may then hold pragma-only
    // groups (review fix 1: `#if A var V #endif #if B #endif begin`, alc accepts); a leading
    // pragma-only group belongs to the host (`_procedure_tail`) or to the enclosing arm.
    _routine_var_region: $ => choice(
      $.var_section,
      seq(
        $.preproc_conditional_var_block,
        repeat(choice($.preproc_conditional_var_block, $.preproc_pragma_only)),
      ),
    ),

    // Trigger name: a simple name, or a scoped member-trigger name
    // (`UserTours::ShowTourWizard`). The scoped form is a single NAMED node so the
    // `name` field binds one value — never spreading over the `::` token (which would
    // make `name` `multiple:true` with an anonymous `::` in its type set, and make
    // `field("name")` return only the object half, dropping the member).
    _trigger_name: $ => choice(
      $.member_trigger_name,
      $._identifier_or_quoted,
    ),

    member_trigger_name: $ => seq(
      field('object', $._identifier_or_quoted),
      '::',
      field('member', $._identifier_or_quoted),
    ),

    // =====================================================================
    // Variable declarations
    // =====================================================================

    var_section: $ => prec.right(seq(
      optional(choice($.protected_keyword, $.local_keyword)),
      $.var_keyword,
      optional(field('body', $.var_body)),
    )),

    // Only variable declarations and their own conditionals. It used to admit
    // preproc_split_procedure, and preproc_conditional_var used to admit any
    // _body_element, so a `#if … procedure … #endif` right after a global var
    // section was read as PART of that section: 459 procedures in 84 files of
    // BC.History / BC 28.1 / DC sat inside var_section (found by the
    // configuration-consistency oracle; docs/deferred-work.md item 8). Every
    // configuration's own parse has those procedures as SIBLINGS of the var
    // section, so the old tree was wrong in every configuration.
    var_body: $ => repeat1(choice(
      $.variable_declaration,
      $.var_attribute_item,
      $.preproc_conditional_var,
    )),

    // A conditional whose branch holds the LAST declarations of the preceding
    // var section and then the procedures that follow it:
    //
    //     var
    //         A: Integer;
    //     #if not CLEAN25
    //         B: Integer;              <- continues the var section
    //
    //     procedure P() begin end;     <- starts the object body
    //     #endif
    //
    // The var section ends INSIDE the branch, so no properly nested tree can
    // hold B inside var_section and P outside it (the same crossing as
    // preproc_split_case_statement_end). This node is a SIBLING of the
    // var_section; each branch's continued declarations are its `variables`
    // field, and its body elements are ordinary children. The first branch
    // must have both, which keeps the rule apart from preproc_conditional_var
    // (declarations only) and preproc_conditional (body elements only).
    // Real site: System Application AOAIDeploymentsImpl.Codeunit.al:28.
    // Plain declarations only (no nested conditional): a nested `#if` first
    // would be ambiguous with every body-level conditional kind.
    _var_tail_declarations: $ => repeat1(choice($.variable_declaration, $.var_attribute_item)),

    preproc_split_var_section_tail: $ => seq(
      $.preproc_if,
      field('variables', alias($._var_tail_declarations, $.var_body)),
      repeat1($._body_element),
      repeat(seq($.preproc_elif, optional(field('variables', alias($._var_tail_declarations, $.var_body))), repeat($._body_element))),
      optional(seq($.preproc_else, optional(field('variables', alias($._var_tail_declarations, $.var_body))), repeat($._body_element))),
      $.preproc_endif,
    ),

    // Attribute inside a var section — uses scanner token to ensure the attribute
    // is followed by a variable declaration (not a procedure or other construct).
    // This prevents var_section from greedily consuming procedure-level attributes.
    var_attribute_item: $ => seq(
      $.var_attribute_open,  // scanner-disambiguated '['
      field('attribute', $.attribute_content),
      ']'
    ),

    // Issue #30: an arm may hold a nested preproc_conditional_var (alc accepts every
    // configuration of `#if not ALPHA B; #if BETA C; #endif #endif`).
    preproc_conditional_var: $ => seq(
      $.preproc_if,
      repeat($._var_group_item),
      repeat(seq(
        $.preproc_elif,
        repeat($._var_group_item),
      )),
      optional(seq(
        $.preproc_else,
        repeat($._var_group_item),
      )),
      $.preproc_endif,
    ),

    _var_group_item: $ => choice($.variable_declaration, $.var_attribute_item, $.preproc_conditional_var),

    variable_declaration: $ => choice(
      // Label variable: Name: Label 'text', Locked = true;
      prec(5, seq(
        field('name', $._identifier_or_quoted),
        ':',
        // Conventionally a Label, but the rule accepts any basic_type — the
        // "must" is a semantic rule for a linter, not something the grammar
        // enforces (parse structure, don't validate).
        field('type', $.basic_type),
        labelText($, 'label_attributes'),
        labelCommaTail($, 'label_attributes', true),
        ';'
      )),
      // TextConst variable: Name: TextConst ENU='text', DEU='text';
      prec(4, seq(
        field('name', $._identifier_or_quoted),
        ':',
        field('type', alias(kw('textconst'), $.basic_type)),
        $.ml_value_list,
        ';'
      )),
      // Name list: Name1, Name2, Name3 : Type; -- B7b-1 (family var_names): a #if
      // group may stand anywhere in the names (strictListBody), so a declaration
      // whose only comma is conditional (`A #if X , B #endif : T;`) or whose
      // names all sit in groups parses here. A name inside an arm is `name:` on
      // preproc_conditional_var_names, so `name` is not required on the node.
      // The list body is inlined (no hidden list rule) so its separator keeps
      // its B7a census key occ:variable_declaration:2.0.1.0.0. This arm also
      // derives a plain single name, but the regular arm below keeps that input:
      // its `:` shift (prec 1, like the label and TextConst arms' 5 and 4)
      // outranks the reduction of the lone name to `_var_names_e` (prec 0), so
      // `A: T;` keeps its tree and the regular arm's census keys stay live.
      prec(3, seq(
        ...strictListBody($, 'var_names', ','),
        ':',
        field('type', $.type_specification),
        ';'
      )),
      // Regular variable: Name: Type;
      prec(1, seq(
        field('name', $._identifier_or_quoted),
        ':',
        field('type', $.type_specification),
        ';'
      )),
    ),

    // groupDynamic -1: see the B7b-1 var_names conflicts (an empty group before a
    // declaration in a var_body stays a sibling preproc_conditional_var).
    ...strictConditionalList('var_names', $ => field('name', $._identifier_or_quoted), ',', -1),

    ...labelTextRules('label_attributes', $ => $.label_attribute, true),

    label_attribute: $ => seq(
      field('name', $.identifier),
      '=',
      field('value', choice($.boolean, $.string_literal, $.integer))
    ),

    // =====================================================================
    // Attributes
    // =====================================================================

    attribute_item: $ => seq(
      '[',
      field('attribute', $.attribute_content),
      ']'
    ),

    attribute_content: $ => seq(
      field('name', $.identifier),
      optional(field('arguments', $.attribute_arguments)),
    ),

    attribute_arguments: $ => seq(
      '(',
      optional($.attribute_argument_list),
      ')'
    ),

    // B7b-1: the argument list accepts #if groups at any separator
    // (strictListBody, family attribute_args). attribute_argument_list stays
    // visible and unfielded and owns only the list; attribute_arguments keeps
    // `(`, `)` and its optional() wrapper, so an emptied configuration reads as
    // `[A()]` with no attribute_argument_list (spec 4.2 case 2).
    attribute_argument_list: $ => seq(
      ...strictListBody($, 'attribute_args', ','),
    ),

    ...strictConditionalList('attribute_args', $ => $._attribute_argument, ','),

    // Issue #52: an attribute cut by `#if` through its brackets, at object-body level
    // (alc accepts every configuration, tools/alc_probe/cases/issue52/). Two forms:
    //   tail: `[Name(a, #if X b)] #else c)] #endif`  shared head, every arm completes it
    //   head: `#if X [N1(a, #else [N2(b, #endif c)]`  arms open it, a shared tail closes it
    // Each arm, and the shared part, stops after the name, after `(`, or after `arg ,`;
    // all arms of one group stop at the same kind of point. Arguments read as
    // attribute_argument_list per arm; a list before a cut keeps its trailing `,` inside
    // the node (decided after the `,` is shifted, as _argument_branch_run does). `#else`
    // is required, as in preproc_split_paren_close: a configuration that takes no arm
    // leaves the attribute open. Not covered (deferred item 116): arms that stop at
    // different points, a group nested in an arm, other sites than the object body.
    // The fielded pieces are written in place (not hidden rules) so their fields are
    // declared on this node.
    preproc_split_attribute: $ => {
      const head = seq('[', field('name', $.identifier));
      const lead = alias($._split_attribute_args_lead, $.attribute_argument_list);
      // What completes an attribute cut after its name; after `(` and after `arg ,`
      // it is _split_attribute_open_arm / _split_attribute_args_arm.
      const nameArm = seq(optional(field('arguments', $.attribute_arguments)), ']');
      return prec(25, choice(
        // tail form
        seq(head, choice(
          parenClose($, nameArm),
          seq('(', parenClose($, $._split_attribute_open_arm)),
          seq('(', lead, parenClose($, $._split_attribute_args_arm)),
        )),
        // head form: the arms open it, stopping at the same three points
        seq(parenClose($, head), nameArm),
        seq(parenClose($, seq(head, '(')), $._split_attribute_open_arm),
        seq(parenClose($, seq(head, '(', lead)), $._split_attribute_args_arm),
      ));
    },
    _split_attribute_open_arm: $ => seq(optional($.attribute_argument_list), ')', ']'),
    _split_attribute_args_arm: $ => seq($.attribute_argument_list, ')', ']'),
    _split_attribute_args_lead: $ => seq(...strictListBody($, 'attribute_args', ','), ','),

    _attribute_argument: $ => choice(
      $.boolean,
      $.integer,
      $.string_literal,
      $.identifier,
      alias($._value_start_keyword_name, $.identifier),  // see _value_start_keyword_name
      $.quoted_identifier,
      $.qualified_enum_value,
      $.database_reference,
      $.member_expression,
    ),

    // =====================================================================
    // Preprocessor directives
    // =====================================================================

    // Structural preprocessor conditionals: #if/#elif/#else/#endif
    preproc_conditional: $ => seq(
      $.preproc_if,
      repeat($._body_element),
      repeat(seq(
        $.preproc_elif,
        repeat($._body_element),
      )),
      optional(seq(
        $.preproc_else,
        repeat($._body_element),
      )),
      $.preproc_endif,
    ),

    // Scanner-exclusive: $.preproc_open is the ONLY route to this token (no
    // grammar-literal fallback). The external scanner now consumes '#',
    // optional horizontal whitespace, and the case-insensitive keyword as ONE
    // token (see scanner.c PREPROC_OPEN) — spaced (`# if`) and unspaced
    // (`#if`) forms are both scanner-owned, so there is no overlapping
    // scanner/literal lexer state for GLR to fork on (the reverted
    // literal-variant attempt hit exactly that trap — see CHANGELOG.md 3.1.0
    // "Not supported (reviewed and explicitly rejected)", now resolved in
    // 3.2.0).
    preproc_if: $ => seq(
      // Issue #39: either opener. The scanner emits _preproc_open_before_else
      // for a directive-only group followed by `else`; only an if's else
      // decoration REQUIRES it (_preproc_if_before_else). Every preproc_if
      // accepts it so that it stands in exactly the lookahead sets #if does:
      // a token valid only after an if's then-branch split every state below
      // it (+9,206 states, measured).
      choice($.preproc_open, alias($._preproc_open_before_else, $.preproc_open)),
      field('condition', $._preproc_expression),
      // A directive is LINE-SCOPED. Without this terminator the condition ran
      // on into the next line: `#if FOO` followed by ` and b` produced
      // `condition: (preproc_and_expression FOO b)`. The source condition is
      // FOO alone, so every consumer evaluating this directive computed the
      // WRONG VALUE -- with zero ERROR nodes. Corruption of meaning, not of
      // attachment, which is why this outranks every attachment fix.
      //
      // A HIDDEN terminator (`_directive_eol`), so it lands in no tree; a `'\n'`
      // string literal would be a VISIBLE anonymous child in every
      // directive-bearing file.
      //
      // An EXTERNAL token, not a lexical one. `token(/\r?\n/)` was also a
      // whitespace separator, and the lexer's longest match skipped newlines as
      // whitespace and took the LAST one of a run: `#if X` followed by blank
      // lines ended the preproc_if on the last blank line (the config oracle's
      // first production run: 128 end-extent items in 34 files). The lexical
      // fixes fail too: token.immediate(/[ \t]*\r?\n/) made a token that starts
      // with a space, and the lexer then grew a following `// comment` leftward
      // over that space (5 comments in BC 28.5, tree-harness). The scanner skips
      // every extra-space character except `\n` (so `\r`, `\f`, `\v` and U+FEFF
      // too, not only space and tab), takes exactly one `\n`, and declines
      // anything else. A lone `\r` ends the line too (issue #45, alc does): the
      // token is then empty, just past it (src/scanner.c, DIRECTIVE_EOL).
      $._directive_line_end
    ),

    // Issue #45. A trailing `// c` comment takes the `\r` that ends it (`comment`), so
    // after one that ends at a lone `\r` there is no line end left for _directive_eol.
    // The scanner emits that comment itself, as the line's terminator, aliased to the
    // `comment` it is: the tree is the LF twin's, `(preproc_if ... (comment))`. Valid
    // exactly where _directive_eol is; it declines unless the comment ends at a lone
    // `\r`, so LF and CRLF lines lex as before (the comment an extra, then the `\n`).
    _directive_line_end: $ => choice(
      $._directive_eol,
      alias($._directive_cr_comment, $.comment),
    ),

    // A preprocessor conditional whose only content is pragmas/comments (both
    // are `extras`, so no structural children appear between the directives).
    // Used where MS BC wraps `#pragma warning disable/restore` in `#if/#endif`
    // at a construct-internal boundary (e.g. between a field header and body).
    // An arm may hold nested pragma-only groups and nothing else (item 102: `#if X #if Y
    // #endif #endif` between a routine header and its body or var section; alc accepts).
    preproc_pragma_only: $ => seq(
      $.preproc_if,
      repeat($.preproc_pragma_only),
      repeat(seq($.preproc_elif, repeat($.preproc_pragma_only))),
      optional(seq($.preproc_else, repeat($.preproc_pragma_only))),
      $.preproc_endif,
    ),

    _preproc_expression: $ => choice(
      $.identifier,
      $.preproc_parenthesized_expression,
      $.preproc_not_expression,
      $.preproc_or_expression,
      $.preproc_and_expression,
    ),

    // `#if (FOO)` and `#if not (FOO and BAR)` — alc accepts both. Without this
    // the condition was a MISSING identifier and the `(…)` leaked into the
    // branch body as an expression statement.
    preproc_parenthesized_expression: $ => seq(
      '(', $._preproc_expression, ')'
    ),

    preproc_or_expression: $ => prec.left(1, seq(
      $._preproc_expression,
      alias($._or_token, 'or'),
      $._preproc_expression,
    )),

    preproc_and_expression: $ => prec.left(2, seq(
      $._preproc_expression,
      alias($._and_token, 'and'),
      $._preproc_expression,
    )),

    // `not` binds tighter than `and` (2) and `or` (1): alc reads `not A and B`
    // as `(not A) and B` (tools/config_oracle/probe_alc.py prec_not_and). With
    // no prec this parsed as `not (A and B)`, with zero ERROR nodes.
    // test/corpus/preproc_condition_precedence_test.txt pins it.
    preproc_not_expression: $ => prec(3, seq(
      alias($._not_token, 'not'),
      $._preproc_expression
    )),

    // `#elif` and `#else` are grammar regexes, and the regexes alone would
    // accept a prefix: tree-sitter's lexer compiler rejects `\b` and
    // lookahead, so `#elsewhere` lexed as `#else` plus an identifier, and
    // `#else B` as `#else` plus `B`, with zero ERROR nodes while alc rejects
    // both (AL0621, AL0631). The scanner's '#' dispatch is the gatekeeper: it
    // reads the directive word whole, and a prefix form, anything but a `//`
    // comment after `#else`, or a block comment on an `#elif` line becomes
    // `_malformed_directive`, which no rule takes. A well-formed line is
    // declined there and lexed here. Making these two external tokens instead
    // was measured and rejected (B2): STATE_COUNT 15,870 -> 25,301 and
    // parser.c 39.6 MB -> 67.9 MB.
    //
    // Horizontal whitespace only after the '#': `[ \t]*` NEVER `\s*`, whose
    // `\n` would let the token span into the next line's source.
    preproc_elif: $ => seq(
      new RustRegex('(?i)#[ \\t]*elif'),
      field('condition', $._preproc_expression),
      // Same line-scoping, and the same external terminator, as preproc_if above.
      $._directive_line_end
    ),

    preproc_else: $ => new RustRegex('(?i)#[ \\t]*else'),

    // `#endif` is a grammar regex, as #elif/#else are (state review 2026-11, C1).
    // The generator never merges two parse states that differ by an EXTERNAL
    // lookahead token, and the old external PREPROC_CLOSE was in the follow set
    // of everything that can end a `#if` arm, so every construct existed once
    // per arm context (31,618 -> 18,898 states with C2; docs/state-reduction-method.md).
    // The scanner is still the gatekeeper (a malformed `#endif` line is
    // MALFORMED_DIRECTIVE before this regex sees it) and the only owner of
    // `depth`: the hidden zero-width `_endif_mark`, valid only right after this
    // regex, is where depth is decremented (scanner state is saved only with a
    // returned token). Every close, spaced or not, goes through the mark; the
    // pre-3.2.0 literal fallback that skipped the decrement stays retired.
    preproc_close: $ => new RustRegex('(?i)#[ \\t]*endif'),
    preproc_endif: $ => seq($.preproc_close, $._endif_mark),

    // Preprocessor-split if statement: if header varies across #if/#else, body is shared
    // Pattern 1: #if COND / if (expr) then / #else / if (expr) then / #endif / body;
    // Pattern 2: #if COND / if (expr) then / #endif / body;  (no #else)
    preproc_split_if_statement: $ => prec.right(seq(
      $.preproc_if,
      $._preproc_if_header,
      repeat(seq($.preproc_elif, $._preproc_if_header)),
      optional(seq($.preproc_else, $._preproc_if_header)),
      $.preproc_endif,
      $._then_branch,
      optional(seq(
        $.else_keyword,
        $._else_branch
      ))
    )),

    // If-then header (condition only, no body) — used in preproc split if statements
    _preproc_if_header: $ => seq(
      $.if_keyword,
      $._region_root_condition,
      $.then_keyword,
    ),

    // Preprocessor-guarded statement: guard statements + split if-then before shared code
    // #if COND / guard_stmts; if X then / #endif / shared_statement;
    // In COND mode: guard_stmts; if X then shared_statement;
    // Otherwise: just shared_statement;
    preproc_guarded_statement: $ => prec.right(seq(
      $.preproc_if,
      $._preproc_guard_block,
      $.preproc_endif,
      $._then_branch,
    )),

    // Guard block: one or more expression statements followed by an if-then header
    // Uses _expression_statement to avoid consuming if-statements that could
    // be mistaken for _preproc_if_header
    _preproc_guard_block: $ => seq(
      repeat1(seq(prec(2, $._expression_statement), ';')),
      $._preproc_if_header,
    ),

    // The general form of every split statement above: each branch ENDS in an
    // open statement prefix, and the text after #endif completes it. A branch is
    //   [stmts]* ( if E then | if E then S else [begin stmts*]
    //            | begin stmts* <prefix> )
    //   | else [begin stmts*]
    // and the shared tail is either the one statement that completes a
    // then/else, or statements closed by an `#if end; #endif` guard when a
    // branch opened a block. BC 29 has five shapes no fixed rule covered
    // (docs/bc29-parse-gaps.md, family G), all accepted by alc in both configs:
    // mixed then/else heads per branch (NorwegianVATTools), a preamble before
    // `if … else begin` (CalculateSubcontracts), `begin … if … else` as a then
    // branch (DetailedCalculation), and `else begin` / `else` alternating per
    // branch after an if or inside a case (Check.Report, MfgCarryOutAction).
    //
    // A branch that opens with `else` continues an if or case that is already
    // complete before the #if, so this node is that statement's next SIBLING,
    // not its else_branch: the else's `begin … end` crosses the #if ranges and
    // no properly nested tree can hold both. Same trade as case_body's
    // preproc_split_case_extended.
    //
    // prec.dynamic(-10): the fixed-shape rules above are special cases of this
    // one, and when both complete the existing, more specific tree wins, so no
    // tree that parsed before changes.
    preproc_split_open_statement: $ => prec.dynamic(-10, seq(
      $.preproc_if,
      $._open_branch,
      repeat(seq($.preproc_elif, $._open_branch)),
      optional(seq($.preproc_else, $._open_branch)),
      $.preproc_endif,
      choice(
        fieldedStatement($, 'continuation'),
        seq(repeat1($._statement), $._preproc_end_guard),
      ),
    )),

    _open_branch: $ => choice(
      seq(repeat($._statement), $._open_prefix),
      seq($.else_keyword, optional($._open_begin)),
    ),

    // The `begin` arm is deliberately narrow: `begin stmts* if E then S else`
    // (DetailedCalculation.Report.al:160), not `begin <any branch>`. The
    // recursive form measured +2,540 states for no extra file: inside an opened
    // `begin` the parser must keep a code_block reading and a prefix reading
    // alive through every `if E then` header, which copies the statement and
    // expression automata. This arm costs 12.
    _open_prefix: $ => choice(
      $._preproc_if_header,
      seq($._preproc_if_then_else_head, optional($._open_begin)),
      seq($.begin_keyword, repeat($._statement), $._preproc_if_then_else_head),
    ),

    // `begin stmts*` left open at the directive. PREPROC_SPLIT_BEGIN is the
    // scanner's token for a `begin` immediately before `#endif`.
    _open_begin: $ => seq(choice($.begin_keyword, $.preproc_split_begin), repeat($._statement)),

    // Preprocessor-split if-else: full if-then-X-else inside #if, Y outside
    // #if COND / if X then Y else / #endif / Z;
    preproc_split_if_else_statement: $ => prec.right(seq(
      $.preproc_if,
      $._preproc_if_then_else_head,
      choice(
        // Fragmented: else begin #endif stmts #if end; #endif
        // The if-then-begin-...-end-else-begin pattern where begin opens shared body
        $.preproc_fragmented_else_tail,
        // Normal: else followed by #elif/#else/#endif variants, then shared else body
        seq(
          repeat(seq($.preproc_elif, $._preproc_if_then_else_head)),
          optional(seq($.preproc_else, $._preproc_if_then_else_head)),
          $.preproc_endif,
          $._else_branch_simple,
        ),
      ),
    )),

    // `if C then X else` — one branch's head in preproc_split_if_else_statement.
    // Ends at the hard `else`, so it is a complete unit, not an open prefix.
    _preproc_if_then_else_head: $ => seq(
      $.if_keyword,
      $._region_root_condition,
      $.then_keyword,
      $._then_branch,
      $.else_keyword,
    ),

    // Preprocessor split if-then-begin:
    // #if COND / [preamble] if EXPR then begin / #endif / statements / #if COND / end[;] or end else begin...end; / #endif
    preproc_split_if_then_begin: $ => prec(26, seq(
      $._preproc_split_then_begin_open,
      repeat($._statement),
      $._split_stmts_end,             // `#if stmts* end` (D1 C2)
      choice(
        optional(';'),                // Pattern A: just end;
        $._else_begin_block,          // Pattern B: end else begin ... end;
      ),
      $.preproc_endif,
    )),

    // Complete split-if opening unit: #if [preamble] if EXPR then begin [stmts] #endif
    // Ends at #endif — a complete preprocessor-delimited unit, not a mid-construct prefix.
    _preproc_split_then_begin_open: $ => seq(
      $.preproc_if,
      repeat($._statement),           // allow preamble statements before if
      $.if_keyword,
      $._region_root_condition,
      $.then_keyword,
      $._preproc_begin_body_to_endif,
    ),

    // The opened `begin` and everything the branch contributes before `#endif`.
    //
    // The two arms are decided by the SCANNER, not by precedence, and are
    // therefore disjoint by construction: `PREPROC_SPLIT_BEGIN` is emitted only
    // for a `begin` at depth > 0 sitting IMMEDIATELY before `#endif`, so the
    // moment a branch statement follows the `begin` the split lookahead declines
    // and a plain `begin_keyword` arrives instead.
    //
    // Only the first arm existed until issue #25. A branch that opened a block
    // AND contributed statements to it -- the commonest form in Base
    // Application, e.g. SalesPost.Codeunit.al:1057 -- had no derivation at all,
    // and the whole enclosing file collapsed to a single root ERROR node.
    _preproc_begin_body_to_endif: $ => choice(
      seq($.preproc_split_begin, $.preproc_endif),
      seq($.begin_keyword, repeat1($._statement), $.preproc_endif),
    ),

    // D1 C2: `#if stmts* end`, shared by _preproc_end_guard, preproc_split_else_begin_over_endif and
    // preproc_split_if_then_begin.
    // The `end` may be a nested group of ends (item 69, see _preproc_end_branch).
    _split_stmts_end: $ => seq($.preproc_if, repeat($._statement),
      choice($.end_keyword, $.preproc_split_code_block_end)),

    // D1 C3: `#endif stmts* <end guard>`, shared by preproc_split_if_begin_else,
    // preproc_split_code_block_over_endif and preproc_fragmented_else_tail.
    _endif_stmts_end_guard: $ => seq(
      $.preproc_endif,
      repeat($._statement),              // shared statements after #endif
      $._preproc_end_guard,
    ),

    // The conditional region that CLOSES a block opened in an earlier region.
    //
    // Was `#if end [;] #endif` and nothing else, which assumed the closing
    // region contributes the `end` and nothing but the `end`. Real code puts it
    // in the middle of a branch: Check.Report.al:1198 contributes a statement,
    // then `end;`, then two more statements, and carries an `#else` branch
    // supplying the alternative text for when the block was never opened.
    _preproc_end_guard: $ => seq(
      $._split_stmts_end,
      optional(';'),
      repeat($._statement),
      optional(seq($.preproc_else, repeat($._statement))),
      $.preproc_endif,
    ),

    // Complete else-branch begin block: else begin stmts end [;] — a complete unit
    _else_begin_block: $ => seq(
      $.else_keyword,
      $.begin_keyword,
      repeat($._statement),
      choice($.end_keyword, $.preproc_split_code_block_end),  // item 69: a nested group of ends
      optional(';'),
    ),

    // Asymmetric if-then-begin: if...then begin is inside #if, but end is outside
    // Pattern: #if / if EXPR then begin / #endif / shared_stmts end;
    preproc_split_if_begin_asymmetric: $ => prec.right(26, seq(
      $._preproc_split_then_begin_open,
      repeat($._statement),
      $.end_keyword,
      optional(';'),
    )),

    // Split if-then-begin where BOTH branches end with `then begin` and a single
    // shared `end;` follows after #endif (BC gates the differing if-header behind
    // `#if not CLEANxx`/`#else`). The #if-branch begin precedes #else, so the
    // split lookahead misses and the scanner emits begin_keyword; the
    // #else-branch begin precedes #endif, so it is PREPROC_SPLIT_BEGIN.
    // Pattern: #if [pre] if A then begin [stmts] #else [pre] if B then begin #endif shared end;
    preproc_split_if_then_begin_else_shared: $ => prec.right(26, seq(
      $._split_if_begin_else_head,
      // Was `$.preproc_split_begin, $.preproc_endif` — so the #else branch could
      // open the block but contribute NOTHING to it. Real code contributes:
      // FinanceChargeMemo.Report.al:806 has `CustLedgerEntry.CalcFields(...)`
      // after the begin, which makes the scanner emit begin_keyword instead.
      $._preproc_begin_body_to_endif,
      repeat($._statement),
      $.end_keyword,
      // Same tail as preproc_split_if_then_begin. `end else begin … end;` is
      // the shape at the FinanceChargeMemo site; a bare `end;` was all this
      // accepted before.
      choice(
        optional(';'),
        $._else_begin_block,
      ),
    )),

    // D1 C1: the twelve-symbol head shared by preproc_split_if_then_begin_else_shared and
    // preproc_split_if_begin_else, up to the hard keyword `then` of the #else branch.
    // Pattern: #if [preamble] if EXPR then begin [stmts] #else [preamble] if EXPR then
    // prec(26) is the rules' own: without it the generator asks for
    // [_split_if_begin_else_head, if_statement], a fork on every `if`.
    _split_if_begin_else_head: $ => prec(26, seq(
      $.preproc_if,
      repeat($._statement),              // optional preamble in #if branch
      $.if_keyword,
      $._region_root_condition,
      $.then_keyword,
      $.begin_keyword,
      repeat($._statement),              // extra stmts in #if branch after begin
      $.preproc_else,
      repeat($._statement),              // optional preamble in #else branch
      $.if_keyword,
      $._region_root_condition,
      $.then_keyword,
    )),

    // Split if-then-begin with #else alternative: #if branch has begin+extra stmts, #else has just if-then
    // Pattern: #if / [preamble] if EXPR then begin <stmts> / #else / [preamble] if EXPR then / #endif / shared_stmts / #if / end; / #endif
    // The #if branch wraps shared code in begin/end with extra preamble; #else branch uses bare if-then.
    preproc_split_if_begin_else: $ => prec(26, seq(
      $._split_if_begin_else_head,
      $._endif_stmts_end_guard,
    )),

    // Split call statement: function call where first argument(s) differ across #if/#else
    // Each branch: func_name(arg, arg,   (ends with trailing comma)
    // After #endif: remaining_args);
    preproc_split_call_statement: $ => prec(25, seq(
      $.preproc_if,
      $._preproc_call_prefix,
      repeat(seq($.preproc_elif, $._preproc_call_prefix)),
      optional(seq($.preproc_else, $._preproc_call_prefix)),
      $.preproc_endif,
      // Shared remaining arguments
      optional($._expression_list),
      ')',
      // No ';': like every statement, its terminator is owned by the host
      // route (`_statement` or the case branch), B7b-3 spec 3.3.
    )),

    // Call prefix inside a preproc branch: func(arg1, arg2,
    _preproc_call_prefix: $ => seq(
      choice(
        $.identifier,
        alias($._value_start_keyword_name, $.identifier),  // see _value_start_keyword_name
        $.member_expression,
        $.qualified_enum_value,
        $.keyword_identifier,
        $.subscript_expression,
      ),
      '(',
      // B7b-2 Phase B: every argument is a region root (split-call, spec 5.1).
      $._region_root,
      repeat(seq(',', $._region_root)),
      ','  // trailing comma leads into shared args
    ),

    // Used in code_block when the closing end (and optional else branch)
    // differs across preprocessor branches. Scanner's PREPROC_SPLIT_END ensures
    // this only matches when 'end' at depth>0 is followed by ';' then a branch
    // continuation (#elif/#else/#endif).
    //
    // #elif is a full peer of #else here. Every branch is an alternative
    // completion of the same code_block, so each one independently contributes
    // either a bare `end;` or the longer `end … else begin … end;` tail — hence
    // _preproc_end_branch rather than a fixed first-is-bare/last-is-tail shape.
    // Before this, #elif was absent from both the scanner's target set and this
    // rule, so `#if … end; #elif …` degraded into a call_statement plus loose
    // identifiers (a wrong tree, though the MISSING end_keyword it left behind
    // did keep the error gate honest). alc accepts the #elif form.
    preproc_split_code_block_end: $ => prec(25, seq(
      $.preproc_if,
      $._preproc_end_branch_later,  // item 68: the first arm too
      repeat(seq($.preproc_elif, $._preproc_end_branch_later)),
      optional(seq($.preproc_else, $._preproc_end_branch_later)),
      $.preproc_endif,
    )),

    // Issue #42: a LATER branch may close the block after statements of its own,
    // `B(); #if A end; #else C(); end; #endif` (alc accepts both configs).
    // Item 68: so may the FIRST branch, `B(); #if A C(); end; #else end; #endif`
    // (alc accepts every configuration, tools/alc_probe/cases/item68/). There a
    // leading statement is also the start of _split_stmts_end and the open
    // branches, but _preproc_end_branch's `stmts end else begin` arm already
    // forked on every `#if stmt` in a block: this rule joins those declared
    // conflict sets, plus [_split_stmts_end, _preproc_end_branch_later] for
    // `#if stmts end ;`, which the token after the `;` decides. STATE_COUNT -14;
    // all four production corpora byte-identical. The name stays for the B7a keys.
    _preproc_end_branch_later: $ => choice(
      $._preproc_end_branch,
      seq(repeat1($._statement), choice($.end_keyword, $.preproc_split_code_block_end), optional(';')),
    ),

    // One branch of preproc_split_code_block_end: either the split `end;` on its
    // own, a nested group of ends, or statements followed by the full
    // end/else-begin tail.
    //
    // Item 69: the nested group, `#if A  #if X end #else end #endif ;  #else end; #endif`
    // (alc accepts every configuration), is a preproc_split_code_block_end of its
    // own. Before #41 its bare `end`s read as calls (a silent wrong tree), after
    // it they ERRORed. The same group may stand for the closing `end` of
    // _preproc_end_branch_later, _split_stmts_end, _else_begin_block and
    // preproc_split_procedure_body. No conflict; STATE_COUNT +117 for the five
    // sites (with the scanner's optional `;` before the directive).
    _preproc_end_branch: $ => choice(
      seq($.preproc_split_end, optional(';')),
      seq($.preproc_split_code_block_end, optional(';')),
      seq(repeat($._statement), $.end_keyword, $._else_begin_block),
    ),

    // A code_block whose `begin` opens inside one conditional and whose `end;`
    // closes inside a LATER one, with shared code in between:
    //
    //     #if COND        begin  A();   #endif   B();   #if COND  end;  #endif
    //
    // Sibling of preproc_fragmented_else_tail, which is the same shape when the
    // `begin` sits immediately before its `#endif` and so arrives as
    // PREPROC_SPLIT_BEGIN. Here a statement follows the `begin`, the split
    // lookahead declines, and the scanner emits a plain begin_keyword — which is
    // why this needs its own rule rather than reusing that one.
    //
    // Before this existed the whole construct fell apart silently: `begin` became
    // an `identifier`, `end;` a `call_statement`, and the bracketed statements
    // became siblings of the `begin` instead of its children, with zero ERROR
    // nodes. Real site: BaseApp Warehouse/Structure/WhseIntegrationManagement.
    preproc_split_code_block_over_endif: $ => prec(25, seq(
      $.preproc_if,
      $.begin_keyword,
      repeat($._statement),
      $._endif_stmts_end_guard,
    )),

    // Fragmented else tail: begin #endif stmts #if end; #endif
    // Used after else_keyword when the else branch's begin/end is split across preprocessor blocks
    preproc_fragmented_else_tail: $ => prec(25, seq(
      $.preproc_split_begin,          // 'begin' at depth > 0, before #endif
      $._endif_stmts_end_guard,
    )),

    // Issue #39: a directive-only group before an if's `else`, recursively
    // all-absent; aliased to preproc_conditional_statement, which it is a
    // subset of, so the node keeps one shape. The outer group's `#if` must be
    // the scanner's _preproc_open_before_else (see preproc_if); nested groups
    // are plain _stmt_empty_group.
    _stmt_else_decoration: $ => seq(
      alias($._preproc_if_before_else, $.preproc_if),
      repeat(stmtEmptyGroup($)),
      repeat(seq($.preproc_elif, repeat(stmtEmptyGroup($)))),
      optional(seq($.preproc_else, repeat(stmtEmptyGroup($)))),
      $.preproc_endif,
    ),

    // preproc_if with only the #39 opener; the same field and terminator.
    _preproc_if_before_else: $ => seq(
      alias($._preproc_open_before_else, $.preproc_open),
      field('condition', $._preproc_expression),
      $._directive_line_end,
    ),

    _stmt_empty_group: $ => seq(
      $.preproc_if,
      repeat(stmtEmptyGroup($)),
      repeat(seq($.preproc_elif, repeat(stmtEmptyGroup($)))),
      optional(seq($.preproc_else, repeat(stmtEmptyGroup($)))),
      $.preproc_endif,
    ),

    // Preprocessor conditionals in statements context
    preproc_conditional_statement: $ => prec.right(seq(
      $.preproc_if,
      repeat($._preproc_branch_statement),
      repeat(seq(
        $.preproc_elif,
        repeat($._preproc_branch_statement),
      )),
      optional(seq(
        $.preproc_else,
        repeat($._preproc_branch_statement),
      )),
      $.preproc_endif,
    )),

    // A preproc conditional fills a `_statement` slot, but the position that slot
    // sits in may accept more than a statement: case_else_branch takes a
    // `code_block` directly, and alc accepts a bare `begin … end;` compound
    // statement anywhere a statement is allowed (verified against alc
    // 18.0.37.11445). Wrapping such a block in `#if` must not take the option
    // away. Without this, `else #if X … #else begin A(); end; #endif` lost the
    // block entirely — `begin` fell back to `identifier`, `end;` reparsed as a
    // `call_statement`, no `code_block` was produced, and the statements became
    // siblings of the `begin` instead of its children. Zero ERROR nodes, so no
    // gate saw it.
    //
    // `code_block` is deliberately NOT added to `_statement_inner`, which would
    // be the more general statement of the same truth: that makes every
    // `while … do begin`, `if … then begin` and `for … do begin` ambiguous
    // between "loop/branch body" and "standalone block", forcing a dangling-block
    // conflict on each host and a GLR fork on every `begin` in the corpus. The
    // narrow rule keeps the fork inside preprocessor branches.
    _preproc_branch_statement: $ => choice(
      $._statement,
    ),

    // Preprocessor conditionals in actions context
    preproc_conditional_actions: $ => seq(
      $.preproc_if,
      repeat($._action_element),
      repeat(seq(
        $.preproc_elif,
        repeat($._action_element),
      )),
      optional(seq(
        $.preproc_else,
        repeat($._action_element),
      )),
      $.preproc_endif,
    ),

    // Preprocessor conditionals in layout context
    preproc_conditional_layout: $ => seq(
      $.preproc_if,
      repeat($._layout_element),
      repeat(seq(
        $.preproc_elif,
        repeat($._layout_element),
      )),
      optional(seq(
        $.preproc_else,
        repeat($._layout_element),
      )),
      $.preproc_endif,
    ),

    // Preprocessor conditionals in mixed layout+body contexts (grid, group, etc.)
    // Uses prec.dynamic(-1) so pure-property or pure-layout preproc rules are
    // preferred when they can parse; this only wins when content is truly mixed.
    preproc_conditional_layout_mixed: $ => prec.dynamic(-1, seq(
      $.preproc_if,
      repeat(choice($._body_element, $._layout_element)),
      repeat(seq(
        $.preproc_elif,
        repeat(choice($._body_element, $._layout_element)),
      )),
      optional(seq(
        $.preproc_else,
        repeat(choice($._body_element, $._layout_element)),
      )),
      $.preproc_endif,
    )),

    // Pragma and region directives (extras — can appear anywhere).
    // Whitespace between `#` and the keyword is HORIZONTAL ONLY (`[ \t]*`),
    // never `\s*` — the regex crate's `\s` matches `\n`/`\r` too, which would
    // let the token span a newline and silently swallow real source on the
    // NEXT line (confirmed pre-fix: `#\nregion Foo` parsed as a single
    // `preproc_region` spanning both lines). `[^\n\r]*` already bounds the
    // token to one line on the tail end; `[ \t]*` bounds it on the head end.
    pragma: $ => new RustRegex('(?i)#[ \\t]*pragma([^\\n\\r0-9A-Za-z_][^\\n\\r]*)?'),

    preproc_region: $ => new RustRegex('(?i)#[ \\t]*region([^\\n\\r0-9A-Za-z_][^\\n\\r]*)?'),

    preproc_endregion: $ => new RustRegex('(?i)#[ \\t]*endregion([^\\n\\r0-9A-Za-z_][^\\n\\r]*)?'),

    // Symbol definition directives. Line-level like #pragma/#region: they take a
    // single symbol name, never open or close a conditional, and so must NOT
    // touch the scanner's #if/#endif depth counter.
    //
    // Positionally the AL compiler is far stricter than this rule — verified
    // against alc 18.0.37 (full accept/reject matrix in
    // docs/preproc-define-undef.md):
    //   * accepted ONLY before the first real token of the file — comments,
    //     #pragma, #region/#endregion and whole #if/#else/#endif blocks may
    //     precede or wrap them, but a `namespace`, `using` or object
    //     declaration ends the window (error AL0625, "Cannot define/undefine
    //     preprocessor symbols after first token in file")
    //   * the symbol must be a bare identifier — letters, digits, underscores
    //     (error AL0107 on a missing or quoted name)
    //   * only a trailing `//` comment may follow the symbol (error AL0631)
    //   * `#` and the directive must share a line (error AL0621)
    // Per "parse structure, don't validate", those are semantic checks for a
    // linter, so these stay `extras` alongside the other line-level directives.
    // That also buys reachability for free: file-leading position, inside a
    // leading pragma-only #if block, and after leading comments/pragmas are all
    // the same rule with no new parser states and no GLR conflicts.
    preproc_define: $ => new RustRegex('(?i)#[ \\t]*define([^\\n\\r0-9A-Za-z_][^\\n\\r]*)?'),

    preproc_undef: $ => new RustRegex('(?i)#[ \\t]*undef([^\\n\\r0-9A-Za-z_][^\\n\\r]*)?'),

    // =====================================================================
    // Statements
    // =====================================================================

    _statement: $ => prec.right(choice(
      // A bare `;`. Moved here out of `_statement_inner` by the terminator
      // restructure: an empty statement IS a terminator, so leaving it inside
      // `_statement_inner` made every `_statement_inner` position — including
      // the then-branch of an `if` — able to swallow a ';' after the
      // restructure had taken the ';' out of everything else. `if C then ;`
      // must TERMINATE the if (alc AL0110), so the then-branch reaches
      // `empty_statement` only through the arm that bars a following `else`.
      $.empty_statement,
      // Every other statement, a parenless call included, leaves its ';' to this
      // wrapper (B7b-3: `call_statement` no longer owns one, so `Bar;`, `Bar`
      // before `end`/`else`/`until`, and `Bar` with its ';' in an `#if` arm all
      // give the same call_statement).
      seq($._statement_inner, optional(';')),
      // Issue #44 (F1): a call whose `)` and `;` are in every arm of its closing
      // group is a whole statement with its terminator: no `;` after it here, so a
      // `;` after `#endif` is the next statement, an empty_statement.
      $._semi_statement,
    )),

    // Issue #44 (F1): a statement whose terminator is inside every arm of the
    // closing group of its last call: that call, an assignment of it, or a
    // compound statement whose body ends in one (_semi_while_statement). Also the
    // body of those compounds and of a case branch, which then takes no `;` of its own.
    _semi_statement: $ => choice(
      alias($.semi_call_expression, $.call_expression),
      alias($.semi_assignment_statement, $.assignment_statement),
      alias($._semi_if_statement, $.if_statement),
      alias($._semi_for_statement, $.for_statement),
      alias($._semi_foreach_statement, $.foreach_statement),
      alias($._semi_while_statement, $.while_statement),
      alias($._semi_with_statement, $.with_statement),
      alias($._semi_asserterror_statement, $.asserterror_statement),
    ),

    // The statement itself, without the terminating ';'. Split out of
    // `_statement` so that body/branch positions can field the statement
    // WITHOUT the field spilling onto the ';' — see fieldedStatement().
    _statement_inner: $ => choice(
          $.code_block,
          $.assignment_statement,
          $.asserterror_statement,
          $.if_statement,
          $.exit_statement,
          $.continue_statement,
          $.break_statement,
          $.case_statement,
          $.preproc_split_case_statement_end,
          $.for_statement,
          $.repeat_statement,
          $.while_statement,
          $.foreach_statement,
          $.with_statement,
          $._expression_statement,
          $.preproc_conditional_statement,
          $.preproc_split_if_statement,
          $.preproc_split_if_else_statement,
          $.preproc_split_if_then_begin,
          $.preproc_split_if_begin_asymmetric,
          $.preproc_split_if_begin_else,
          $.preproc_split_if_then_begin_else_shared,
          $.preproc_guarded_statement,
          $.preproc_split_open_statement,
          $.preproc_split_call_statement,
          $.preproc_split_code_block_over_endif,
    ),

    // Parenless no-arg call (`Initialize`): a bare name in statement position
    // (B7b-3 spec 3.1). It owns no ';' (the host route does) and carries no
    // precedence since B7b-2 (below); it is reached only through
    // `_expression_statement`, whose `code_names` reserved set it inherits. `Foo()` stays a
    // `call_expression` and `Rec.Find;` a `member_expression`. The third arm:
    // `table`/`order` are live keyword tokens at statement start, so a parenless
    // call to a procedure named `Order` arrives as one (deferred item 40).
    // Accepted trade-off: an identifier rescued by error recovery in statement
    // position may now become a call_statement; it sits in a tree with errors.
    //
    // Before B7b-2: a prec(-1) here was `_expression_statement`'s, moved down to the
    // reduction that competed with `_expression` (`begin X • -`, `X • [`): before B7b-3 that
    // reduction was `identifier -> _expression_statement` and carried the -1; then
    // it was `identifier -> call_statement`, and without it generate reported an
    // unresolved conflict between `call_statement` and `_expression`. A declared
    // conflict instead would re-open the GLR fork B6 measured (`X[1] := 2;` read as
    // `X` plus a list-literal statement).
    //
    // B7b-2 Phase C (spec execution amendments, Task 3 item 3, user-approved
    // deviation): no prec(-1) any more. At a statement start `#if X Foo #endif`
    // the -1 lost statically to an operand-group arm's reduction (0), so every
    // bare call alone in a statement-group arm ERRORed. Its competitors are
    // removed instead: `assignment_statement.left` is `_assign_target` and
    // `member_expression`/`subscript_expression.object` are `_postfix_operand`,
    // so no statement starts with `[`, `-`, a literal or a binary, and
    // `X • [` / `X • -` have no second statement reading. Declared:
    // [call_statement, _postfix_operand] and its case-pattern supersets.
    call_statement: $ => field('function', choice(
      $.identifier,
      $.quoted_identifier,
      alias($._value_start_keyword_name, $.identifier),   // Order / Table (deferred item 40)
    )),

    // A statement expression is an INVOCATION and nothing else (roadmap B6, spec
    // docs/superpowers/specs/2026-10-06-expression-statement-narrowing-design.md).
    // alc accepts only assignments and method invocations as statements: a literal,
    // unary or operator-led statement is AL0104, and a comparison, parenthesised or
    // subscript statement is AL0117 ("Only assignment and method invocation can be
    // used as a statement"; tools/alc_probe/cases/expression-statement). `X;` and
    // `Rec.Name;` are AL0117 too, but only symbols tell a variable from a procedure or
    // a field from a method, so a bare name and a member stay accepted.
    //
    // This is the fail-loud backstop: a fragment of an unhosted `#if` continuation
    // (`Foo()` / `#if A` / `+ 2` / `#endif` / `;`) used to reparse as a statement, the
    // host keeping a truncated expression and the rest floating off with no ERROR.
    // Now it ERRORs. It attaches nothing: hosts with no continuation facility
    // (`repeat ... until`, `foreach ... in`, `with`) still need B7.
    //
    // NOT in `inline`, on purpose. Two earlier narrowings left it inlined, so its
    // precedence and conflicts were macro-substituted into each host separately, and
    // BC.History fell to 35.7% / 33.3%. De-inlined, BC.History, DC and BC28.1 are
    // byte-identical and BCApps differs only in two files that already hold an ERROR.
    //
    // Before B7b-2, a prec(-1) here decided `begin X • -`, where the statement
    // reduction and the `_expression` one competed; no statement can be followed by
    // an operator, so the expression won. It also kept a subscript target together:
    // statements need no separator and a list literal could start one, so at `X • [`
    // GLR otherwise kept `X` plus a `[1] := 2;` statement instead of `X[1] := 2;`.
    // Measured without it then (docs/b6-audit.md): 381 / 10 / 405 / 979 files changed
    // in BC.History / DC / BC28.1 / BCApps.
    // A bare name is a `call_statement` (B7b-3), which carries the
    // `_value_start_keyword_name` arm.
    //
    // B7b-2 Phase C: prec(-1) removed with call_statement's (see there).
    //
    // State review C3: `end` is a grammar token, not an external one. External, it
    // was in the follow set of every statement inside begin..end and of none outside
    // (repeat..until, a bare then-branch), and the generator never merges two states
    // that differ by an external lookahead. A named rule whose body is one token is a
    // visible named leaf, childless as the external token was; NOT the alias(kw(w), w)
    // form of the other keywords, which would add a child to every block's end. The
    // ONLY kw() of `end` in this file (grep-checked: one match); every use is
    // $.end_keyword. The scanner, asked
    // before the lexer, still gives PREPROC_SPLIT_END first refusal.
    end_keyword: $ => kw('end'),

    // State review C3: reserves `statement_names` (code_names plus `end`), see there.
    _expression_statement: $ => reserved('statement_names', choice(
      $.call_expression,
      $.member_expression,
      $.call_statement,
    )),

    // B7b-2 Phase C (spec 3.4, execution amendments Task 3 item 3): an
    // assignment target is a postfix-safe atom or a receiver group; no binary,
    // unary, literal, list or ternary left (all statically dead in base), so
    // no statement can start with `[`, `-` or a literal.
    _assign_target: $ => reserved('statement_names', choice(
      $.identifier,
      $.quoted_identifier,
      alias($._value_start_keyword_name, $.identifier),
      alias($.continue_as_identifier, $.identifier),
      $.keyword_identifier,
      $.member_expression,
      $.subscript_expression,
      $.call_expression,
      $.qualified_enum_value,
      $.database_reference,
      $.parenthesized_expression,
      alias($._receiver_group, $.preproc_conditional_operand),
    )),

    // B7b-2 Phase C (spec 3.4 receiver restriction): what a member or
    // subscript object may be. Binaries, unaries and ternaries were statically
    // dead there (postfix binds tighter), so this removes dead derivations
    // only. An operand group in a receiver position holds postfix-safe atoms
    // (`#if X R #else S #endif .Count()`); an arm with a binary or unary top
    // there would cross the boundary (`#if X a + b #endif .Trim()`), deferred.
    _postfix_operand: $ => reserved('code_names', choice(
      $.qualified_enum_value,
      $.database_reference,
      $.call_expression,
      $.member_expression,
      $.subscript_expression,
      $.identifier,
      $.quoted_identifier,
      $._literal_value,
      $.parenthesized_expression,
      $.keyword_identifier,
      alias($._value_start_keyword_name, $.identifier),
      alias($.continue_as_identifier, $.identifier),
      alias($._receiver_group, $.preproc_conditional_operand),
    )),

    // The receiver variant of preproc_conditional_operand (same visible type,
    // field `operand` on each arm): arms are postfix-safe atoms, no tail items.
    _receiver_group: $ => prec.dynamic(-1, seq(
      $.preproc_if,
      field('operand', $._postfix_operand),
      repeat(seq($.preproc_elif, field('operand', $._postfix_operand))),
      optional(seq($.preproc_else, field('operand', $._postfix_operand))),
      $.preproc_endif,
    )),

    empty_statement: $ => ';',

    // --- Assignment ---

    // B7b-2 (spec 5.2 root rule, approved deviation from 5.1): the tail-bearing
    // production takes `_continuation_operand`, so a ternary right never
    // carries a host-anchored tail. prec.dynamic(11) inside the rule's 10 (a
    // nested prec.dynamic keeps the larger absolute value) makes the tail beat
    // a torn statement group: `i2 := i #if X as IFoo #endif;` (spec 5.4 row 2).
    //
    // The left is a `_continuation_operand` (execution amendments Task 4; spike
    // v4's form, narrowed to `_assign_target` in Phase C). A ternary or
    // assignment-expression left was dead in base (`c ? a : b := 1`), and with
    // `_expression` here the ternary-condition root's `#if` shift reached every
    // statement start and beat call_statement's prec(-1) statically: a bare
    // call before a `;` group in a case branch ERRORed (b7b3_case_separator).
    //
    // Phase C: the left is `_assign_target` (see there).
    assignment_statement: $ => prec.dynamic(10, seq(
      field('left', $._assign_target),
      field('operator', $.assignment_operator),
      contSlot($, $._expression, 'right', 11),
    )),

    // An expression continued across a #if boundary. The tail absorbs the
    // continuations that FOLLOW `#endif` itself, rather than leaving them to a
    // repeat in the host rule -- that placement is what let the statement
    // alternative win in earlier attempts.
    //
    // Second form (B3): every arm holds ONLY an operator, and the operand
    // follows `#endif` -- `i := 1 #if X + #endif 2;`. alc accepts it with X
    // defined, split and flat (tools/alc_probe/cases/oracle-negative/
    // split-operator.al). It has the same hosts and fields as the first form,
    // so after a chosen arm the children still read `operator operand ...`.
    // The arms are a hidden COMPLETE unit ending at #endif
    // (docs/state-reduction-method.md §2): +103 states, where the same arms
    // spelled inline in this seq cost +260.
    //
    // B7b-2 Phase A (spec 5.1, execution amendments item 2): the tail is
    // recursive. An arm holds `_tail_item`s, each a continuation or a NESTED
    // tail; a ROOT tail's trail is `cont* [tail]`, so a consecutive group is
    // the last child of the group before it (`r := 1 #if X + 2 #endif #if Y
    // + 3 #endif;` gives tail1 holding tail2), while inside an arm two groups
    // are siblings (a nested tail has no trail: what follows its #endif
    // belongs to the arm). No prec.right: with it `#if` after a root tail's
    // #endif was a static shift into a consecutive tail, so `Foo(1 #if X + 2
    // #endif #if Y , 3 #endif)` read both groups as comma-less argument arms.
    // That `#if` is a declared fork ([preproc_conditional_expression_tail]);
    // the consecutive step's prec.dynamic(1) makes tail2-inside-tail1 beat
    // tail1 followed by a comma-less argument group (spec 5.4 row 3b).
    preproc_conditional_expression_tail: $ => choice(
      seq(
        $._tail_group,
        repeat($._expression_continuation),
        optional(prec.dynamic(1, $.preproc_conditional_expression_tail)),
      ),
      seq(
        $._preproc_operator_arms,
        field('operand', $._continuation_operand),
        repeat($._expression_continuation),
        optional(prec.dynamic(1, $.preproc_conditional_expression_tail)),
      ),
      // B7b-2 Phase C (deferred-work item 51 shape 1; the type-test op-only
      // witnesses): the B3 form with keyword operators, whose operand after
      // #endif is typed as the keyword's right side: `B := Ok #if X in #else in
      // #endif [true];`, `I2 := I #if X as #endif IFoo as IFoo;`.
      seq(
        $._typed_operator_arms,
        choice(field('operand', $.list_literal), field('operand', $._type_right)),
        repeat($._expression_continuation),
        optional(prec.dynamic(1, $.preproc_conditional_expression_tail)),
      ),
    ),

    // One keyword per arm. Over-accepts a mixed `#if X in #else as #endif`
    // (the operand kind fits one of them); alc's verdict decides validity.
    _typed_operator_arms: $ => seq(
      $.preproc_if,
      field('operator', $._typed_operator),
      repeat(seq($.preproc_elif, field('operator', $._typed_operator))),
      optional(seq($.preproc_else, field('operator', $._typed_operator))),
      $.preproc_endif
    ),

    _typed_operator: $ => choice($.in_keyword, $.is_keyword, $.as_keyword),

    // An `#elif`/`#else` arm may be empty (issue #38: `until (A > 10) #if X or
    // (B > 5) #else #endif ;`, alc accepts every configuration; probe
    // tools/alc_probe/cases/b7b-2/tails/empty-else-tail.al): an empty arm
    // contributes nothing, like a missing `#else`. Any arm may be empty, the
    // `#if` arm too (`a #if X #else + b #endif`, review F1), but SOME arm
    // holds a member, so a group with no member at all is never a tail: the
    // leading empty arms are bare `preproc_elif`s, then the first non-empty
    // arm (the #if arm or an #elif arm, any arms after it; or a closing
    // #else). +210 states; spelling the first-non-empty choice with the
    // trailing arms in each alternative cost +364.
    _tail_group: $ => seq(
      $.preproc_if,
      repeat($.preproc_elif),
      choice(
        seq(
          repeat1($._tail_item),
          repeat(seq($.preproc_elif, repeat($._tail_item))),
          optional(seq($.preproc_else, repeat($._tail_item))),
        ),
        seq($.preproc_else, repeat1($._tail_item)),
      ),
      $.preproc_endif,
    ),

    // A tail nested in an arm: no trail (spec 5.1 amendment).
    //
    // B7b-2 Phase C (Task 9 carry, SILENT): prec.dynamic(1), as a root tail's
    // own +1. In `Foo(1 #if T + 2 #if X +2 #endif #if Y +3 #endif #endif, 2)`
    // the right reading (a root tail whose arm holds `+ 2` and two nested
    // tails, +1) lost to an argument group whose comma-less arm is a unary
    // `+2` with a root tail and a consecutive tail (+1 +1). With +1 per nested
    // tail the right reading scores 3 against 2.
    _nested_tail: $ => prec.dynamic(1, choice(
      $._tail_group,
      seq($._preproc_operator_arms, field('operand', $._continuation_operand)),
    )),

    _tail_item: $ => choice(
      $._expression_continuation,
      alias($._nested_tail, $.preproc_conditional_expression_tail),
    ),

    // B7b-2 Phase C (spec 6.1): an operand group stands where one operand
    // stands, `r := 1 + #if X 2 #else 3 #endif;`. Each arm is one
    // `_continuation_operand` (no ternary: spec 3.4) and its tail items.
    // Transparent (spec 3): `2 * #if X 3 + 4 #else 5 #endif` gives
    // `multiplicative_expression right: (preproc_conditional_operand ...)`,
    // which is no claim that `3 + 4` is grouped. Placement A (spec 6.3): one
    // alternative of `_continuation_operand`, so it reaches every operand
    // position at once. prec.dynamic(-1): alone in a list it loses to the
    // list's own group (`Foo(#if X 1 #else 2 #endif)` stays
    // preproc_conditional_arguments, row P').
    preproc_conditional_operand: $ => prec.dynamic(-1, seq(
      $.preproc_if,
      $._operand_arm,
      repeat(seq($.preproc_elif, $._operand_arm)),
      optional(seq($.preproc_else, $._operand_arm)),
      $.preproc_endif,
    )),

    // An arm may start with operand prefixes (spec 6.3, as a region start).
    _operand_arm: $ => seq(
      repeat($.preproc_operand_prefix),
      field('operand', $._continuation_operand),
      repeat($._tail_item),
    ),

    _preproc_operator_arms: $ => seq(
      $.preproc_if,
      field('operator', $._continuation_operator),
      repeat(seq($.preproc_elif, field('operator', $._continuation_operator))),
      optional(seq($.preproc_else, field('operator', $._continuation_operator))),
      $.preproc_endif
    ),

    // The operator set is `_continuation_operator`, not the four arithmetic
    // operators it used to be. With only `+ - * /`, a branch opening with any
    // other operator had no continuation to match, and the construct SILENTLY
    // fell back to a statement-level preproc_conditional_statement:
    //
    //     B := (1 = 1)
    //   #if X
    //     or (2 = 2)      ->  (call_expression function: (identifier "or")
    //   #endif                  arguments: ((2 = 2)))
    //     or (3 = 3);
    //
    // `or` became the NAME OF A FUNCTION and the assignment ended at `(1 = 1)`,
    // with no ERROR node anywhere. Issue #24 filed this exact input as its
    // passing control case, which is how a clean error count reads when the
    // tree is wrong.
    //
    // B7b-2 (spec 5.3): `in`, `is`, `as` continue a tail too, each with the
    // typed right its expression takes (a list; a type), so `i2 := i #if X as
    // IFoo #endif;` is a tail with `operator: (as_keyword)` instead of a
    // statement group of two parenless calls (item 41). They are arms here,
    // not members of `_continuation_operator`, because their operand is typed:
    // the B3 operator-only form and the generic prefix arm keep the untyped
    // operator set (scope decision, execution amendments Task 4).
    //
    // B7b-2 Phase C (spec 6.3): operand prefixes may stand between a
    // continuation's operator and its operand, as in a binary rule
    // (`1 #if T + #if X 2 + #endif 2 #endif`).
    _expression_continuation: $ => choice(
      seq(
        field('operator', $._continuation_operator),
        repeat($.preproc_operand_prefix),
        field('operand', $._continuation_operand)
      ),
      seq(field('operator', $.in_keyword), field('operand', $.list_literal)),
      seq(field('operator', choice($.is_keyword, $.as_keyword)), field('operand', $._type_right)),
    ),

    // The MIRROR of preproc_conditional_expression_tail: there the directive
    // stands where an OPERATOR would, here it stands where an OPERAND would,
    // because the source left the operator dangling on the line before it:
    //
    //     IsChanged := (A <> B) or
    //   #if not CLEAN27
    //     (C <> D) or
    //   #endif
    //     (E <> F);
    //
    // The tail rule cannot reach this position -- it attaches after a COMPLETE
    // operand -- so the parser sat mid-binary-expression waiting for a right
    // operand, and `#if` starts nothing in operand position. The result was an
    // ERROR on the `#if` token itself (issue #24).
    //
    // Each branch holds `<expression> <operator>`: whatever the branch
    // contributes must itself end with a dangling operator, or deleting the
    // branch would not leave a well-formed expression. That is ONE unit, never
    // a repeat1 -- `(C) or (D) or` is `_expression` = `(C) or (D)` followed by
    // the trailing `or`. A repeat1 here would be genuinely ambiguous with the
    // greedy `_expression` and buys nothing, since any run of operand/operator
    // pairs merges into a single larger expression by construction.
    //
    // Any arm may be empty, the `#if` arm too (deferred-work item 66: `I := #if
    // X a + #else #endif b;`, alc accepts both configurations; probe
    // tools/alc_probe/cases/b7b-2/prefixes/empty-else-prefix.al): an empty arm
    // contributes nothing. SOME arm holds a member, so a group with no member at
    // all is never a prefix. Only the `#if` arm may be empty before the first
    // non-empty arm (the next `#elif` arm, or a closing `#else`): two or more
    // leading empty arms (`#if X #elif Y #else a + #endif`) still ERROR.
    // Measured: allowing them (`_tail_group`'s form, right-recursive here) is
    // +49 states and needs six conflicts, and it reorders the GLR versions of
    // an all-empty group of three or more arms before a case branch, so
    // `case I of #if X #elif Y #else #endif 1: ...` flips from
    // preproc_split_case_branch to an empty preproc_conditional_case: a valid
    // tree changes. Not taken (docs/deferred-work.md item 66).
    preproc_operand_prefix: $ => seq(
      $.preproc_if,
      choice(
        seq(
          optional($.preproc_elif),
          $._prefix_arm,
          repeat(seq($.preproc_elif, optional($._prefix_arm))),
          optional(seq($.preproc_else, optional($._prefix_arm))),
        ),
        seq($.preproc_else, $._prefix_arm),
      ),
      $.preproc_endif,
    ),

    // An arm may also be a unary operator alone, applied to the operand after
    // #endif (deferred-work item 61: `I := #if X - #endif 1;`, `B := Ok and #if
    // X not #endif Ok;`; alc accepts every configuration, probe
    // tools/alc_probe/cases/b7b-2/prefixes/unary-operator-only.al). Spliced and
    // regrouped by the ladder (docs/expression-regions.md) it is a unary over
    // that operand, since no operand precedes it in the arm.
    _prefix_arm: $ => choice(
      $._dangling_operand,
      field('operator', choice('+', '-', alias($._not_token, 'not'))),
    ),

    // B7b-2 (spec 5.1 fragment site): the arm's operand may carry tail items,
    // `a + #if X b #if Y + c #endif + #endif d`; they belong to the enclosing
    // region (3.1). `_continuation_operand`, not `_expression` (amendment item
    // 5): the `_expression -> _continuation_operand` reduction had to precede
    // the operator and lost statically to the binary shift.
    //
    // B7b-2 Phase C (spec 6.3): an arm may start with prefixes of its own
    // (`1 + #if T #if X 3 + #endif 2 + #endif 2`).
    //
    // The arm's tail items are `_dangling_tail_item`s (B7b-2 Phase C, the
    // chain and op-only witnesses): an item whose operand ends the arm is
    // followed by the arm's DANGLING operator, `1 + #if T 3 #if X + #endif 2 +
    // #endif 2`. With `_tail_item` the shift of that operator into a binary
    // (`2 + ...`, prec 6-7) beat the item's reduction (0) statically, and the
    // arm ERRORed at `#endif`. These items' operands are prec(10): an item
    // reduces before any binary operator, so the operator after it is the next
    // item's or the dangling one (both shifts, one state). Transparent (spec
    // 3.2): `* 4` after a group is an item of its own instead of extending the
    // item before it.
    _dangling_operand: $ => seq(
      repeat($.preproc_operand_prefix),
      field('operand', $._continuation_operand),
      repeat($._dangling_tail_item),
      // `in` may be the dangling operator (deferred-work item 51 shape 2,
      // `Ok and #if X I in #else J in #endif [1]`): the list after #endif is a
      // `_continuation_operand` like any right.
      field('operator', choice($._continuation_operator, $.in_keyword))
    ),

    _dangling_tail_item: $ => choice(
      seq(
        field('operator', $._continuation_operator),
        repeat($.preproc_operand_prefix),
        field('operand', prec(10, $._continuation_operand)),
      ),
      seq(field('operator', $.in_keyword), field('operand', $.list_literal)),
      seq(field('operator', choice($.is_keyword, $.as_keyword)), field('operand', $._type_right)),
      alias($._nested_tail, $.preproc_conditional_expression_tail),
      alias($._dangling_b3_tail, $.preproc_conditional_expression_tail),
    ),

    // The B3 form with an item-like operand (wins statically over _nested_tail's
    // B3 form, whose reduction is at 0, wherever both apply).
    _dangling_b3_tail: $ => prec.dynamic(1, seq(
      $._preproc_operator_arms,
      field('operand', prec(10, $._continuation_operand)),
    )),

    // Every binary operator that can carry an expression across a directive,
    // in either direction — dangling before the `#if` (_dangling_operand) or
    // opening the branch (_expression_continuation).
    _continuation_operator: $ => choice(
      '+', '-', '*', '/',
      alias($._div_token, 'div'),
      alias($._mod_token, 'mod'),
      alias($._and_token, 'and'),
      alias($._or_token, 'or'),
      alias($._xor_token, 'xor'),
      $.comparison_operator
    ),

    // B7b-2 Phase A: left is a `_continuation_operand`, as assignment_statement's
    // (a case-group arm atom before `:=` had two reductions otherwise).
    assignment_expression: $ => prec.dynamic(1, prec.right(seq(
      field('left', $._continuation_operand),
      field('operator', $.assignment_operator),
      field('right', $._expression)
    ))),

    // Named, not hidden. As `_assignment_operator` this was a hidden rule over a
    // single token, so `field('operator', …)` on assignment_statement and
    // assignment_expression had nothing visible to attach to and the field was
    // dropped from node-types.json entirely. The bytes belonged to no node, so
    // there was no text fallback either: `i := 1` and `i += 2` produced
    // byte-identical trees, and any consumer doing dataflow read a plain
    // assignment where the source compounds. 22,964 `:=` per 500 files.
    //
    // The token() wrapper is load-bearing and must stay. It keeps this a single
    // atomic token distinct from the literal ':=' in for_statement; dropping it
    // makes the two collide and the grammar no longer generates. It is also why
    // queries/highlights.scm's `":=" @operator` never matched an assignment —
    // that pattern only ever saw for_statement's literal.
    assignment_operator: $ => token(choice(':=', '+=', '-=', '*=', '/=')),

    // --- If/Then/Else ---

    // alc is unambiguous here (verified against 18.0.37.11445):
    //
    //   if C then A else B;      accepted -- else binds to the nearest if
    //   if C then A; else B;     REJECTED, AL0110 "Orphaned ELSE statement"
    //
    // So a ';' TERMINATES the if: an else after one cannot belong to it. That is
    // now enforced by CONSTRUCTION rather than by a guard. The if owns no ';' of
    // its own and no then-branch form reachable here can hold one, so in
    // `if C then A; else B;` the ';' can only be taken by the enclosing
    // statement wrapper — which requires reducing this if_statement first, at
    // which point the else is out of reach. `case 1: if C then A; else B; end;`
    // therefore has only the no-else reading and the else is the CASE's, while
    // `case 1: if C then A else B; else C; end;` has no ';' and the else binds
    // here.
    //
    // ae90aea tried to express the same thing as a guard —
    // `choice(seq(else_keyword, _else_branch), optional(';'))` — which only bars
    // the else while the ';' is still UNCONSUMED at this point. `code_block`,
    // a nested `if_statement` and `empty_statement` all ate it first, so the
    // guard never fired and the else took the case's, at 23 sites with zero
    // ERROR nodes. Externalising the terminator is what makes the test possible
    // at all; a guard here cannot substitute for it.
    //
    // Dangling else. The ONE-seq shape with optional(else) plus prec.right is
    // load-bearing and must not be split into two alternatives: that is what
    // makes the else shift into the INNERMOST unmatched if. Splitting it into
    // `choice(with-else, without-else)` turns the decision into a choice between
    // two productions, which associativity does not govern, and
    // `if A then if B then if C then begin … end else X;` then binds the else to
    // an OUTER if — verified against a real BC file
    // (Assembly/Document/AssemblyAvailabilityMgt.Codeunit.al:144-149).
    //
    // The remaining ambiguity is against case_else_branch, and it is genuine:
    // for `case 1: if C then A else B; else D; end;` BOTH parses complete, so
    // static precedence cannot reach it (prec.right(30) on the else arm had no
    // effect at all). Only dynamic precedence can, and it has to be DIRECTIONAL.
    //
    // prec.dynamic(20) on the whole rule — the ae90aea shape — gives the
    // with-else and without-else productions the SAME score, so the tie fell
    // through to tree-sitter's structural tiebreak in ts_subtree_compare, which
    // ranks by symbol id. That is not a decision about AL; it is an artifact of
    // symbol numbering, and it silently flipped to the wrong parse when this
    // restructure renumbered the symbols. The wrong parse is the defect-1 shape:
    // the if loses its else, case_else_branch swallows it, and the real
    // case-else lexes as a bare `identifier` (`kw()` builds a regex token, so
    // keyword extraction never applies and `else` matches the identifier
    // pattern in statement position).
    //
    // The 30 on the else arm makes the preference explicit: BIND THE ELSE. Two
    // parses that differ only in whether an else attached to an if resolve
    // toward attachment, which is what alc does.
    //
    // This is safe only because the ';' cases no longer depend on precedence at
    // all. `case 1: if C then A; else B; end;` cannot reach the else arm under
    // ANY precedence now — the if owns no ';', so that parse does not exist.
    // Pinned by "A ';' before the else gives it to the CASE" in
    // test/corpus/dangling_else_case_branch_test.txt, which passes with the
    // dynamic precedences removed entirely.
    // Every then-branch statement leaves its ';' to the host route (`_statement`
    // or `case_branch`), a parenless call included since B7b-3, so none of them
    // can carry a ';' to an `else`. One then-branch form is still
    // SELF-TERMINATING and gets a separate arm with no `else` after it:
    //
    //   * `empty_statement` IS a ';' (`if C then ; else …`). Real site, and the
    //     last of the 25 census hits: Manufacturing/Document/
    //     CopyProductionOrderDocument.Report.al:79, where four `StatusType::`
    //     case branches each end `then ;` and the `else` is plainly the case's.
    //
    // That exclusion holds only because `_statement_inner` no longer contains
    // `empty_statement` — it is otherwise trivially routed around.
    //
    // The open pair is written out here rather than factored into a hidden
    // rule: a hidden rule carrying `field('then_branch', …)` cannot surface in
    // node-types.json, and the query-coverage harness counts each one
    // (`fields|skipped|hidden-rule`). Inlining keeps the fields attributable to
    // if_statement and the harness green.
    //
    // Splitting on the then-branch does NOT disturb the dangling-else
    // associativity the comment above warns about: the shift/reduce on `else`
    // is still one seq with `optional(else)` under prec.right, which is what
    // binds the else to the INNERMOST unmatched if. Pinned by "Nested ifs: the
    // else binds to the NEAREST unmatched if".
    if_statement: $ => prec.right(prec.dynamic(20, seq(
      $.if_keyword,
      // A region root (contSlot) plus a declared conflict, never prec.right.
      // The competing reading here is `preproc_split_if_statement`, which
      // parses `#if` inside an if HEADER.
      $._region_root_condition,
      $.then_keyword,
      choice(
        seq(
          field('then_branch', $._statement_inner),
          // Issue #39: directive-only groups may stand before the `else` (alc
          // accepts every configuration); without them the if ended at the
          // group and `else` parsed as a call, with no ERROR. Only the token
          // after `#endif` says whether such a group is this decoration or a
          // sibling statement, so the SCANNER says it: the decoration's `#if`
          // is _preproc_open_before_else (lookahead past #endif to `else`), and
          // prec.right shifts that token here with no conflict, while a plain
          // #if reduces the if as before. Measured and rejected: a declared
          // conflict needs this rule without prec.right, and then the dangling
          // else is a conflict too (+887 states, and the else went to an outer
          // if in DC's CDCDocument.Table.al, four ifs deep).
          optional(prec.dynamic(30, seq(repeat(stmtElseDecoration($)), $.else_keyword, $._else_branch))),
        ),
        // Deferred item 67: directive-only groups before the then-branch decorate it (as in
        // fieldedStatement); the else part is the same optional, so the dangling else is unchanged.
        // 21, not 1: a production takes its largest nested prec.dynamic, so 1 inside this
        // rule's 20 gained nothing and the tie with the reading "the group is the then-branch,
        // the statement a sibling" (20) went to that reading when the if ended its block
        // (`if C then #if D #endif Bar()` before `end`), clean and wrong.
        prec.dynamic(21, seq(
          repeat1(stmtEmptyGroup($)),
          field('then_branch', $._statement_inner),
          optional(prec.dynamic(30, seq(repeat(stmtElseDecoration($)), $.else_keyword, $._else_branch))),
        )),
        field('then_branch', $.empty_statement),
      ),
    ))),

    // If statement without else clause — used as case branch body so that
    // `case 1: if C then A; else B; end;` can give the else to the CASE.
    // From 0f1871e (March); prec.dynamic(10) is that commit's value and is
    // deliberately unchanged — verified that all six dangling-else shapes still
    // resolve correctly with it, so there was no reason to touch it.
    //
    // It was NOT the cause of the dangling-else defect, though the obvious
    // reading says it was. Deleting this rule entirely leaves
    // `case 1: if C then A else B; else C; end;` misparsing exactly as before:
    // both readings are complete parses and GLR was picking between them on
    // DYNAMIC precedence, which this rule does not participate in — the losing
    // reading uses plain `if_statement` without its else arm, not this variant.
    // The fix is in if_statement: the ';' now decides structurally, and the
    // else arm carries prec.dynamic(20) to win the tie that remains.
    _if_statement_no_else: $ => prec.dynamic(10, seq(
      $.if_keyword,
      // The same region root as if_statement's: with a plain field here, every
      // `if C • then` in a case branch was a declared reduce/reduce fork
      // between the two if rules (B7b-2 Task 7).
      $._region_root_condition,
      $.then_keyword,
      $._then_branch,
    )),

    // Shared then-branch body: a complete code_block or single statement.
    // Each of these carries its own field() internally rather than being
    // fielded at the call site, so the ';' that `_statement` owns stays out of
    // the field. See fieldedStatement().
    //
    // There used to be a second, near-identical `_then_branch_no_semi` for
    // if_statement's use, with a declared conflict between the pair. The
    // terminator restructure made them the same rule: no then-branch form
    // carries a ';' any more, so there is nothing left for the two variants to
    // differ on.
    _then_branch: $ => fieldedStatement($, 'then_branch'),

    // Shared else-branch body: code_block, nested if (else-if chain), or single statement
    _else_branch: $ => choice(
      prec(1, field('else_branch', $.if_statement)),
      fieldedStatement($, 'else_branch'),
    ),

    // else-branch without the else-if chain (preproc split if-else shared tail)
    _else_branch_simple: $ => fieldedStatement($, 'else_branch'),

    // Loop / with body: a code_block or a single statement
    _body_branch: $ => fieldedStatement($, 'body'),

    // Case-branch body: also admits a dangling-else-free nested if
    _case_body_branch: $ => choice(
      field('body', alias($._if_statement_no_else, $.if_statement)),
      fieldedStatement($, 'body'),
    ),

    // --- Case ---

    case_statement: $ => prec(2, seq(
      $.case_keyword,
      $._region_root_expression,
      $.of_keyword,
      optional(field('body', $.case_body)),
      $.end_keyword
    )),

    // Deferred item 22 (owner decision 2026-11-09): the case's `else` is the
    // LAST member of case_body, as the docs list it (the default alternative
    // after the value sets) and as a conditional else already was (inside a
    // preproc_conditional_case member). One container for every branch, so a
    // consumer splicing conditional groups sees branches and else alike.
    case_body: $ => choice(
      seq($._case_body_items, optional($.case_else_branch)),
      $.case_else_branch,
    ),

    // The branch run without an else: preproc_split_case_statement_end's body,
    // where a dangling `pattern :` follows and an else cannot precede it.
    _case_body_items: $ => repeat1(choice(
      $.case_branch,
      // Deferred item 47 shapes 1, 2, 4, 5 (owner ruling, option (a)): a `;`
      // directly after a group is a sibling empty_statement. Its owner is the
      // branch the configuration ends with before it, which differs per
      // configuration (`1: Bar #if X ; 2: Baz #endif ;`), so the tree names no
      // owner; the oracle marks it CASE_SEMI (case_terminators.mark_body_semis).
      // A decoration (`1: A #if X #endif ;`) still wins: the sibling group's
      // prec.dynamic(-2). B7b-3 spec 4.2.3 as amended.
      seq($.preproc_conditional_case, optional($.empty_statement)),
      $.preproc_split_case_extended,
      // `else` / `else begin` alternating per branch as the case's else part
      // (MfgCarryOutAction.Codeunit.al, W1, BC 29).
      $.preproc_split_open_statement,
    )),

    // A `case` whose FINAL branch body, the case's own `end;`, and the
    // statements that follow the case all live inside each conditional branch.
    // Real site: Check.Report.al:844.
    //
    // A sibling of case_statement rather than a `choice()` on its trailing
    // end_keyword, and that distinction is the whole point. The three ranges
    // cross:
    //
    //     case ..............................  end
    //     #if .................. #else ................. #endif
    //                        following statements    following statements
    //
    // tree-sitter nodes are contiguous and properly nested, so no tree can show
    // all three. Hanging the construct off case_statement would make the
    // post-case statements DESCENDANTS of a node called case_statement, which
    // is a false claim about the program; naming the node preproc_split_* does
    // not repair the ancestry. Here the statements are instead the explicit
    // `following` field of one conditional branch, which is true in every
    // configuration.
    //
    // Deliberately narrow: the dangling `pattern :` is the discriminator, the
    // branch body and `following` are required, and `#else` is required —
    // without one, some configuration leaves the case unclosed. Widen only
    // against a real site. A zero-`following` variant would additionally have
    // to accept preproc_split_end, since the scanner gives that token first
    // refusal when `end;` is followed directly by a directive.
    preproc_split_case_statement_end: $ => prec(25, seq(
      $.case_keyword,
      $._region_root_expression,
      $.of_keyword,
      optional(field('body', alias($._case_body_items, $.case_body))),
      $._case_pattern,
      ':',
      $.preproc_if,
      $.preproc_split_case_end_branch,
      repeat(seq($.preproc_elif, $.preproc_split_case_end_branch)),
      $.preproc_else,
      $.preproc_split_case_end_branch,
      $.preproc_endif,
    )),

    // One configured completion: the final branch's body, the case's own `end`,
    // and the statements that branch contributes after the case.
    // The `;` after `end` is REQUIRED, not optional. As an optional it was
    // ambiguous with `empty_statement` (which is just `';'`), and GLR resolved
    // it the untidy way: the case's own terminator became the first child of
    // `following`, so every consumer reading that field saw a leading empty
    // statement that is not in the program. A case's `end` always carries its
    // `;` here, so requiring it removes the ambiguity rather than papering over
    // it with a declared conflict.
    preproc_split_case_end_branch: $ => seq(
      $._case_body_branch,
      // B7b-3 Task 6 fix round 1: the fourth decoration host (spec 4.2.2).
      optional(seq(repeat(caseEmptyGroup($)), ';')),
      // Deferred item 50: groups after the final branch, before the case's own
      // `end` (a `;` group, more branches): the case_body slot that the split
      // has torn away, so the same sibling preproc_conditional_case as there.
      repeat($.preproc_conditional_case),
      $.end_keyword,
      ';',
      field('following', $.statement_block),
    ),

    // `{ [declaration_body] }` -- the brace-delimited body shared by 35 object,
    // section and member declarations.
    //
    // EXPERIMENT: measured for state cost. A complete unit with a hard `}`
    // terminator on both ends, which is the shape that has worked here; the
    // `body` field is declared inside the hidden rule so it still surfaces on
    // whichever visible rule encloses it.
    _declaration_body_block: $ => seq(
      '{',
      optional(field('body', $.declaration_body)),
      '}'
    ),

    // Brace-delimited body blocks, factored as complete units with a hard `}`
    // terminator. Same shape as _declaration_body_block above, which measured
    // -397 states on its own with node-types.json byte-identical.
    // `{ [action_body] }` — the brace-delimited body shared by 6 rules.
    _action_body_block: $ => seq(
      '{',
      optional(field('body', $.action_body)),
      '}'
    ),

    // `{ [layout_container_body] }` — the brace-delimited body shared by 5 rules.
    _layout_container_body_block: $ => seq(
      '{',
      optional(field('body', $.layout_container_body)),
      choice('}', $.preproc_split_container_reopen),
    ),

    // A branch that CLOSES the container and opens a sibling one, whose body
    // continues after #endif (BankAccountCard.Page.al:387, FR layer, BC 29;
    // alc accepts both configs):
    //   group(G) { field(A)
    //   #if not CLEAN28
    //   } group(R) { Caption = 'R'; field(B)
    //   #endif
    //   field(C) }
    // The braces cross the #if, so no tree nests both readings. This is the #if
    // reading: the node closes G and holds R's header and both halves of R's
    // body, so field(C) belongs to R. Sibling of preproc_split_brace_close.
    preproc_split_container_reopen: $ => seq(
      $.preproc_if,
      '}',
      choice($.group_keyword, $.repeater_keyword, $.cuegroup_keyword, $.fixed_keyword, $.grid_keyword),
      $._paren_name,
      '{',
      optional(field('body', $.layout_container_body)),
      $.preproc_endif,
      optional(field('body', $.layout_container_body)),
      '}',
    ),



    // `( <name> )` -- the parenthesised single-identifier header repeated
    // across 14 page/report/action/layout declarations. Complete unit ending
    // at a hard `)`.
    _paren_name: $ => seq(
      '(',
      field('name', $._identifier_or_quoted),
      ')'
    ),


    // Preprocessor conditionals inside case statements
    // An arm holds branches, a lone `;` (empty_statement: the `;` of the
    // preceding branch in that configuration, B7b-3 spec 4.1) and nested
    // groups, plus the optional case else.
    //
    // prec.dynamic(-2), deferred item 47 (owner ruling): an empty group directly
    // before patterns (a branch's, a split branch's, a preproc_split_case_extended
    // header's) is a pattern group of those patterns, never a sibling group, in
    // every form (`#elif`, `#else`, either arm). The prec(0) block on
    // preproc_split_case_branch lets GLR keep the readings; where several
    // complete, the dynamic sum decides on purpose instead of ts_subtree_compare's
    // symbol order: a sibling group costs -2, a preproc_conditional_case_patterns
    // -1, the split branch's own group 0. So the first empty group before a branch
    // is the split branch's own group, the rest its pattern groups (as on main),
    // and before an extended header the group is the header's pattern group.
    // Where only the sibling reading completes (shape 6, a group before `end` or
    // `else`) the weights decide nothing.
    preproc_conditional_case: $ => prec.dynamic(-2, seq(
      $.preproc_if,
      repeat($._case_group_item),
      optional($.case_else_branch),
      repeat(seq($.preproc_elif, repeat($._case_group_item), optional($.case_else_branch))),
      optional(seq($.preproc_else, repeat($._case_group_item), optional($.case_else_branch))),
      $.preproc_endif,
    )),

    _case_group_item: $ => choice($.case_branch, $.empty_statement, $.preproc_conditional_case),

    // Decoration (B7b-3 spec 4.2.2): a directive-only group between a branch
    // body and that branch's own `;`. Every occurrence goes through
    // caseEmptyGroup(), so nested groups stay distinct visible nodes.
    _case_empty_group: $ => seq(
      $.preproc_if,
      repeat(caseEmptyGroup($)),
      repeat(seq($.preproc_elif, repeat(caseEmptyGroup($)))),
      optional(seq($.preproc_else, repeat(caseEmptyGroup($)))),
      $.preproc_endif,
    ),

    // A case branch is its own terminator scope: nothing encloses it that would
    // take the ';' (the case's own ';' comes after `end`), so it takes the one
    // that `fieldedStatement`/`code_block` stopped carrying. This is also what
    // hands the else to the case in `case 1: if C then A; else B; end;` — the
    // branch consumes that ';', which is only reachable once the inner
    // if_statement has reduced without its else.
    case_branch: $ => choice(
      seq(
        $._case_pattern,
        ':',
        $._case_body_branch,
        optional(seq(repeat(caseEmptyGroup($)), ';')),
      ),
      // Preprocessor-split case branch: #if wraps extra patterns before the main pattern
      // #if COND  pattern1,  #endif  pattern2: body;
      $.preproc_split_case_branch,
      // Issue #44 (F1): the body's `;` is inside the arms of its last call's closing
      // group (see _semi_statement); the branch has none of its own, and alc rejects
      // a second one (`1: V(1);; 2:`, AL0104).
      seq($._case_pattern, ':', semiBody($, 'body')),
    ),

    // Case branch where some patterns are conditionally included via preprocessor.
    // Deferred item 47 (shapes 3, 6): the prec(0) block takes the boundary after
    // `#endif` out of the rule's prec(25) (a step's precedence is the one in force
    // AFTER it, and the last step of a block gets the outer one back, so
    // `_case_pattern` keeps 25 before the `:`). With a flat prec(25),
    // `#if … #endif • <pattern or #if>` was a static shift into this rule, so an
    // empty group there was always this rule's pattern group, and
    // `1: A #if X #endif #if Y ; #endif 2: B;` or an empty group before a
    // preproc_split_case_extended header ERRORed. GLR now keeps the sibling group
    // / header pattern group alive and the token after the pattern (`:` + body
    // vs `#else`, `;`) decides; where more than one reading completes, the
    // dynamic weights on preproc_conditional_case / _patterns decide (item 47
    // fix round). A prec.dynamic on THIS rule instead (25 or 1, with or without
    // the block) changed B7b-2 operand-group trees or the `;` of
    // `#if X 1: A; #if Y #endif 2: B; #endif` (the branch's `;` became an arm
    // empty_statement); measured, not used. The block moved the members after it
    // (key-aliases.tsv).
    preproc_split_case_branch: $ => prec(25, seq(
      $.preproc_if,
      optional($._case_pattern_branch),
      repeat(seq($.preproc_elif, optional($._case_pattern_branch))),
      optional(seq($.preproc_else, optional($._case_pattern_branch))),
      // Pattern(s) after the preprocessor block, ending with ':'
      prec(0, seq($.preproc_endif, $._case_pattern)),
      ':',
      $._case_body_branch,
      optional(seq(repeat(caseEmptyGroup($)), ';')),
    )),

    // Extended case split: #if adds complete branches + provides header for next shared branch
    // Example: #if DOSMTP  1: begin DoSMTP(); end;  2:  #else  2, 1:  #endif  begin DoEmail(); end;
    // B7b-3 Task 6: the arms take preproc_conditional_case's arm items, so a `;` group or a
    // nested group may stand among the extra branches (spec 4.3), and the two rules share one
    // repeat after `#if` instead of needing a declared conflict between them.
    preproc_split_case_extended: $ => prec(25, seq(
      $.preproc_if,
      repeat($._case_group_item),  // complete extra branches, `;` items, nested groups (B7b-3 spec 4.3)
      $._case_pattern,        // header-only for the next branch
      ':',
      repeat(seq(
        $.preproc_elif,
        repeat($._case_group_item),
        $._case_pattern,
        ':',
      )),
      optional(seq(
        $.preproc_else,
        repeat($._case_group_item),
        $._case_pattern,
        ':',
      )),
      $.preproc_endif,
      // Shared body for the split branch
      $._case_body_branch,
      optional(seq(repeat(caseEmptyGroup($)), ';')),
    )),

    // Case pattern list: supports preprocessor conditionals interleaved with
    // patterns. See the separator rule on `where_conditions`.
    //
    // This is the site where the missing separator was proven to produce a
    // silent WRONG TREE rather than merely an over-acceptance: see the note on
    // `range_expression` below. At `0D .. NextCountingStartDate - 1` the parser
    // reduced the range early, and because the comma here was optional the
    // leftover `- 1` was accepted as a SECOND case pattern, with no ERROR node.
    // alc rejects `case i of 1 2:` with AL0104 ("':' expected").
    //
    // The `pattern` field lives on the value node — never on the `,`/`:`
    // separators. An earlier shape wrapped the whole inlined list in
    // `field('pattern', …)`, which distributed the field over the comma tokens
    // too, so `children_by_field('pattern')` returned anonymous `,` nodes (the
    // owned-IR lowerer panicked on `case 1, 2:`).
    _case_pattern: $ => prec.right(choice(
      $._case_pattern_run,
      seq(
        optional($._case_pattern_run),
        repeat1(seq($.preproc_conditional_case_patterns, optional($._case_pattern_run))),
      ),
    )),

    _case_pattern_branch: $ => choice(
      seq(',', optional($._case_pattern)),
      $._case_pattern,
    ),

    // B7b-2 Phase C (execution amendments, Task 3 item 4): prec.right on the
    // repeat only. On the whole rule, once an operand group may start a
    // pattern, `p , • #if` was a static shift into it and `DATABASE::"A", #if
    // ... DATABASE::"B", #endif` ERRORed. Declared: [_case_pattern_run].
    //
    // A pattern may open with operand prefixes (spec 6.3 `first`, spec 6.5: the
    // shared rules reach the case hosts), `case Ok of #if X Ok and #endif true
    // and Ok: ...`; unfielded children of the host, as at a region root. After
    // a prefix the pattern is a `_prefixed_pattern`, `_single_pattern` without
    // the range: a range's ends are their own roots, so a prefix before a
    // range's left end belongs to `_region_root_left`'s leading arm (one
    // derivation, not two).
    _case_pattern_run: $ => seq(
      $._case_pattern_item,
      prec.right(repeat(seq(',', $._case_pattern_item))),
      optional(','),
    ),

    _case_pattern_item: $ => choice(
      field('pattern', $._single_pattern),
      seq(repeat1($.preproc_operand_prefix), field('pattern', $._prefixed_pattern)),
    ),

    _prefixed_pattern: $ => choice(
      $._literal_value,
      $.qualified_enum_value,
      $.database_reference,
      $.call_expression,
      $.identifier,
      alias($._value_start_keyword_name, $.identifier),
      $.quoted_identifier,
      $.member_expression,
      $.unary_expression,
      $.parenthesized_expression,
      $.keyword_identifier,
      $.comparison_expression,
      $.logical_expression,
      $.additive_expression,
      $.multiplicative_expression,
      $.subscript_expression,
      $.in_expression,
    ),

    // Preprocessor conditional wrapping case pattern entries mid-list.
    // prec.dynamic(-1): deferred item 47's weights, see preproc_conditional_case
    // (a pattern group beats a sibling group, -2, and loses to a split branch's
    // own group, 0).
    preproc_conditional_case_patterns: $ => prec.dynamic(-1, seq(
      $.preproc_if,
      optional($._case_pattern_branch),
      repeat(seq($.preproc_elif, optional($._case_pattern_branch))),
      optional(seq($.preproc_else, optional($._case_pattern_branch))),
      $.preproc_endif,
    )),

    _single_pattern: $ => choice(
      $._literal_value,
      $.qualified_enum_value,
      $.database_reference,
      $.range_expression,
      $.call_expression,
      $.identifier,
      alias($._value_start_keyword_name, $.identifier),  // see _value_start_keyword_name
      $.quoted_identifier,
      $.member_expression,
      $.unary_expression,
      $.parenthesized_expression,
      $.keyword_identifier,
      // Expressions as case patterns (case true of: X > 0: ...)
      $.comparison_expression,
      $.logical_expression,
      $.additive_expression,
      $.multiplicative_expression,
      $.subscript_expression,
      // In expression as case pattern (case true of: X in [...]: ...). The NAMED
      // `in_expression` (not an inline seq) keeps the `pattern` field a single value
      // instead of spreading it over left/operator/right.
      $.in_expression,
    ),

    case_else_branch: $ => prec.left(seq(
      $.else_keyword,
      // body is ONE node, never a raw repeat — a fielded repeat($._statement)
      // makes body multiple:true and drags the anonymous ';' into the field,
      // breaking the single-node body invariant the textobject queries rely on
      // (issue #19). repeat_statement already uses statement_block this way.
      // optional() preserves `else` with zero statements before `end` (see
      // "Empty case else branch" in test/corpus/case_statement.txt) — neither
      // code_block nor statement_block (repeat1) can match an empty body.
      // The two arms are separate because only the code_block one needs a
      // terminator of its own: `code_block` stopped owning the ';' after its
      // `end` (see the note there), while `statement_block` is a run of
      // `_statement`, each of which already takes its own. Folding them back
      // into one `choice` under a shared trailing `optional(';')` would make
      // `else A;` ambiguous between the two owners of that ';'.
      optional(field('body', $.statement_block))
    )),

    // --- For loop ---

    for_statement: $ => forStatement($, $._body_branch),

    // --- Foreach ---

    foreach_statement: $ => foreachStatement($, $._body_branch),

    // --- While ---

    while_statement: $ => whileStatement($, $._body_branch),

    // --- Repeat/Until ---

    repeat_statement: $ => seq(
      $.repeat_keyword,
      optional(field('body', $.statement_block)),
      $.until_keyword,
      $._region_root_condition,
    ),

    // --- With ---

    with_statement: $ => withStatement($, $._body_branch),

    // Issue #44 (F1): the same statements whose body (an if: whose then-branch with
    // no else, or else-branch) ends in a call closed inside every arm of a group with
    // the statement's `;` in each arm (`while C do V(1, #if A 1); #else 2); #endif`).
    // That `;` ends the whole statement in every configuration, so these are reached
    // through `_statement`'s semicolon-free route like the call itself, and a `;`
    // after `#endif` is an empty_statement, never this statement's terminator. Aliased
    // to the plain node names.
    _semi_for_statement: $ => forStatement($, semiBody($, 'body')),
    _semi_foreach_statement: $ => foreachStatement($, semiBody($, 'body')),
    _semi_while_statement: $ => whileStatement($, semiBody($, 'body')),
    _semi_with_statement: $ => withStatement($, semiBody($, 'body')),
    // alc rejects a `;` before `else` (AL0110), so a then-branch that carries the `;`
    // takes no else: `if C then V(#if A 1); #else 2); #endif else ...` ERRORs.
    _semi_if_statement: $ => {
      const semiElse = prec.dynamic(30, seq(
        repeat(stmtElseDecoration($)), $.else_keyword, semiBody($, 'else_branch', 31)));
      return prec.right(prec.dynamic(20, seq(
        $.if_keyword,
        $._region_root_condition,
        $.then_keyword,
        choice(
          seq(field('then_branch', $._statement_inner), semiElse),
          prec.dynamic(1, seq(repeat1(stmtEmptyGroup($)), field('then_branch', $._statement_inner), semiElse)),
          semiBody($, 'then_branch', 21),
        ),
      )));
    },

    // --- Exit ---

    // The '(' is a PLAIN literal, never token.immediate — alc accepts
    // `exit (42);` and with token.immediate the spaced form parsed SILENTLY as
    // a bare exit_statement plus a detached sibling parenthesized_expression,
    // dropping the return value with no ERROR node.
    //
    // The two forms are separate choice alternatives with DIFFERENT precedences
    // rather than one seq with an optional group. `exit` followed by `(` is
    // genuinely ambiguous (continue the exit vs. reduce and start a
    // parenthesized-expression statement) and the parenthesised alternative
    // must win. The precedence has to sit ON the alternative: prec() nested
    // inside optional() does not reach the conflicting item, so the single-seq
    // shape leaves the conflict unresolved. Other resolutions (e.g. a declared
    // `conflicts` entry) may also work — this is the one that does, not the
    // only one that could. Both alternatives are pinned by
    // test/corpus/exit_statement_spacing_test.txt; the prec(14) arm is the one
    // that can silently start swallowing a following parenthesized-expression
    // statement, so keep that fixture green.
    exit_statement: $ => choice(
      prec(14, seq(
        $.exit_keyword,
        '(',
        // The field goes on the expression ONLY. Wrapping the hidden
        // `_expression_or_split` in the field gives BOTH its children the
        // name, so `return_value` appeared twice on one node -- a field
        // declared multiple:false with two children.
        optional($._region_root_return_value),
        ')'
      )),
      prec(13, $.exit_keyword)
    ),

    // --- Continue / Break ---

    continue_statement: $ => prec(13, $.continue_keyword),
    break_statement: $ => prec(13, $.break_keyword),

    // --- Asserterror ---

    // The body is a STATEMENT (alc's AssertErrorStatementSyntax holds one), so
    // `asserterror X := 1;` gives the same assignment_statement as `X := 1;`,
    // and `asserterror if …` / `exit` / `case` attach instead of floating off
    // as siblings (issue #28).
    //
    // `_statement_inner`, not fieldedStatement(): empty_statement IS a ';', and
    // an asserterror in a then-branch reaches if_statement through
    // `_statement_inner`, the arm that allows an else. A self-terminating body
    // would let `if C then asserterror ; else` bind the else, which alc rejects
    // (AL0110). So `asserterror Foo;` has a call_statement body and
    // `asserterror;` has no body, the ';' staying with the enclosing statement
    // as it does everywhere else.
    //
    // Item 67's directive-only decoration before the body, as in fieldedStatement
    // (without it `asserterror #if D #endif Foo;` read the empty group as the body).
    asserterror_statement: $ => prec.right(14, seq(
      $.asserterror_keyword,
      optional(choice(
        field('body', $._statement_inner),
        prec.dynamic(1, seq(repeat1(stmtEmptyGroup($)), field('body', $._statement_inner))),
      )),
    )),

    // Issue #44 (F1): asserterror over a _semi_statement (see _semi_while_statement).
    // Without it `asserterror while C do #if D #endif V(..);..` read the empty group as
    // the loop body and the call as a sibling, clean and wrong.
    _semi_asserterror_statement: $ => prec.right(14, seq($.asserterror_keyword, semiBody($, 'body'))),

    // =====================================================================
    // Expressions
    // =====================================================================

    // In / Is / As expressions — NAMED so their left/operator/right fields stay
    // contained on these nodes instead of bleeding onto every node that holds an
    // _expression (owned-IR consumer request).
    //
    // B7b-2 (spec 5.3, 6.2 typed rights): an operand prefix may stand between
    // the keyword and the typed right, `Ok in #if X [true] in #endif [false]`,
    // `F as #if X IBar as #endif IFoo` (alc accepts every configuration:
    // tools/alc_probe/cases/b7b-2/keyword_ops/{in,is,as}-prefix.al). Its arms
    // hold the right's own kind and a keyword operator, so it is a typed
    // variant of preproc_operand_prefix (same visible type and fields).
    //
    // B7b-2 Phase C (spec 6.2): the typed right may be an operand group,
    // `B := I in #if X [1, 2] #else [3] #endif;`, `V := F as #if X IFoo #else
    // IBar #endif;` (alc accepts every configuration:
    // tools/alc_probe/cases/b7b-2/typed_rights/). For is/as it is a typed
    // variant (`_type_right`: arms `(type_specification ...)`, aliased to
    // preproc_conditional_operand, field `operand`), shared with the typed
    // continuation arms and the typed B3 form; the group stays one atom (spec
    // 3.1). For `in` it is the general preproc_conditional_operand, whose arms
    // are list literals for every valid input: an aliased list-literal group
    // costs +275 states more and passes the state limit (execution amendments
    // Task 10, user decision).
    in_expression: $ => prec.left(5, seq(
      field('left', $._continuation_operand),
      field('operator', $.in_keyword),
      optional(alias($._in_operand_prefix, $.preproc_operand_prefix)),
      field('right', choice($.list_literal, $.preproc_conditional_operand))
    )),
    is_expression: $ => prec.left(5, seq(
      field('left', $._continuation_operand),
      field('operator', $.is_keyword),
      optional(alias($._type_operand_prefix, $.preproc_operand_prefix)),
      field('right', $._type_right)
    )),
    as_expression: $ => prec.left(5, seq(
      field('left', $._continuation_operand),
      field('operator', $.as_keyword),
      optional(alias($._type_operand_prefix, $.preproc_operand_prefix)),
      field('right', $._type_right)
    )),

    // A type, or an operand group of types (spec 6.2). The arm type is
    // `_dangling_type`, as in the typed prefix (see there).
    // State review 2026-11 (C2): the plain right is `_dangling_type` too (no option,
    // array, List or Dictionary type). alc 18.0.41 reads a NAME after is/as: `is array[2]
    // of Integer`, `is Option A,B`, `is List of [Integer]`, `is Dictionary of [..]` are
    // AL0104 (tools/alc_probe/cases/is-as-type/). With the full type_specification every
    // expression context carried the whole type grammar (-1,844 states, STATE 31,618 ->
    // 29,774). `is Record P` etc. stay over-accepted (AL0111, deferred-work item 101).
    // A correction that also widens: with the type keywords gone, `I is List`, `is Dictionary`,
    // `is Array`, `is Option` name an interface declared `interface "List"` etc. (alc accepts);
    // 5.1.0 ERRORed on the first three and read `is Option` as an option type, so `F(1, I is
    // Option, 2)` lost two arguments (test/corpus/is_as_type_right_name_test.txt).
    _type_right: $ => choice(
      alias($._dangling_type, $.type_specification),
      alias($._type_operand_group, $.preproc_conditional_operand),
    ),

    _type_operand_group: $ => seq(
      $.preproc_if,
      field('operand', alias($._dangling_type, $.type_specification)),
      repeat(seq($.preproc_elif, field('operand', alias($._dangling_type, $.type_specification)))),
      optional(seq($.preproc_else, field('operand', alias($._dangling_type, $.type_specification)))),
      $.preproc_endif,
    ),

    _in_operand_prefix: $ => seq(
      $.preproc_if,
      $._in_dangling_operand,
      repeat(seq($.preproc_elif, $._in_dangling_operand)),
      optional(seq($.preproc_else, $._in_dangling_operand)),
      $.preproc_endif
    ),

    // The list may carry continuations before the dangling `in` (deferred-work
    // item 51 shape 3, `Ok in #if X [true] and Ok in #endif [false]`; alc
    // accepts every configuration, probe
    // tools/alc_probe/cases/b7b-2/keyword_ops/in-prefix-with-continuation.al).
    // `_dangling_tail_item`s, as in `_dangling_operand`: their operands are
    // prec(10), so `and Ok` reduces before the `in` shift and the `in` is the
    // arm's dangling operator, not an in_expression over `Ok`.
    _in_dangling_operand: $ => seq(
      field('operand', $.list_literal),
      repeat($._dangling_tail_item),
      field('operator', $.in_keyword)
    ),

    _type_operand_prefix: $ => seq(
      $.preproc_if,
      $._type_dangling_operand,
      repeat(seq($.preproc_elif, $._type_dangling_operand)),
      optional(seq($.preproc_else, $._type_dangling_operand)),
      $.preproc_endif
    ),

    // The arm's type is a type_specification that cannot reach option_type
    // (no option, array, List or Dictionary type): an option list may end at
    // a comma, so with it the dangling `is`/`as` became valid after every
    // option-list comma, and `Option ...,"IN",IS,IT` (BCApps
    // GetCoverage.Page.al) lexed `IS` as the keyword and ERRORed. An `is`/`as`
    // target is an interface or object type; none of the excluded ones is.
    //
    // Continuations may stand before the dangling keyword, as in
    // `_in_dangling_operand` (item 51 shape 3, `F is #if X IBar and G is
    // #endif IFoo`; probe keyword_ops/is-prefix-with-continuation.al).
    _type_dangling_operand: $ => seq(
      field('operand', alias($._dangling_type, $.type_specification)),
      repeat($._dangling_tail_item),
      field('operator', choice($.is_keyword, $.as_keyword))
    ),

    _dangling_type: $ => choice(
      prec(1, $.text_type),
      prec(1, $.code_type),
      $.record_type,
      $.dotnet_type,
      $.object_reference_type,
      $.basic_type,
      $.identifier,
      $.quoted_identifier,
    ),

    // B7b-2 (spec 5.2, 3.4): an `_expression` that is not a ternary or an
    // assignment expression. Every operator-adjacent operand takes it (binary
    // left/right, in/is/as left, unary operand, tail items, prefix arms), so a
    // ternary can never stand inside a continuation (3.4 ternary crossing) and
    // the trailing items of a tail cannot reach past a `?`.
    _expression: $ => reserved('code_names', choice(
      $._continuation_operand,
      // Ternary expression: condition ? then_value : else_value
      $.ternary_expression,
      // Assignment as expression (for asserterror and other contexts)
      prec.left(1, $.assignment_expression),
    )),

    _continuation_operand: $ => reserved('code_names', choice(
      // Binary operators
      $.multiplicative_expression,
      $.additive_expression,
      $.comparison_expression,
      $.logical_expression,
      $.in_expression,
      $.is_expression,
      $.as_expression,
      // Other expression forms
      $.qualified_enum_value,
      $.database_reference,
      $.call_expression,
      $.member_expression,
      $.subscript_expression,
      $.identifier,
      $.quoted_identifier,
      $._literal_value,
      $.parenthesized_expression,
      $.unary_expression,
      $.list_literal,
      // Keywords that can be used as identifiers in expressions
      $.keyword_identifier,
      alias($._value_start_keyword_name, $.identifier),
      // `continue` as a name: the scanner emits this when the word is followed
      // by := ( . [ :: += -= *= /= -- anything a continue STATEMENT cannot be
      // followed by. `Continue(X);` used to parse as continue_statement plus a
      // stranded parenthesized_expression with no ERROR (issue #22), and
      // `Continue.Field := 1;` was an ERROR outright.
      alias($.continue_as_identifier, $.identifier),
      // B7b-2 Phase C (spec 6.1, placement A): an operand group.
      $.preproc_conditional_operand,
    )),

    // Keywords that can appear as identifiers in expressions (e.g., Codeunit.Run())
    //
    // All thirteen alternatives are named keyword rules, so `keyword_identifier`
    // has ONE shape: exactly one named `*_keyword` child.
    //
    // Seven of them used to be bare `kw()`. A bare kw() is a token(PATTERN),
    // which tree-sitter renders as a HIDDEN symbol, so `keyword_identifier` came
    // out two different ways depending only on which word the source used:
    //
    //   Codeunit.Run()  ->  (keyword_identifier (codeunit_keyword))
    //   Record.Get()    ->  (keyword_identifier)          <- childless leaf
    //
    // Not a byte gap — `keyword_identifier` itself covers the bytes either way,
    // which is why the query-coverage harness reported nothing and this outlived
    // the losslessness work. It was a SHAPE inconsistency: a consumer asking
    // "which keyword is this?" by descending into the child got an answer for six
    // spellings and nothing for the other seven.
    //
    // Aliasing does NOT change what the token matches. kw(w) is
    // token(RustRegex('(?i)w')) and alias() wraps that same token, so these seven
    // stayed exactly as case-insensitive as they already were and no spelling
    // moved between `identifier` and `keyword_identifier`. That is the reason the
    // kwCases() whitelist argument does not apply here: kwCases() exists to stop
    // kw() from WIDENING a compound keyword over spellings AL uses as
    // identifiers, and nothing here widens anything.
    keyword_identifier: $ => prec(-5, choice(
      $.codeunit_keyword,
      $.page_keyword,
      $.report_keyword,
      $.query_keyword,
      $.xmlport_keyword,
      $.record_keyword,
      $.enum_keyword,
      $.system_keyword,
      $.session_keyword,
      $.dialog_keyword,
      $.database_keyword,
      $.file_keyword,
      $.action_keyword,
    )),

    // --- Range ---
    //
    // `..` is NOT an expression operator in AL, and this rule is deliberately
    // absent from `_expression`. Compiler-measured: a parenthesised range as an
    // operand of `+` is `AL0104: Syntax error, ')' expected` — a SYNTAX error,
    // not a type error, so `1 + (1 .. 4)` has no reading at all. Ranges occur
    // only as a whole list-literal element (`x in [1 .. 5]`) or a whole case
    // pattern (`1 .. 5:`), which is exactly what the corpus shows: of the 141
    // `range_expression` nodes in BC.History, 103 sit under `list_literal` and
    // 34 under `case_branch`.
    //
    // It USED to be `prec.left(8)` inside `_expression`, i.e. binding tighter
    // than both `multiplicative_expression` (7) and `additive_expression` (6),
    // which is the exact inverse of the compiler. That produced four
    // meaning-changing misparses in BC.History, all silent — every byte covered,
    // no ERROR node, no node type changed:
    //
    //   0D .. NextCountingStartDate - 1   parsed as (0D .. NextCountingStartDate) - 1
    //   Round(Qty / 2, 1) + 1 .. Qty      parsed as Round(...) + (1 .. Qty)
    //   [-MaximumSetLength .. 0]          parsed as -(MaximumSetLength .. 0)   (x2)
    //
    // Keeping it out of `_expression` rather than lowering its precedence number
    // makes those trees UNREPRESENTABLE instead of merely disfavoured: with no
    // range in `_expression`, a `unary_expression` operand cannot be a range at
    // all, so the last two have only one derivation. A precedence number would
    // leave both trees reachable and rely on the number staying correct.
    //
    // The precedence still matters, for a DIFFERENT decision than the one it
    // used to make. Removing the rule from `_expression` fixes the `left`
    // operand and the unary case, but not the `right` one: at `0D ..
    // NextCountingStartDate - 1` the parser reaches `-` holding a complete
    // `right`, and must choose between reducing `range_expression` and shifting
    // into `additive_expression`. At 8 the reduce won, and because
    // `_case_pattern_item`'s comma is optional the leftover `- 1` was silently
    // accepted as a SECOND case pattern — a different wrong tree, still with no
    // ERROR node. It must be BELOW every operator that can appear inside an
    // operand (additive 6, comparison 4, logical 2/3), so 0: a range's operands
    // extend as far as they can, which is what makes `..` outermost.
    range_expression: $ => prec.left(0, seq(
      $._region_root_left,
      '..',
      $._range_right,
    )),

    // B7b-2 (spec 5.2, taken into Phase A like _ternary_else): the range's
    // right end is a region root outside prec.left(0); the plain arm keeps
    // the range's own reduce.
    _range_right: $ => choice(
      prec.left(0, field('right', $._expression)),
      prec.dynamic(1, seq(field('right', $._continuation_operand), $.preproc_conditional_expression_tail)),
      leadingPrefixed($, r => field('right', r)),
    ),

    // --- Binary expressions ---

    // B7b-2 (spec 5.2, execution amendments "_continuation_operand mechanism"):
    // every binary, unary and in/is/as operand is a `_continuation_operand`, an
    // `_expression` without the ternary and assignment expressions. A ternary
    // there was statically dead (every operator level outranks the ternary's
    // 1), so this removes dead derivations only, and keeps a ternary out of
    // every tail-item state.
    multiplicative_expression: $ => prec.left(7, seq(
      field('left', $._continuation_operand),
      // alias() pins the anonymous node name so queries keep matching "div"
      // and "mod" whatever the source casing. Without it a bare kw() token is
      // auto-named multiplicative_expression_token1.
      field('operator', choice('*', '/', alias($._div_token, 'div'), alias($._mod_token, 'mod'))),
      repeat($.preproc_operand_prefix),
      field('right', $._continuation_operand)
    )),

    // B7b-2 Phase C (spec 3.2 ladder): an operand group is a plain
    // `_continuation_operand`, so the binaries' STATIC precedence groups it like
    // any operand, in every position (test/corpus/b7b2_ladder_matrix_test.txt).
    // The comma-less list readings of spec 5.4 rows 6a, 7, 7' (`Foo(#if X 1
    // #else 2 #endif + 3)` as a group followed by a signed `+3`) are beaten by
    // `unary_expression`'s prec.dynamic(-2), not by a bonus on the group: a
    // positional bonus is summed over the tree and inverted the ladder (Task 10
    // review I1, fix rounds 1 and 2).
    additive_expression: $ => prec.left(6, seq(
      field('left', $._continuation_operand),
      field('operator', choice('+', '-')),
      repeat($.preproc_operand_prefix),
      field('right', $._continuation_operand)
    )),

    // FIXED: an expression continued across a #if boundary. The rule is
    // `preproc_conditional_expression_tail`, beside `assignment_statement`;
    // the shape is pinned by
    // test/corpus/preproc_expression_continuation_test.txt.
    //
    // It used to tear apart. `r := 1 #if X + 2 #endif + 3;` produced
    // `assignment_statement` with `right: (integer)` -- just the 1 -- and left
    // `+ 2` and `+ 3` as floating UNFIELDED siblings in the statement run. alc
    // compiles the file; the tree was neither reading of it. Zero ERROR nodes,
    // every byte covered, every node type ordinary: what moved was the PARENT,
    // which is the one thing no byte-coverage or node-count check can see.
    //
    // 0 occurrences in BC.History's 15,358 files and in DC, so no corpus gate
    // could have found it either. It was found by an adversarial review of
    // tools/validate_al_file.py, whose `orphan-operator-expr` check reports the
    // shape if it ever returns.

    // 2, BELOW `and` (4) and `or`/`xor` (3). AL is Pascal-derived and the
    // logical operators bind TIGHTER than the comparisons — the exact inverse
    // of what this rule declared until now, and the reason every BC codebase
    // writes `if (a = b) and (c = d) then` with parentheses that look
    // redundant and are not.
    //
    // Compiler-measured with alc 18.0.37.11445. Accept/reject cannot
    // discriminate `and`/`or`/`xor` grouping — every operand must be Boolean
    // under either reading — so this uses the operand-type message, which
    // names the operator AND the order of the types:
    //
    //   b := 1 = 1 and 2 = 2;   AL0175 Operator 'and' … 'Integer' and 'Integer'
    //   b := 1 < 2 and 3 < 4;   AL0175 Operator 'and' … 'Integer' and 'Integer'
    //   b := 1 < 2 or 3 < 4;    AL0175 Operator 'or'  … 'Integer' and 'Integer'
    //   b := 1 <> 2 xor 3 <> 4; AL0175 Operator 'xor' … 'Integer' and 'Integer'
    //   b := (1 = 1) and (2 = 2);  ACCEPT                              (control)
    //
    // `'Integer' and 'Integer'` is producible only by `1 and 2`, i.e. alc read
    // `1 = (1 and 2) = 2`, and the parenthesised control compiles — so the
    // instrument discriminates. Both directions were probed:
    //
    //   b := 1 = 1 and true;    'and' 'Integer' and 'Boolean' => 1 = (1 and true)
    //   b := true and 1 = 1;    'and' 'Boolean' and 'Integer' => (true and 1) = 1
    //
    // The two groupings are NOT equivalent. With A, B, C all Boolean and all
    // false, `A = B and C` is TRUE under the compiler and was FALSE here.
    //
    // Only 3 BC.History sites write an unparenthesised comparison as an operand
    // of a logical operator, and all three are the `… and X = true` idiom where
    // the two readings happen to agree. That is luck, not safety.
    comparison_expression: $ => prec.left(2, seq(
      field('left', $._continuation_operand),
      field('operator', $.comparison_operator),
      repeat($.preproc_operand_prefix),
      field('right', $._continuation_operand)
    )),

    comparison_operator: $ => choice(
      '>=',
      '<=',
      '>',
      '<',
      '<>',
      '='
    ),

    // Measured ladder: `and` binds tighter than `or`/`xor`, which are one level
    // and left-associative, and all three bind tighter than the comparisons.
    // Only the last part changed here — the relative order of the three was
    // already right, confirmed by six alc probes (`true or 1 and true` reports
    // 'and', `true or 1 xor true` reports 'or', and so on).
    logical_expression: $ => choice(
      // AND (prec 4) — above OR/XOR, below `in`/`is`/`as` (5)
      prec.left(4, seq(
        field('left', $._continuation_operand),
        field('operator', alias($._and_token, 'and')),
        repeat($.preproc_operand_prefix),
        field('right', $._continuation_operand)
      )),
      // OR (prec 3)
      prec.left(3, seq(
        field('left', $._continuation_operand),
        field('operator', alias($._or_token, 'or')),
        repeat($.preproc_operand_prefix),
        field('right', $._continuation_operand)
      )),
      // XOR (prec 3) — same level as OR, so `a or b xor c` is `(a or b) xor c`
      prec.left(3, seq(
        field('left', $._continuation_operand),
        field('operator', alias($._xor_token, 'xor')),
        repeat($.preproc_operand_prefix),
        field('right', $._continuation_operand)
      )),
    ),

    // --- Ternary expression ---
    // condition ? then_value : else_value
    //
    // B7b-2 (spec 5.2; taken into Phase A, execution amendments Task 4): the
    // condition and else parts are region roots through hidden rules, so their
    // tail step is outside prec.right(1) (inside it the tail shift beat every
    // reduce at `e • #if` statically, amendment item 1). The assignment,
    // argument and list roots take `_continuation_operand` in their tail
    // production, so without these roots a tail after a ternary would have no
    // derivation at all.
    ternary_expression: $ => prec.right(1, seq(
      $._ternary_condition,
      '?',
      $._region_root_then_value,
      ':',
      $._ternary_else,
    )),

    _ternary_condition: $ => choice(
      field('condition', $._continuation_operand),
      prec.dynamic(1, seq(field('condition', $._continuation_operand), $.preproc_conditional_expression_tail)),
      leadingPrefixed($, r => field('condition', r)),
    ),

    // The plain arm keeps the ternary's own reduce, prec.right(1); the tail
    // production takes `_continuation_operand`: a nested ternary's own else
    // carries the tail.
    _ternary_else: $ => choice(
      prec.right(1, field('else_value', $._expression)),
      prec.dynamic(1, seq(field('else_value', $._continuation_operand), $.preproc_conditional_expression_tail)),
      leadingPrefixed($, r => field('else_value', r)),
    ),

    // --- Unary expression ---

    // 8, not 7. It was 7 — the SAME level as `multiplicative_expression` — and
    // because this rule is prec.RIGHT while that one is prec.LEFT, the unary won
    // every tie: `-2 * 3` parsed as `-(2 * 3)`, and `-Amount * "Bal. VAT %"` as
    // `-(Amount * "Bal. VAT %")`. 629 sites in 193 BC.History files.
    //
    // Compiler-measured with alc: the operand-type message names which operator
    // received the mismatched pair, which pins the grouping exactly.
    //
    //   i := -b * 2;      AL0173  Operator '-' cannot be applied to an operand
    //                             of type 'Boolean'      => (-b) * 2
    //   i := -b div 2;    AL0173  same                   => (-b) div 2
    //   i := -b mod 2;    AL0173  same                   => (-b) mod 2
    //   i := -(b * 2);    AL0175  Operator '*' ... 'Boolean' and 'Integer'   (control)
    //   i := (-b) * 2;    AL0173  Operator '-' ... 'Boolean'                 (control)
    //
    // The two controls flip, so the instrument discriminates.
    //
    // 8 puts it strictly between `multiplicative_expression` (7) and
    // `subscript_expression` (9), which is the measured AL ladder: postfix
    // (`.` 11, `[]` 9, `()` 12) binds tighter than unary, unary tighter than
    // `* / div mod`. `-x.y`, `-a[1]` and `-f(1)` therefore keep grouping the
    // postfix first, as they already did.
    //
    // No AL value changes: over truncating integer division and decimal
    // arithmetic `-(a op b) == (-a) op b` for `*`, `/`, `div` and `mod` alike.
    // The TREE was wrong, not the arithmetic — which is precisely why nothing
    // caught it. `not X * Y` is never valid AL under either grouping, so only
    // the arithmetic unaries reach real code.
    //
    // B7b-2 Phase C (spec 6.3): operand prefixes may stand between the operator
    // and the operand, `- #if X J + #endif 1` (alc accepts every configuration:
    // tools/alc_probe/cases/b7b-2/prefixes/unary-operand.al), as in the binary
    // rules; unfielded, in the unary node's region.
    //
    // Task 10 fix round 2 (spec 5.4 rows 6a, 6a-minus, 7, 7'): prec.dynamic(-2)
    // makes a unary lose every GLR fork against a reading without it. The only
    // such fork is a comma-less list reading, a group followed by a signed next
    // item (`Foo(#if X 1 #else 2 #endif + 3)`): operand group -1 beats argument
    // group 0 + unary -2. Unforked parses (all production code) ignore dynamic
    // precedence, and two readings with the same unaries tie as before.
    unary_expression: $ => prec.dynamic(-2, prec.right(8, seq(
      field('operator', choice('+', '-', alias($._not_token, 'not'))),
      repeat($.preproc_operand_prefix),
      field('operand', $._continuation_operand)
    ))),

    // --- Postfix expressions ---

    call_expression: $ => prec(12, seq(
      field('function', callFunction($)),
      field('arguments', $.argument_list)
    )),

    argument_list: $ => seq(
      '(',
      choice(
        seq(optional($._argument_expression_list), ')'),
        argumentListClosedInArms($, $._argument_closing_element),
      ),
    ),

    // Issue #44 (F1): a call's closing `)` inside every arm of a group, each arm
    // with its own last arguments (alc accepts every configuration,
    // tools/alc_probe/cases/issue44/f1/):
    //   V(1, #if X F1(1)) #else F2(1)) #endif ;     Foo(1, 2 #if X , true); #else ); #endif
    // The argument-list analogue of preproc_split_brace_close. `#else` is required:
    // without it the configuration that takes no arm has no `)`.
    //
    // Two arm shapes under one node name. At the start of the list or after a
    // `,` an arm starts with an argument; after an argument it starts with `,`.
    // One permissive arm would read `V(1, 2 #if X + 1); #else ); #endif` (a
    // tail, deferred item 57) as a comma-less `+1` argument, silently (+276
    // states, rejected).
    //
    // The statement's `;` in the arms: EVERY arm carries it or NONE does. When
    // every arm does, the call ends its statement in every configuration, so
    // the call is a whole statement (or an assignment's whole right, or the last
    // body of an if / loop / with / case branch that then ends with it) reached
    // through `_statement`'s semicolon-free route (`_semi_statement`), and a `;`
    // after `#endif` is an empty_statement: `Foo(1, #if X 3); #else 4); #endif ;`
    // is `Foo(1, 3);;` in both configurations. Arms that disagree (`3)` in one,
    // `3);` in another) have no tree correct in every configuration (the `;`
    // after `#endif` is the terminator in one and an empty statement in the
    // other) and ERROR, deferred item 110; so does a `;` in the arms of a call
    // that does not end its statement. Not covered either, item 110: two `)` in
    // an arm, more of the statement after the `)`, an operator tail before it.
    _argument_closing_element: $ => choice(
      alias($._paren_close_lead, $.preproc_split_paren_close),
      seq($._argument_expression, alias($._paren_close_cont, $.preproc_split_paren_close)),
    ),
    _paren_close_lead: $ => parenClose($, $._paren_close_lead_arm),
    _paren_close_cont: $ => parenClose($, $._paren_close_cont_arm),
    _paren_close_lead_arm: $ => seq(optional($._argument_branch_run), ')'),
    _paren_close_cont_arm: $ => seq(optional(seq(',', $._argument_branch_run)), ')'),

    // The every-arm-`;` variant, only at the end of a statement (see above).
    // Visible rule names, always aliased (no node type of their own): a hidden
    // rule here would make every separator inside the callee and the list a
    // B7a key at each of the 13 statement hosts instead of at this one.
    semi_call_expression: $ => prec(12, seq(
      field('function', callFunction($, false)),
      field('arguments', alias($.semi_argument_list, $.argument_list)),
    )),
    semi_assignment_statement: $ => prec.dynamic(10, seq(
      field('left', $._assign_target),
      field('operator', $.assignment_operator),
      field('right', alias($.semi_call_expression, $.call_expression)),
    )),
    semi_argument_list: $ => seq('(', argumentListClosedInArms($, $._argument_closing_element_semi)),
    _argument_closing_element_semi: $ => choice(
      alias($._paren_close_lead_semi, $.preproc_split_paren_close),
      seq($._argument_expression, alias($._paren_close_cont_semi, $.preproc_split_paren_close)),
    ),
    _paren_close_lead_semi: $ => parenClose($, $._paren_close_lead_semi_arm),
    _paren_close_cont_semi: $ => parenClose($, $._paren_close_cont_semi_arm),
    _paren_close_lead_semi_arm: $ => seq(optional($._argument_branch_run), ')', ';'),
    _paren_close_cont_semi_arm: $ => seq(optional(seq(',', $._argument_branch_run)), ')', ';'),

    // Arguments get their own list so the #if-continuation applies HERE only:
    // `_expression_list` is shared with `preproc_split_call_statement`, which
    // already reads the same directives.
    //
    // NO prec.right on the optional. prec.right commits to the tail the moment
    // it sees `#if`, but the discriminator -- whether the branch opens with an
    // OPERATOR (a continuation) or an identifier (a whole statement) -- is
    // several tokens further on, past the condition. Committing without
    // backtracking is what cost 200 BC.History files. A declared conflict lets
    // GLR explore both readings and keep the one that parses, which is the
    // mechanism this grammar already uses for every other preproc ambiguity.
    //
    // A `#if` may also sit at a SEPARATOR, supplying whole arguments rather than
    // continuing one (deferred-work item 1; ReleaseTransferDocument.Codeunit.al,
    // IT layer, BC 29). Both sides of the comma are real and alc accepts every
    // configuration of each:
    //   f(1, #if X 2, #endif 3)    f(1 #if X , 2 #endif , 3)
    //   f(1, #if X 2 #else 4 #endif )    f(#if X 'a', #endif 'b')
    //
    // The list is ELEMENTS separated by commas, and a group attaches to the
    // element beside it, so every comma outside a branch is a real separator:
    // `f(1,)` stays an ERROR. It is not `run [,] group [,] run`: that needs the
    // parser to decide, on the comma, whether an argument or a `#if` follows --
    // two tokens of lookahead -- and it shifted into the run and lost the group.
    _argument_expression_list: $ => seq(
      $._argument_element,
      repeat(seq(',', $._argument_element)),
    ),

    _argument_element: $ => choice(
      seq($._argument_expression, repeat($.preproc_conditional_arguments)),
      seq(
        repeat1($.preproc_conditional_arguments),
        optional(seq($._argument_expression, repeat($.preproc_conditional_arguments))),
      ),
    ),

    preproc_conditional_arguments: $ => seq(
      $.preproc_if,
      optional($._argument_branch),
      repeat(seq($.preproc_elif, optional($._argument_branch))),
      optional(seq($.preproc_else, optional($._argument_branch))),
      $.preproc_endif,
    ),

    // `[,] arg [, arg]* [,]` -- the commas that join the branch to the elements
    // outside it. One flat seq, so the trailing comma is decided AFTER it is
    // shifted, by whether an argument or a directive follows.
    _argument_branch: $ => choice(
      seq(',', optional($._argument_branch_run)),
      $._argument_branch_run,
    ),

    _argument_branch_run: $ => seq(
      $._argument_expression,
      repeat(seq(',', $._argument_expression)),
      optional(','),
    ),

    // B7b-2 (spec 5.2 root rule): the tail-bearing production takes
    // `_continuation_operand`; prec.dynamic(1) makes the tail beat a comma-less
    // preproc_conditional_arguments arm, `Foo(1 #if X + 2 #endif)` (spec 5.4
    // row 3a: fork at `#if`, decided at the merge at `)`).
    _argument_expression: $ => contSlot($, $._expression),

    // B7b-2 Phase B (spec 5.1 table; execution amendments Task 7): the region
    // roots, one hidden rule per field (the field propagates to the host, so
    // the tree is the inline contSlot's). Hidden, not inlined: inlined at the
    // seven split-if heads alone contSlot cost +1,707 states (+1,104 large),
    // because every host copied the expression automaton; one shared rule per
    // field lets the hosts share it (whole Phase B +182 states). The B7a census
    // expands a `_region_root*` rule into its callers (census.py), so a slot
    // keeps its key. Hosts: condition = if, the case-branch if, while,
    // repeat-until and the split-if heads; expression = case and
    // preproc_split_case_statement_end; unfielded =
    // parenthesized inner, subscript 2nd+ index, split-call arguments.
    _region_root: $ => contSlot($, $._expression),
    _region_root_condition: $ => contSlot($, $._expression, 'condition'),
    _region_root_expression: $ => contSlot($, $._expression, 'expression'),
    _region_root_start: $ => contSlot($, $._expression, 'start'),
    _region_root_end: $ => contSlot($, $._expression, 'end'),
    _region_root_iterable: $ => contSlot($, $._expression, 'iterable'),
    _region_root_record: $ => contSlot($, $._expression, 'record'),
    _region_root_return_value: $ => contSlot($, $._expression, 'return_value'),
    _region_root_left: $ => contSlot($, $._expression, 'left'),
    _region_root_then_value: $ => contSlot($, $._expression, 'then_value'),
    _region_root_index: $ => contSlot($, $._expression, 'index'),
    _region_root_list_element: $ => contSlot($, $._list_element),

    // An expression that may be continued across a #if boundary.
    //
    // The tail's roots before B7b-2, each pinned by a fixture (B7b-2 adds the
    // ternary condition / else and range-right roots, spec 5.1; Phase B the rest):
    //
    //   assignment RHS   r := 1 #if X + 2 #endif + 3;
    //   exit value       exit(1 #if X + 2 #endif );
    //   argument         Power(2 #if X + 1 #endif , 3)
    //   if condition     if i = 1 #if X + 2 #endif then
    //   property value   MinValue = 1 #if X + 2 #endif ;
    //
    // TWO MECHANISMS, and using the wrong one is what made the first attempts
    // look like an inherent limit:
    //
    //   Statement/expression hosts take a PLAIN `optional(...)` plus a DECLARED
    //   CONFLICT -- never prec.right. prec.right commits to the tail the moment
    //   it sees `#if`, but whether the branch opens with an OPERATOR (a
    //   continuation) or an identifier (a whole statement that merely follows)
    //   is only decidable several tokens later, past the condition. Committing
    //   without backtracking cost 200 BC.History files on arguments and 376 on
    //   conditions. A declared conflict lets GLR explore both and keep what
    //   parses, which is how every other preproc ambiguity here is resolved.
    //
    //   The property value takes a separate `_property_value` alternative whose
    //   tail is REQUIRED, not optional. Optional overlaps every simple value
    //   form and is a reduce/reduce at `;`; attached to `property` itself the
    //   tail BEAT preproc_conditional_option_members and turned a correct
    //   option_member_list into an ERROR. Requiring the tail means the
    //   alternative does not exist unless a `#if` actually follows, so it
    //   cannot race the rules that already read those directives.
    //
    // Both broken attempts left BC.History at 0 errors; only corpus fixtures
    // caught them. An error count is not a correctness check.
    //
    // Deliberately NOT applied at `_expression` itself: the optional tail inside
    // `additive_expression` reopens the `_single_pattern` vs `_expression`
    // conflict that 812ace7 removed. Per-host application avoids the
    // case-pattern position, which is where that ambiguity lives.
    // (The tail rule's own prec.right is gone since B7b-2 Phase A: it made a
    // consecutive group a static shift; see preproc_conditional_expression_tail.)
    // Comma-separated expression list — a complete unit bounded by the caller's delimiter
    // B7b-2 Phase B: every argument is a region root (split-call, spec 5.1).
    _expression_list: $ => seq(
      $._region_root,
      repeat(seq(',', $._region_root))
    ),

    // B7b-2 Phase A (execution amendments, Task 4): the object is a
    // `_continuation_operand`. A ternary or assignment-expression object was
    // statically dead (postfix 9/11 outranks both), and with `_expression`
    // here an operand followed by `[` or `.` had two reductions (`_expression`
    // for the object, `_continuation_operand` ending a tail). Phase C narrows
    // it further to `_postfix_operand` (approved deviation): the receiver set,
    // whose operand group holds postfix-safe atoms only (spec 3.4).
    member_expression: $ => prec.left(11, seq(
      field('object', $._postfix_operand),
      '.',
      field('member', $._identifier_or_quoted)
    )),

    subscript_expression: $ => prec.left(9, seq(
      field('object', $._postfix_operand),
      '[',
      $._region_root_index,
      repeat(seq(',', $._region_root)),
      ']'
    )),

    parenthesized_expression: $ => seq(
      '(',
      $._region_root,
      ')'
    ),

    // --- List literal ---

    // A list literal is the one expression context where a range is legal, so it
    // takes `_list_element` rather than `_expression_list`. `argument_list` keeps
    // `_expression_list` — `f(1 .. 5)` is not AL.
    list_literal: $ => seq(
      '[',
      optional(seq(
        // A region root (contSlot): a ternary or range element has no tail of
        // its own, the tail attaches to the inner _ternary_else / _range_right.
        $._region_root_list_element,
        repeat(seq(',', $._region_root_list_element)),
        // A #if that supplies further ELEMENTS rather than continuing the last
        // expression: `[1 #if X , 2 #endif ]`. Distinct from
        // preproc_conditional_expression_tail, whose branches open with an
        // OPERATOR; these open with a comma. alc accepts both.
        optional($.preproc_conditional_list_elements)
      )),
      ']'
    ),

    // B7b-2 Phase C (Task 9 carry): each element is a region root, as the
    // list's own elements are, so `[1 #if T , 2 #if X + 2 #endif #endif]`
    // carries its tail beside the element inside the group.
    preproc_conditional_list_elements: $ => seq(
      $.preproc_if,
      repeat1(seq(',', $._region_root_list_element)),
      repeat(seq($.preproc_elif, repeat1(seq(',', $._region_root_list_element)))),
      optional(seq($.preproc_else, repeat1(seq(',', $._region_root_list_element)))),
      $.preproc_endif
    ),

    _list_element: $ => choice(
      $.range_expression,
      $._expression,
    ),

    // --- Qualified enum value ---
    // Status::Active, Enum::"Sales Line Type"::Item

    qualified_enum_value: $ => prec.left(50, seq(
      field('enum_type', choice(
        $.identifier,
        alias($.continue_as_identifier, $.identifier),  // Continue::Value, see call_expression
        $.quoted_identifier,
        $.member_expression,
        $.subscript_expression,  // Allow X[1]::Value
        $.call_expression,       // Allow Func()::Value
        $.qualified_enum_value,  // Chained: Enum::"Type"::"Value"
        $.keyword_identifier,    // Allow Enum::, Record::, etc.
        alias($._value_start_keyword_name, $.identifier),  // Order::X at value start
      )),
      '::',
      field('value', $._identifier_or_quoted)
    )),

    // --- Database reference ---
    // DATABASE::"Customer"

    // `database` is aliased to a visible STRING exactly like the five named
    // alternatives beside it, so `object_type_keyword` has ONE shape.
    //
    // It used to be a bare `kw('database')`. That builds a token(PATTERN), which
    // tree-sitter renders as a HIDDEN symbol, while the five `$.*_keyword` rules
    // carry visible aliased STRING tokens -- so the same node type came out two
    // different ways:
    //
    //   (object_type_keyword text='Page')      children=[("page", anonymous)]
    //   (object_type_keyword text='DATABASE')  children=[]          <- childless
    //
    // Not a byte gap: the outer alias() covers the bytes, so the CST stayed
    // lossless and the query-coverage harness reported nothing. It was a SHAPE
    // inconsistency, and a consumer that descended into the child got nothing
    // for every DATABASE:: in the corpus while its five siblings worked.
    //
    // Scale, at BC.History scope (15,358 .al files): 22,988 of 40,674
    // `object_type_keyword` nodes were the childless kind. Quote the NODE count,
    // not a grep: the 23,065 textual `database::` occurrences in those files
    // resolve as 22,988 object_type_keyword + 75 comment + 2 string_literal
    // (measured, not subtracted), and the last 77 never become one of these
    // nodes at all.
    //
    // DO NOT "SIMPLIFY" THIS BY NESTING THE ALIASES. The obvious one-liner
    //
    //     alias(alias(kw('database'), 'database'), $.object_type_keyword)
    //
    // looks equivalent and is not: the two aliases do not compose. The inner one
    // wins, the DATABASE case loses its `object_type_keyword` node ENTIRELY, and
    // the `keyword` field then points straight at an anonymous token -- strictly
    // worse than the childless node this replaced, because the node type
    // disappears rather than merely varying. A named rule is what makes the outer
    // alias see the same thing it sees for the other five. That was the first
    // attempt here; test/corpus/object_type_keyword_uniform_shape_test.txt fails
    // on exactly it, but a failing fixture tells you THAT the nested form is
    // wrong, not why, which is what this paragraph is for.
    //
    // Reading a keyword's text from the node itself still works for both shapes
    // and remains the advice; this just removes the need for it here.
    database_reference: $ => prec(300, seq(
      field('keyword', alias(
        choice(
          $.database_keyword,
          $.page_keyword,
          $.report_keyword,
          $.codeunit_keyword,
          $.xmlport_keyword,
          $.query_keyword,
        ),
        $.object_type_keyword
      )),
      '::',
      // Issues #48/#50: a namespace-qualified name (`Database::KA.T`,
      // `Database::"A"."B"."T"`) is one qualified_name, as alc binds the whole
      // dotted name as one object. alc also accepts a member call on the
      // reference (`Database::KA.T.ToText()`, tools/alc_probe/cases/issue47-51/),
      // so the dotted name cannot be a static shift: GLR forks at each `.`, the
      // fork that took the callee into the name dies at `(` (call_expression's
      // function does not take a database_reference), and prec.dynamic picks
      // the qualified name where both survive. Without parentheses
      // (`Database::T.ToText`) only symbol lookup can tell; it reads as a name.
      field('table_name', choice(
        $._identifier_or_quoted,
        $.integer,
        alias($._dotted_reference_name, $.qualified_name),
      ))
    )),

    // --- Literal values ---

    _literal_value: $ => choice(
      $.integer,
      $.decimal,
      $.boolean,
      $.string_literal,
      $.verbatim_string,
      $.datetime_literal,
      $.date_literal,
      $.time_literal,
      $.biginteger_literal,
    ),

    // DateTime: 0DT or YYYYMMDDTHHmmssZ
    datetime_literal: $ => token(prec(2, choice(
      /\d+DT/,
      new RustRegex('\\d{8}T\\d{6}[A-Z]?'),
    ))),

    // Date: 0D or YYYYMMDD
    date_literal: $ => token(prec(1, /\d+D/)),

    // Time: 0T or HHmmssT or HHmmss.mmmT
    time_literal: $ => token(prec(2, choice(
      /\d+\.\d+T/,  // Decimal time: 235959.999T
      /\d+T/,        // Integer time: 000000T, 0T
    ))),

    // BigInteger: 1000L
    biginteger_literal: $ => token(prec(1, /\d+L/)),

    // =====================================================================
    // Named keyword rules
    // =====================================================================

    // --- Tier 1: Control flow ---

    // AL is fully case-insensitive. Spelling out three casings meant `iF`,
    // `tHEN`, `eLSe` — all legal AL, all accepted by alc — failed, and because
    // _statement carries optional(';') the failure was SILENT: the if-structure
    // collapsed into a flat statement run with no ERROR node. kw() is a
    // case-insensitive regex; asserterror_keyword already used this form.
    //
    // The 10 stays OUTSIDE kw() so it remains *parse* precedence, exactly as
    // the old prec(10, choice('if','IF','If')) had it. kw('in', 10) would put
    // it inside token(), making it *lexical*, where it outranks the prec-0
    // `integer` token in the keyword lexer and stops `Integer` from ever
    // matching past `In` — silently demoting basic_type to identifier.
    //
    // alias() keeps the anonymous lowercase child. A named rule whose whole
    // body is a single token collapses INTO that token, so a bare kw() would
    // turn if_keyword into a childless leaf and delete the anonymous "if" node
    // type that queries and tree-walkers rely on (see CLAUDE.md § Keyword
    // Architecture, which uses exit_keyword as its worked example). One alias
    // per keyword now covers every source casing.
    if_keyword: $ => prec(10, alias($._if_token, 'if')),
    _if_token: $ => kw('if'),
    then_keyword: $ => prec(10, alias(kw('then'), 'then')),
    else_keyword: $ => prec(10, alias($._else_token, 'else')),
    _else_token: $ => kw('else'),
    case_keyword: $ => prec(10, alias(kw('case'), 'case')),
    of_keyword: $ => prec(10, alias(kw('of'), 'of')),
    for_keyword: $ => prec(10, alias(kw('for'), 'for')),
    foreach_keyword: $ => prec(10, alias(kw('foreach'), 'foreach')),
    while_keyword: $ => prec(10, alias(kw('while'), 'while')),
    do_keyword: $ => prec(10, alias(kw('do'), 'do')),
    repeat_keyword: $ => prec(10, alias(kw('repeat'), 'repeat')),
    until_keyword: $ => prec(10, alias($._until_token, 'until')),
    _until_token: $ => kw('until'),
    exit_keyword: $ => prec(10, alias(kw('exit'), 'exit')),
    continue_keyword: $ => prec(10, alias(kw('continue'), 'continue')),
    break_keyword: $ => prec(10, alias(kw('break'), 'break')),
    with_keyword: $ => prec(10, alias(kw('with'), 'with')),
    asserterror_keyword: $ => alias(kw('asserterror', 10), 'asserterror'),
    in_keyword: $ => prec(10, alias($._in_token, 'in')),
    to_keyword: $ => prec(10, alias(kw('to'), 'to')),
    downto_keyword: $ => prec(10, alias(kw('downto'), 'downto')),

    // --- Tier 2: Object types ---

    table_keyword: $ => alias(kw('table'), 'table'),
    tableextension_keyword: $ => prec(10, kwCases('tableextension', 'tableextension', 'TABLEEXTENSION', 'Tableextension', 'TableExtension', 'tableExtension')),
    // `database` in `DATABASE::"Customer"`. A real keyword rule rather than a
    // bare kw(), so that database_reference's outer alias() to
    // object_type_keyword sees the same thing it sees for the five siblings
    // beside it and produces the SAME node shape. See database_reference.
    database_keyword: $ => alias(kw('database'), 'database'),

    // The other six words `keyword_identifier` accepts. Named rules for the same
    // reason as database_keyword: so that rule has one shape instead of two.
    //
    // Only THREE are defined here. `record_keyword`, `action_keyword` and
    // `system_keyword` live with their own construct groups further down,
    // because the losslessness pass gave the basic_type, action_declaration and
    // property sites named rules of their own — so those three words are now
    // SHARED between both uses rather than defined twice.
    //
    // That sharing is not optional. A grammar.js rule table is a JS object
    // literal, so a duplicate key is silently accepted and the LAST definition
    // wins: `tree-sitter generate` succeeds, the parser is correct, and nothing
    // reports it. Merging this branch with the losslessness branch produced
    // exactly that — three words defined twice with identical bodies, caught
    // only by re-deriving the keyword count and finding 155 rule lines against
    // 152 unique names. `validate-grammar.sh`'s duplicate-key check is what
    // gates it now; do not add a second definition of a keyword that already
    // has one somewhere else in this file.
    //
    // The earlier claim here — that these are "deliberately NOT reused by the
    // basic_type / record_type / action_declaration sites, which keep their own
    // bare kw()" — was true on this branch alone and is void after the merge.
    // Those sites are exactly what closed the `record`/`code`/`text` byte gaps.
    session_keyword: $ => alias(kw('session'), 'session'),
    dialog_keyword: $ => alias(kw('dialog'), 'dialog'),
    file_keyword: $ => alias(kw('file'), 'file'),

    page_keyword: $ => alias(kw('page'), 'page'),
    pageextension_keyword: $ => prec(10, kwCases('pageextension', 'pageextension', 'PAGEEXTENSION', 'Pageextension', 'PageExtension', 'pageExtension')),
    codeunit_keyword: $ => prec(10, kwCases('codeunit', 'codeunit', 'CODEUNIT', 'Codeunit', 'CodeUnit', 'COdeunit', 'codeUnit')),
    report_keyword: $ => alias(kw('report'), 'report'),
    reportextension_keyword: $ => prec(10, kwCases('reportextension', 'reportextension', 'REPORTEXTENSION', 'Reportextension', 'ReportExtension', 'reportExtension')),
    query_keyword: $ => alias(kw('query'), 'query'),
    xmlport_keyword: $ => prec(10, kwCases('xmlport', 'xmlport', 'XMLPORT', 'Xmlport', 'XMLport', 'XMLPort', 'XmlPort')),
    enum_keyword: $ => prec(10, kwCases('enum', 'enum', 'ENUM', 'Enum', 'eNUM', 'eNum', 'ENum')),
    enumextension_keyword: $ => prec(10, kwCases('enumextension', 'enumextension', 'ENUMEXTENSION', 'Enumextension', 'EnumExtension', 'enumExtension')),
    interface_keyword: $ => alias(kw('interface'), 'interface'),
    controladdin_keyword: $ => prec(10, kwCases('controladdin', 'controladdin', 'CONTROLADDIN', 'Controladdin', 'ControlAddIn', 'ControlAddin', 'controlAddIn', 'controlAddin')),
    dotnet_keyword: $ => prec(10, kwCases('dotnet', 'dotnet', 'DOTNET', 'Dotnet', 'DotNet', 'dotNet')),
    profile_keyword: $ => alias(kw('profile'), 'profile'),
    profileextension_keyword: $ => prec(10, kwCases('profileextension', 'profileextension', 'PROFILEEXTENSION', 'Profileextension', 'ProfileExtension', 'profileExtension')),
    permissionset_keyword: $ => prec(10, kwCases('permissionset', 'permissionset', 'PERMISSIONSET', 'Permissionset', 'PermissionSet', 'permissionSet')),
    permissionsetextension_keyword: $ => prec(10, kwCases('permissionsetextension', 'permissionsetextension', 'PERMISSIONSETEXTENSION', 'Permissionsetextension', 'PermissionSetExtension', 'permissionSetExtension')),
    entitlement_keyword: $ => alias(kw('entitlement'), 'entitlement'),
    pagecustomization_keyword: $ => prec(10, kwCases('pagecustomization', 'pagecustomization', 'PAGECUSTOMIZATION', 'Pagecustomization', 'PageCustomization', 'pageCustomization')),
    namespace_keyword: $ => alias(kw('namespace'), 'namespace'),
    using_keyword: $ => alias(kw('using'), 'using'),
    implements_keyword: $ => alias(kw('implements'), 'implements'),
    extends_keyword: $ => alias(kw('extends'), 'extends'),
    customizes_keyword: $ => alias(kw('customizes'), 'customizes'),

    // --- Tier 3: Declarations & modifiers ---

    procedure_keyword: $ => alias(kw('procedure'), 'procedure'),
    trigger_keyword: $ => alias(kw('trigger'), 'trigger'),
    var_keyword: $ => alias(kw('var'), 'var'),
    local_keyword: $ => alias(kw('local'), 'local'),
    internal_keyword: $ => alias(kw('internal'), 'internal'),
    protected_keyword: $ => alias(kw('protected'), 'protected'),
    event_keyword: $ => alias(kw('event'), 'event'),
    temporary_keyword: $ => alias(kw('temporary'), 'temporary'),

    // --- Tier 3: Sections ---

    fields_keyword: $ => alias(kw('fields'), 'fields'),
    keys_keyword: $ => alias(kw('keys'), 'keys'),
    key_keyword: $ => alias(kw('key'), 'key'),
    fieldgroups_keyword: $ => alias(kw('fieldgroups'), 'fieldgroups'),
    fieldgroup_keyword: $ => alias(kw('fieldgroup'), 'fieldgroup'),
    actions_keyword: $ => alias(kw('actions'), 'actions'),
    layout_keyword: $ => alias(kw('layout'), 'layout'),
    area_keyword: $ => alias(kw('area'), 'area'),
    group_keyword: $ => alias(kw('group'), 'group'),
    repeater_keyword: $ => alias(kw('repeater'), 'repeater'),
    cuegroup_keyword: $ => alias(kw('cuegroup'), 'cuegroup'),
    fixed_keyword: $ => alias(kw('fixed'), 'fixed'),
    grid_keyword: $ => alias(kw('grid'), 'grid'),
    part_keyword: $ => alias(kw('part'), 'part'),
    systempart_keyword: $ => alias(kw('systempart'), 'systempart'),
    chartpart_keyword: $ => alias(kw('chartpart'), 'chartpart'),
    usercontrol_keyword: $ => alias(kw('usercontrol'), 'usercontrol'),
    dataset_keyword: $ => alias(kw('dataset'), 'dataset'),
    elements_keyword: $ => alias(kw('elements'), 'elements'),
    dataitem_keyword: $ => alias(kw('dataitem'), 'dataitem'),
    column_keyword: $ => alias(kw('column'), 'column'),
    // where()/field()/const()/upperlimit() markers, named in 4.0.0. filter_keyword
    // below was already correct and sat in the SAME choice() as these three, which
    // is how the inconsistency stayed invisible: `filter(...)` produced a node and
    // its siblings produced nothing. All four were bare kw(), i.e. token(PATTERN),
    // which tree-sitter hides — so `where(X = field(N))`, `where(X = const(N))` and
    // `where(X = upperlimit(N))` produced BYTE-IDENTICAL subtrees. That is a
    // semantic misread, not a cosmetic one: const(N) is the literal N, field(N) is
    // the value of field N in the current record, and upperlimit(N) is a range
    // bound. Three different database queries, one tree.
    //
    // field_keyword covers BOTH the where/link marker and the field DECLARATION
    // keyword (field_declaration, page_field, _field_header, _table_field_header).
    // It was marker-only until the losslessness pass: the declaration sites were
    // bare kw('field') and dropped 83,885 keyword occurrences across BC.History.
    // One rule for one word — the constructs are told apart by the parent node,
    // never by the keyword's own type. keyword_as_identifier keeps its bare
    // kw('field'): that alternative is a choice arm with no visible sibling, so
    // the aliased-to-identifier node is itself the leaf covering those bytes.
    //
    // where_keyword keeps kw()'s second argument: it promotes parse precedence to
    // LEXICAL precedence, and dropping it can make other rules unreachable.
    where_keyword: $ => alias($._where_token, 'where'),
    _where_token: $ => kw('where', 15),
    field_keyword: $ => alias(kw('field'), 'field'),
    const_keyword: $ => alias(kw('const'), 'const'),
    upperlimit_keyword: $ => alias(kw('upperlimit'), 'upperlimit'),
    filter_keyword: $ => alias(kw('filter'), 'filter'),
    labels_keyword: $ => alias(kw('labels'), 'labels'),
    rendering_keyword: $ => alias(kw('rendering'), 'rendering'),
    requestpage_keyword: $ => alias(kw('requestpage'), 'requestpage'),
    schema_keyword: $ => alias(kw('schema'), 'schema'),
    views_keyword: $ => alias(kw('views'), 'views'),
    analysisviews_keyword: $ => alias(kw('analysisviews'), 'analysisviews'),
    analysisview_keyword: $ => alias(kw('analysisview'), 'analysisview'),
    view_keyword: $ => alias(kw('view'), 'view'),

    // Section/element-type keywords, added in 4.0.0. Each of these sat inside a
    // field() as a bare kw(), which is a token(PATTERN) and therefore an
    // invisible aux_sym_* — the bytes were consumed and the FIELD silently
    // vanished. Routing them through a named rule (the same alias(kw(),'') shape
    // as the 82 rules above) is what makes object_type / type / element_type /
    // attribute_type / access_value reachable at all.
    //
    // These are NOT kwCases() candidates even though several are CamelCase. That
    // rule governs narrowing a keyword FROM an explicit spelling whitelist; these
    // alternatives were already bare kw() and already case-insensitive, so the
    // alias changes visibility only, never what is matched. It cannot steal an
    // identifier that was not already being stolen.
    //
    // processing, prompting and systemactions each appear in two of the sites
    // below and share ONE rule here.
    testpage_keyword: $ => alias(kw('testpage'), 'testpage'),
    testrequestpage_keyword: $ => alias(kw('testrequestpage'), 'testrequestpage'),
    content_keyword: $ => alias(kw('content'), 'content'),
    factboxes_keyword: $ => alias(kw('factboxes'), 'factboxes'),
    processing_keyword: $ => alias(kw('processing'), 'processing'),
    rolecenter_keyword: $ => alias(kw('rolecenter'), 'rolecenter'),
    prompting_keyword: $ => alias(kw('prompting'), 'prompting'),
    prompt_keyword: $ => alias(kw('prompt'), 'prompt'),
    promptoptions_keyword: $ => alias(kw('promptoptions'), 'promptoptions'),
    systemactions_keyword: $ => alias(kw('systemactions'), 'systemactions'),
    reporting_keyword: $ => alias(kw('reporting'), 'reporting'),
    navigation_keyword: $ => alias(kw('navigation'), 'navigation'),
    creation_keyword: $ => alias(kw('creation'), 'creation'),
    promoted_keyword: $ => alias(kw('promoted'), 'promoted'),
    sections_keyword: $ => alias(kw('sections'), 'sections'),
    embedding_keyword: $ => alias(kw('embedding'), 'embedding'),
    promptguide_keyword: $ => alias(kw('promptguide'), 'promptguide'),
    tableelement_keyword: $ => alias(kw('tableelement'), 'tableelement'),
    fieldelement_keyword: $ => alias(kw('fieldelement'), 'fieldelement'),
    textelement_keyword: $ => alias(kw('textelement'), 'textelement'),
    fieldattribute_keyword: $ => alias(kw('fieldattribute'), 'fieldattribute'),
    textattribute_keyword: $ => alias(kw('textattribute'), 'textattribute'),
    public_keyword: $ => alias(kw('public'), 'public'),

    // --- Tier 4: keywords named for losslessness ---
    //
    // Every rule below existed only as a bare kw() at its call site until the
    // 4.0.0 losslessness pass. A bare kw() is a token(PATTERN), which tree-sitter
    // renders as a hidden aux_sym_* symbol: the bytes were lexed and then landed
    // in no node at all. Measured over BC.History's 15,358 files, the sites these
    // rules replace accounted for 574,694 dropped keyword occurrences — `Record`
    // alone was 305,922, i.e. every variable and parameter of record type in
    // Business Central had an unhighlightable, unqueryable type keyword.
    //
    // Same shape as every rule above: alias(kw(w), w), one anonymous child typed
    // as the canonical lowercase spelling. NOT kwCases() — that whitelist governs
    // the 13 object-declaration keywords, where narrowing FROM an explicit
    // spelling list is the point. These were already bare kw() and already
    // case-insensitive, so the alias changes visibility only and cannot steal an
    // identifier that was not already being taken.
    //
    // Type-position keywords. basic_type deliberately does NOT move: it is a
    // choice() of bare kw()s with no visible sibling, so the basic_type node is
    // itself the leaf carrying the text. These six cannot use that pattern —
    // each has real children (a length, an element type, a reference), so the
    // enclosing node is not a leaf and the keyword needs a node of its own.
    record_keyword: $ => alias(kw('record'), 'record'),
    code_keyword: $ => alias(kw('code'), 'code'),
    text_keyword: $ => alias(kw('text'), 'text'),
    option_keyword: $ => alias(kw('option'), 'option'),
    array_keyword: $ => alias(kw('array'), 'array'),
    list_keyword: $ => alias(kw('list'), 'list'),
    dictionary_keyword: $ => alias(kw('dictionary'), 'dictionary'),

    // Action-family declaration keywords.
    action_keyword: $ => alias(kw('action'), 'action'),
    actionref_keyword: $ => alias(kw('actionref'), 'actionref'),
    systemaction_keyword: $ => alias(kw('systemaction'), 'systemaction'),
    fileuploadaction_keyword: $ => alias(kw('fileuploadaction'), 'fileuploadaction'),
    customaction_keyword: $ => alias(kw('customaction'), 'customaction'),
    separator_keyword: $ => alias(kw('separator'), 'separator'),

    // Extension modification keywords. One rule per word, shared by all of that
    // word's call sites (addafter alone had four: layout, action, views and
    // dataset). The construct is told apart by the parent node — never by the
    // keyword's own type — which is the same rule the field_keyword split above
    // follows.
    add_keyword: $ => alias(kw('add'), 'add'),
    addfirst_keyword: $ => alias(kw('addfirst'), 'addfirst'),
    addlast_keyword: $ => alias(kw('addlast'), 'addlast'),
    addafter_keyword: $ => alias(kw('addafter'), 'addafter'),
    addbefore_keyword: $ => alias(kw('addbefore'), 'addbefore'),
    modify_keyword: $ => alias(kw('modify'), 'modify'),
    movefirst_keyword: $ => alias(kw('movefirst'), 'movefirst'),
    movelast_keyword: $ => alias(kw('movelast'), 'movelast'),
    moveafter_keyword: $ => alias(kw('moveafter'), 'moveafter'),
    movebefore_keyword: $ => alias(kw('movebefore'), 'movebefore'),

    // Property-value and declaration keywords.
    //
    // ascending_keyword/descending_keyword keep kw()'s second argument, which is
    // LEXICAL precedence, not parse precedence. The two call sites disagreed
    // before they shared a rule: sorting_value used a plain kw() and
    // order_by_item used kw(w, 5) — two different terminals for one word. They
    // are now one terminal at prec 5, the higher of the two. Raising is the safe
    // direction: `ascending` and an identifier spelled `Ascending` are the same
    // LENGTH, so wherever both are valid the tie is broken by precedence, and
    // order_by_item's author set 5 deliberately to win it. Lowering
    // order_by_item to 0 would have handed that tie back to declaration order.
    sorting_keyword: $ => alias(kw('sorting'), 'sorting'),
    order_keyword: $ => alias(kw('order'), 'order'),
    ascending_keyword: $ => alias(kw('ascending', 5), 'ascending'),
    descending_keyword: $ => alias(kw('descending', 5), 'descending'),
    lookup_keyword: $ => alias(kw('lookup'), 'lookup'),
    system_keyword: $ => alias(kw('system'), 'system'),
    value_keyword: $ => alias(kw('value'), 'value'),
    label_keyword: $ => alias(kw('label'), 'label'),
    assembly_keyword: $ => alias(kw('assembly'), 'assembly'),
    type_keyword: $ => alias(kw('type'), 'type'),
    // NOTE: no `access_keyword` rule. Its ONLY use was interface_declaration's
    // header `Access = X` clause, which a9cdb3c removed as dead (alc rejects it,
    // 0 occurrences in 15,358 files). AL writes interface access as a body
    // PROPERTY, where `Access` is a property_name, not a keyword node.
    //
    // This orphan existed on NEITHER parent branch: the precedence branch deleted
    // the rule together with its use, the keyword branch kept both, and the merge
    // took the deletion of the use and the retention of the rule. Same class as
    // the duplicate rule keys -- a defect a merge creates out of two correct
    // sides. `validate-grammar.sh`'s orphan check is what catches it.
    comment_keyword: $ => alias(kw('comment'), 'comment'),
    locked_keyword: $ => alias(kw('locked'), 'locked'),
    maxlength_keyword: $ => alias(kw('maxlength'), 'maxlength'),

    // `is` / `as` operator keywords. Both keep kw()'s second argument — that is
    // LEXICAL precedence and it is load-bearing here, exactly as the note on
    // in_keyword above explains for the opposite case: `in` must NOT have it,
    // because inside token() it outranks the `integer` token and stops `Integer`
    // from ever matching past `In`. These two are already inside token() with
    // prec 5 and were so before they had rules; the alias changes visibility
    // only. They were the operator fields of is_expression/as_expression, so the
    // dropped token took a declared `operator` field down with it.
    is_keyword: $ => alias(kw('is', 5), 'is'),
    as_keyword: $ => alias(kw('as', 5), 'as'),

    // =====================================================================
    // Shared rules
    // =====================================================================

    // The name that STARTS a property value: link_value's field,
    // where_condition's field, ml_value_pair's language and a table relation's
    // first name segment. option_member and implementation_value's interface
    // follow the same rule with their own choices.
    //
    // Unlike _identifier_or_quoted it does NOT offer keyword_as_identifier,
    // and that absence is the whole point (issue #27). `word` is `identifier`,
    // so wherever a kw() token is valid, keyword extraction hands the word to
    // it rather than to `identifier`. These heads were what made kw('type')
    // and 23 siblings valid at value start, so `Visible = Type = Type::Alpha;`
    // lexed `Type` as the keyword token -- which the expression path cannot
    // take, leaving only the link_value reading and an ERROR at `::`. With no
    // head offering those tokens, the word lexes as a plain identifier and
    // every reading gets it. The tree is unchanged where the head reading was
    // right: alias(keyword_as_identifier, identifier) is an `identifier` leaf.
    //
    // Measured over BC.History: the value-start parse state lost all 24
    // tokens; 812 bare values that were `table_relation_value` became
    // `identifier` (`ApplicationArea = Assembly;` 705, `ExternalAccess =
    // Modify;` 92, `Image = Filter;` 10, ...); nothing else changed.
    //
    // Widening _expression with all 24 instead was tried and reverted: it
    // makes their tokens valid in every expression state, so every site
    // listing `$.identifier` directly (`const(Table)`, `filter(Order)`,
    // `Modify();`) stopped matching -- 420 BC.History files.
    _plain_name: $ => choice(
      $.identifier,
      $.quoted_identifier,
      alias($._value_start_keyword_name, $.identifier),
    ),

    // The two words that are REAL keywords at value start whatever the heads
    // offer -- `table` through object_reference_value (`RunObject = Table X`),
    // `order` through sorting_value's order-first arm -- so their tokens are
    // valid there anyway and must be accepted as names wherever a name can
    // stand at value start: the heads (`RunPageLink = Table = field(X)`,
    // `OptionMembers = Order,Invoice`), a bare value (`Image = Order;`), and
    // an expression (`Visible = Order = Order::Blanket;`).
    //
    // The expression case is what spreads it: `_expression` offers this, so
    // both tokens are live in EVERY expression state, and each choice that
    // lists `$.identifier` directly beside an expression alternative must
    // offer it too or that word stops matching there. Those sites are
    // qualified_enum_value, call_expression, for_statement,
    // _single_pattern, _attribute_argument, _preproc_call_prefix, and the
    // const()/filter() value lists. Found by scanning grammar.js for such
    // choices; a code probe using `Order`/`Table` in 30 positions gives
    // trees byte-identical to the same probe with plain names.
    //
    // Two words is affordable where 24 was not. Bare kw(), never
    // $.x_keyword: see .claude/rules/contextual-keywords.md.
    //
    // `where` (deferred item 28): live at value start through where_clause
    // (`SourceTableView = where(...)`), so `Visible = Where;` lexed the keyword
    // and ERRORed; alc reads it as a name (tools/alc_probe/cases/item28-visible-where).
    // A reserved set cannot help: it only makes a keyword win. The arm reuses
    // _where_token (a rule symbol, also in relation_target_names) and has
    // prec(-1) so that before `(` the where_clause reading wins statically, with
    // no GLR fork at the 3,500 `= where(` sites. The cost is `Visible = Where();`,
    // still an ERROR, which alc rejects anyway (AL0322, as for any call there).
    // Tree harness: byte-identical on all four corpora.
    _value_start_keyword_name: $ => choice(kw('table'), kw('order'), prec(-1, $._where_token)),

    _identifier_or_quoted: $ => choice(
      $.identifier,
      $.quoted_identifier,
      // Contextual keywords that can also be used as identifiers
      alias($.keyword_as_identifier, $.identifier),
    ),

    // Keywords that need to be usable as identifiers (variable names, parameter names, etc.)
    //
    // EVERY alternative is a bare kw(), deliberately, and adding a `$.x_keyword`
    // here is a bug even when the rule exists. This rule is consumed ONLY as
    // `alias($.keyword_as_identifier, $.identifier)`, so the node it produces
    // CLAIMS to be an `identifier` — and an `identifier` is a childless leaf in
    // all 5.9M other instances in BC.History. A named alternative gives that
    // "identifier" a named child no other identifier has:
    //
    //   parameter name: identifier          <- `Type`, bare kw('type')   leaf
    //   parameter name: identifier
    //                     key_keyword       <- `Key`,  $.key_keyword     child
    //
    // `key`, `dataset` and `table` were named here and produced exactly that.
    // Note the fix direction is the OPPOSITE of `keyword_identifier`'s (no `as`),
    // which is a distinct node type meaning "a keyword stands here" and where the
    // named child is added information. Which way a mixed choice unifies is
    // decided by what the OUTER node claims to be, so check that first.
    //
    // It was not only a shape inconsistency; it mis-highlighted. Because the
    // named nodes were real, `queries/highlights.scm`'s bare `(key_keyword)`,
    // `(table_keyword)` and `(dataset_keyword)` patterns matched them, and a
    // parameter named `Key` was captured BOTH as @variable.parameter and as
    // @keyword.structure (`Table` as @keyword.type). The seven bare spellings
    // never had this. Demoting the three fixes the highlight as well as the
    // shape, and the patterns keep working at the real keyword sites because all
    // three rules are still referenced elsewhere in the grammar.
    // Every entry is a BARE kw(), never `$.x_keyword`. This rule is consumed as
    // `alias($.keyword_as_identifier, $.identifier)`, so the node claims to be a
    // plain `identifier` -- and an `identifier` is a leaf in all 5.9M other
    // instances. A named alternative here grows a child nothing else has. See
    // `.claude/rules/contextual-keywords.md`: which way a mixed choice unifies
    // is decided by what the OUTER node claims to be.
    keyword_as_identifier: $ => prec(-10, choice(
      kw('field'),
      kw('key'),
      kw('value'),
      kw('separator'),
      kw('dataset'),
      kw('type'),
      kw('version'),
      kw('action'),
      kw('table'),
      kw('assembly'),
      // `OptionMembers = Order,Invoice`: order_keyword is live at value start
      // since the order-first sorting_value arm, so a first member `Order`
      // lexes as the keyword and needs this route back to identifier.
      kw('order'),
      // Reported by a downstream consumer: `Filter: Codeunit "X";` failed to
      // parse. Sweeping all 151 named keyword rules as variable names found 23
      // that failed, and alc 18.0.37.11445 ACCEPTS 14 of them (each probed
      // individually, with a discriminating control). The reported word was one
      // symptom of a class -- the same short-list shape this release kept
      // finding.
      //
      // The other 9 alc genuinely REJECTS, and we must keep rejecting them:
      //   Actions AL0104 · Event AL0107 · Fieldgroups AL0104 · Internal AL0104
      //   Local AL0104 · Procedure AL0107 · Protected AL0104 · Trigger AL0162
      //   Var AL0104
      kw('filter'),
      kw('column'),
      kw('dataitem'),
      kw('elements'),
      kw('fields'),
      kw('keys'),
      kw('labels'),
      kw('layout'),
      kw('modify'),
      kw('rendering'),
      kw('requestpage'),
      kw('schema'),
      kw('views'),
      kw('analysisviews'),
    )),

    // Identifiers — Unicode-aware
    // AL's identifier rule is C#'s. Measured against alc 18.0.37.11445 with a
    // discriminating control on every probe:
    //
    //   start     Lu Ll Lt Lm Lo Nl _          (Mn, Cf, Nd, No all REJECTED)
    //   continue  start + Mn Mc Nd Pc Cf
    //
    // `\p{L}` covers Lu Ll Lt Lm Lo, so the start class adds only `\p{Nl}`
    // (U+2160 ROMAN NUMERAL ONE is a legal identifier start to alc), and the
    // continue class adds the four alc accepts and `\p{L}\p{N}` missed:
    // Mn (combining marks), Mc (spacing marks), Pc (connectors) and Cf (ZWNJ
    // and friends). Before this, `Oa<U+0301>k: Integer;` -- valid AL that alc
    // compiles -- shredded into an identifier plus an ERROR node.
    //
    // DELIBERATELY still broader than alc in two ways, per "parse structure,
    // don't validate": `\p{N}` keeps `No` (alc rejects `O<U+00B2>k`, AL0107),
    // and nothing here is capped to the BMP (alc rejects astral codepoints,
    // AL0183). Both are the parser accepting more than the compiler, which is
    // the safe direction and is recorded rather than closed.
    //
    // U+FEFF IS IN \p{Cf} AND IN `extras` AND IN the scanner's whitespace set,
    // all three deliberately, and it is NOT excluded here. Do not "simplify"
    // that by dropping U+FEFF from the class or from `extras`: each is
    // load-bearing in a different position, and both are pinned by fixtures.
    //   * alc ACCEPTS U+FEFF mid-identifier -- `O<U+FEFF>k: Integer;` compiles,
    //     as do U+200B, U+200C, U+200D, U+00AD, U+2060, U+061C. So excluding it
    //     would put us back to rejecting valid AL.
    //   * The two components do NOT split it. tree-sitter's longest match makes
    //     the identifier win, and src/scanner.c's read_word_ci consumes U+FEFF
    //     through this same generated table, so PROPERTY_NAME spans exactly the
    //     bytes the grammar's lexer would. Verified in six positions.
    //   * Consequence, and it is CORRECT: `begin<U+FEFF>` is an identifier, not
    //     a begin_keyword, so a BOM glued to a keyword breaks it. alc breaks the
    //     same way (AL0104; `codeunit<U+FEFF>` is AL0198). Before this widening
    //     we accepted those files with zero errors -- accepting what the
    //     compiler rejects. A BOM at file start and a BOM BETWEEN statements
    //     still parse cleanly, and alc accepts both.
    //
    // src/unicode_id.h MUST be regenerated whenever this line changes -- the
    // scanner reads those tables to decide where PROPERTY_NAME and
    // VAR_ATTRIBUTE_OPEN end, and a stale table makes the scanner disagree with
    // this regex. That drift is exactly what 586478a fixed.
    // `python tools/gen-unicode-id-table.py --check` fails loudly if it drifts.
    identifier: $ => token(/[\p{L}\p{Nl}_][\p{L}\p{N}\p{Mn}\p{Mc}\p{Pc}\p{Cf}_]*/u),

    quoted_identifier: $ => token(prec(10, seq(
      '"',
      repeat(choice(
        // No line end inside, a lone `\r` included (alc AL0361, issue #45)
        new RustRegex('[^"\\n\\r]+'),
        '""'  // Escaped double quote
      )),
      '"'
    ))),

    // Comments (including XML doc comments /// ...)
    // Ends at `\n` or a lone `\r` (alc does, issue #45) and takes the `\r` that ends it, so
    // a CRLF comment keeps its old range, `\r` included; `[^\r\n]*` alone would shift the
    // end of every CRLF comment by one byte.
    comment: $ => token(seq('//', /[^\r\n]*\r?/)),
    multiline_comment: $ => token(seq('/*', /[^*]*\*+([^/*][^*]*\*+)*/, '/')),

    // Literals
    string_literal: $ => token(
      choice(
        seq("'", "'"),
        seq(
          "'",
          repeat1(choice(
            new RustRegex("[^'\\n\\r]+"),  // no lone `\r` either (alc AL0360, issue #45)
            "''"
          )),
          "'"
        )
      )
    ),

    // Verbatim string literal: @'...' — allows newlines and backslash-continuations
    verbatim_string: $ => token(
      seq(
        "@'",
        repeat(choice(
          new RustRegex("[^']+"),
          "''"
        )),
        "'"
      )
    ),

    integer: $ => token(/\d+/),
  },
});
