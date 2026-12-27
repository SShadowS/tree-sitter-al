// expect: * accept
// source: deferred item 119: alc accepts, the parser ERRORs
table 50101 "T1" { fields { field(1; No; Code[20]) { } } }
table 50102 "T2" { fields { field(1; No; Code[20]) { } } }
tableextension 50110 "E" extends
#if A
"T1"
#endif
#if not A
"T2"
#endif
{
}
