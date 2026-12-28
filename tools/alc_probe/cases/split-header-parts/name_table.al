// expect: * accept
// source: alsem 2026-12-27: the object name in the branches
table 50100
#if A
"Depot"
#else
"Depot Old"
#endif
{
    fields { field(1; "Code"; Code[10]) { } }
}
