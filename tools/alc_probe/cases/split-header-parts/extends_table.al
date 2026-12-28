// expect: * accept
// source: alsem 2026-12-27: extends and the base in the branches
table 50101 "T1" { fields { field(1; K; Integer) { } } }
table 50102 "T2" { fields { field(1; K; Integer) { } } }
tableextension 50110 "Depot Ext"
#if A
extends "T1"
#else
extends "T2"
#endif
{
    fields { field(50110; "Bay"; Code[10]) { } }
}
