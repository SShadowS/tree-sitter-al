// expect: * accept
// source: alsem 2026-12-27: base name in an #elif chain, one by number, a field in the body
table 50101 "T1" { fields { field(1; No; Code[20]) { } } }
table 50102 "T2" { fields { field(1; No; Code[20]) { } } }
tableextension 50110 "E" extends
#if A
"T1"
#elif B
50102
#else
"T2"
#endif
{
    fields { field(50100; X; Integer) { } }
}
