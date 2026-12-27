// expect: * accept
// source: deferred item 118: alc accepts, the parser ERRORs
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
        }
#elif Y
            column(P1; K) { }
        }
#else
        }
#endif
    }
}
