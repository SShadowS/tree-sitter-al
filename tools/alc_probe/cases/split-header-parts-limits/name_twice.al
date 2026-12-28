// expect: * accept
// source: deferred item 119: alc accepts, the parser ERRORs
codeunit 50100
#if A
"C"
#endif
#if not A
"D"
#endif
{
}
