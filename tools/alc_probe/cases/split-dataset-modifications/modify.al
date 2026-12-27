// expect: * accept
// source: alsem 2026-12-27: a whole modify in a branch
table 50100 A { fields { field(1; K; Integer) { } } }
report 50100 Base { dataset { dataitem(P; A) { } } }
reportextension 50101 Ext extends Base
{
    dataset
    {
#if X
        modify(P)
        {
            trigger OnAfterAfterGetRecord() begin Delete(); end;
        }
#endif
    }
}
