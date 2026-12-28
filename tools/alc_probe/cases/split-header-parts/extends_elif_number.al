// expect: * accept
// source: alsem 2026-12-27: the same with #elif, one base by number
table 50101 "T1" { fields { field(1; K; Integer) { } } }
table 50102 "T2" { fields { field(1; K; Integer) { } } }
tableextension 50110 "E"
#if A
extends 50101
#elif B
extends "T2"
#else
extends T1
#endif
{
}
