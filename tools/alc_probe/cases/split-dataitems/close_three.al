// expect: * accept
// source: alsem 2026-12-27: three such blocks, a body before them, an ordinary dataitem after
table 50100 "T" { fields { field(1; K; Integer) { } } }
table 50101 "U" { fields { field(1; K; Integer) { } } }
table 50102 "V" { fields { field(1; K; Integer) { } } }
report 50100 "R"
{
    dataset
    {
        dataitem(P; "V")
        {
            column(P1; K) { }
#if X
        }
#endif
#if not X and Y
            column(P2; K) { }
        }
#endif
#if not X and not Y
            dataitem(B; "U")
            {
            }
        }
#endif
        dataitem(N; "T")
        {
        }
    }
}
