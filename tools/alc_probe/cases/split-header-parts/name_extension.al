// expect: * accept
// source: alsem 2026-12-27: an extension name in the branches (was a limit in deferred item 119)
table 50101 "T1" { fields { field(1; No; Code[20]) { } } }
table 50102 "T2" { fields { field(1; No; Code[20]) { } } }
tableextension 50110
#if A
"E1"
#else
"E2"
#endif
extends "T1"
{
}
