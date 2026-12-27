// expect: * accept
// source: alsem 2026-12-27: number and name in the branches
table
#if A
50100 "Depot"
#else
50101 "Depot Old"
#endif
{
    fields { field(1; "Code"; Code[10]) { } }
}
