// expect: * accept
// source: alsem 2026-12-27: header and opening brace in the branches
#if A
table 50100 "Depot" {
#else
table 50100 "Depot Old" {
#endif
    fields { field(1; "Code"; Code[10]) { } }
}
