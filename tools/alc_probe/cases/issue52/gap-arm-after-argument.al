// Issue #52 gap (item 116): the cut is after an argument, not after `(` or `,`; one arm is `)]`, the other `, x)]`.
// Fixture issue52_split_attribute_gap_test.txt#Issue 52 gap: the cut is after an argument, the arms start with `,`#0
// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #52)
codeunit 50100 "Sample"
{
    [IntegrationEvent(false
#if OLD
    , false)]
#else
    , true)]
#endif
    procedure OnSample()
    begin
    end;
}
