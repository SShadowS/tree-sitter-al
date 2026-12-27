// expect: * accept
// source: alsem 2026-12-27: three header groups, a body, an object after
table 50101 "T1" { fields { field(1; No; Code[20]) { } } }
table 50102 "T2" { fields { field(1; No; Code[20]) { } } }
#if A
tableextension 50110 "E" extends "T1"
#endif
#if not A and B
tableextension 50110 "E" extends "T2"
#endif
#if not A and not B
tableextension 50111 "F" extends "T2"
#endif
{
    fields { field(50100; X; Integer) { } }
}
codeunit 50100 "C" { }
