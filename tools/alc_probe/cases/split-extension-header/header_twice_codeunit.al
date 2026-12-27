// expect: * accept
// source: alsem 2026-12-27: the same with a codeunit header
table 50101 "T1" { fields { field(1; No; Code[20]) { } } }
table 50102 "T2" { fields { field(1; No; Code[20]) { } } }
#if A
codeunit 50110 "E"
#endif
#if not A
codeunit 50111 "F"
#endif
{
    procedure P() begin end;
}
