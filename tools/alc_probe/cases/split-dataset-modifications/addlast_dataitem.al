// expect: * accept
// source: alsem 2026-12-27: a whole data item inside addlast
table 50100 A { fields { field(1; K; Integer) { } } }
report 50100 Base { dataset { dataitem(P; A) { } } }
reportextension 50101 Ext extends Base
{
    dataset
    {
        addlast(P)
        {
#if X
            dataitem(J; A)
            {
                trigger OnAfterGetRecord() begin Delete(); end;
            }
#endif
        }
    }
}
