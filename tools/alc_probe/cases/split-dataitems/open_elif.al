// expect: * accept
// source: alsem 2026-12-27: header and opening brace in every arm of an #elif chain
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
#elif Y
        dataitem(B; "U")
        {
#else
        dataitem(C; "V")
        {
#endif
            trigger OnPreDataItem()
            begin
                Delete();
            end;
        }
    }
}
