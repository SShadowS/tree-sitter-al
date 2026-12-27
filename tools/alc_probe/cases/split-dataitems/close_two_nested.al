// expect: * accept
// source: alsem 2026-12-27: the closing blocks one level down, shared elements after them
table 50100 "T" { fields { field(1; K; Integer) { } } }
table 50101 "U" { fields { field(1; K; Integer) { } } }
table 50102 "V" { fields { field(1; K; Integer) { } } }
report 50100 "R"
{
    dataset
    {
        dataitem(O; "T")
        {
            dataitem(P; "V")
            {
#if X
                column(P1; K) { }
            }
#endif
#if not X
            }
#endif
            column(O1; K) { }
#if X
            column(O2; K) { }
#endif
        }
    }
}
