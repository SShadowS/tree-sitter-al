// expect: * accept
// source: deferred item 119: alc accepts, the parser ERRORs
#if A
codeunit 50100 "C" {
#endif
#if not A
codeunit 50101 "D" {
#endif
    procedure P() begin end;
}
