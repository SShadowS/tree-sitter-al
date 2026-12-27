// expect: * accept
// source: alsem 2026-12-27: a column in a branch inside add, #else, nested #if
table 50100 A { fields { field(1; K; Integer) { } } }
report 50100 Base { dataset { dataitem(P; A) { } } }
reportextension 50101 Ext extends Base
{
    dataset
    {
        add(P)
        {
            column(C1; K) { }
#if X
            column(C2; K) { }
#if Y
            column(C3; K) { }
#endif
#else
            column(C4; K) { }
#endif
        }
    }
}
