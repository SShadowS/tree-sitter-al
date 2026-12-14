// IMPL-01 B7a registry `na` evidence: an Implementation property inside a #if in a page layout
// group beside a field (host preproc_conditional_layout_mixed).
// expect: * accept
// expect: TPL2 reject(AL0124)
// source: recorded by IMPL-01, 2026-12-13, alc 18.0.41
interface IFoo { procedure Bar(); }
codeunit 50104 FooImpl implements IFoo { procedure Bar() begin end; }
table 50100 T { fields { field(1; K; Code[20]) { } } keys { key(PK; K) { Clustered = true; } } }
page 50101 P
{
    SourceTable = T;
    layout
    {
        area(Content)
        {
            group(G)
            {
#if TPL2
                Implementation = IFoo = FooImpl;
                field(K2; Rec.K) { }
#endif
                field(K; Rec.K) { }
            }
        }
    }
}
