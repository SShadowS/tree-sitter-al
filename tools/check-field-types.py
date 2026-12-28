#!/usr/bin/env python3
"""
check-field-types.py - Field-shape invariant checks for node-types.json

Asserts that specific grammar node fields have exactly the declared shape
(multiple + type set) in the generated src/node-types.json.

Why this exists: a field() call that wraps more than one grammar symbol
(e.g. field('sizes', seq($.integer, repeat(seq(',', $.integer))))) can leak
an unwanted anonymous token into the field's DECLARED type set. A parse-tree
diff (tree-harness) cannot catch this - it compares parsed output, and
node-types.json is a static declaration, not a parsed tree. This script checks
the declaration directly.

Two things are asserted per row:

  * `multiple` - whether the field may hold more than one node.
  * `anon`     - the EXACT set of anonymous (unnamed) members the field may
                 carry. This is the load-bearing check: a field that mixes
                 named and anonymous types is usually a separator or
                 terminator that leaked in because the field spanned a whole
                 seq. `anon=set()` means "this field must be free of
                 punctuation".
  * `required` - optionally, whether node-types.json must declare the field
                 required (every node carries it) or not. `None` skips it.
                 B7b-1 (spec 2026-10-07 section 4.1) makes host fields optional
                 where every item can sit in a conditional group; this pins it.
  * `types`    - optionally, the exact set of ALL member type names. Used
                 where the set is small and stable; `None` skips it, so that
                 adding an unrelated new value type to a large choice does not
                 produce a false failure and get this check switched off.

Every row carries a verdict, so the audit that produced it cannot be
re-litigated from memory:

  FIXED      - the shape was wrong and the grammar was corrected; the row
               asserts the corrected shape.
  DELIBERATE - the anonymous member is the value itself (an operator, a
               wildcard). Mixed on purpose; the row pins that intent.
  DEFERRED   - known imprecision, deliberately not fixed yet, with the reason
               and the cost of fixing recorded here rather than in a report.

To add a new invariant: append an Invariant(...) to FIELD_INVARIANTS below.

Usage:
    python tools/check-field-types.py
"""

import json
import sys
from collections import namedtuple
from pathlib import Path

NODE_TYPES_PATH = Path(__file__).parent.parent / 'src' / 'node-types.json'

Invariant = namedtuple(
    'Invariant',
    'node field multiple types anon verdict why required',
    defaults=(None,),
)


def inv(node, field, multiple, anon, verdict, why, types=None, required=None):
    return Invariant(node, field, multiple, types, anon, verdict, why, required)


# B7b-2 Phase C: the visible members of grammar.js `_continuation_operand` (an `_expression`
# without ternary and assignment expressions, plus the operand group) and of `_postfix_operand`
# (the receiver set of spec 3.4). Written out by hand from the grammar rules, not read from
# node-types.json, so a rule that drops or gains a member fails the rows that use them.
_LITERALS = {'integer', 'decimal', 'biginteger_literal', 'string_literal', 'verbatim_string',
             'boolean', 'date_literal', 'time_literal', 'datetime_literal'}
_RECEIVER = {'qualified_enum_value', 'database_reference', 'call_expression', 'member_expression',
             'subscript_expression', 'identifier', 'quoted_identifier', 'parenthesized_expression',
             'keyword_identifier', 'preproc_conditional_operand'} | _LITERALS
_CONT_OPERAND = (_RECEIVER - {'preproc_conditional_operand'}) | {
    'multiplicative_expression', 'additive_expression', 'comparison_expression', 'logical_expression',
    'in_expression', 'is_expression', 'as_expression', 'unary_expression', 'list_literal',
    'preproc_conditional_operand'}


FIELD_INVARIANTS = [
    # ---------------------------------------------------------------- FIXED
    # array[10,20] of Integer -- each size dimension must field its own
    # integer individually. field('sizes', seq(int, repeat(',', int))) wraps
    # the WHOLE comma-separated seq in one field, so the anonymous ','
    # leaked into the declared type set. Fixed in grammar.js's array_type
    # rule by fielding each $.integer on its own.
    inv('array_type', 'sizes', True, set(), 'FIXED',
        "',' leaked from a seq-spanning field; each size now fielded alone",
        types={'integer'}, required=False),

    # DataItemLink dotted form: DataItem.FieldName. field('value', seq(id,
    # '.', id)) wraps the WHOLE dotted seq in one field, so the anonymous
    # '.' leaked into the declared type set. Fixed in grammar.js's
    # link_value rule by fielding each identifier on its own.
    inv('link_value', 'value', True, set(), 'FIXED',
        "'.' leaked from a seq-spanning field; each name part now fielded alone",
        types={
            'biginteger_literal', 'boolean', 'database_reference', 'date_literal',
            'datetime_literal', 'decimal', 'filter_value', 'identifier', 'integer',
            'keyword_identifier', 'qualified_enum_value', 'quoted_identifier',
            'string_literal', 'time_literal',
            # B5b: const(-1) is ONE unary_expression(operator: '-', operand: numeric).
            'unary_expression',
        }),

    # where(A = const(-1)) -- the const value took no signed number, so `-1`
    # ERRORed (deferred-work 34). Fixed by reusing _const_numeric: sign and
    # magnitude are ONE unary_expression value, never `-` beside the number.
    inv('where_condition', 'value', False, set(), 'FIXED',
        "a signed const was an ERROR; it is now one unary_expression value",
        types={
            'biginteger_literal', 'boolean', 'database_reference', 'date_literal',
            'datetime_literal', 'decimal', 'filter_value', 'identifier', 'integer',
            'keyword_identifier', 'qualified_enum_value', 'quoted_identifier',
            'string_literal', 'time_literal', 'unary_expression',
        }),

    # chartpart(Name; Source) -- no rule until deferred-work 32. Both header
    # names are fielded alone, as in part_section / systempart_section.
    inv('chartpart_section', 'name', False, set(), 'FIXED',
        "chartpart had no rule; its header names are fielded alone",
        types={'identifier', 'quoted_identifier'}),
    inv('chartpart_section', 'source', False, set(), 'FIXED',
        "chartpart had no rule; its header names are fielded alone",
        types={'identifier', 'quoted_identifier'}),

    # Implementation = "IFace" = "Impl" -- one entry is also a complete
    # comparison, so property_expression parsed the single-entry form and
    # implementation_value only ever modelled the comma-separated one (issue
    # #20; 421 of 442 BC.History sites). Fixed in grammar.js by prec.dynamic on
    # implementation_value plus the `implementation_names` reserved set, which
    # keeps `Visible = HideActions = false;` a comparison. Both fields are one
    # name each; the type set is pinned so a widening (a boolean, say) fails
    # here rather than in a consumer. Issue #47: a name may be namespace-qualified.
    inv('implementation_value', 'interface', False, set(), 'FIXED',
        'single-entry mapping now reaches implementation_value (issue #20)',
        types={'identifier', 'quoted_identifier', 'qualified_name'}),
    inv('implementation_value', 'implementation', False, set(), 'FIXED',
        'single-entry mapping now reaches implementation_value (issue #20)',
        types={'identifier', 'quoted_identifier', 'qualified_name'}),

    # case ... else body: field('body', repeat($._statement)) fielded EACH
    # statement in the repeat individually, so 'body' was multiple:true and
    # broke the single-node body invariant the textobject queries rely on
    # (issue #19). Fixed in grammar.js's case_else_branch rule by wrapping
    # the repeat in $.statement_block, matching repeat_statement's shape.
    #
    # The type set narrowed from {code_block, statement_block} to
    # {statement_block} when `code_block` became a statement (bare `begin … end;`
    # support). `case_else_branch` used to carry its own `code_block` arm beside
    # the `statement_block` one, so `else begin … end;` gave `body: code_block`
    # while `else A; B;` gave `body: statement_block` -- ONE field, TWO shapes a
    # consumer had to handle. Once `code_block` is reachable through
    # `_statement_inner`, `statement_block` subsumes that arm and it is dead: it
    # cannot be selected by static prec OR prec.dynamic, because it is
    # unreachable rather than losing a tie. Verified by corpus edge census --
    # 251 `case_else_branch.body -> code_block` edges became
    # `-> statement_block`, and 910 of 912 edge kinds were untouched.
    #
    # This is the invariant TIGHTENING, not weakening: `multiple` is still False
    # (which is what issue #19 actually depends on) and the field now has ONE
    # type where it had two.
    inv('case_else_branch', 'body', False, set(), 'FIXED',
        'single-node body invariant for textobject queries (issue #19)',
        types={'statement_block'}),

    # -- Task 17: dotted references -----------------------------------------
    # All seven below fielded the shared hidden rule `_namespaced_or_simple_ref`
    # as one unit, so on `Record System.Reflection.Field` a consumer calling
    # children_by_field_name('reference') got back
    #   [System, '.', Reflection, '.', Field]
    # -- the separators inherited the field. Verified reachable at runtime with
    # a TSTreeCursor walk (the mechanism children_by_field_name uses), not just
    # declared: tree-sitter's --cst/--xml output cannot show fields on
    # anonymous nodes, and the query engine reports only the first name part,
    # so neither tool can settle this.
    #
    # Fixed by grammar.js's namespacedRefFielded() helper plus one hidden
    # variant per distinct field name, so every name part carries the field
    # individually and the '.' carries nothing.
    inv('record_type', 'reference', True, set(), 'FIXED',
        "'.' separator inherited the field from a seq-spanning field",
        types={'identifier', 'integer', 'quoted_identifier'}),
    inv('dotnet_type', 'reference', True, set(), 'FIXED',
        "'.' separator inherited the field from a seq-spanning field",
        types={'identifier', 'integer', 'quoted_identifier', 'string_literal'}),
    inv('object_reference_type', 'reference', True, set(), 'FIXED',
        "'.' separator inherited the field from a seq-spanning field",
        types={'identifier', 'integer', 'quoted_identifier'}),
    inv('simple_table_relation', 'target', False, set(), 'FIXED',
        "B5: one qualified_name target, as alc's ParseQualifiedName; was a 'table' field on "
        "every segment plus a member_expression escape",
        types={'qualified_name'}),
    inv('report_dataitem', 'table_name', True, set(), 'FIXED',
        "'.' separator inherited the field from a seq-spanning field",
        types={'identifier', 'integer', 'quoted_identifier'}),
    inv('query_dataitem', 'table_name', True, set(), 'FIXED',
        "'.' separator inherited the field from a seq-spanning field",
        types={'identifier', 'integer', 'quoted_identifier'}),

    # CalcFormula = - sum(...) -- `_calc_formula_expression` carried a
    # `seq('-', $.aggregate_formula)` branch. Being hidden, the '-' landed as a
    # direct child of `property` and inherited the `value` field, so
    # children_by_field_name('value') returned ['-', aggregate_formula].
    # Fixed by absorbing the optional sign into `aggregate_formula` itself, so
    # the value is one node. Deliberately NOT done by introducing a
    # `negated_aggregate_formula` node type: a new node type risks an
    # unhandled-variant panic in the owned-IR consumer, and this fix adds none.
    # `types` is not pinned -- this is a 30-member choice of every legal
    # property value, and pinning it would fail on unrelated additions.
    #
    # multiple=False since grammar finding G5: the last rule that fielded the
    # value twice was `_property_value_with_split` (`_expression tail`, both
    # under `value`); it is now aliased to ONE property_expression. It was
    # multiple=True until then, and before G1 `table_relation_property` (now
    # `_property_with_terminator_in_if`) also fielded its value twice.
    inv('property', 'value', False, set(), 'FIXED',
        "'-' of a negated CalcFormula inherited the value field"),
    # B11: a run of whole-value groups. Several groups, one value per configuration
    # (spec 3.3). property.value stays single (its pin above is unchanged).
    inv('preproc_conditional_property_value_sequence', 'value', True, set(), 'FIXED',
        "a run of whole-value groups is one sequence node, never sibling property values",
        types={'preproc_conditional_property_value'}),

    # ----------------------------------------------------------- DELIBERATE
    # The four `operator` fields are purely anonymous: the operator token IS
    # the value, so there is no named node to hold and nothing to fix. They do
    # not show up in the "mixes named and anonymous" audit query at all (it
    # requires a named member too), which is exactly why they are pinned here
    # -- an edit that gave `operator` a named member would otherwise pass the
    # audit unnoticed. `multiple: False` says one operator per node.
    inv('additive_expression', 'operator', False, {'+', '-'}, 'DELIBERATE',
        'operator token IS the value; purely anonymous by design',
        types={'+', '-'}),
    inv('multiplicative_expression', 'operator', False, {'*', '/', 'div', 'mod'},
        'DELIBERATE', 'operator token IS the value; purely anonymous by design',
        types={'*', '/', 'div', 'mod'}),
    inv('logical_expression', 'operator', False, {'and', 'or', 'xor'},
        'DELIBERATE', 'operator token IS the value; purely anonymous by design',
        types={'and', 'or', 'xor'}),
    inv('unary_expression', 'operator', False, {'+', '-', 'not'},
        'DELIBERATE', 'operator token IS the value; purely anonymous by design',
        types={'+', '-', 'not'}),

    # B7b-2 Phase A (spec 5.3, 6.2): the continuation operators of a tail and
    # an operand prefix. The anonymous members are the operator tokens (as on
    # the binary rules); `in`/`is`/`as` are the named keyword nodes, from the
    # tail's typed continuation arms and the typed in/is/as prefixes. Multiple:
    # one per continuation. A tail may hold only nested groups, so its
    # `operator` and `operand` are optional; a prefix arm always has both.
    inv('preproc_conditional_expression_tail', 'operator', True,
        {'*', '+', '-', '/', 'and', 'div', 'mod', 'or', 'xor'}, 'DELIBERATE',
        'operator token IS the value; in/is/as keyword nodes (B7b-2 5.3)',
        types={'*', '+', '-', '/', 'and', 'div', 'mod', 'or', 'xor',
               'as_keyword', 'comparison_operator', 'in_keyword', 'is_keyword'},
        required=False),
    inv('preproc_conditional_expression_tail', 'operand', True, set(), 'FIXED',
        'one operand per continuation, never punctuation (B7b-2 recursive tail)',
        required=False),
    inv('preproc_operand_prefix', 'operator', True,
        {'*', '+', '-', '/', 'and', 'div', 'mod', 'not', 'or', 'xor'}, 'DELIBERATE',
        'operator token IS the value; in/is/as from the typed prefixes (B7b-2 6.2); '
        'not from a unary-only arm (item 61)',
        types={'*', '+', '-', '/', 'and', 'div', 'mod', 'not', 'or', 'xor',
               'as_keyword', 'comparison_operator', 'in_keyword', 'is_keyword'},
        required=True),
    inv('preproc_operand_prefix', 'operand', True, set(), 'FIXED',
        'at most one operand per arm, never punctuation (B7b-2 typed prefixes); '
        'a unary-only arm has none, so a prefix of only such arms has no operand (item 61)',
        required=False),

    # `Permissions = tabledata * = RIMD` -- the wildcard IS the table name, so
    # an anonymous member in this field's type set is correct, exactly as for
    # the `operator` fields on the expression rules. The '.' that also used to
    # appear here was a real defect and is fixed above; the '*' stays.
    inv('tabledata_permission', 'table_name', True, {'*'}, 'DELIBERATE',
        "'*' wildcard IS the table name, like an operator field",
        types={'*', 'identifier', 'integer', 'quoted_identifier'}),

    # -- Task 17: statement bodies and branches ------------------------------
    # The 14 rows below all used to carry a ';'. Root cause was single and
    # shared: `_statement` is `seq(choice(...23 statements...), optional(';'))`
    # and is hidden, so ANY `field(X, $._statement)` spanned the terminator.
    # The ';' was never inside the statement node -- it was a loose sibling
    # that inherited the field.
    #
    # Reachable at runtime, not merely declared: before the fix, a TSTreeCursor
    # walk of `while i > 0 do i := 2;` showed children_by_field_name('body')
    # returning [assignment_statement, ';'] -- two nodes, multiple:true. Note
    # that `tree-sitter parse -c` CANNOT show this, because it does not print
    # field names on anonymous nodes at all (see the note on the dotted
    # references above); the cursor is the only instrument that settles it.
    #
    # Fixed by splitting `_statement` into `_statement_inner` plus its
    # terminator, and giving every body/branch position its own field via
    # fieldedStatement(), so the ';' stays outside the field. All 14 are now
    # `multiple: False` with a single named node, matching the
    # `case_else_branch.body` invariant above (issue #19) -- previously one
    # construct honoured that invariant and fourteen siblings contradicted it.
    #
    # No parse tree moved: this only drops a field label from a ';' that was
    # already there. `multiple=False` is the load-bearing half of each row --
    # it is what the textobject queries depend on.
    inv('case_branch', 'body', False, set(), 'FIXED',
        "single-node body; ';' no longer inherits the field"),
    inv('for_statement', 'body', False, set(), 'FIXED',
        "single-node body; ';' no longer inherits the field"),
    inv('foreach_statement', 'body', False, set(), 'FIXED',
        "single-node body; ';' no longer inherits the field"),
    inv('if_statement', 'then_branch', False, set(), 'FIXED',
        "single-node branch; ';' no longer inherits the field"),
    inv('if_statement', 'else_branch', False, set(), 'FIXED',
        "single-node branch; ';' no longer inherits the field"),
    inv('preproc_guarded_statement', 'then_branch', False, set(), 'FIXED',
        "single-node branch; ';' no longer inherits the field"),
    inv('preproc_split_case_branch', 'body', False, set(), 'FIXED',
        "single-node body; ';' no longer inherits the field"),
    inv('preproc_split_case_extended', 'body', False, set(), 'FIXED',
        "single-node body; ';' no longer inherits the field"),
    # Issue #44 F2: one name and one source per arm (multiple); the shared body is single.
    inv('preproc_split_part', 'name', True, set(), 'FIXED',
        "one name per #if/#elif/#else header; the header's ';' stays unfielded",
        types={'identifier', 'quoted_identifier'}, required=True),
    # Issues #49/#51: a part source may be qualified or a page number.
    inv('preproc_split_part', 'source', True, set(), 'FIXED',
        "one source per #if/#elif/#else header; the header's ';' stays unfielded",
        types={'identifier', 'quoted_identifier', 'qualified_name', 'integer'}, required=True),
    inv('preproc_split_part', 'body', False, set(), 'FIXED',
        "single shared body after #endif; absent when the braces are empty",
        types={'declaration_body'}, required=False),
    # Issue #52: one name per head-form arm (one shared in the tail form); one
    # attribute_arguments per arm (tail form after the name) or shared (head form).
    inv('preproc_split_attribute', 'name', True, set(), 'FIXED',
        "one name per #if/#elif/#else arm in the head form, one shared in the tail form",
        types={'identifier'}, required=True),
    inv('preproc_split_attribute', 'arguments', True, set(), 'FIXED',
        "a `(args)` completing an attribute cut after its name, per arm or shared",
        types={'attribute_arguments'}, required=False),
    inv('preproc_split_if_statement', 'then_branch', False, set(), 'FIXED',
        "single-node branch; ';' no longer inherits the field"),
    inv('preproc_split_if_statement', 'else_branch', False, set(), 'FIXED',
        "single-node branch; ';' no longer inherits the field"),
    # multiple=True here is correct and unrelated to the ';' defect: this rule
    # has three separate then_branch positions (the base #if plus its #elif and
    # #else header variants), so one node legitimately carries the field more
    # than once. What matters is that the anonymous ';' is gone.
    inv('preproc_split_if_else_statement', 'then_branch', True, set(), 'FIXED',
        "';' no longer inherits the field (multiple: one per #if/#elif/#else header)"),
    inv('preproc_split_if_else_statement', 'else_branch', False, set(), 'FIXED',
        "single-node branch; ';' no longer inherits the field"),
    inv('while_statement', 'body', False, set(), 'FIXED',
        "single-node body; ';' no longer inherits the field"),
    inv('with_statement', 'body', False, set(), 'FIXED',
        "single-node body; ';' no longer inherits the field"),

    # -- G6: the whole-property-value conditional ---------------------------
    # `Caption = #if X 'a'; #else 'b'; #endif` used to be aliased to
    # preproc_conditional_table_relation with unfielded arms. It is now
    # preproc_conditional_property_value, and each nonempty arm is
    # `seq(field('value', $._property_value), optional(';'))`: the field wraps
    # the value ONLY, so the arm's ';' must never inherit it. multiple=True is
    # one value per #if/#elif/#else ARM (the preproc_split_if_else_statement
    # then_branch shape above), never two values in one arm; `property.value`
    # above stays multiple=False. `types` is not pinned, for the reason given
    # at `property.value`: it is every visible `_property_value` kind.
    inv('preproc_conditional_property_value', 'value', True, set(), 'FIXED',
        "one value per arm; the arm's ';' stays outside the field (G6)"),

    # -- B4 (G9): name-keyed pair lists --------------------------------------
    # The 13 ML properties and Namespaces are keyed by name in the scanner, so
    # a one-pair value reaches its list instead of a comparison. Each pair has
    # exactly one name-role field and one string-role field (spec
    # 2026-10-01-pair-list-property-keying-design.md section 4). The '='
    # between them must never inherit either field.
    inv('namespace_pair', 'prefix', False, set(), 'FIXED',
        'one prefix name per Namespaces pair (B4)',
        types={'identifier', 'quoted_identifier'}, required=True),
    inv('namespace_pair', 'uri', False, set(), 'FIXED',
        'one URI string per Namespaces pair (B4)',
        types={'string_literal'}, required=True),
    inv('ml_value_pair', 'language', False, set(), 'FIXED',
        'one language name per ML pair; pinned as it stood when B4 keyed the ML names',
        types={'identifier', 'quoted_identifier'}),

    # -- the `required` dimension (B7b-1, spec 2026-10-07 section 4.1) ---------
    # The two namespace_pair rows above pin a known required field; this row
    # pins a known optional one: an empty `{ }` emits no body node (issue #19).
    inv('page_declaration', 'body', False, set(), 'DELIBERATE',
        'an empty `{ }` emits no declaration_body, so body is optional (issue #19)',
        types={'declaration_body'}, required=False),

    # -- B7b-1: strict conditional lists (spec 2026-10-07 section 4.1) ---------
    # An item inside a #if arm is fielded on the group node with the host's item
    # field name; the separator stays outside every field. Groups may be empty or
    # hold only groups, so the group's field is never required, and the host's
    # field is no longer required where every item can sit in a group.
    # Issue #36: a namespace-qualified interface is ONE qualified_name node per entry.
    inv('preproc_conditional_implements', 'interface', True, set(), 'FIXED',
        'one interface per raw item in an arm; the , stays outside the field (B7b-1); qualified name one node (#36)',
        types={'identifier', 'quoted_identifier', 'qualified_name'}, required=False),
    inv('implements_clause', 'interface', True, set(), 'FIXED',
        'raw interfaces outside a group; optional since every item can sit in a group (B7b-1); qualified name one node (#36)',
        types={'identifier', 'quoted_identifier', 'qualified_name'}, required=False),
    # Issue #43: `extends` takes a strict conditional list of qualified-or-plain parents (B7b-1,
    # as implements): optional on the host since every parent can sit in a group.
    inv('interface_declaration', 'extends_interface', True, set(), 'FIXED',
        'raw parents outside a group; optional since every parent can sit in a group (B7b-1); qualified name one node (#43)',
        types={'identifier', 'quoted_identifier', 'qualified_name'}, required=False),
    inv('preproc_split_declaration', 'extends_interface', True, set(), 'FIXED',
        'the parents of each interface header arm, as on interface_declaration (#46)',
        types={'identifier', 'quoted_identifier', 'qualified_name'}, required=False),
    inv('preproc_split_declaration', 'body', False, set(), 'FIXED',
        'an all-interface header group has an interface body, any other the plain one (#46)',
        types={'declaration_body', 'interface_body'}, required=False),
    inv('preproc_conditional_extends', 'extends_interface', True, set(), 'FIXED',
        'one parent per raw item in an arm; the , stays outside the field (B7b-1); qualified name one node (#43)',
        types={'identifier', 'quoted_identifier', 'qualified_name'}, required=False),
    inv('profileextension_declaration', 'base_object', False, set(), 'FIXED',
        'a dotted profile base is one qualified_name node, a single name stays plain (item 70, as #36)',
        types={'identifier', 'quoted_identifier', 'qualified_name', 'preproc_conditional_base_object'}),
    inv('tableextension_declaration', 'base_object', False, set(), 'FIXED',
        'one base: a name, a number, or a #if group holding one base per arm',
        types={'identifier', 'quoted_identifier', 'qualified_name', 'integer', 'preproc_conditional_base_object'}),
    *[inv(d, 'object_name', False, set(), 'FIXED',
          'one name, or a #if group holding one name per arm',
          types={'identifier', 'quoted_identifier', 'preproc_conditional_object_name'})
      for d in ('table_declaration', 'tableextension_declaration', 'interface_declaration')],
    inv('preproc_conditional_object_name', 'object_name', True, set(), 'FIXED',
        'one name per arm', types={'identifier', 'quoted_identifier'}, required=True),
    inv('preproc_conditional_base_object', 'base_object', True, set(), 'FIXED',
        'one base per arm',
        types={'identifier', 'quoted_identifier', 'qualified_name', 'integer'}),
    # field_list is UNFIELDED (spec 4.1): its items, raw or inside an arm of
    # preproc_conditional_field_list_items, carry no field, so the group has no
    # item row. What the change pins is the hosts' `fields` field: optional on
    # addlast only (alc accepts `addlast(DropDown; )`, B7b-1 Task 6), still
    # required where alc rejects an empty list (AL0306) and on addfirst.
    inv('addlast_fieldgroup_modification', 'fields', False, set(), 'FIXED',
        'one field_list, absent for the empty list alc accepts (B7b-1 Task 6)',
        types={'field_list'}, required=False),
    inv('key_declaration', 'fields', False, set(), 'FIXED',
        'one field_list; an empty key list is AL0306, so the field stays required (B7b-1)',
        types={'field_list'}, required=True),
    inv('fieldgroup_declaration', 'fields', False, set(), 'FIXED',
        'one field_list; an empty fieldgroup list is AL0306, so the field stays required (B7b-1)',
        types={'field_list'}, required=True),
    inv('addfirst_fieldgroup_modification', 'fields', False, set(), 'FIXED',
        'one field_list; addfirst is not widened to an empty list (B7b-1)',
        types={'field_list'}, required=True),
    # move*: the element list after the fixed `;` (B7b-1 Task 8). B7b-3 Task 8
    # (spec 5.2): a header group (routes 2-3, preproc_conditional_move_args) may
    # replace the target, so `target` stays single but is optional: route 1 and
    # route 2 field one raw target, route 3 none. Route-specific absence (no
    # `element` on routes 2-3, `target` only on route 2's first name) is checked
    # per instance (fixtures, test_move_args_incremental.py, the oracle).
    inv('preproc_conditional_move_elements', 'element', True, set(), 'FIXED',
        'one element per raw item in an arm; the , stays outside the field (B7b-1)',
        types={'identifier', 'quoted_identifier'}, required=False),
    *[inv(f'{m}_modification', 'element', True, set(), 'FIXED',
          'raw elements outside a group; optional since every element can sit in a group (B7b-1)',
          types={'identifier', 'quoted_identifier'}, required=False)
      for m in ('moveafter', 'movebefore', 'movefirst', 'movelast')],
    *[inv(f'{m}_modification', 'target', False, set(), 'FIXED',
          'one raw target on routes 1-2, none on route 3, never inside a group (B7b-3 spec 5.2)',
          types={'identifier', 'quoted_identifier'}, required=False)
      for m in ('moveafter', 'movebefore', 'movefirst', 'movelast')],
    # array[...] of T: the dimension list between [ and ] (B7b-1 Task 9). array_type.sizes
    # (FIXED row above) is optional since every dimension can sit in a group.
    inv('preproc_conditional_array_dimensions', 'sizes', True, set(), 'FIXED',
        'one dimension per raw item in an arm; the , stays outside the field (B7b-1)',
        types={'integer'}, required=False),
    inv('array_type', 'element_type', False, set(), 'FIXED',
        'one element type after `of`, never inside a group (B7b-1 Task 9)',
        types={'type_specification'}, required=True),
    # [Attr(a, b)] (B7b-1 Task 10): attribute_argument_list is UNFIELDED (spec 4.1), raw
    # or inside an arm of preproc_conditional_attribute_args, so the group has no item row.
    # What the change pins is the field above it: `arguments` stays one optional
    # attribute_arguments (`[A]` has none; `[A()]` has one with no attribute_argument_list).
    inv('attribute_content', 'arguments', False, set(), 'FIXED',
        'one attribute_arguments, absent for `[A]`; the list inside stays unfielded (B7b-1 Task 10)',
        types={'attribute_arguments'}, required=False),
    inv('attribute_content', 'name', False, set(), 'FIXED',
        'one attribute name before the arguments, never inside a group (B7b-1 Task 10)',
        types={'identifier'}, required=True),
    # (A: T; B: T) (B7b-1b, deferred item 46): parameter_list is UNFIELDED, raw or inside an arm
    # of preproc_conditional_parameters, so the group has no item row. What it pins is the
    # host field: one optional parameter_list (`P()` has none; a list that is one group is one).
    *[inv(h, 'parameters', False, set(), 'FIXED',
          'one parameter_list, absent for `()`; the parameters inside stay unfielded (B7b-1b)',
          types={'parameter_list'}, required=False)
      for h in ('procedure', 'event_declaration', 'interface_procedure', 'trigger_declaration')],
    # Issue #44 (F4): a group in the modifier slot is an unfielded child of `procedure`; each arm
    # carries the slot's field. `procedure.modifier` stays one procedure_modifier, never a group.
    inv('preproc_conditional_modifier', 'modifier', True, set(), 'FIXED',
        'each arm is one procedure_modifier (issue #44 F4)', types={'procedure_modifier'}),
    inv('procedure', 'modifier', False, set(), 'FIXED',
        'one procedure_modifier; a group in the slot is an unfielded child (issue #44 F4)',
        types={'procedure_modifier'}),
    # A, B: T; (B7b-1 Task 11): the name list up to the `:`. variable_declaration.name is
    # optional now since every name can sit in a group (`#if X A, B #endif : T;`); `type`
    # stays one required node after the `:`, never inside a group.
    # B7b-1d (deferred item 46): a label's text may sit in a value-slot group, so `value`
    # is optional on the host and multiple on the group (one per arm); the attribute
    # fields keep their flat shape in the report-label group.
    inv('label_declaration', 'value', False, set(), 'FIXED',
        'one text outside a group; optional since the text can sit in a group (B7b-1d)',
        types={'string_literal', 'verbatim_string'}, required=False),
    *[inv('preproc_conditional_report_label_attributes', f, True, set(), 'FIXED',
          f'{f} in an arm, flat as on label_declaration (B7b-1d)', types=t, required=False)
      for f, t in (('value', {'string_literal', 'verbatim_string'}), ('comment', {'string_literal'}),
                   ('locked', {'boolean'}), ('maxlength', {'integer'}))],
    inv('preproc_conditional_label_attributes', 'value', True, set(), 'FIXED',
        'the text of a label variable in an arm (B7b-1d)',
        types={'string_literal', 'verbatim_string'}, required=False),
    inv('preproc_conditional_var_names', 'name', True, set(), 'FIXED',
        'one name per raw item in an arm; the , stays outside the field (B7b-1)',
        types={'identifier', 'quoted_identifier'}, required=False),
    inv('variable_declaration', 'name', True, set(), 'FIXED',
        'raw names outside a group; optional since every name can sit in a group (B7b-1 Task 11)',
        types={'identifier', 'quoted_identifier'}, required=False),
    inv('variable_declaration', 'type', False, set(), 'FIXED',
        'one type after the `:`, never inside a group (B7b-1 Task 11)',
        types={'basic_type', 'type_specification'}, required=True),
    # A parenless call is a bare name in statement position (B7b-3 spec 3.1): one
    # callee, always present; the `;` belongs to the host route, never to the field.
    inv('call_statement', 'function', False, set(), 'FIXED',
        'one callee name; the call owns no ; (B7b-3)',
        types={'identifier', 'quoted_identifier'}, required=True),
    # B7b-3 Task 6 (spec 4.1-4.2): a case group's arm holds branches, a lone `;` as
    # empty_statement (the `;` of the preceding branch in that configuration) and nested
    # groups; the decoration before a branch's own `;` is an UNFIELDED child of the branch,
    # so case_branch gains no field and its children are exactly these two.
    inv('preproc_conditional_case', '<children>', True, set(), 'FIXED',
        'arm items: branches, empty_statement (an arm `;`), nested groups, the case else (B7b-3)',
        types={'case_branch', 'case_else_branch', 'empty_statement', 'preproc_conditional_case',
               'preproc_if', 'preproc_elif', 'preproc_else', 'preproc_endif'}, required=True),
    # Deferred item 22: the case's else is case_body's LAST member, never a child of
    # case_statement, so plain and conditional else share one container (with the branches).
    inv('case_body', '<children>', True, set(), 'FIXED',
        'branches, groups, a `;` after a group (item 47), the split forms, and the case else (item 22)',
        types={'case_branch', 'case_else_branch', 'empty_statement', 'preproc_conditional_case',
               'preproc_split_case_extended', 'preproc_split_open_statement'}, required=True),
    inv('case_statement', '<children>', True, set(), 'FIXED',
        'keywords and expression-region groups only: no case_else_branch (item 22 moved it into case_body)',
        types={'case_keyword', 'of_keyword', 'end_keyword', 'preproc_conditional_expression_tail',
               'preproc_operand_prefix'}, required=True),
    inv('case_branch', '<children>', True, set(), 'FIXED',
        'unfielded: the split branch, pattern groups, the decoration before the own `;` (B7b-3), '
        'and leading operand prefixes before a pattern (B7b-2 Phase C, spec 6.3), the directive-only groups '
        'before the body (deferred item 67); fields stay pattern+body',
        types={'preproc_split_case_branch', 'preproc_conditional_case_patterns', 'preproc_conditional_case',
               'preproc_operand_prefix', 'preproc_conditional_statement'},
        required=False),

    # B7b-2 Phase C (spec 6.1, 6.2, 3.4): the widened fields. An operand group takes the field of
    # the position it fills, so every `_continuation_operand` slot gains preproc_conditional_operand
    # and stays ONE required value (the group is one node; its arms carry `operand`). A slot that
    # lost the group, or a group that leaked its arms' fields into the host, fails here.
    *[inv(node, fld, False, set(), 'FIXED',
          'one operand; an operand group is one node in the slot (B7b-2 6.1)',
          types=_CONT_OPERAND, required=True)
      for node, fld in (
          ('additive_expression', 'left'), ('additive_expression', 'right'),
          ('multiplicative_expression', 'right'), ('comparison_expression', 'right'),
          ('logical_expression', 'right'), ('unary_expression', 'operand'),
          ('in_expression', 'left'), ('as_expression', 'left'), ('is_expression', 'left'),
          # Task 10 fix round 1 (review M2): the lefts and the ternary condition hold a group too.
          ('multiplicative_expression', 'left'), ('comparison_expression', 'left'),
          ('logical_expression', 'left'), ('ternary_expression', 'condition'))],
    # Slots whose expression may also be a ternary or an assignment expression (`_expression`
    # roots): the same set plus those two, the group included (review M2).
    *[inv(node, fld, False, set(), 'FIXED',
          'one expression; an operand group is one node in the slot (B7b-2 6.1)',
          types=_CONT_OPERAND | {'ternary_expression', 'assignment_expression'}, required=True)
      for node, fld in (('ternary_expression', 'else_value'), ('range_expression', 'right'))],
    # A case pattern holds no operand group directly: a group of patterns is
    # preproc_conditional_case_patterns (row 8b), and a group starting a pattern sits inside
    # the pattern's binary (rows 7, 7'). Pinned so a direct group pattern shows up (review M2).
    inv('case_branch', 'pattern', True, set(), 'FIXED',
        'patterns: operands or ranges, never a bare operand group (B7b-2 5.4 rows 7, 8b)',
        types=(_CONT_OPERAND - {'as_expression', 'is_expression', 'list_literal',
                                'preproc_conditional_operand'}) | {'range_expression'}, required=False),
    # The receiver set (spec 3.4): postfix-safe atoms or the receiver group; no binary, unary,
    # list or ternary object (all were statically dead), so a group arm cannot cross the postfix.
    *[inv(node, 'object', False, set(), 'FIXED',
          'postfix-safe atom or receiver group (B7b-2 3.4, Phase C _postfix_operand)',
          types=_RECEIVER, required=True)
      for node in ('member_expression', 'subscript_expression')],
    inv('assignment_statement', 'left', False, set(), 'FIXED',
        'assignment target: postfix-safe atom without literals, or a receiver group (B7b-2 Phase C _assign_target)',
        types=_RECEIVER - _LITERALS, required=True),
    # Typed rights (spec 6.2): the right's own kind or the (general) operand group.
    inv('in_expression', 'right', False, set(), 'FIXED',
        'a list literal or a general operand group; the arms are NOT checked to be lists '
        '(`a in #if X b #else c #endif` over-accepts, user ruling, execution amendments Task 10)',
        types={'list_literal', 'preproc_conditional_operand'}, required=True),
    *[inv(node, 'right', False, set(), 'FIXED',
          'a type or an operand group (B7b-2 6.2; arms are expressions, execution amendments Task 10)',
          types={'type_specification', 'preproc_conditional_operand'}, required=True)
      for node in ('as_expression', 'is_expression')],
    # The group's own field: one `operand` per arm (and per continuation item after a nested
    # tail, as on the tail), never punctuation, never optional.
    inv('preproc_conditional_operand', 'operand', True, set(), 'FIXED',
        'one operand per arm (B7b-2 6.1); continuation items after a nested tail add theirs',
        types=_CONT_OPERAND | {'type_specification'}, required=True),

    # B7b-2 Phase B (spec 5.1 table): the region roots are hidden `_region_root_<field>`
    # rules whose two arms both carry the field, so each slot keeps ONE required value; the
    # tail beside it is an unfielded child. A root rule that dropped the field from its tail
    # arm would make the field optional; one that fielded the tail would make it multiple.
    *[inv(node, fld, False, set(), 'FIXED',
          'one value per region root; the tail is an unfielded sibling (B7b-2 Phase B); '
          'an operand group can stand there (Phase C, review M2)',
          types=_CONT_OPERAND | {'ternary_expression', 'assignment_expression'}, required=True)
      for node, fld in (
          ('repeat_statement', 'condition'), ('if_statement', 'condition'),
          ('while_statement', 'condition'), ('case_statement', 'expression'),
          ('preproc_split_case_statement_end', 'expression'), ('for_statement', 'start'),
          ('for_statement', 'end'), ('foreach_statement', 'iterable'), ('with_statement', 'record'),
          ('range_expression', 'left'), ('ternary_expression', 'then_value'),
          ('subscript_expression', 'index'))],
    # The same fields at the hosts whose shape differs from one-required-value: the exit
    # value is optional; the split-if heads' `condition` reaches each host through
    # `_region_root_condition` once per head (multiple where a host has several heads,
    # optional where a head is in an optional branch). Shapes as at the Phase A base: the
    # hidden root must not change any of them. query_coverage skips fields inside hidden
    # rules, so these rows are what checks the hosts' fields now (Task 7 fix round 1).
    *[inv(node, fld, multiple, set(), 'FIXED',
          'region-root field keeps its pre-Phase-B shape; the tail is an unfielded sibling (B7b-2 Phase B)',
          required=required)
      for node, fld, multiple, required in (
          ('exit_statement', 'return_value', False, False),
          ('preproc_guarded_statement', 'condition', False, True),
          ('preproc_split_if_begin_asymmetric', 'condition', False, True),
          ('preproc_split_if_then_begin', 'condition', False, True),
          ('preproc_split_procedure_body', 'condition', False, False),
          ('preproc_split_if_statement', 'condition', True, True),
          ('preproc_split_if_else_statement', 'condition', True, True),
          ('preproc_split_if_begin_else', 'condition', True, True),
          ('preproc_split_if_then_begin_else_shared', 'condition', True, True),
          ('preproc_split_else_begin_over_endif', 'condition', True, False),
          ('preproc_split_open_statement', 'condition', True, False))],
    # The parenthesized inner is unfielded; since Phase B its tail is a second child.
    inv('parenthesized_expression', '<children>', True, set(), 'FIXED',
        'the inner expression, then an optional tail (B7b-2 Phase B region root)', required=True),

    # Issue #44 (F3): one header per arm (and a nested group may stand for an arm), so the
    # header fields repeat and are optional; `body` is each arm's own properties plus the
    # shared rest after #endif.
    *[inv(node, field, True, set(), 'FIXED',
          'a field header per arm: several, and an arm may be a nested group',
          types=types, required=False)
      for node in ('preproc_split_table_field_open', 'preproc_conditional_table_field_open')
      for field, types in (('id', {'integer'}), ('name', {'identifier', 'quoted_identifier'}),
                           ('type', {'type_specification'}), ('body', {'declaration_body'}))],
]


def load_node_types():
    if not NODE_TYPES_PATH.exists():
        print(f"ERROR: {NODE_TYPES_PATH} not found -- run `tree-sitter generate` first.",
              file=sys.stderr)
        sys.exit(1)
    return json.loads(NODE_TYPES_PATH.read_text(encoding='utf-8'))


def find_node(node_types, node_type):
    matches = [n for n in node_types if n.get('type') == node_type]
    return matches[0] if matches else None


def check(node_types, want):
    """Return an error string describing the violation, or None if it holds."""
    node = find_node(node_types, want.node)
    if node is None:
        return f"node type '{want.node}' not found in node-types.json"

    # '<children>' checks the node's unfielded children the same way as a field.
    field = node.get('children') if want.field == '<children>' else node.get('fields', {}).get(want.field)
    if field is None:
        return f"'{want.node}' has no field '{want.field}'"

    problems = []

    actual_multiple = field.get('multiple')
    if actual_multiple != want.multiple:
        problems.append(f"multiple={actual_multiple!r}, expected {want.multiple!r}")

    if want.required is not None and field.get('required') != want.required:
        problems.append(f"required={field.get('required')!r}, expected {want.required!r}")

    members = field.get('types', [])

    actual_anon = {t['type'] for t in members if not t.get('named')}
    if actual_anon != want.anon:
        extra = actual_anon - want.anon
        missing = want.anon - actual_anon
        detail = []
        if extra:
            detail.append(f"unexpected anonymous members {sorted(extra)}")
        if missing:
            detail.append(f"missing anonymous members {sorted(missing)}")
        problems.append(
            f"anonymous member set {sorted(actual_anon)} wrong ({'; '.join(detail)})")

    if want.types is not None:
        actual_types = {t['type'] for t in members}
        if actual_types != want.types:
            extra = actual_types - want.types
            missing = want.types - actual_types
            detail = []
            if extra:
                detail.append(f"unexpected members {sorted(extra)}")
            if missing:
                detail.append(f"missing members {sorted(missing)}")
            problems.append(
                f"type set {sorted(actual_types)} wrong ({'; '.join(detail)})")

    if problems:
        return (f"[{want.verdict}] '{want.node}.{want.field}': "
                + '; '.join(problems)
                + f"  (invariant: {want.why})")
    return None


def main():
    node_types = load_node_types()

    failures = []
    for want in FIELD_INVARIANTS:
        error = check(node_types, want)
        if error:
            failures.append(error)

    total = len(FIELD_INVARIANTS)
    passed = total - len(failures)

    if failures:
        print(f"FAILED: {len(failures)}/{total} field-shape invariant(s) violated:")
        for f in failures:
            print(f"  - {f}")
        return 1

    by_verdict = {}
    for want in FIELD_INVARIANTS:
        by_verdict[want.verdict] = by_verdict.get(want.verdict, 0) + 1
    summary = ', '.join(f"{v.lower()} {n}" for v, n in sorted(by_verdict.items()))
    print(f"PASSED: {passed}/{total} field-shape invariant(s) hold ({summary})")
    return 0


if __name__ == '__main__':
    sys.exit(main())
