// B7a witness (REJECTED/over-accepts(syntax)): family interface-extends, base placement holes-lead, 6 cells; representative occ:interface_declaration:2.0.1.0.1.0.0@preproc_conditional_object#holes-lead (this file: the source_file placement of the same key, same verdicts). From issue #43's extends list (b9001c99), first measured by the full B7a run at 3732be5a.
// Fixture b7_gap_interface_extends_test.txt#B7a REJECTED/over-accepts(syntax): interface-extends / holes-lead#0
// expect: !X accept
// expect: X reject(AL0107)
// source: recorded 2026-12-13, alc 18.0.41: the alc split verdicts of cell occ:interface_declaration:2.0.1.0.1.0.0@source_file#holes-lead in tools/b7_audit/evidence.jsonl.gz
interface IFoo
{
}

interface IBaz
{
}

interface IBar extends
#if X
,
#endif
IFoo , IBaz

{
}
