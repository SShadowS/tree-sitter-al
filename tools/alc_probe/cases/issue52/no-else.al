// Issue #52: the closing group without `#else`: the configuration that takes no arm leaves the attribute open.
// Fixture issue52_split_attribute_gap_test.txt#Issue 52 negative: no else arm, one configuration leaves the attribute open#0
// expect: * reject(AL0104)
// expect: OLD accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #52)
codeunit 50100 "Sample"
{
    [IntegrationEvent(
#if OLD
    false, false)]
#endif
    procedure OnSample()
    begin
    end;
}
