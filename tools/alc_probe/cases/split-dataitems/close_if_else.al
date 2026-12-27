// expect: * accept
// source: alsem 2026-12-27: one #if/#else with a closing brace in both branches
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
#else
            dataitem(B; "U")
            {
            }
        }
#endif
    }
}
