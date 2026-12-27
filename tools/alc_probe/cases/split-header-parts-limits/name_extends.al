// expect: * accept
// source: deferred item 119: alc accepts, the parser ERRORs
table 50101 "T1" { fields { field(1; K; Integer) { } } }
table 50102 "T2" { fields { field(1; K; Integer) { } } }
tableextension 50110
#if A
"E1" extends "T1"
#else
"E2" extends "T2"
#endif
{
}
