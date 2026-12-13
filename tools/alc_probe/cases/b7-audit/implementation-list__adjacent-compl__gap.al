// B7a witness (GAP): family implementation-list, base placement adjacent-compl, 27 cells; representative occ:_implementation_arm_t:0.3@declaration_body#adjacent-compl. IMPL-01's keyed Implementation property: the property's `;` in two complementary groups, the known property-terminator GAP (same ERROR before IMPL-01, at the generic property).
// Fixture b7_gap_implementation_list_test.txt#B7a GAP: implementation-list / adjacent-compl#0
// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41: the alc split verdicts of cell occ:_implementation_arm_t:0.3@declaration_body#adjacent-compl in tools/b7_audit/evidence.jsonl.gz
interface IFoo { procedure Bar(); }
codeunit 50104 FooImpl implements IFoo { procedure Bar() begin end; }
codeunit 50106 FooImpl2 implements IFoo { procedure Bar() begin end; }
enum 50105 E implements IFoo
{
    Extensible = true;
    DefaultImplementation = IFoo = FooImpl;
    value(0; A)
    {
        Implementation =
#if TPL
IFoo = FooImpl
#if X
;
#endif
#if not X
;
#endif

#else
            IFoo = FooImpl2;
#endif
    }
}
