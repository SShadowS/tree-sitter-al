// Issue #52 generalisation: the whole argument list and `]` are in the arms, the name is shared.
// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #52)
codeunit 50100 "Sample"
{
    [IntegrationEvent
#if OLD
    (false, false)]
#elif NEW
    (true, true)]
#else
    (true, false)]
#endif
    procedure OnSample()
    begin
    end;

    procedure Next()
    begin
    end;
}
