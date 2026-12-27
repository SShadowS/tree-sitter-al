// expect: * accept
// source: alsem 2026-12-27: an extension's number and name in the branches
table 50101 "T1" { fields { field(1; K; Integer) { } } }
table 50102 "T2" { fields { field(1; K; Integer) { } } }
tableextension
#if A
50110 "E1"
#else
50111 "E2"
#endif
extends "T1"
{
    fields { field(50110; X; Integer) { } }
}
