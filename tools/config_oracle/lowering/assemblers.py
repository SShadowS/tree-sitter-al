"""Assemblers: construct configured nodes from pieces across arms (spec section 3).

Each function's docstring IS its contract, including every edge rewrite it is
allowed to make. Anything not named there is an error.
"""
from __future__ import annotations

from tools.config_oracle import contracts
from tools.config_oracle.ir import Node
from tools.config_oracle.lowering.engine import (BlockCompletion, ElseAttachment, Following, Lowered, LoweringError, RelationContinuation,
                                                 SiblingsAfter, Terminator, VarTailMerge, _span_from_children,
                                                 absorb_arm_terminators,
                                                 lower)
from tools.config_oracle.lowering.select import chosen_arm, reading_active, split_arms


def active_arm(arms, endif, node, ctx):
    """Account directives and inactive arms; return the chosen arm's raw items."""
    choice = chosen_arm(node, arms, ctx)
    content = []
    for directive, items in arms:
        ctx.accounting.mark(directive, "directive")
        if directive.start == choice:
            content = items
        else:
            for c in items:
                ctx.accounting.mark(c, "inactive-arm")
    ctx.accounting.mark(endif, "directive")
    return content


def _lower_all(items, ctx, parent_kind):
    nodes = []
    for c in items:
        r = lower(c, ctx.child(parent_kind, c.field or "<children>"))
        if r.frags:
            raise LoweringError("unconsumed-fragment", c, "fragment inside an assembled run")
        nodes.extend(r.nodes)
    return nodes


def _terminator(tail, node, ctx, what):
    """An optional trailing `;` -> [Terminator]. Anything else is a shape error."""
    if not tail:
        return []
    if len(tail) != 1 or tail[0].kind != ";":
        raise LoweringError("contract-shape", node, f"{what} tail: {[t.kind for t in tail]}")
    return [Terminator(None, _lower_all(tail, ctx, node.kind)[0])]


def split_code_block_end(node, ctx) -> Lowered:
    """Contract split-code-block-end. Host: the last child of a `code_block`
    (policy `consumed`). Emits no nodes, only fragments. Rewrites allowed:

    A  arm `preproc_split_end [;]`:
       * `preproc_split_end` -> the code_block's `end_keyword` (BlockCompletion,
         no statements; token alias, same interval);
       * `;` -> Terminator, landing after the statement that owns the code_block
         in the nearest statement host.
    B  arm `stmts… end_keyword else_keyword begin_keyword stmts… end_keyword [;]`:
       * the leading statements, with their `;`, are appended to the code_block's
         `statement_block` (created as its `body` if the block had none);
       * the first `end_keyword` closes the code_block (BlockCompletion);
       * `else_keyword` + a NEW `code_block(begin_keyword [body: statement_block]
         end_keyword)` -> ElseAttachment, which only the `if_statement` whose
         `then_branch` is this code_block consumes: the else keyword and the new
         block (field `else_branch`) become that if_statement's last children.
         Any other owner leaves it unconsumed, which is an error;
       * the trailing `;` -> Terminator, as in A.
    C  arm `stmts… end_keyword [;]` (issue #42, a later arm only): the leading
       statements as in B, the `end_keyword` closes the code_block
       (BlockCompletion), the `;` -> Terminator, as in A.
    No other edge changes. Every leaf of the chosen arm is kept; every leaf of
    the other arms is `inactive-arm`; directives are `directive`.
    """
    if ctx.policy(contracts.REGISTRY[node.kind], node) == "unsupported":
        raise LoweringError("unsupported-type", node, ctx.host())   # item 69: nested in a split host
    arms, endif = split_arms(node)
    arm = active_arm(arms, endif, node, ctx)
    if not arm:
        raise LoweringError("contract-shape", node, "empty arm")
    if arm[0].kind == "preproc_split_end":
        end = _lower_all(arm[:1], ctx, node.kind)[0]
        return Lowered([], [BlockCompletion(None, [], end)] + _terminator(arm[1:], node, ctx, "shape A"))
    ends = [i for i, c in enumerate(arm) if c.kind == "end_keyword"]
    if len(ends) == 1 and all(c.kind == ";" for c in arm[ends[0] + 1:]):
        lead = _lower_all(arm[:ends[0]], ctx, "statement_block")
        end = _lower_all([arm[ends[0]]], ctx, "code_block")[0]
        return Lowered([], [BlockCompletion(None, lead, end)] + _terminator(arm[ends[0] + 1:], node, ctx, "shape C"))
    if len(ends) != 2 or arm[ends[0] + 1].kind != "else_keyword" or arm[ends[0] + 2].kind != "begin_keyword":
        raise LoweringError("contract-shape", node, "shape B: " + " ".join(c.kind for c in arm))
    first, second = ends
    lead = _lower_all(arm[:first], ctx, "statement_block")
    end1, else_kw, begin = _lower_all(arm[first:first + 3], ctx, "code_block")
    inner = _lower_all(arm[first + 3:second], ctx, "statement_block")
    end2 = _lower_all([arm[second]], ctx, "code_block")[0]
    return Lowered([], [BlockCompletion(None, lead, end1),
                        ElseAttachment(None, else_kw, _else_block(begin, inner, end2, ctx))]
                   + _terminator(arm[second + 1:], node, ctx, "shape B"))


def _else_block(begin, inner, end, ctx):
    """A NEW `code_block(begin [body: statement_block(inner)] end)`, field `else_branch`. The
    statement run gets normalisation arm-terminator (engine.absorb_arm_terminators)."""
    inner = absorb_arm_terminators(inner, ctx)
    kids = [begin]
    if inner:
        kids.append(_span_from_children(Node("statement_block", True, "body", 0, 0, inner)))
    kids.append(end)
    return _span_from_children(Node("code_block", True, "else_branch", 0, 0, kids))


def else_begin_over_endif(node, ctx) -> Lowered:
    """Contract else-begin-over-endif (reading arm:inactive, used only for the
    widened shapes). Host: the last child of a `code_block` (policy `consumed`).
    Children: `#if stmts* end (; end)* else [if E then]* begin stmts* ... #endif
    stmts* end`, one #if arm, no #else. Rewrites allowed:
      * arm not selected: the statements after #endif, with their `;`, are
        appended to the code_block's `statement_block` (created as its `body` if
        the block had none) and the final `end` closes it (BlockCompletion);
      * arm selected, BASE shape `#if end else begin stmts* #endif stmts* end`:
        the arm's `end` closes the code_block (BlockCompletion, no statements);
        `else_keyword` + a NEW `code_block(begin_keyword [body: statement_block(
        arm stmts + tail stmts)] final end_keyword)` -> ElseAttachment, which only
        the `if_statement` whose `then_branch` is this code_block consumes (as in
        split-code-block-end shape B);
      * arm selected, WIDENED shape (statements before the first `end`, more than
        one `end`, or an `if … then` / nested `begin` reopen): one-reading.
    No other edge changes. Directives are `directive`, the unselected arm
    `inactive-arm`, every other leaf `kept`."""
    entry = contracts.REGISTRY[node.kind]
    ctx.policy(entry, node)
    cut = _cut_at_endif(node)
    tail = node.children[cut + 1:]
    if not tail or tail[-1].kind != "end_keyword":
        raise LoweringError("contract-shape", node, "tail does not end in `end`")
    arms, endif = split_arms(node.copy(children=node.children[:cut + 1]))
    if not reading_active(node, entry, ctx, arms):
        arm = arms[0][1]
        base = ([i for i, c in enumerate(arm) if c.kind == "end_keyword"] == [0] and len(arm) >= 3
                and arm[1].kind == "else_keyword" and arm[2].kind == "begin_keyword"
                and not any(c.kind in ("if_keyword", "begin_keyword") for c in arm[3:]))
        if not base:
            raise _one_reading(node, ctx)
    arm = active_arm(arms, endif, node, ctx)
    stmts = _lower_all(tail[:-1], ctx, "statement_block")
    end = _lower_all(tail[-1:], ctx, "code_block")[0]
    if not arm:
        return Lowered([], [BlockCompletion(None, stmts, end)])
    end1, else_kw, begin = _lower_all(arm[:3], ctx, "code_block")
    inner = _lower_all(arm[3:], ctx, "statement_block") + stmts
    return Lowered([], [BlockCompletion(None, [], end1),
                        ElseAttachment(None, else_kw, _else_block(begin, inner, end, ctx))])


_NESTED_HEADER_GROUPS = ("preproc_conditional_procedure_header", "preproc_conditional_procedure_preamble",
                         "preproc_conditional_trigger_preamble")
_ROUTINE_BUILT = {"preproc_split_procedure": ("procedure_keyword", "procedure"),
                  "preproc_split_procedure_preamble": ("procedure_keyword", "procedure"),
                  "preproc_split_trigger_preamble": ("trigger_keyword", "trigger_declaration")}


def split_preamble(node, ctx) -> Lowered:
    """A preamble (header + var region) per arm, the shared body after `#endif`: split_procedure.
    shortcut: only the nested form (items 83, 85) is lowered; the flat form stays unsupported
    (milestone 3), because lowering it moves B7a's recorded routine-`;` witnesses
    (deferred item 94); upgrade with that item."""
    if not any(c.kind in _NESTED_HEADER_GROUPS for c in node.children):
        raise LoweringError("unsupported-type", node, ctx.host())
    return split_procedure(node, ctx)


def split_procedure(node, ctx) -> Lowered:
    """Contract split-procedure. Host: a declaration-body repeat slot (policy
    per registry). Also serves `preproc_split_procedure_preamble` when it holds a
    nested group (`split_preamble`), whose arms add the var region and whose shared
    tail is the body (item 83), and the trigger counterpart, building a
    `trigger_declaration` (item 85). Rewrites allowed:
      * the chosen arm's `_procedure_header` pieces followed by every piece after
        `#endif` (the shared `_procedure_tail`, lowered in place with host
        `procedure:<children>`) become ONE `procedure` node carrying this node's
        field, pieces keeping their own fields and order;
      * the chosen arm's `attribute_item`s are lifted out and become PRECEDING
        SIBLINGS of that procedure, in source order, as in the reference.
      * items 77, 83: a chosen arm that is one nested group
        (`preproc_conditional_procedure_header`/`_preamble`) is replaced by ITS
        chosen arm, recursively; its directives are `directive`, its other arms
        `inactive-arm`.
    A chosen arm with no header (an #if without #else, inactive) is a shape
    error: there is no procedure to build. Fragments are refused.
    """
    ctx.policy(contracts.REGISTRY[node.kind], node)
    cut = next((i for i, c in enumerate(node.children) if c.kind == "preproc_endif"), None)
    if cut is None:
        raise LoweringError("contract-shape", node, "no #endif")
    arms, endif = split_arms(node.copy(children=node.children[:cut + 1]))
    header = active_arm(arms, endif, node, ctx)
    host, leading_attrs = node, []
    while header and header[-1].kind in _NESTED_HEADER_GROUPS \
            and all(h.kind == "attribute_item" for h in header[:-1]):  # item 82: attributes before the group
        leading_attrs += header[:-1]
        group = header[-1]
        ctx.child(host.kind, "<children>").policy(contracts.REGISTRY[group.kind], group)
        host = group
        header = active_arm(*split_arms(host), host, ctx)
    header = leading_attrs + header
    keyword, built = _ROUTINE_BUILT[node.kind]
    if not any(h.kind == keyword for h in header):
        raise LoweringError("contract-shape", node, f"chosen arm has no {built} header")
    attrs = _lower_all([h for h in header if h.kind == "attribute_item"], ctx, node.kind)
    parts = _lower_all([h for h in header if h.kind != "attribute_item"] + node.children[cut + 1:],
                       ctx, built)
    proc = _span_from_children(Node(built, True, node.field, 0, 0, parts))
    return Lowered(attrs + [proc])


def split_case_statement_end(node, ctx) -> Lowered:
    """Contract split-case-end. Host: a statement position (policy per registry).
    Children: `case_keyword expression of_keyword [body: case_body] pattern-run ':'`
    then an #if/#elif/#else group whose every arm is ONE
    `preproc_split_case_end_branch` =
    `body [decorations ;] case-groups* end_keyword ; following: statement_block`.
    Rewrites allowed:
      * the pieces before `#if` plus the chosen branch assemble ONE `case_statement`
        carrying this node's field, children in the reference's order:
        `case_keyword expression of_keyword body: case_body end_keyword`;
      * the pattern run (fields `pattern`, `,`) and `:`, followed by the branch's
        `body` statement and its optional `;`, form a NEW final `case_branch`
        appended to the `case_body` (created, field `body`, if the node had none);
        a Terminator the body slot emits is consumed by that case_branch;
      * the `preproc_conditional_case` groups after that branch (deferred item 50) follow
        it in the `case_body`, so their `;`s attach as in any case run (case_terminators);
      * the branch's `end_keyword` is the case_statement's `end_keyword`;
      * the `;` after it -> Terminator anchored to the case_statement;
      * the `following` statement_block is dissolved: its statements -> Following
        anchored to the case_statement, i.e. SIBLINGS after it (and after its `;`)
        in the host, never inside it.
    Every piece is lowered through `lower()`, so a `preproc_conditional_case_patterns`
    in the pattern run raises unsupported-type (milestone 2). Anything else in the
    shape is contract-shape; a fragment escaping the case or `following` is refused.
    """
    ctx.policy(contracts.REGISTRY[node.kind], node)
    cut = next((i for i, c in enumerate(node.children) if c.kind == "preproc_if"), None)
    of = next((i for i, c in enumerate(node.children) if c.kind == "of_keyword"), None)
    if cut is None or of is None or of > cut:
        raise LoweringError("contract-shape", node, "expected `case … of` before #if")
    lead, rest = node.children[:of + 1], node.children[of + 1:cut]
    body = rest[0] if rest and rest[0].kind == "case_body" and rest[0].field == "body" else None
    patterns = rest[1:] if body is not None else rest
    if len(patterns) < 2 or patterns[-1].kind != ":":
        raise LoweringError("contract-shape", node, "no `pattern… :` before #if")
    arms, endif = split_arms(node.copy(children=node.children[cut:]))
    arm = active_arm(arms, endif, node, ctx)
    if len(arm) != 1 or arm[0].kind != "preproc_split_case_end_branch":
        raise LoweringError("contract-shape", node, "chosen arm is not one case_end_branch")
    br = arm[0]
    ctx.child(node.kind, "<children>").policy(contracts.REGISTRY[br.kind], br)
    ends = [i for i, c in enumerate(br.children) if c.kind == "end_keyword"]
    tail = br.children[ends[0]:] if len(ends) == 1 else []
    if len(tail) != 3 or tail[1].kind != ";" or tail[2].field != "following"             or tail[2].kind != "statement_block" or ends[0] == 0:
        raise LoweringError("contract-shape", br, "expected `body [;] end ; following:` "
                            + " ".join(f"{c.field}:{c.kind}" if c.field else c.kind for c in br.children))
    end_kw, semi, following = tail
    # Deferred item 50: the branch is `body [decorations ;]`; the groups after it are
    # case_body siblings (`;` groups, more branches), which is where the flat grammar puts them.
    head = br.children[:ends[0]]
    own = next((i for i, c in enumerate(head) if c.kind == ";" and c.field is None), None)
    cut_at = own + 1 if own is not None else next(i for i, c in enumerate(head) if c.field == "body") + 1
    head, siblings = head[:cut_at], head[cut_at:]
    if any(c.kind != "preproc_conditional_case" for c in siblings):
        raise LoweringError("contract-shape", br, "expected only case groups after the final branch")
    branch = Node("case_branch", True, None, patterns[0].start, head[-1].end, patterns + head)
    items = [branch] + siblings
    case_body = body.copy(children=body.children + items) if body is not None         else Node("case_body", True, "body", branch.start, items[-1].end, items)
    raw = Node("case_statement", True, node.field, node.start, end_kw.end, lead + [case_body, end_kw])
    r = lower(raw, ctx)
    f = lower(following, ctx.child(br.kind, "following"))
    if r.frags or f.frags:
        raise LoweringError("unconsumed-fragment", node, "fragment escaping the case or `following`")
    case = r.nodes[0]
    stmts = f.nodes[0].children if f.nodes else []
    term = _lower_all([semi], ctx, "statement_block")[0]
    # Order matters: the host inserts each fragment right after the anchor, so the
    # Terminator (inserted last) lands between the case and the Following statements.
    return Lowered([case], [Following(case, stmts), Terminator(case, term)])


def split_var_section_tail(node, ctx) -> Lowered:
    """Contract var-tail-merge (see engine.VarTailMerge). Host: a body-element
    repeat slot (policy per registry, the census set for a `_body_element`
    member). Children: `#if variables:var_body <body elements>... (#elif|#else
    [variables:var_body] <body elements>...)* #endif`. The chosen arm's
    `variables` var_body's own children (the declarations, lowered under
    `var_body:<children>`) become a VarTailMerge fragment (a ToPrevious): it
    binds to the preceding lowered sibling and there performs the named rewrite
    (engine.VarTailMerge). The arm's other items are lowered in place (host
    `<node.kind>:<children>`) and emitted as ordinary nodes, siblings placed
    right after that section by the loop that binds ToPrevious fragments
    (`frag._skip` set to their count). No arm selected (or an arm with no
    `variables`) still emits a VarTailMerge, with `decls == []` -- a no-op that
    still enforces the preceding-var_section check. Directives are `directive`,
    other arms `inactive-arm`."""
    ctx.policy(contracts.REGISTRY[node.kind], node)
    arms, endif = split_arms(node)
    arm = active_arm(arms, endif, node, ctx)
    variables = next((c for c in arm if c.field == "variables"), None)
    rest = [c for c in arm if c.field != "variables"]
    decls = _lower_all(variables.children, ctx, variables.kind) if variables is not None else []
    others = _lower_all(rest, ctx, node.kind)
    frag = VarTailMerge(None, decls)
    frag._skip = len(others)
    return Lowered(others, [frag])


def _select_arm(node, ctx):
    """Shared by the two value selections below. Refuse an `unsupported` host;
    account directives and inactive arms; split the chosen arm into its items
    and its optional trailing `;` (lowered to a Terminator, terminator-hoist: it
    is the configured property's own `;`). More than one item, or an item kind
    outside the registered `arm` set, is contract-shape."""
    entry = contracts.REGISTRY[node.kind]
    if ctx.policy(entry, node) == "unsupported":
        raise LoweringError("unsupported-type", node, ctx.host())
    arms, endif = split_arms(node)
    items = list(active_arm(arms, endif, node, ctx))
    semi = items.pop() if items and items[-1].kind == ";" else None
    # Item 81: decorations and groups of `;` between the arm's relation and its `;`
    tail = []
    while len(items) > 1 and (items[-1].kind == node.kind or _is_decoration(items[-1])):
        tail.insert(0, items.pop())
    if len(items) > 1 or (items and items[0].kind not in entry.arm):
        raise LoweringError("contract-shape", node, "arm: " + " ".join(c.kind for c in items))
    tail_frags = []
    for c in tail:
        r = lower(c, ctx.child(node.kind, "<children>"))
        if r.nodes:
            raise LoweringError("contract-shape", c, "arm tail lowered to nodes")
        tail_frags.extend(r.frags)
    term = [Terminator(None, _lower_all([semi], ctx, node.kind)[0])] if semi is not None else []
    return items, tail_frags + term


def table_relation_select(node, ctx) -> Lowered:
    """Contract else-relation-join (see engine.RelationContinuation). Host: a
    `table_relation_value:<children>` slot (the #if continues the relation before
    it, G1); `table_relation_expression:<children>` is policy `unsupported` ->
    unsupported-type. The chosen arm is ONE of: an `else_table_relation_fragment`
    (-> RelationContinuation), or a complete `table_relation_expression` (-> a
    node taking the conditional's own field); then an optional `;` (-> Terminator,
    terminator-hoist). An empty or unselected arm contributes nothing. An arm
    kind outside the registered `arm` set, or anything else, is contract-shape.
    A whole property value that is a #if is NOT this contract since G6: it is
    preproc_conditional_property_value, whole_value_select."""
    items, frags = _select_arm(node, ctx)
    nodes = []
    if items and items[0].kind == "else_table_relation_fragment":
        frags.insert(0, _relation_continuation(items[0], ctx))
    elif items and items[0].kind == node.kind:
        # Item 78: an else-group arm that is itself a group of else arms; its continuation
        # comes before this arm's own `;` (tools/alc_probe/cases/item29-relation-chain/s11-*).
        r = lower(items[0], ctx.child(node.kind, "<children>"))
        nodes, frags = r.nodes, r.frags + frags
    elif items and ctx.parent_kind == "if_table_relation":
        # Item 29, then_relation host: the flat parse holds the arm's simple_table_relation
        # itself, with no table_relation_expression around it.
        expr = items[0]
        if expr.kind != "table_relation_expression" or len(expr.children) != 1 \
                or expr.children[0].kind != "simple_table_relation":
            raise LoweringError("contract-shape", node, "then_relation arm: expected one simple_table_relation")
        nodes = [n.copy(field=node.field) for n in _lower_all(expr.children, ctx, expr.kind)]
    elif items:
        nodes = [n.copy(field=node.field) for n in _lower_all(items, ctx, node.kind)]
    return Lowered(nodes, frags)


def _relation_continuation(frag, ctx):
    """An else_table_relation_fragment -> its RelationContinuation (else-relation-join). Also
    used by engine._lower_relation_item for the fragment as a direct table_relation_value child."""
    if len(frag.children) != 2 or frag.children[0].kind != "else_keyword":
        raise LoweringError("contract-shape", frag, "expected `else else_relation:`")
    else_kw = _lower_all(frag.children[:1], ctx, frag.kind)[0]   # an ordinary node: marked kept once
    rel = _lower_all(frag.children[1:], ctx, frag.kind)[0]
    return RelationContinuation(None, else_kw, rel)


PCPV = "preproc_conditional_property_value"
PCPV_SEQ = "preproc_conditional_property_value_sequence"


def _is_decoration(c):
    return c.kind == PCPV and c.field is None


def whole_value_select(node, ctx) -> Lowered:
    """Contract whole-value-select (G6), at every value site (B11 spec 5.3). Hosts:
    `property:value` (a property's whole value is the #if),
    `preproc_conditional_property_value:value` (nested in a whole-value arm, G3),
    `preproc_conditional_property_value_sequence:value` (a group of a run), and the three
    decoration slots `property:<children>`, `preproc_conditional_property_value:<children>`
    and `preproc_conditional_property_value_sequence:<children>`. The chosen arm holds:
      * unfielded directive-only empty groups (decorations, before or after the core),
        lowered by this same contract to nothing: directives and inactive arms only;
      * at most ONE core in field `value`, of a registered arm kind (-> that node, taking
        this conditional's own field: the flat parse's `property.value`). A nested group
        or sequence in the core is lowered recursively, its fragments passing up in
        source order;
      * an optional `;` outside the field (-> Terminator, terminator-hoist: the
        configured property's own `;`).
    An empty or unselected arm contributes nothing. An arm item without the `value`
    field, a kind outside the `arm` set, a decoration that lowers to nodes, or more than
    one value node, is contract-shape: a sequence, not an arm, is where several groups
    live. No other edge changes."""
    entry = contracts.REGISTRY[node.kind]
    if ctx.policy(entry, node) == "unsupported":
        raise LoweringError("unsupported-type", node, ctx.host())
    arms, endif = split_arms(node)
    nodes, frags = [], []
    for c in active_arm(arms, endif, node, ctx):
        if c.kind == ";" and not c.children:
            frags.append(Terminator(None, _lower_all([c], ctx, node.kind)[0]))
        elif _is_decoration(c):
            r = lower(c, ctx.child(node.kind, "<children>"))
            if r.nodes:
                raise LoweringError("contract-shape", c, "decoration lowered to nodes")
            frags.extend(r.frags)
        elif c.field != "value":
            raise LoweringError("contract-shape", node, f"arm value in field {c.field!r}, not 'value'")
        elif c.kind not in entry.arm:
            raise LoweringError("contract-shape", node, "arm: " + c.kind)
        elif c.kind in (PCPV, PCPV_SEQ, "table_relation_value"):
            # (a table_relation_value hoists the `;` of a group of `;` arms, item 81)
            r = lower(c, ctx.child(node.kind, "value"))
            nodes.extend(n.copy(field=node.field) for n in r.nodes)
            if c.kind == "table_relation_value":
                for f in r.frags:
                    f.anchor = None   # its anchor is the node copied just above
            frags.extend(r.frags)
        else:
            # Any other arm value is an ordinary subtree: a fragment inside it is refused.
            nodes.extend(n.copy(field=node.field) for n in _lower_all([c], ctx, node.kind))
    if len(nodes) > 1:
        raise LoweringError("contract-shape", node, f"{len(nodes)} values in one arm")
    return Lowered(nodes, frags)


def value_run_select(node, ctx) -> Lowered:
    """Contract whole-value-run (B11 spec 5.3). Hosts: `property:value` and
    `preproc_conditional_property_value:value`. Children: core-bearing groups in field
    `value` and unfielded directive-only empty groups between them, each lowered by
    whole_value_select, in source order. Zero or one value results, taking this node's
    field: a second value, or any value after a selected terminator, is
    lowering:one-reading -- the property's boundary moves with the configuration there
    (spec 3.4, roadmap B12). The predicate is this sequence's own (reading=None), as
    the region assembler's is. Every selected terminator passes up in source order (the
    first is the property's own, later ones become standalone `;` by mixed placement).
    No other edge changes."""
    if ctx.policy(contracts.REGISTRY[node.kind], node) == "unsupported":
        raise LoweringError("unsupported-type", node, ctx.host())
    values, frags, terminated = [], [], False
    for c in node.children:
        if c.kind != PCPV:
            raise LoweringError("contract-shape", node, "child: " + c.kind)
        r = lower(c, ctx.child(node.kind, c.field or "<children>"))
        if c.field is None and r.nodes:
            raise LoweringError("contract-shape", c, "decoration lowered to nodes")
        for n in r.nodes:
            if values or terminated:
                raise LoweringError("one-reading", node, ctx.host())
            values.append(n.copy(field=node.field))
        for f in r.frags:
            terminated = terminated or isinstance(f, Terminator)
            frags.append(f)
    return Lowered(values, frags)


# --- One-reading contracts (spec P4). The node's text nests across the #if
# ranges, so its tree shows ONE configuration's nesting, the entry's `reading`.
# That configuration lowers normally; every other one raises `one-reading`,
# which is never a pass.

def _one_reading(node, ctx):
    return LoweringError("one-reading", node, ctx.host())


def _cut_at_endif(node):
    cut = next((i for i, c in enumerate(node.children) if c.kind == "preproc_endif"), None)
    if cut is None or node.children[0].kind != "preproc_if":
        raise LoweringError("contract-shape", node, "expected `#if ... #endif ...`")
    return cut


def open_statement_reading(node, ctx) -> Lowered:
    """Contract open-statement (declared reading arm:not-else-led). Host: a
    statement position (policy per registry). LOWERS NO ARM: every path raises.
    If the chosen arm's first item is `else_keyword`, raise one-reading: the tree
    shows that `else` as a SIBLING of an if/case already complete before the #if,
    which no configuration's parse has; when every arm is else-led (Check.Report
    GB, MfgCarryOutAction W1) no configuration is the declared reading at all.
    Otherwise (a complete-prefix arm, or no arm chosen) raise unsupported-type.
    Both are milestone 3: the else-led lowering attaches the arm to the preceding
    if/case (as ElseAttachment does for else_begin), the complete-prefix one
    completes the arm's open prefix with the continuation after #endif."""
    ctx.policy(contracts.REGISTRY[node.kind], node)
    cut = _cut_at_endif(node)
    arms, _ = split_arms(node.copy(children=node.children[:cut + 1]))
    choice = chosen_arm(node, arms, ctx)
    arm = next((items for d, items in arms if d.start == choice), [])
    if arm and arm[0].kind == "else_keyword":
        raise _one_reading(node, ctx)
    raise LoweringError("unsupported-type", node, f"{ctx.host()}, complete-prefix arm (milestone 3)")


def block_end_in_else(node, ctx) -> Lowered:
    """Contract block-end-in-else (reading arm:else). Host: the last child of a
    `code_block` (policy `consumed`). Children: `#if stmts* (#elif stmts*)* #else
    stmts* end_keyword`; the group's #endif is in the NEXT procedure's block
    (preproc_split_block_close_after_endif). In the #else configuration: the #else
    arm's statements, with their `;`, are appended to the code_block's
    `statement_block` and the node's `end_keyword` closes the code_block
    (BlockCompletion). No other edge changes. Directives are `directive`, other
    arms `inactive-arm`. Any other configuration raises one-reading."""
    entry = contracts.REGISTRY[node.kind]
    ctx.policy(entry, node)
    end = node.children[-1]
    if end.kind != "end_keyword" or node.children[0].kind != "preproc_if":
        raise LoweringError("contract-shape", node, "expected `#if ... end`")
    # No #endif of its own: split the arms by position, not via split_arms.
    arms = []
    for c in node.children[:-1]:
        if c.kind in ("preproc_if", "preproc_elif", "preproc_else"):
            arms.append((c, []))
        else:
            arms[-1][1].append(c)
    if not reading_active(node, entry, ctx, arms):
        raise _one_reading(node, ctx)
    choice = chosen_arm(node, arms, ctx)
    for d, items in arms:
        ctx.accounting.mark(d, "directive")
        if d.start != choice:
            for c in items:
                ctx.accounting.mark(c, "inactive-arm")
    stmts = _lower_all(arms[-1][1], ctx, "statement_block")
    end_l = _lower_all([end], ctx, "code_block")[0]
    return Lowered([], [BlockCompletion(None, stmts, end_l)])


def block_close_after_endif(node, ctx) -> Lowered:
    """Contract block-close-after-endif (reading arm:else). Host: the last child
    of a `code_block` (policy `consumed`). Children: `#endif stmts* end_keyword`,
    no #if of its own. Its group is `group_of[#endif]`, the same group as the
    preceding preproc_split_block_end_in_else, so both decide the same reading.
    The #else reading is active when `arm_choice[group]` is that group's one
    `#else` directive (found by kind in `resolution.directives`, so an #elif in
    the group cannot be mistaken for it). In it: the #endif is `directive`, the
    statements (with their `;`) are appended to the code_block's
    `statement_block` and the `end` closes it (BlockCompletion). No other edge
    changes. Any other configuration raises one-reading."""
    entry = contracts.REGISTRY[node.kind]
    ctx.policy(entry, node)
    endif, end = node.children[0], node.children[-1]
    if endif.kind != "preproc_endif" or end.kind != "end_keyword" or entry.reading != "arm:else":
        raise LoweringError("contract-shape", node, "expected `#endif ... end`, reading arm:else")
    res = ctx.resolution
    group = res.group_of.get(endif.start)
    if group is None or group not in res.arm_choice:
        raise LoweringError("directive-unknown", node, f"no resolver group for #endif at {endif.start}")
    elses = [d.hash for d in res.directives if d.kind == "else" and res.group_of.get(d.hash) == group]
    if len(elses) != 1 or res.arm_choice[group] != elses[0]:
        raise _one_reading(node, ctx)
    ctx.accounting.mark(endif, "directive")
    stmts = _lower_all(node.children[1:-1], ctx, "statement_block")
    end_l = _lower_all([end], ctx, "code_block")[0]
    return Lowered([], [BlockCompletion(None, stmts, end_l)])


_REOPEN_KIND = {"group_keyword": "group_section", "repeater_keyword": "repeater_section",
                "cuegroup_keyword": "cuegroup_section", "fixed_keyword": "fixed_section",
                "grid_keyword": "grid_section"}


def container_reopen(node, ctx) -> Lowered:
    """Contract container-reopen (reading arm:if). Host: the closing position of
    a layout container's body block (`<kind>_section:<children>`, policy
    `consumed`). Children: `#if } <kw> ( name ) { [body] #endif [body] }`. In the
    #if configuration, the named rewrite **container-reopen**:
      * the arm's `}` closes the host container: returned as a node, at the
        position a plain `}` takes;
      * the header (`<kw>`, `(`, `name`, `)`), `{`, both body halves merged into
        ONE `layout_container_body` (field `body`) and the final `}` build a NEW
        container of the matching kind (group_keyword -> group_section, ...),
        returned as SiblingsAfter: inserted right after the host container in its
        layout body.
    No other edge changes. Directives are `directive`. Any other configuration
    raises one-reading."""
    entry = contracts.REGISTRY[node.kind]
    ctx.policy(entry, node)
    cut = _cut_at_endif(node)
    head, tail = node.children[1:cut], node.children[cut + 1:]
    if not reading_active(node, entry, ctx, [(node.children[0], head)]):
        raise _one_reading(node, ctx)
    header = [c for c in head[1:] if c.field != "body"]
    if not head or head[0].kind != "}" or not header or header[0].kind not in _REOPEN_KIND \
            or header[-1].kind != "{" or not tail or tail[-1].kind != "}":
        raise LoweringError("contract-shape", node, " ".join(c.kind for c in node.children))
    ctx.accounting.mark(node.children[0], "directive")
    ctx.accounting.mark(node.children[cut], "directive")
    close = _lower_all(head[:1], ctx, node.kind)[0]
    halves = [c for c in head[1:] + tail[:-1] if c.field == "body"]
    body = [Node("layout_container_body", True, "body", halves[0].start, halves[-1].end,
                 [k for h in halves for k in h.children])] if halves else []
    kind = _REOPEN_KIND[header[0].kind]
    raw = Node(kind, True, None, header[0].start, tail[-1].end, header + body + tail[-1:])
    r = lower(raw, ctx.child(ctx.parent_kind, ctx.slot))
    if r.frags:
        raise LoweringError("unconsumed-fragment", node, "fragment escaping the reopened container")
    return Lowered([close], [SiblingsAfter(None, r.nodes)])


# Expressions split across #if arms (contracts expression-continuation and operand-prefix)
# are lowered by the region assembler, lowering/regions.py (B7b-2 spec section 7).


# Mutation seam for test_report_brace (a labelled bad lowering): False leaves the
# `shared_body` items after the inner dataitem OUTSIDE it in the open-arm-inactive
# configuration. Never False outside that test.
_RB_MOVE_AFTER = True
_RB_BRACE = "preproc_split_report_brace_close"


def _report_body(items):
    """`report_body` (field `body`) over lowered items, or nothing when empty."""
    return [_span_from_children(Node("report_body", True, "body", 0, 0, items))] if items else []


def _body_items(body, ctx):
    return _lower_all(body.children, ctx, "report_body") if body is not None else []


def closed_by_groups(node):
    """A `report_dataitem` whose closing brace is in a run of #if groups."""
    return node.kind == "report_dataitem" and bool(node.children) and node.children[-1].kind == _RB_BRACE


def report_group_close(node, ctx) -> Lowered:
    """`dataitem(..) { [body] (#if [report_body] } [#else [report_body] [}]] #endif)+`, reached
    outside report_brace_owner: the chosen arms' items join the body in order and the one chosen
    `}` closes the dataitem. No chosen `}` is unconsumed-fragment (the dataitem stays open);
    a chosen arm with content after it is contract-shape (it is the enclosing body's)."""
    at = next(i for i, c in enumerate(node.children) if c.kind == _RB_BRACE)
    own, groups = node.children[:at], node.children[at:]
    body = next((c for c in own if c.field == "body"), None)
    head = _lower_all([c for c in own if c is not body], ctx, "report_dataitem")
    items, close = _body_items(body, ctx), []
    for g in groups:
        ctx.child("report_dataitem", "<children>").policy(contracts.REGISTRY[g.kind], g)
        arm = active_arm(*split_arms(g), g, ctx)
        if arm and close:
            raise LoweringError("contract-shape", g, "arm content after the dataitem's closing brace")
        if arm and arm[-1].kind == "}":
            close, arm = _lower_all(arm[-1:], ctx, "report_dataitem"), arm[:-1]
        for b in arm:
            items += _body_items(b, ctx)
    if not close:
        raise LoweringError("unconsumed-fragment", groups[0], "no chosen arm closes the dataitem")
    return Lowered([_span_from_children(Node("report_dataitem", True, node.field, 0, 0,
                                             head + _report_body(items) + close))])


def report_brace_owner(node, ctx) -> Lowered:
    """Contract report-brace-owner. Host: a report-body repeat slot (census set,
    policy per registry). Children: `#if <dataitem header> { [conditional_body:
    report_body] #endif [shared_body: report_body] }`. `shared_body` holds exactly
    one `report_dataitem` (the INNER one) whose last child is a
    `preproc_split_report_brace_close` = `#if [report_body] } [#else [report_body]]
    #endif`, handled here and never lowered on its own. Rewrites allowed:
      * open arm selected: ONE `report_dataitem` carrying this node's field, from
        the arm's header pieces, `{`, `body: report_body(conditional_body items +
        shared_body items)` and the final `}`. In it the inner dataitem's body
        gains the brace-close #if arm's report_body items and closes at that arm's
        `}`. The brace-close #if arm must be the chosen one, else contract-shape;
      * open arm not selected: the outer dataitem dissolves. Emitted: the
        shared_body items before the inner dataitem, then the inner dataitem with
        body = its own items + the brace-close #else items + the shared_body items
        after it, closed by this node's final `}`. The brace-close #if arm must NOT
        be chosen (the #else, or no arm when it has none), else contract-shape.
      * an #elif/#else arm present: every arm opens the dataitem, so the chosen one
        gives ONE `report_dataitem` as in the first case, and `shared_body` is an
        ordinary run (no inner dataitem required). No arm chosen is contract-shape.
    Every `report_body` wrapper is rebuilt (field `body`, omitted when empty);
    no other edge changes. Directives are `directive`, unselected arms
    `inactive-arm`, every other leaf `kept`. Fragments are refused."""
    ctx.policy(contracts.REGISTRY[node.kind], node)
    kids = node.children
    cut = _cut_at_endif(node)
    shared = [c for c in kids[cut + 1:] if c.field == "shared_body"]
    if kids[-1].kind != "}" or len(kids[cut + 1:-1]) != len(shared):
        raise LoweringError("contract-shape", node, " ".join(c.kind for c in kids))
    items = shared[0].children if shared else []
    arms, endif = split_arms(node.copy(children=kids[:cut + 1]))
    if len(arms) > 1:
        head = active_arm(arms, endif, node, ctx)
        if not head:
            raise LoweringError("contract-shape", node, "no arm opens the dataitem")
        cond = next((c for c in head if c.field == "conditional_body"), None)
        o_head = _lower_all([c for c in head if c is not cond], ctx, "report_dataitem")
        o_items = _body_items(cond, ctx) + _lower_all(items, ctx, "report_body")
        final = _lower_all(kids[-1:], ctx, "report_dataitem")
        return Lowered([_span_from_children(Node("report_dataitem", True, node.field, 0, 0,
                                                 o_head + _report_body(o_items) + final))])
    at = [i for i, c in enumerate(items) if c.kind == "report_dataitem" and c.children[-1].kind == _RB_BRACE]
    if len(at) != 1:
        raise LoweringError("contract-shape", node, f"{len(at)} inner dataitems closed by {_RB_BRACE}")
    before, inner, after = items[:at[0]], items[at[0]], items[at[0] + 1:]
    brace = inner.children[-1]
    ctx.child("report_dataitem", "<children>").policy(contracts.REGISTRY[brace.kind], brace)

    open_active =chosen_arm(node, arms, ctx) == arms[0][0].start
    b_arms, b_endif = split_arms(brace)
    if (chosen_arm(brace, b_arms, ctx) == b_arms[0][0].start) != open_active:
        raise LoweringError("contract-shape", brace, f"brace-close arm disagrees with the open arm "
                            f"({'selected' if open_active else 'not selected'})")
    head = active_arm(arms, endif, node, ctx)
    b_arm = active_arm(b_arms, b_endif, brace, ctx)
    b_close = b_arm[-1:] if open_active else []
    b_body = b_arm[:-1] if open_active else b_arm
    if (open_active and (not b_close or b_close[0].kind != "}")) or len(b_body) > 1 \
            or (b_body and b_body[0].kind != "report_body"):
        raise LoweringError("contract-shape", brace, "arm: " + " ".join(c.kind for c in b_arm))

    # The inner dataitem: header pieces and `{`, then its own body.
    i_head = _lower_all([c for c in inner.children[:-1] if c.field != "body"], ctx, "report_dataitem")
    i_items = _body_items(next((c for c in inner.children if c.field == "body"), None), ctx)
    i_items += _body_items(b_body[0] if b_body else None, ctx)
    before_l = _lower_all(before, ctx, "report_body")
    if open_active:
        close = _lower_all(b_close, ctx, "report_dataitem")
        inner_l = _span_from_children(Node("report_dataitem", True, inner.field, 0, 0,
                                           i_head + _report_body(i_items) + close))
        o_head = _lower_all([c for c in head if c.field != "conditional_body"], ctx, "report_dataitem")
        cond = next((c for c in head if c.field == "conditional_body"), None)
        o_items = _body_items(cond, ctx) + before_l + [inner_l] + _lower_all(after, ctx, "report_body")
        final = _lower_all(kids[-1:], ctx, "report_dataitem")
        return Lowered([_span_from_children(Node("report_dataitem", True, node.field, 0, 0,
                                                 o_head + _report_body(o_items) + final))])
    after_l = _lower_all(after, ctx, "report_body")
    if _RB_MOVE_AFTER:
        i_items, after_l = i_items + after_l, []
    final = _lower_all(kids[-1:], ctx, "report_dataitem")
    inner_l = _span_from_children(Node("report_dataitem", True, inner.field, 0, 0,
                                       i_head + _report_body(i_items) + final))
    return Lowered(before_l + [inner_l] + after_l)
