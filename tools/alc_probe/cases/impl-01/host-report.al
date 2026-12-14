// IMPL-01 B7a registry `na` evidence: an Implementation property inside a #if in a report body
// (host preproc_conditional_report).
// expect: * accept
// expect: TPL2 reject(AL0124)
// source: recorded by IMPL-01, 2026-12-13, alc 18.0.41
interface IFoo { procedure Bar(); }
codeunit 50104 FooImpl implements IFoo { procedure Bar() begin end; }
table 50100 T { fields { field(1; K; Code[20]) { } } keys { key(PK; K) { Clustered = true; } } }
report 50103 R
{
    ProcessingOnly = true;
#if TPL2
    Implementation = IFoo = FooImpl;
#endif
    dataset
    {
        dataitem(D; T) { }
    }
}
