// expect: * accept
// source: alsem 2026-12-27: the whole header under #if A and again under #if not A
table 50101 "T1" { fields { field(1; No; Code[20]) { } } }
table 50102 "T2" { fields { field(1; No; Code[20]) { } } }
#if A
tableextension 50110 "E" extends "T1"
#endif
#if not A
tableextension 50110 "E" extends "T2"
#endif
{
}
