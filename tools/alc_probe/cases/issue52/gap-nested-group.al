// Issue #52 gap (item 116): a group nested in the arm of a split attribute.
// Fixture issue52_split_attribute_gap_test.txt#Issue 52 gap: a group nested in the arm of a split attribute#0
// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #52)
codeunit 50100 "Sample"
{
    [IntegrationEvent(
#if OLD
#if NEW
    false, false)]
#else
    false, true)]
#endif
#else
    true, false)]
#endif
    procedure OnSample()
    begin
    end;
}
