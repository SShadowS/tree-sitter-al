"""The authoritative, hand-maintained registry of special node types (spec section 3).

node-types.json is a CENSUS input, never the source of this list: checking a
hand-written expectation against a generated declaration can fail; deriving the
expectation from the declaration cannot (tools/check-field-types.py pattern).
"""
from __future__ import annotations

import importlib
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Entry:
    type: str
    kind: str
    handler: str | None = None
    hosts: dict = field(default_factory=dict)
    alias_to: str | None = None
    arm: frozenset | None = None
    reading: str | None = None


READINGS = frozenset({"arm:if", "arm:else", "arm:inactive", "arm:not-else-led"})

# Registered in milestone 1, before `arm` existed. Their arms admit a whole
# statement or body-element set; declaring it would restate _statement and
# _body_element. Milestone 3 decides whether to.
ARM_EXEMPT = frozenset({"preproc_conditional", "preproc_conditional_statement",
                        "preproc_conditional_var_block", "preproc_pragma_only"})


REGISTRY: dict[str, Entry] = {}


def register(type_, kind, handler=None, hosts=None, alias_to=None, arm=None, reading=None):
    if type_ in REGISTRY:
        raise ValueError(f"duplicate registry entry: {type_}")
    if kind == "token-alias" and not alias_to:
        raise ValueError(f"token-alias entry without alias_to: {type_}")
    if reading is not None and reading not in READINGS:
        raise ValueError(f"unknown reading {reading!r} for {type_}")
    REGISTRY[type_] = Entry(type_, kind, handler, dict(hosts or {}), alias_to,
                            frozenset(arm) if arm is not None else None, reading)


def resolve_handler(entry):
    mod, _, name = entry.handler.rpartition(".")
    return getattr(importlib.import_module(mod), name)


# --- statement-position hosts, shared by every node that fills a _statement slot
_STATEMENT_HOSTS = {
    "statement_block:<children>": "splice-repeat",
    "preproc_conditional_statement:<children>": "splice-repeat",
    # asserterror_statement: `optional(field('body', $._statement_inner))` (grammar.js:4694).
    # Every other statement field is a bare fieldedStatement (grammar.js:70-76, 4286-4304): mandatory.
    "asserterror_statement:body": "optional-slot",
    # case_branch:body is mandatory, but selection may remove the whole body (an empty
    # `#if` group as the body, `1: #if X #endif ;`). Then the branch's own `;` IS the body
    # (flat `1: ;` = body: empty_statement): named rewrite empty-body-terminator,
    # case_terminators.empty_body, which refuses a removed body with no `;` to take its place.
    "case_branch:body": "optional-slot",
    "for_statement:body": "single-slot", "foreach_statement:body": "single-slot",
    "if_statement:else_branch": "single-slot", "if_statement:then_branch": "single-slot",
    "while_statement:body": "single-slot", "with_statement:body": "single-slot",
    "preproc_guarded_statement:then_branch": "single-slot",
    "preproc_split_case_branch:body": "single-slot", "preproc_split_case_end_branch:body": "single-slot",
    "preproc_split_case_extended:body": "single-slot",
    "preproc_split_if_else_statement:else_branch": "single-slot",
    # then_branch is `fieldedStatement($, 'then_branch')` (grammar.js:70-76) inside
    # _preproc_if_then_else_head (grammar.js:3583-3589) — one field, never a repeat,
    # set once per #if/#elif/#else ARM of preproc_split_if_else_statement itself.
    # node-types.json's multiple: true reflects the field recurring across those
    # arms, not one arm producing more than one node — same shape as
    # if_statement:then_branch. Reverted from splice-repeat (round-1 misreading:
    # two sibling then_branch nodes were one-per-arm, not a genuine repeat of the
    # field at one position). single-slot is correct.
    "preproc_split_if_else_statement:then_branch": "single-slot",
    "preproc_split_if_statement:else_branch": "single-slot",
    "preproc_split_if_statement:then_branch": "single-slot",
    "preproc_fragmented_else_tail:<children>": "splice-repeat",
    "preproc_split_code_block_end:<children>": "splice-repeat",
    "preproc_split_code_block_over_endif:<children>": "splice-repeat",
    "preproc_split_else_begin_over_endif:<children>": "splice-repeat",
    "preproc_split_if_begin_asymmetric:<children>": "splice-repeat",
    "preproc_split_if_begin_else:<children>": "splice-repeat",
    "preproc_split_if_then_begin:<children>": "splice-repeat",
    "preproc_split_if_then_begin_else_shared:<children>": "splice-repeat",
    # preproc_split_open_statement (BC 29 family G): branch preambles and the
    # guarded tail are statement runs; `continuation` is the one statement that
    # completes a then/else; then_branch is the if-then-else head's, one per arm.
    "preproc_split_open_statement:<children>": "splice-repeat",
    "preproc_split_open_statement:continuation": "single-slot",
    "preproc_split_open_statement:then_branch": "single-slot",
    # The two procedure-boundary block closings (BC 29 family H): statement runs.
    "preproc_split_block_end_in_else:<children>": "splice-repeat",
    "preproc_split_block_close_after_endif:<children>": "splice-repeat",
}

_BODY_HOSTS = {f"{p}:<children>": "splice-repeat" for p in (
    "action_group_body", "controladdin_body", "dataset_mod_body", "declaration_body", "interface_body",
    "layout_container_body", "preproc_conditional", "preproc_conditional_controladdin",
    "preproc_conditional_layout_mixed", "preproc_conditional_query", "preproc_conditional_report",
    "preproc_conditional_xmlport", "preproc_split_var_section_tail", "query_body", "report_body",
    "xmlport_body")}
# var_body is NOT a body host any more: since the item-8 fix it admits only
# variable declarations (grammar.js var_body). preproc_conditional_var is
# registered separately below (Task 5), also admitting only declarations, not
# a member of _BODY_HOSTS. preproc_split_var_section_tail holds body elements
# in `repeat1`/`repeat` after its `variables`, so splice-repeat.

# preproc_split_procedure_preamble is NOT an exception, despite round-1 briefly
# treating it as one: _procedure_preamble (grammar.js:3074-3080) has
# `optional(choice($.var_section, $.preproc_conditional_var_block))` — a single
# optional, never a repeat of preproc_conditional_var_block itself. It is
# inlined once per ARM of preproc_split_procedure_preamble's own #if/#elif/#else
# structure (grammar.js:3085-3089), so two var-block nodes seen in one parse
# were one per arm of the OUTER conditional, not a genuine repeat at one
# position — same shape as the other three routine-tail hosts.
# At most one node, and zero is legal: the slot is optional(...) in both
# _procedure_preamble (grammar.js:3075-3079) and _routine_regular_body
# (grammar.js:3005-3008), which serves procedure, preproc_split_procedure and
# trigger_declaration (grammar.js:3238). Hence optional-slot, not single-slot.
# Issue #31 superseded both: a routine's var region (grammar _routine_var_region) is a
# var_section OR a run of preproc_conditional_var_blocks, and each arm of a block is a
# region again, so a host holds any number of blocks: splice-repeat. Issue #32 added the
# trigger preamble.
_ROUTINE_TAIL_HOSTS = {f"{p}:<children>": "splice-repeat" for p in (
    "preproc_split_procedure", "preproc_split_procedure_preamble", "preproc_split_trigger_preamble",
    "preproc_conditional_procedure_preamble", "preproc_conditional_trigger_preamble",
    "procedure", "trigger_declaration", "preproc_conditional_var_block")}

# _body_element (grammar.js:667-714): every object/section-body member, shared
# by preproc_conditional_layout_mixed, preproc_conditional_report and (Task 6)
# preproc_conditional_query/xmlport/controladdin. Defined once (round-1 review
# of Task 4: the member list was repeated inline at each of its arms).
_BODY_ELEMENT = frozenset({
    "property", "preproc_split_permissions_property", "empty_statement", "fields_section",
    "keys_section", "fieldgroups_section", "enum_value_declaration", "labels_section",
    "layout_section", "actions_section", "views_section", "analysisviews_section",
    "dataset_section", "requestpage_section", "rendering_section", "elements_section",
    "schema_section", "assembly_declaration", "procedure", "trigger_declaration", "var_section",
    "attribute_item", "preproc_split_attribute", "event_declaration", "preproc_split_procedure",
    "preproc_split_procedure_preamble", "preproc_split_trigger_preamble", "preproc_conditional",
    "preproc_split_var_section_tail", "modify_modification",
})
# _layout_element (grammar.js:2115-2141): every layout-container member,
# including its own self-reference to preproc_conditional_layout. Shared by
# preproc_conditional_layout's own arm and preproc_conditional_layout_mixed's.
_LAYOUT_ELEMENT = frozenset({
    "area_section", "group_section", "repeater_section", "cuegroup_section", "fixed_section",
    "grid_section", "page_field", "part_section", "systempart_section", "chartpart_section", "usercontrol_section",
    "label_section", "preproc_conditional_layout", "preproc_split_field",
    "preproc_split_part",
    "addfirst_modification", "addlast_modification", "addafter_modification",
    "addbefore_modification", "modify_modification", "preproc_split_modify",
    "movefirst_modification", "movelast_modification", "moveafter_modification",
    "movebefore_modification",
})

# --- directive plumbing: consumed by whichever owner contains it
for t in ("preproc_if", "preproc_elif", "preproc_else", "preproc_endif", "preproc_open", "preproc_close",
          "preproc_and_expression", "preproc_or_expression", "preproc_not_expression",
          "preproc_parenthesized_expression"):
    register(t, "directive")

# --- extras
for t in ("preproc_region", "preproc_endregion", "preproc_define", "preproc_undef"):
    register(t, "trivia")

# --- milestone-1 implemented handlers
register("preproc_split_begin", "token-alias", "tools.config_oracle.lowering.select.token_alias",
         hosts={h: "any" for h in ("preproc_fragmented_else_tail:<children>",
                                   "preproc_split_if_begin_asymmetric:<children>",
                                   "preproc_split_if_then_begin:<children>",
                                   "preproc_split_if_then_begin_else_shared:<children>",
                                   "preproc_split_open_statement:<children>")},
         alias_to="begin_keyword")
register("preproc_split_end", "token-alias", "tools.config_oracle.lowering.select.token_alias",
         hosts={"preproc_split_code_block_end:<children>": "any"}, alias_to="end_keyword")
register("preproc_conditional", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts=_BODY_HOSTS)
register("preproc_conditional_statement", "branch-select",
         "tools.config_oracle.lowering.case_terminators.statement_group",
         # Issue #39: under if_statement it is a directive-only decoration before the `else`.
         # Deferred item 67: also before any statement body (fieldedStatement and the
         # then-branch): every host of a body slot gets the same decoration policy.
         hosts={**_STATEMENT_HOSTS, **{f"{h}:<children>": "decoration" for h in (
             "if_statement", "case_branch", "for_statement", "foreach_statement", "while_statement",
             "with_statement", "asserterror_statement",   # issue #44 re-review: asserterror decorates too
             "preproc_guarded_statement", "preproc_split_case_branch",
             "preproc_split_case_end_branch", "preproc_split_case_extended",
             "preproc_split_if_else_statement", "preproc_split_if_statement")}})
register("preproc_conditional_var_block", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts=_ROUTINE_TAIL_HOSTS)
# Issue #44 (F4): each arm is the procedure's modifier; the selected arm splices into the
# procedure's children, where the flat parse has `modifier:` as the first child.
register("preproc_conditional_modifier", "branch-select",
         "tools.config_oracle.lowering.select.branch_select",
         hosts={"procedure:<children>": "splice-repeat",
                "preproc_conditional_modifier:<children>": "splice-repeat"},
         arm={"procedure_modifier", "preproc_conditional_modifier"})
register("preproc_pragma_only", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         # Item 102 review fix 1: a routine var region holds pragma-only groups too (after a var
         # block in a run, or in a var-block arm), so every routine-tail host is a host;
         # procedure, trigger_declaration (shares _procedure_tail since the BC 29 family-F fix)
         # and preproc_split_procedure were hosts before, through _procedure_tail.
         hosts={**_ROUTINE_TAIL_HOSTS,
                "field_declaration:<children>": "splice-repeat", "source_file:<children>": "splice-repeat",
                # deferred item 102: an arm may hold nested pragma-only groups
                "preproc_pragma_only:<children>": "splice-repeat"})
# Deferred item 69: a group of bare `end`s nested in the `end` slot of another split
# construct is this type too. Lowering it there means completing the HOST's block, a
# rewrite this contract does not name: refused as unsupported-type (B7a closes those
# cells by assertion rows).
register("preproc_split_code_block_end", "assembler",
         "tools.config_oracle.lowering.assemblers.split_code_block_end",
         hosts={"code_block:<children>": "consumed",
                **{f"{h}:<children>": "unsupported" for h in (
                    "preproc_fragmented_else_tail", "preproc_split_code_block_end",
                    "preproc_split_code_block_over_endif", "preproc_split_else_begin_over_endif",
                    "preproc_split_if_begin_else", "preproc_split_if_then_begin",
                    "preproc_split_if_then_begin_else_shared", "preproc_split_open_statement",
                    "preproc_split_procedure_body")}})
register("preproc_split_case_statement_end", "assembler",
         "tools.config_oracle.lowering.assemblers.split_case_statement_end", hosts=_STATEMENT_HOSTS)
register("preproc_split_case_end_branch", "fragment", None,
         hosts={"preproc_split_case_statement_end:<children>": "consumed"})
register("preproc_split_procedure", "assembler", "tools.config_oracle.lowering.assemblers.split_procedure",
         hosts=dict(_BODY_HOSTS))
# Item 77: a nested header group, selected inside split_procedure (contract split-procedure).
register("preproc_conditional_procedure_header", "fragment", None,
         hosts={f"{h}:<children>": "consumed"
                for h in ("preproc_split_procedure", "preproc_conditional_procedure_header")})
# Item 83: a preamble (header + var region) per arm, the shared body after #endif. Lowered only
# in the nested form (assemblers.split_preamble); the flat form stays unsupported (item 94).
register("preproc_split_procedure_preamble", "assembler", "tools.config_oracle.lowering.assemblers.split_preamble",
         hosts=dict(_BODY_HOSTS))
register("preproc_conditional_procedure_preamble", "fragment", None,
         hosts={f"{h}:<children>": "consumed"
                for h in ("preproc_split_procedure_preamble", "preproc_conditional_procedure_preamble")})
# Item 85: the trigger counterpart (same assembler, builds a trigger_declaration).
register("preproc_split_trigger_preamble", "assembler", "tools.config_oracle.lowering.assemblers.split_preamble",
         hosts=dict(_BODY_HOSTS))
register("preproc_conditional_trigger_preamble", "fragment", None,
         hosts={f"{h}:<children>": "consumed"
                for h in ("preproc_split_trigger_preamble", "preproc_conditional_trigger_preamble")})

# --- branch-select, part A (Task 4): object, actions, layout, layout_mixed, report,
# rendering, dataset. Arm sets are each type's own rule in grammar.js, with hidden
# choices (_object, _action_element, _layout_element, _body_element,
# _report_body_element, _report_dataitem_variant) expanded to their visible members;
# cross-checked against each type's own `children` entry in node-types.json (which
# already reflects the hidden-rule inlining) and they agree exactly. Host sets are
# the census output — every one is a repeat slot (verified against the host rule),
# so splice-repeat throughout.
register("preproc_conditional_object", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"source_file:<children>": "splice-repeat",
                "preproc_conditional_object:<children>": "splice-repeat"},
         arm={"namespace_declaration", "using_statement", "preproc_conditional_object",
              "table_declaration", "tableextension_declaration", "page_declaration",
              "pageextension_declaration", "pagecustomization_declaration", "codeunit_declaration",
              "report_declaration", "reportextension_declaration", "query_declaration",
              "xmlport_declaration", "enum_declaration", "enumextension_declaration",
              "interface_declaration", "controladdin_declaration", "dotnet_declaration",
              "profile_declaration", "profileextension_declaration", "permissionset_declaration",
              "permissionsetextension_declaration", "entitlement_declaration", "preproc_split_declaration"})
register("preproc_conditional_actions", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"action_body:<children>": "splice-repeat", "action_group_body:<children>": "splice-repeat",
                "preproc_conditional_actions:<children>": "splice-repeat"},
         arm={"action_area_section", "action_group_section", "action_declaration", "separator_action",
              "actionref_declaration", "systemaction_declaration", "fileuploadaction_declaration",
              "customaction_declaration", "property", "trigger_declaration", "attribute_item",
              "addfirst_action_modification", "addlast_action_modification",
              "addafter_action_modification", "addbefore_action_modification",
              "modify_action_modification", "preproc_split_modify", "movefirst_modification",
              "movelast_modification", "moveafter_modification", "movebefore_modification",
              "preproc_conditional_actions"})
register("preproc_conditional_layout", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"layout_body:<children>": "splice-repeat", "layout_container_body:<children>": "splice-repeat",
                "preproc_conditional_layout:<children>": "splice-repeat",
                "preproc_conditional_layout_mixed:<children>": "splice-repeat",
                "preproc_split_brace_close:<children>": "splice-repeat",
                "preproc_split_brace_close_if_only:<children>": "splice-repeat"},
         arm=_LAYOUT_ELEMENT)
register("preproc_conditional_layout_mixed", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"layout_container_body:<children>": "splice-repeat"},
         # _body_element | _layout_element (grammar.js seq at preproc_conditional_layout_mixed):
         # neither expansion includes preproc_conditional_layout_mixed itself.
         arm=_BODY_ELEMENT | _LAYOUT_ELEMENT)
register("preproc_conditional_report", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"report_body:<children>": "splice-repeat",
                "dataset_mod_body:<children>": "splice-repeat",
                "preproc_conditional_report:<children>": "splice-repeat"},
         # _report_body_element (grammar.js:2766-2775): its own 4 members, plus
         # _body_element, plus its self-reference.
         arm={"report_column", "report_dataitem", "preproc_split_report_dataitem_header",
              "preproc_split_report_dataitem_open_over_endif",
              "preproc_conditional_report"} | _BODY_ELEMENT)
register("preproc_conditional_rendering", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"rendering_body:<children>": "splice-repeat"},
         arm={"rendering_layout"})
register("preproc_conditional_dataset", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"dataset_body:<children>": "splice-repeat",
                "preproc_conditional_dataset:<children>": "splice-repeat"},
         arm={"report_dataitem", "preproc_split_report_dataitem_header",
              "preproc_split_report_dataitem_open_over_endif", "attribute_item",
              "preproc_conditional_dataset", "modify_modification"}
             | {f"{k}_dataset_modification" for k in ("add", "addfirst", "addlast", "addafter", "addbefore")})

# --- branch-select, part B (Task 5): fields, keys, fieldgroups, var. Arm sets
# are each type's own rule in grammar.js, with the hidden branch-item rules
# (_field_branch_items, _key_branch_items) expanded to their visible members;
# cross-checked against the census, which agrees exactly. preproc_split_table_field_open
# and preproc_split_key are themselves unsupported (milestone 3), but they are
# still real host slots for preproc_conditional_fields/keys per the census, so
# they are declared here with the policy the shared repeat rule implies.
register("preproc_conditional_fields", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"fields_body:<children>": "splice-repeat",
                "preproc_conditional_fields:<children>": "splice-repeat",
                "preproc_conditional_table_field_open:<children>": "splice-repeat",
                "preproc_split_table_field_open:<children>": "splice-repeat"},
         # _field_branch_items (grammar.js:1672-1674).
         arm={"field_declaration", "attribute_item", "modify_modification", "preproc_conditional_fields"})
register("preproc_conditional_keys", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"keys_body:<children>": "splice-repeat",
                "preproc_conditional_keys:<children>": "splice-repeat",
                "preproc_split_key:<children>": "splice-repeat"},
         # _key_branch_items (grammar.js:1765).
         arm={"key_declaration", "attribute_item", "preproc_conditional_keys"})
register("preproc_conditional_fieldgroups", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"fieldgroups_body:<children>": "splice-repeat",
                "preproc_conditional_fieldgroups:<children>": "splice-repeat"},
         # own rule (grammar.js:1806-1812): fieldgroup_declaration or a nested
         # preproc_conditional_fieldgroups, nothing else -- no attribute_item, no
         # modification (the addlast/addfirst fieldgroup modifications sit in
         # fieldgroups_body directly, not inside this conditional).
         arm={"fieldgroup_declaration", "preproc_conditional_fieldgroups"})
register("preproc_conditional_var", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"var_body:<children>": "splice-repeat", "preproc_conditional_var:<children>": "splice-repeat"},
         # own rule, post item-8 fix: declarations only; nests since issue #30.
         arm={"variable_declaration", "var_attribute_item", "preproc_conditional_var"})

# --- branch-select, part C (Task 6): case, labels, query, xmlport, controladdin.
register("preproc_conditional_case", "branch-select", "tools.config_oracle.lowering.case_terminators.case_group",
         # B7b-3 (spec 6.2): ONE context-dispatched handler. Under case_body or a group arm
         # (recursive host) it is the ordinary branch-select; directly under one of the four
         # decoration hosts (spec 4.2.2 plus preproc_split_case_end_branch, Task 6 fix round 1),
         # before the host's own `;`, it is a directive-only decoration, validated in every arm
         # and deleted (case_terminators.DECORATION_HOSTS). The groups after the final branch of a
         # preproc_split_case_end_branch (deferred item 50) are case_body siblings: the
         # split_case_statement_end assembler moves them into the case_body, so they never reach
         # this slot's policy. Decoration-in-decoration never
         # reaches the registry: the decoration handler walks its nested groups itself.
         hosts={"case_body:<children>": "splice-repeat",
                "preproc_conditional_case:<children>": "splice-repeat",
                "case_branch:<children>": "decoration",
                "preproc_split_case_branch:<children>": "decoration",
                "preproc_split_case_extended:<children>": "decoration",
                "preproc_split_case_end_branch:<children>": "decoration"},
         # own rule (grammar.js preproc_conditional_case): each arm a repeat of _case_group_item =
         # case_branch | empty_statement (a branch's `;`, marked CASE_SEMI by branch_select and
         # attached by case_terminators.attach) | a nested preproc_conditional_case, then an
         # optional case_else_branch.
         #
         # case_else_branch is an arm member since deferred item 22: the flat grammar
         # makes the else the LAST member of case_body (it was a sibling of
         # case_body, so splicing a conditional else into case_body disagreed with
         # every single-configuration parse and was left cannot-validate). Now the
         # spliced else lands where the flat parse puts it.
         arm={"case_branch", "empty_statement", "preproc_conditional_case", "case_else_branch"})
register("preproc_conditional_labels", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"labels_body:<children>": "splice-repeat"},
         # own rule (grammar.js:2072-2078): label_declaration only, no self-nesting.
         arm={"label_declaration"})
register("preproc_conditional_query", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"query_body:<children>": "splice-repeat",
                "preproc_conditional_query:<children>": "splice-repeat"},
         # _query_body_element (grammar.js:2873-2879): its own 3 members, _body_element, self-reference.
         arm={"query_column", "query_filter", "query_dataitem", "preproc_conditional_query"} | _BODY_ELEMENT)
register("preproc_conditional_xmlport", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"xmlport_body:<children>": "splice-repeat",
                "preproc_conditional_xmlport:<children>": "splice-repeat"},
         # _xmlport_body_element (grammar.js:2949-2954): its own 2 members, _body_element, self-reference.
         arm={"xmlport_element", "xmlport_attribute", "preproc_conditional_xmlport"} | _BODY_ELEMENT)
register("preproc_conditional_controladdin", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={"controladdin_body:<children>": "splice-repeat",
                "preproc_conditional_controladdin:<children>": "splice-repeat"},
         # own rule (grammar.js:589-601): _body_element, interface_procedure, self-reference.
         arm={"interface_procedure", "preproc_conditional_controladdin"} | _BODY_ELEMENT)

# --- branch-select, part D (Task 7): the list-run lists. Each arm splices items AND
# separators into its host list (select.branch_select, list-run); the host list is
# then checked for item/separator alternation (engine._check_alternation). Arm sets
# are each type's own `_*_branch` / `_*_seq` / `_*_run` helpers with the hidden
# rules expanded to visible members; host sets are the census output.
# _expression (grammar.js:5023-5055), with _literal_value (grammar.js:5572-5582)
# expanded. _value_start_keyword_name and continue_as_identifier alias to identifier.
_EXPRESSION = frozenset({
    "multiplicative_expression", "additive_expression", "comparison_expression",
    "logical_expression", "in_expression", "is_expression", "as_expression",
    "qualified_enum_value", "database_reference", "call_expression", "member_expression",
    "subscript_expression", "identifier", "quoted_identifier", "integer", "decimal", "boolean",
    "string_literal", "verbatim_string", "datetime_literal", "date_literal", "time_literal",
    "biginteger_literal", "parenthesized_expression", "unary_expression", "list_literal",
    "keyword_identifier", "ternary_expression", "assignment_expression",
})
_LIST_RUN = "tools.config_oracle.lowering.select.branch_select"
register("preproc_conditional_permissions", "branch-select", _LIST_RUN,
         hosts={"tabledata_permission_list:<children>": "list-run",
                "preproc_conditional_permissions:<children>": "list-run"},
         # _permission_branch / _permission_seq / _permission_run (grammar.js:1349-1391):
         # the trailing ';' is the property's own terminator (terminator-hoist).
         arm={"tabledata_permission", "preproc_conditional_permissions", ",", ";"})
register("preproc_conditional_arguments", "branch-select", _LIST_RUN,
         hosts={"argument_list:<children>": "list-run"},
         # _argument_branch / _argument_branch_run (grammar.js:5366-5386), each item an
         # _argument_expression (grammar.js:5388-5391). No ';' and no self-nesting.
         # B7b-2 Phase C: an item may be an operand group or start with leading prefixes.
         arm=_EXPRESSION | {"preproc_conditional_expression_tail", "preproc_conditional_operand",
                            "preproc_operand_prefix", ","})
# Issue #44 (F1): each arm ends the host argument_list: its last arguments, the `)`, and at a
# statement end the statement's `;` (terminator-hoist, as for every list-run).
register("preproc_split_paren_close", "branch-select", _LIST_RUN,
         hosts={"argument_list:<children>": "list-run"},
         arm=_EXPRESSION | {"preproc_conditional_expression_tail", "preproc_conditional_operand",
                            "preproc_operand_prefix", ",", ")", ";"})
register("preproc_conditional_list_elements", "branch-select", _LIST_RUN,
         hosts={"list_literal:<children>": "list-run"},
         # own rule (grammar.js:5480-5486): repeat1(seq(',', _list_element)), and
         # _list_element (grammar.js:5488-5491) is range_expression | _expression.
         # B7b-2 Phase C: each element is a region root (tail, operand group, leading prefixes).
         arm=_EXPRESSION | {"range_expression", "preproc_conditional_expression_tail",
                            "preproc_conditional_operand", "preproc_operand_prefix", ","})
register("preproc_conditional_option_members", "branch-select", _LIST_RUN,
         hosts={"option_member_list:<children>": "list-run",
                "preproc_conditional_option_members:<children>": "list-run"},
         # _option_members_branch: option_member and ','; the keyed OptionMembers list's
         # _option_values_conditional (B13) also nests itself.
         # Named rewrites: terminator-hoist (as every list-run) and
         # option-member-list-unwrap (G11): a host option_member_list left with one
         # bare member is replaced by that leaf, as flat `OptionMembers = B;` gives
         # (select.branch_select docstring; engine._lower_ordinary applies it).
         arm={"option_member", ",", "preproc_conditional_option_members"})
register("preproc_conditional_where", "branch-select", _LIST_RUN,
         hosts={"where_conditions:<children>": "list-run",
                "preproc_conditional_where:<children>": "list-run"},
         # _where_branch / _where_seq / _where_run (grammar.js:1044-1076).
         arm={"where_condition", "preproc_conditional_where", ","})
register("preproc_conditional_link_values", "branch-select", _LIST_RUN,
         hosts={"link_value_list:<children>": "list-run",
                "preproc_conditional_link_values:<children>": "list-run"},
         # _link_value_branch / _link_value_seq / _link_value_run (grammar.js:1190-1224).
         arm={"link_value", "preproc_conditional_link_values", ","})
register("preproc_conditional_impl_values", "branch-select", _LIST_RUN,
         hosts={"implementation_value_list:<children>": "list-run",
                "preproc_conditional_impl_values:<children>": "list-run"},
         # _impl_value_seq / _impl_value_branch / _impl_value_run (grammar.js).
         arm={"implementation_value", "preproc_conditional_impl_values", ","})

# --- registered, not yet lowered: milestone 3 (spec "Registry state at exit"), every
# one of them. Unsupported is explicit, never a default.
for t in ("preproc_conditional_case_patterns",
          "preproc_fragmented_else_tail",
          "preproc_guarded_statement", "preproc_split_brace_close",
          "preproc_split_brace_close_if_only", "preproc_split_call_statement", "preproc_split_case_branch",
          "preproc_split_case_extended", "preproc_split_code_block_over_endif", "preproc_split_complete_body",
          "preproc_split_declaration", "preproc_split_field",
          "preproc_split_if_begin_asymmetric", "preproc_split_if_begin_else", "preproc_split_if_else_statement",
          "preproc_split_if_statement", "preproc_split_if_then_begin", "preproc_split_if_then_begin_else_shared",
          "preproc_split_procedure_body",
          "preproc_conditional_return", "preproc_conditional_return_type",   # issue #35: arms are fields
          "preproc_split_report_dataitem_header",
          "preproc_split_table_field"):
    register(t, "unsupported")

# preproc_split_permissions_property assembles one property per branch from
# that branch's head plus the shared tail. milestone 3.
register("preproc_split_permissions_property", "unsupported")
# BC 29 family E: per-branch header, shared body after #endif (assembler shape). milestone 3.
register("preproc_split_key", "unsupported")
register("preproc_split_modify", "unsupported")
# Issue #44 (F2): per-branch `kind(Name; Source)` header, shared body. milestone 3.
register("preproc_split_part", "unsupported")
# Issue #52: an attribute cut by `#if` through its brackets (tail or head form). milestone 3.
register("preproc_split_attribute", "unsupported")
# BC 29 family D: with one arm only the #if-taken configuration is valid AL, so lowering the
# other configuration must report cannot-validate, never a discrepancy. With an `#else` arm
# (issue #44 F3) every configuration is valid; the node is still not validated. milestone 3.
register("preproc_split_table_field_open", "unsupported")
# Issue #44 (F3): a nested group of field openers, one arm of preproc_split_table_field_open.
register("preproc_conditional_table_field_open", "fragment", None,
         hosts={f"{h}:<children>": "consumed"
                for h in ("preproc_split_table_field_open", "preproc_conditional_table_field_open")})
# --- B7b-1 strict conditional lists (spec 2026-10-07 section 6). The family schemas live in
# lowering/conditional_lists.py (FAMILIES): there the host's complete list region is
# validated after selection, and the multi-configuration tree before it. Each group is an
# ordinary branch-select under policy strict-list (items and separators splice in order);
# hosts and arm are the family's, test_conditional_lists checks that they agree.
register("preproc_conditional_implements", "branch-select", _LIST_RUN,
         hosts={"implements_clause:<children>": "strict-list",
                "preproc_conditional_implements:<children>": "strict-list"},
         # strictConditionalList('implements', field('interface', _identifier_or_quoted), ',').
         arm={"identifier", "quoted_identifier", "qualified_name", ",", "preproc_conditional_implements"})
register("preproc_conditional_base_object", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={f"{k}_declaration:base_object": "single-slot" for k in (
             "tableextension", "pageextension", "reportextension", "enumextension",
             "permissionsetextension", "profileextension")},
         arm={"identifier", "quoted_identifier", "qualified_name", "integer"})
register("preproc_conditional_object_name", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={f"{h}:object_name": "single-slot" for h in (
             "codeunit_declaration", "controladdin_declaration", "entitlement_declaration",
             "enum_declaration", "enumextension_declaration", "interface_declaration",
             "page_declaration", "pagecustomization_declaration", "pageextension_declaration",
             "permissionset_declaration", "permissionsetextension_declaration", "preproc_split_declaration",
             "profile_declaration", "profileextension_declaration", "query_declaration",
             "report_declaration", "reportextension_declaration", "table_declaration",
             "tableextension_declaration", "xmlport_declaration")},
         arm={"identifier", "quoted_identifier"})
# Each arm is a run of header parts that splices into the declaration with its own fields.
register("preproc_conditional_object_id_name", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={f"{h}:<children>": "splice-repeat" for h in (
             "codeunit_declaration", "enum_declaration", "enumextension_declaration",
             "page_declaration", "pageextension_declaration", "permissionset_declaration",
             "permissionsetextension_declaration", "query_declaration", "report_declaration",
             "reportextension_declaration", "table_declaration", "tableextension_declaration",
             "xmlport_declaration")},
         arm={"integer", "identifier", "quoted_identifier"})
register("preproc_conditional_base_clause", "branch-select", "tools.config_oracle.lowering.select.branch_select",
         hosts={f"{h}:<children>": "splice-repeat" for h in (
             "enumextension_declaration", "pageextension_declaration", "permissionsetextension_declaration",
             "profileextension_declaration", "reportextension_declaration", "tableextension_declaration")},
         arm={"extends_keyword", "identifier", "quoted_identifier", "qualified_name", "integer"})
register("preproc_conditional_extends", "branch-select", _LIST_RUN,
         hosts={"interface_declaration:<children>": "strict-list",
                "preproc_split_declaration:<children>": "strict-list",
                "preproc_conditional_extends:<children>": "strict-list"},
         # strictConditionalList('extends', field('extends_interface', _object_name_ref), ',') (issue #43).
         arm={"identifier", "quoted_identifier", "qualified_name", ",", "preproc_conditional_extends"})
register("preproc_conditional_field_list_items", "branch-select", _LIST_RUN,
         hosts={"field_list:<children>": "strict-list",
                "preproc_conditional_field_list_items:<children>": "strict-list"},
         # strictConditionalList('field_list_items', _identifier_or_quoted, ','): unfielded items.
         arm={"identifier", "quoted_identifier", ",", "preproc_conditional_field_list_items"})
register("preproc_conditional_sorting_fields", "branch-select", _LIST_RUN,
         hosts={"sorting_value:<children>": "strict-list",
                "preproc_conditional_sorting_fields:<children>": "strict-list"},
         # strictConditionalList('sorting_fields', _identifier_or_quoted, ','): unfielded items.
         arm={"identifier", "quoted_identifier", ",", "preproc_conditional_sorting_fields"})
register("preproc_conditional_order_by_fields", "branch-select", _LIST_RUN,
         hosts={"order_by_item:<children>": "strict-list",
                "preproc_conditional_order_by_fields:<children>": "strict-list"},
         # strictConditionalList('order_by_fields', _identifier_or_quoted, ','): unfielded items.
         arm={"identifier", "quoted_identifier", ",", "preproc_conditional_order_by_fields"})
register("preproc_conditional_move_elements", "branch-select", _LIST_RUN,
         hosts={"moveafter_modification:<children>": "strict-list",
                "movebefore_modification:<children>": "strict-list",
                "movefirst_modification:<children>": "strict-list",
                "movelast_modification:<children>": "strict-list",
                "preproc_conditional_move_elements:<children>": "strict-list"},
         # strictConditionalList('move_elements', field('element', _identifier_or_quoted), ',').
         arm={"identifier", "quoted_identifier", ",", "preproc_conditional_move_elements"})
# B7b-3: the move HEADER group, routes 2-3 of spec 5.1
# (strictConditionalList('move_args', _identifier_or_quoted, choice(';', ',')), unfielded).
# Its arm's names and separators splice in order (strict-list); the host's route, interior
# shape and configured roles are lowering/move_args.py's (spec 6.3).
register("preproc_conditional_move_args", "branch-select", _LIST_RUN,
         hosts={"moveafter_modification:<children>": "strict-list",
                "movebefore_modification:<children>": "strict-list",
                "movefirst_modification:<children>": "strict-list",
                "movelast_modification:<children>": "strict-list",
                "preproc_conditional_move_args:<children>": "strict-list"},
         arm={"identifier", "quoted_identifier", ";", ",", "preproc_conditional_move_args"})
register("preproc_conditional_array_dimensions", "branch-select", _LIST_RUN,
         hosts={"array_type:<children>": "strict-list",
                "preproc_conditional_array_dimensions:<children>": "strict-list"},
         # strictConditionalList('array_dimensions', field('sizes', integer), ',').
         arm={"integer", ",", "preproc_conditional_array_dimensions"})
register("preproc_conditional_attribute_args", "branch-select", _LIST_RUN,
         hosts={"attribute_argument_list:<children>": "strict-list",
                "preproc_conditional_attribute_args:<children>": "strict-list"},
         # strictConditionalList('attribute_args', _attribute_argument, ','), unfielded.
         arm={"boolean", "integer", "string_literal", "identifier", "quoted_identifier",
              "qualified_enum_value", "database_reference", "member_expression", ",",
              "preproc_conditional_attribute_args"})
register("preproc_conditional_var_names", "branch-select", _LIST_RUN,
         hosts={"variable_declaration:<children>": "strict-list",
                "preproc_conditional_var_names:<children>": "strict-list"},
         # strictConditionalList('var_names', field('name', _identifier_or_quoted), ',').
         arm={"identifier", "quoted_identifier", ",", "preproc_conditional_var_names"})
register("preproc_conditional_parameters", "branch-select", _LIST_RUN,
         hosts={"parameter_list:<children>": "strict-list",
                "preproc_conditional_parameters:<children>": "strict-list"},
         # strictConditionalList('parameters', seq(repeat(attribute_item), parameter), ';'), unfielded.
         arm={"attribute_item", "parameter", ";", "preproc_conditional_parameters"})
# B7b-1d (item 46): heterogeneous tails, so no conditional_lists.FAMILIES entry: the items are
# flat `name = value` runs (not one node), hence no alternation check; splicing is ordinary
# and the structural comparison with the flat parse judges the result.
register("preproc_conditional_caption_subfields", "branch-select", _LIST_RUN,
         hosts={"caption_value:<children>": "strict-list",
                "preproc_conditional_caption_subfields:<children>": "strict-list"},
         arm={"property_name", "=", "boolean", "string_literal", "integer", ",",
              "preproc_conditional_caption_subfields"})
register("preproc_conditional_label_attributes", "branch-select", _LIST_RUN,
         hosts={"variable_declaration:<children>": "strict-list",
                "preproc_conditional_label_attributes:<children>": "strict-list"},
         arm={"label_attribute", "string_literal", "verbatim_string", ",",
              "preproc_conditional_label_attributes"})
register("preproc_conditional_report_label_attributes", "branch-select", _LIST_RUN,
         hosts={"label_declaration:<children>": "strict-list",
                "preproc_conditional_report_label_attributes:<children>": "strict-list"},
         arm={"comment_keyword", "locked_keyword", "maxlength_keyword", "=", "string_literal",
              "verbatim_string", "boolean", "integer", ",",
              "preproc_conditional_report_label_attributes"})
register("preproc_conditional_ml_pairs", "branch-select", _LIST_RUN,
         hosts={"ml_value_list:<children>": "strict-list",
                "preproc_conditional_ml_pairs:<children>": "strict-list"},
         # strictConditionalList('ml_pairs', ml_value_pair, ','), unfielded (B7b-1c).
         arm={"ml_value_pair", ",", "preproc_conditional_ml_pairs"})
register("preproc_conditional_namespace_pairs", "branch-select", _LIST_RUN,
         hosts={"namespace_value_list:<children>": "strict-list",
                "preproc_conditional_namespace_pairs:<children>": "strict-list"},
         # strictConditionalList('namespace_pairs', namespace_pair, ','), unfielded (B7b-1c).
         arm={"namespace_pair", ",", "preproc_conditional_namespace_pairs"})
# --- Task 9: one-reading contracts (spec P4). The tree shows ONE configuration's
# nesting (`reading`); every other configuration reports lowering:one-reading.
_ASM = "tools.config_oracle.lowering.assemblers."
# BC 29 family G: branches end in an open statement prefix, tail completes it.
# The assembler lowers no arm: an else-led arm raises one-reading, any other raises
# unsupported-type; both are milestone 3 (A4 fix 1, I2).
# case_body:<children> is a census host outside _STATEMENT_HOSTS: case_body's
# repeat admits preproc_split_open_statement (grammar.js case_body), a repeat slot.
register("preproc_split_open_statement", "assembler", _ASM + "open_statement_reading",
         hosts={**_STATEMENT_HOSTS, "case_body:<children>": "splice-repeat"}, reading="arm:not-else-led")
# BC 29 family H: a branch closes a layout container and opens a sibling. The
# tree is the #if reading.
register("preproc_split_container_reopen", "assembler", _ASM + "container_reopen",
         hosts={f"{k}_section:<children>": "consumed" for k in ("group", "repeater", "cuegroup", "fixed", "grid")},
         reading="arm:if")
# A procedure boundary inside #else: the tree is the #else reading, split over
# two procedures' block closings. Both decide the same group's reading.
register("preproc_split_block_end_in_else", "assembler", _ASM + "block_end_in_else",
         hosts={"code_block:<children>": "consumed"}, reading="arm:else")
# `end else begin` over #endif: the base shape lowers in both configurations; the
# widened shapes (ProdOrderComponent) are one-reading, the tree being the
# arm-not-selected reading (the rule comment says so).
register("preproc_split_else_begin_over_endif", "assembler", _ASM + "else_begin_over_endif",
         hosts={"code_block:<children>": "consumed"}, reading="arm:inactive")
register("preproc_split_block_close_after_endif", "assembler", _ASM + "block_close_after_endif",
         hosts={"code_block:<children>": "consumed"}, reading="arm:else")

# --- Task 8: table relation, contract else-relation-join (assemblers.table_relation_select).
# Hosts are the census output. preproc_conditional_table_relation is a relation
# CONTINUATION only (since G6): the #if extends the relation before it.
#  * table_relation_value:<children> -- after the relation it continues (G1): arm
#    _table_relation_branch, i.e. table_relation_expression |
#    else_table_relation_fragment, then an optional ';'.
#  * table_relation_expression:<children> -- nested inside an else chain.
# A whole property value that is a #if is preproc_conditional_property_value
# (whole-value-select, below); until G6 it shared this type and this entry.
register("preproc_conditional_table_relation", "assembler",
         "tools.config_oracle.lowering.assemblers.table_relation_select",
         # Nested inside an else chain the arm's relation must merge into the
         # enclosing table_relation_expression, a rewrite this contract does not
         # name: refused as unsupported-type, milestone 3 (1 production file,
         # DC CDCDataTranslation.Table.al).
         # Item 29: a where_clause arm (`Customer #if X where(..) #endif`) is emitted in
         # place and joined by engine._join_relation_where; at if_table_relation:then_relation
         # (`if (..) #if X A #else B #endif`) the arm's simple_table_relation takes the field.
         hosts={"table_relation_expression:<children>": "unsupported",
                "table_relation_value:<children>": "single-slot",
                "if_table_relation:then_relation": "single-slot",
                # Item 78: an arm of a group of else arms may be a nested group of else arms.
                "preproc_conditional_table_relation:<children>": "single-slot"},
         arm={"table_relation_expression", "else_table_relation_fragment", "where_clause", ";",
              "preproc_conditional_table_relation"})
# --- G6: a whole-property-value #if, contract whole-value-select
# (assemblers.whole_value_select). Hosts are the census output:
#  * property:value -- _property_value_conditional, the whole value is the #if;
#  * preproc_conditional_property_value:value -- a whole-value #if nested in a
#    whole-value arm (G3), lowered as the arm's value.
# Each nonempty arm is `value:` ONE `_property_value` (G8; before it, identifier
# | quoted_identifier | table_relation_value (G2) or a literal leaf (G4)), the
# shape a flat parse of the arm gives, then an optional ';' outside the field.
register("preproc_conditional_property_value", "assembler",
         "tools.config_oracle.lowering.assemblers.whole_value_select",
         hosts={"property:value": "single-slot",
                "preproc_conditional_property_value:value": "single-slot",
                # B8, generalised by B11: an unfielded directive-only empty #if (a
                # decoration) at the property site (`Caption = #if X #endif 'a';`); it
                # lowers to nothing.
                "property:<children>": "optional-slot",
                # B11 (spec 5.3 hosts table): a decoration at an arm site, a group of a
                # run (each lowers to zero or one value; value_run_select enforces the
                # total), and a decoration between two groups of a run.
                "preproc_conditional_property_value:<children>": "optional-slot",
                "preproc_conditional_property_value_sequence:value": "optional-slot",
                "preproc_conditional_property_value_sequence:<children>": "optional-slot",
                # Item 81: a decoration before the `;` of a relation arm.
                "preproc_conditional_table_relation:<children>": "optional-slot"},
         # Every visible kind _property_value offers (grammar.js _property_value),
         # the nested whole value included, and the arm's own ';'. Plus
         # namespace_value_list, the arm of a keyed Namespaces whole value (B4).
         arm={"identifier", "quoted_identifier", "table_relation_value", ";",
              "boolean", "integer", "decimal", "string_literal", "verbatim_string",
              "date_literal", "time_literal", "datetime_literal",
              "preproc_conditional_property_value",
              "preproc_conditional_property_value_sequence",
              "caption_value", "ml_value_list", "namespace_value_list",
              "tabledata_permission_list",
              "order_by_list", "implementation_value_list", "option_member_list",
              "sorting_value", "link_value_list", "property_expression",
              "keyword_identifier", "where_clause", "object_reference_value",
              "decimal_range_value", "signed_integer_list",
              # B8: a CalcFormula whole value's arms
              "aggregate_formula", "lookup_formula"})
# B11 (spec 2026-10-05-property-value-runs-design.md 5.3): a run of 2+ core-bearing
# whole-value groups. Contract whole-value-run: zero or one value, enforced by the
# assembler (single-slot here is metadata); anything else is one-reading (debt B12).
register("preproc_conditional_property_value_sequence", "assembler",
         "tools.config_oracle.lowering.assemblers.value_run_select",
         hosts={"property:value": "single-slot",
                "preproc_conditional_property_value:value": "single-slot"})
# Non-prefixed special type: completes an earlier table relation (spec section 3).
# Consumed by table_relation_select as a RelationContinuation; never lowered directly.
# B5: also a direct child of table_relation_value, as the shared `else` tail after a
# value-start #if that is the relation's conditional head (`#if X if (..) A #else
# if (..) B #endif else C`; alc accepts it, tools/alc_probe/cases/table-relation-keying/
# decide-value-start-if-continuation.al), and since item 29 after a conditional tail
# (`if (..) A #if X else if (..) B #endif else C`). There table_relation_value's own lowering
# consumes it (engine._lower_relation_item): the same else-relation-join as an arm's fragment.
register("else_table_relation_fragment", "fragment", None,
         hosts={"preproc_conditional_table_relation:<children>": "consumed",
                "table_relation_value:<children>": "consumed"})

# --- Task 11: expressions split across #if arms, regrouped by the alc-measured
# precedence table (lowering/expression.py). Hosts are the census output.
# The tail follows the expression it continues and extends it (ToPrevious):
# assignment RHS, exit value, argument (also inside a preproc_conditional_arguments
# arm), if/while condition, for bound, subscript index, list element, property value
# (inside the property_expression that _property_value_with_split is aliased to, G5).
# B3 (2026-10-01): a second grammar form whose arms hold ONE operator each, the operand
# following #endif (`i := 1 #if X + #endif 2;`). Same type, hosts and fields, so a chosen
# arm still lowers to `operator operand ...` pairs; no arm chosen is contract-shape, and
# that configuration is invalid AL (alc_probe oracle-negative/split-operator.al).
# B7b-2 Phase A: the tail is recursive (a nested group in an arm or a prefix arm, a
# consecutive group after a root tail) and the ternary condition / else and the range's
# right end are roots. One region assembler (lowering/regions.py, spec section 7) owns
# every one: a root tail and the expression before it are one item of the host's item loop
# (engine.lower_items -> regions.assemble_with_tail, one invocation); a nested or consecutive
# tail is consumed by the enclosing region. The handler is reached only by a tail with no
# expression before it, which is contract-shape.
# Every spec 5.1 root is a host below. The Phase B roots (Task 7, the `_region_root*` rules)
# need no root-specific lowering: a root tail is one item of its host's item loop either way
# (tests/test_regions.py::test_region_root_hosts, every root at every configuration). The
# split-if and split-call hosts are listed so the census agrees, but their own node types are
# unsupported (C1, test_split_roots_stay_unsupported).
register("preproc_conditional_expression_tail", "assembler", "tools.config_oracle.lowering.regions.assemble",
         hosts={**{h: "consumed" for h in (
             "argument_list:<children>", "assignment_statement:<children>", "exit_statement:<children>",
             "for_statement:<children>", "if_statement:<children>", "list_literal:<children>",
             "preproc_conditional_arguments:<children>", "preproc_split_paren_close:<children>",
             "property_expression:<children>",
             "subscript_expression:<children>", "while_statement:<children>",
             "range_expression:<children>", "ternary_expression:<children>",
             "preproc_conditional_expression_tail:<children>", "preproc_operand_prefix:<children>")},
                **{f"{h}:<children>": "consumed" for h in (
             "case_statement", "foreach_statement", "parenthesized_expression", "preproc_guarded_statement",
             "preproc_split_call_statement", "preproc_split_case_statement_end",
             "preproc_split_else_begin_over_endif", "preproc_split_if_begin_asymmetric",
             "preproc_split_if_begin_else", "preproc_split_if_else_statement", "preproc_split_if_statement",
             "preproc_split_if_then_begin", "preproc_split_if_then_begin_else_shared",
             "preproc_split_open_statement", "preproc_split_procedure_body", "repeat_statement",
             "with_statement",
             # B7b-2 Phase C: a tail inside a list-elements group's element (its own root,
             # the group's item loop) and inside an operand-group arm (the enclosing region).
             "preproc_conditional_list_elements", "preproc_conditional_operand")}})
# The prefix sits inside a binary node, between `operator` and `right` (the typed prefix of
# in/is/as too, spec 5.3). engine.lower's root dispatch assembles the region holding it
# before any slot lookup; the assembler still checks these hosts, so the census and the
# handler agree. Reached on its own (never, by construction) it is contract-shape.
# B7b-2 Phase C (spec 6.3): a leading prefix is an earlier sibling of its root's expression
# in the root's slot (every region root, a case pattern, a property value), so the host's
# item loop hands `prefix+ expr [tail]` to regions.assemble_with_tail as one item; in a
# unary, a group arm or a prefix arm it is a member of the enclosing region. The split
# hosts' own node types stay unsupported (C1).
register("preproc_operand_prefix", "assembler", "tools.config_oracle.lowering.regions.assemble",
         hosts={**{f"{k}:<children>": "consumed" for k in (
             "additive_expression", "comparison_expression", "logical_expression",
             "multiplicative_expression", "as_expression", "in_expression", "is_expression")},
                **{f"{k}:<children>": "consumed" for k in (
             "argument_list", "assignment_statement", "case_branch", "case_statement",
             "exit_statement", "for_statement", "foreach_statement", "if_statement", "list_literal",
             "parenthesized_expression", "preproc_conditional_arguments", "preproc_split_paren_close",
             "preproc_conditional_case_patterns", "preproc_conditional_expression_tail",
             "preproc_conditional_list_elements", "preproc_conditional_operand",
             "preproc_guarded_statement", "preproc_operand_prefix", "preproc_split_call_statement",
             "preproc_split_case_branch", "preproc_split_case_extended",
             "preproc_split_case_statement_end", "preproc_split_else_begin_over_endif",
             "preproc_split_if_begin_asymmetric", "preproc_split_if_begin_else",
             "preproc_split_if_else_statement", "preproc_split_if_statement",
             "preproc_split_if_then_begin", "preproc_split_if_then_begin_else_shared",
             "preproc_split_open_statement", "preproc_split_procedure_body", "property_expression",
             "range_expression", "repeat_statement", "subscript_expression", "ternary_expression",
             "unary_expression", "while_statement", "with_statement")}})
# B7b-2 Phase C (spec 6.1-6.2): the operand group, its receiver variant (member / subscript
# object, call function, assignment target) and the typed rights of in/is/as, one visible
# type. Every edge into it is a region edge (spec 3.1), so in a binary, a unary, a group arm,
# a prefix arm or a typed right it is spliced by the region that holds it: its active arm's
# items, or nothing. Standing as a root's expression (every other slot below) the handler
# composes that root's region, the group alone. No active arm at a slot that needs an
# operand is contract-shape. The split hosts' own node types stay unsupported (C1).
register("preproc_conditional_operand", "assembler", "tools.config_oracle.lowering.regions.assemble",
         hosts={h: "consumed" for h in (
             "additive_expression:left", "additive_expression:right", "argument_list:<children>",
             "as_expression:left", "as_expression:right", "assignment_expression:left",
             "assignment_expression:right", "assignment_statement:left", "assignment_statement:right",
             "call_expression:function", "case_statement:expression", "comparison_expression:left",
             "comparison_expression:right", "exit_statement:return_value", "for_statement:end",
             "for_statement:start", "foreach_statement:iterable", "if_statement:condition",
             "in_expression:left", "in_expression:right", "is_expression:left", "is_expression:right",
             "list_literal:<children>", "logical_expression:left", "logical_expression:right",
             "member_expression:object", "multiplicative_expression:left",
             "multiplicative_expression:right", "page_field:source", "parenthesized_expression:<children>",
             "preproc_conditional_arguments:<children>", "preproc_split_paren_close:<children>",
             "preproc_conditional_expression_tail:operand",
             "preproc_conditional_list_elements:<children>", "preproc_conditional_operand:operand",
             "preproc_guarded_statement:condition", "preproc_operand_prefix:operand",
             "preproc_split_call_statement:<children>", "preproc_split_case_statement_end:expression",
             "preproc_split_else_begin_over_endif:condition", "preproc_split_field:source",
             "preproc_split_if_begin_asymmetric:condition", "preproc_split_if_begin_else:condition",
             "preproc_split_if_else_statement:condition", "preproc_split_if_statement:condition",
             "preproc_split_if_then_begin:condition", "preproc_split_if_then_begin_else_shared:condition",
             "preproc_split_open_statement:condition", "preproc_split_procedure_body:condition",
             "property_expression:<children>", "range_expression:left", "range_expression:right",
             "repeat_statement:condition", "report_column:source", "subscript_expression:<children>",
             "subscript_expression:index", "subscript_expression:object", "ternary_expression:condition",
             "ternary_expression:else_value", "ternary_expression:then_value", "unary_expression:operand",
             "while_statement:condition", "with_statement:record", "xmlport_attribute:source",
             "xmlport_element:source")})

# --- Task 12: var-tail-merge (assemblers.split_var_section_tail / engine.VarTailMerge).
# Added with the var_body fix (deferred-work item 8), unsupported until this task gave
# the engine a ToPrevious fragment for the cross-sibling merge into the PRECEDING
# var_section. Hosts are the census output (host_slots over node-types.json), which is
# exactly _BODY_HOSTS: this type is a `_body_element` member (grammar.js), so it appears
# everywhere every other body-element special type does.
register("preproc_split_var_section_tail", "assembler", _ASM + "split_var_section_tail",
         hosts=_BODY_HOSTS)

# --- Task 14: report-brace-owner (assemblers.report_brace_owner). One #if opens an
# outer dataitem; a later #if closes the inner one early. Hosts are the census
# output, every one a report/dataset body repeat. The brace close is consumed by
# the assembler through the inner dataitem it closes, never lowered on its own.
register("preproc_split_report_dataitem_open_over_endif", "assembler", _ASM + "report_brace_owner",
         hosts={f"{k}:<children>": "splice-repeat" for k in (
             "dataset_body", "dataset_mod_body", "preproc_conditional_dataset",
             "preproc_conditional_report", "report_body")})
register("preproc_split_report_brace_close", "fragment", None,
         hosts={"report_dataitem:<children>": "consumed"})

SPECIAL_NON_PREFIXED = {"else_table_relation_fragment"}


def host_slots(node_types, type_name):
    subtypes = {t["type"]: [s["type"] for s in t.get("subtypes", [])] for t in node_types if "subtypes" in t}

    def expand(ts):
        out = set()
        for t in ts:
            out |= expand(subtypes[t]) if t in subtypes else {t}
        return out

    slots = set()
    for t in node_types:
        specs = list(t.get("fields", {}).items())
        if "children" in t:
            specs.append(("<children>", t["children"]))
        for name, spec in specs:
            if type_name in expand(x["type"] for x in spec.get("types", [])):
                slots.add(f"{t['type']}:{name}")
    return slots


def census(node_types):
    problems = []
    declared = {t["type"] for t in node_types if t.get("named") and t["type"].startswith("preproc")}
    for t in sorted(declared - REGISTRY.keys()):
        problems.append(f"unregistered: {t}")
    for t in sorted(REGISTRY.keys() - declared - SPECIAL_NON_PREFIXED):
        problems.append(f"stale entry, type no longer declared: {t}")
    for e in REGISTRY.values():
        if e.kind in ("directive", "trivia", "unsupported") or not e.hosts:
            continue
        real = host_slots(node_types, e.type)
        for slot in sorted(real - e.hosts.keys()):
            problems.append(f"host slot not classified: {e.type} in {slot}")
        for slot in sorted(e.hosts.keys() - real):
            problems.append(f"stale host slot: {e.type} in {slot}")
    known = {t["type"] for t in node_types}
    for e in REGISTRY.values():
        for k in sorted(e.arm or ()):
            if k not in known:
                problems.append(f"arm kind does not exist: {k} in {e.type}")
    return problems
