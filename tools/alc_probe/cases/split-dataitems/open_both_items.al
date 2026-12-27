// expect: * accept
// source: alsem 2026-12-27: arms open the dataitem and hold elements, nested in a dataitem
table 50100 "T" { fields { field(1; K; Integer) { } } }
table 50101 "U" { fields { field(1; K; Integer) { } } }
table 50102 "V" { fields { field(1; K; Integer) { } } }
report 50100 "R"
{
    dataset
    {
        dataitem(P; "V")
        {
#if X
            dataitem(A; "T")
            {
                column(A1; K) { }
#else
            dataitem(B; "U")
            {
                DataItemTableView = sorting(K);
                column(B1; K) { }
#endif
                column(S1; 1) { }
            }
            column(P1; K) { }
        }
    }
}
