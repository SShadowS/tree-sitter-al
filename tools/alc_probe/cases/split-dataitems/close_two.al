// expect: * accept
// source: alsem 2026-12-27: two #if blocks in a row, each with its own closing brace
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
            }
        }
#endif
#if not X
            dataitem(B; "U")
            {
            }
        }
#endif
    }
}
