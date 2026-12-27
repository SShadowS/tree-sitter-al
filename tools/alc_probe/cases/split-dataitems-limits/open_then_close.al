// expect: * accept
// source: deferred item 118: alc accepts, the parser ERRORs
table 50100 "T" { fields { field(1; K; Integer) { } } }
table 50101 "U" { fields { field(1; K; Integer) { } } }
table 50102 "V" { fields { field(1; K; Integer) { } } }
report 50100 "R"
{
    dataset
    {
#if X
        dataitem(A; "T")
        {
#else
        dataitem(B; "U")
        {
#endif
            column(S1; 1) { }
#if X
        }
#endif
#if not X
        }
#endif
    }
}
