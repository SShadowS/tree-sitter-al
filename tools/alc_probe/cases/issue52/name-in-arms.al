// Issue #52 generalisation: only `[Name` is in the arms, the argument list and `]` are shared.
// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #52)
codeunit 50100 "Sample"
{
#if OLD
    [BusinessEvent
#else
    [IntegrationEvent
#endif
    (false, false)]
    procedure OnSample()
    begin
    end;
}
