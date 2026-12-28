// expect: * accept
// source: alsem 2026-12-27: opening brace in an #elif chain, two object kinds, an empty body, an object after
table 50101 "T1" { fields { field(1; K; Integer) { } } }
table 50102 "T2" { fields { field(1; K; Integer) { } } }
#if A
codeunit 50100 "C" {
#elif B
tableextension 50110 "E" extends "T1" {
#else
codeunit 50101 "D" {
#endif
}
codeunit 50102 "After" { }
