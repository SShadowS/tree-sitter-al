// expect: * accept
// source: alsem 2026-12-27: modifications of several kinds in #if/#elif/#else, others around them
table 50100 A { fields { field(1; K; Integer) { } } }
report 50100 Base { dataset { dataitem(P; A) { } } }
reportextension 50101 Ext extends Base
{
    dataset
    {
        add(P) { column(C0; K) { } }
#if X
        modify(P) { trigger OnBeforePreDataItem() begin end; }
        addfirst(P) { dataitem(F; A) { } }
#elif Y
        addlast(P) { dataitem(L; A) { } }
#else
        add(P) { column(C9; K) { } }
#endif
    }
}
