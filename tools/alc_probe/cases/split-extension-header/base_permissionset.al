// expect: * accept
// source: alsem 2026-12-27: a permission set extension's base
table 50101 "T1" { fields { field(1; No; Code[20]) { } } }
table 50102 "T2" { fields { field(1; No; Code[20]) { } } }
permissionset 50100 "P1" { }
permissionset 50101 "P2" { }
permissionsetextension 50110 "E" extends
#if A
"P1"
#else
"P2"
#endif
{
}
